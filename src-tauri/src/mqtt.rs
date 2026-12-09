// MQTT device sessions, the way the Anedya C SDK connects: TLS on 8883,
// client ID and username = physical device ID, password = connection key.
// Requests carry a reqId; Anedya answers on .../response or .../errors.

use rumqttc::{AsyncClient, ConnectionError, Event, EventLoop, MqttOptions, Packet, QoS, TlsConfiguration, Transport};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::State;
use tokio::sync::{oneshot, Mutex};

/// Anedya Root CA 3 (self-signed, not in OS trust stores). The broker chain is
/// *.<region>.anedya.io -> Anedya E1 -> Anedya Root CA 3.
const ANEDYA_ROOT_CA3: &[u8] = include_bytes!("../certs/anedya-root-ca3.pem");

type Reply = Result<(String, String), String>;
type Waiters = Arc<Mutex<HashMap<String, oneshot::Sender<Reply>>>>;

struct Session {
    client: AsyncClient,
    waiters: Waiters,
    prefix: String,
    url: String,
    device_id: String,
    task: tokio::task::JoinHandle<()>,
}

#[derive(Default)]
pub struct Mqtt(Mutex<HashMap<String, Session>>);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectReq {
    sid: String,
    host: String,
    #[serde(default)]
    port: Option<u16>,
    device_id: String,
    secret: String,
    #[serde(default)]
    timeout_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectRes {
    ok: bool,
    url: String,
    client_id: String,
    elapsed_ms: u128,
    /// The broker answered CONNECT with a refusal (bad credentials, not authorised).
    refused: bool,
    error: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishReq {
    sid: String,
    /// Path after $anedya/device/{id}/, e.g. "submitdata/json".
    topic: String,
    payload: Value,
    #[serde(default)]
    timeout_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishRes {
    ok: bool,
    url: String,
    client_id: String,
    topic: String,
    req_id: String,
    request_body: String,
    elapsed_ms: u128,
    reply_topic: String,
    reply: String,
    error: String,
}

fn describe(e: &ConnectionError) -> (bool, String) {
    match e {
        ConnectionError::ConnectionRefused(code) => (true, format!("broker refused the connection: {code:?}")),
        other => {
            let s = other.to_string();
            // The broker answers some CONNECTs with MQTT 5 reason codes, which a 3.1.1 client reports raw.
            if let Some(code) = s.split("return code: ").nth(1).and_then(|c| c.trim_end_matches(|ch: char| !ch.is_ascii_digit()).parse::<u8>().ok()) {
                let why = match code {
                    0x87 => "not authorised",
                    0x86 => "bad user name or password",
                    0x85 => "client identifier not valid",
                    0x88 => "server unavailable",
                    0x89 => "server busy",
                    0x8A => "banned",
                    0x97 => "quota exceeded",
                    0x9F => "connection rate exceeded: too many connects in a short time, wait a minute and retry",
                    _ => "",
                };
                if !why.is_empty() {
                    return (matches!(code, 0x85 | 0x86 | 0x87 | 0x8A), format!("broker refused the connection (code {code}): {why}"));
                }
            }
            // Anedya closes the socket instead of sending a refusal on bad credentials.
            let closed = s.contains("closed by peer") || s.contains("reset by peer") || s.contains("ConnectionAborted") || s.contains("unexpected eof");
            (closed, s)
        }
    }
}

async fn wait_connack(ev: &mut EventLoop) -> Result<(), ConnectionError> {
    loop {
        if let Event::Incoming(Packet::ConnAck(_)) = ev.poll().await? {
            return Ok(());
        }
    }
}

async fn wait_suback(ev: &mut EventLoop, n: usize) -> Result<Vec<String>, ConnectionError> {
    let mut bad = vec![];
    let mut got = 0;
    while got < n {
        if let Event::Incoming(Packet::SubAck(a)) = ev.poll().await? {
            got += 1;
            for c in a.return_codes {
                if matches!(c, rumqttc::SubscribeReasonCode::Failure) {
                    bad.push("subscription refused".to_string());
                }
            }
        }
    }
    Ok(bad)
}

#[tauri::command]
pub async fn mqtt_connect(state: State<'_, Mqtt>, req: ConnectReq) -> Result<ConnectRes, String> {
    mqtt_close(&state, &req.sid).await;
    let host = req.host.trim().trim_start_matches("mqtts://").trim_end_matches('/').to_string();
    let port = req.port.unwrap_or(8883);
    let dev = req.device_id.trim().to_string();
    let url = format!("mqtts://{host}:{port}");
    let mut res = ConnectRes { ok: false, url: url.clone(), client_id: dev.clone(), elapsed_ms: 0, refused: false, error: String::new() };
    if dev.is_empty() {
        res.error = "No physical device ID in the profile".into();
        return Ok(res);
    }
    let mut opts = MqttOptions::new(dev.clone(), host, port);
    opts.set_credentials(dev.clone(), req.secret.trim().to_string());
    opts.set_keep_alive(Duration::from_secs(30));
    opts.set_clean_session(true);
    opts.set_transport(Transport::Tls(TlsConfiguration::Simple { ca: ANEDYA_ROOT_CA3.to_vec(), alpn: None, client_auth: None }));
    let (client, mut ev) = AsyncClient::new(opts, 64);
    let limit = Duration::from_millis(req.timeout_ms.unwrap_or(15_000));
    let started = Instant::now();

    match tokio::time::timeout(limit, wait_connack(&mut ev)).await {
        Err(_) => {
            res.error = format!("no CONNACK within {} s", limit.as_secs());
            return Ok(res);
        }
        Ok(Err(e)) => {
            let (refused, msg) = describe(&e);
            res.refused = refused;
            res.error = msg;
            res.elapsed_ms = started.elapsed().as_millis();
            return Ok(res);
        }
        Ok(Ok(())) => {}
    }
    res.elapsed_ms = started.elapsed().as_millis();

    let prefix = format!("$anedya/device/{dev}/");
    for t in ["response", "errors"] {
        if let Err(e) = client.subscribe(format!("{prefix}{t}"), QoS::AtMostOnce).await {
            res.error = e.to_string();
            return Ok(res);
        }
    }
    match tokio::time::timeout(limit, wait_suback(&mut ev, 2)).await {
        Err(_) => {
            res.error = "no SUBACK from the broker".into();
            return Ok(res);
        }
        Ok(Err(e)) => {
            let (refused, msg) = describe(&e);
            res.refused = refused;
            res.error = msg;
            return Ok(res);
        }
        Ok(Ok(bad)) if !bad.is_empty() => {
            res.error = format!("broker refused the subscription to {prefix}response / errors");
            return Ok(res);
        }
        _ => {}
    }

    let waiters: Waiters = Arc::default();
    let w = waiters.clone();
    let task = tokio::spawn(async move {
        loop {
            match ev.poll().await {
                Ok(Event::Incoming(Packet::Publish(p))) => {
                    let body = String::from_utf8_lossy(&p.payload).to_string();
                    let id = serde_json::from_str::<Value>(&body)
                        .ok()
                        .and_then(|v| v.get("reqId").or_else(|| v.get("reqid")).map(|x| x.as_str().map(String::from).unwrap_or_else(|| x.to_string())));
                    let mut map = w.lock().await;
                    let key = match id {
                        Some(k) if map.contains_key(&k) => Some(k),
                        // A reply without a reqId goes to the only request in flight.
                        _ if map.len() == 1 => map.keys().next().cloned(),
                        _ => None,
                    };
                    if let Some(k) = key {
                        if let Some(tx) = map.remove(&k) {
                            let _ = tx.send(Ok((p.topic.clone(), body)));
                        }
                    }
                }
                Ok(_) => {}
                Err(e) => {
                    let msg = format!("connection lost: {e}");
                    for (_, tx) in w.lock().await.drain() {
                        let _ = tx.send(Err(msg.clone()));
                    }
                    break;
                }
            }
        }
    });

    state.0.lock().await.insert(req.sid, Session { client, waiters, prefix, url, device_id: dev, task });
    res.ok = true;
    Ok(res)
}

#[tauri::command]
pub async fn mqtt_publish(state: State<'_, Mqtt>, req: PublishReq) -> Result<PublishRes, String> {
    let (client, waiters, prefix, url, dev, alive) = {
        let map = state.0.lock().await;
        let s = map.get(&req.sid).ok_or("MQTT session is not connected")?;
        (s.client.clone(), s.waiters.clone(), s.prefix.clone(), s.url.clone(), s.device_id.clone(), !s.task.is_finished())
    };
    let topic = format!("{prefix}{}", req.topic.trim_start_matches('/'));
    let mut payload = req.payload;
    let req_id = match payload.get("reqId").and_then(|v| v.as_str()) {
        Some(id) => id.to_string(),
        None => {
            let id = format!("{:x}", Instant::now().elapsed().as_nanos() ^ (std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos()));
            if let Value::Object(m) = &mut payload {
                m.insert("reqId".into(), Value::String(id.clone()));
            }
            id
        }
    };
    let body = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
    let mut res = PublishRes { ok: false, url, client_id: dev, topic: topic.clone(), req_id: req_id.clone(), request_body: body.clone(), elapsed_ms: 0, reply_topic: String::new(), reply: String::new(), error: String::new() };
    if !alive {
        res.error = "MQTT connection was closed".into();
        return Ok(res);
    }
    let (tx, rx) = oneshot::channel();
    waiters.lock().await.insert(req_id.clone(), tx);
    let started = Instant::now();
    // QoS 0, as the Anedya SDK publishes.
    if let Err(e) = client.publish(topic, QoS::AtMostOnce, false, body).await {
        waiters.lock().await.remove(&req_id);
        res.error = e.to_string();
        return Ok(res);
    }
    let limit = Duration::from_millis(req.timeout_ms.unwrap_or(10_000));
    match tokio::time::timeout(limit, rx).await {
        Err(_) => {
            waiters.lock().await.remove(&req_id);
            res.error = format!("no reply on response or errors within {} s", limit.as_secs());
        }
        Ok(Err(_)) => res.error = "session closed".into(),
        Ok(Ok(Err(e))) => res.error = e,
        Ok(Ok(Ok((t, b)))) => {
            res.ok = !t.ends_with("/errors");
            res.reply_topic = t;
            res.reply = b;
        }
    }
    res.elapsed_ms = started.elapsed().as_millis();
    Ok(res)
}

async fn mqtt_close(state: &State<'_, Mqtt>, sid: &str) {
    if let Some(s) = state.0.lock().await.remove(sid) {
        let _ = s.client.disconnect().await;
        tokio::time::sleep(Duration::from_millis(50)).await;
        s.task.abort();
    }
}

#[tauri::command]
pub async fn mqtt_disconnect(state: State<'_, Mqtt>, sid: String) -> Result<(), String> {
    mqtt_close(&state, &sid).await;
    Ok(())
}

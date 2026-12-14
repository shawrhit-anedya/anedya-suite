// Anedya Suite: a local bench tool that talks to Anedya the way a device does.
// All network traffic goes through Rust so the webview never deals with CORS
// and the exact wire request can be shown back to the user.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::Digest;
use std::path::PathBuf;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, State};

mod mqtt;
mod updater;

struct Http(reqwest::Client);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CallRequest {
    /// "device" uses Auth-mode: key + connection key, "platform" uses Bearer API key.
    target: String,
    host: String,
    path: String,
    /// Connection key (device) or API key (platform).
    secret: String,
    body: Value,
    #[serde(default)]
    method: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CallResponse {
    method: String,
    url: String,
    request_headers: Vec<(String, String)>,
    request_body: String,
    status: u16,
    status_text: String,
    elapsed_ms: u128,
    response_headers: Vec<(String, String)>,
    response_body: String,
    /// Transport-level failure (DNS, TLS, timeout). Empty when an HTTP response arrived.
    error: String,
}

fn normalize_host(host: &str) -> String {
    let h = host.trim().trim_end_matches('/');
    if h.starts_with("http://") || h.starts_with("https://") {
        h.to_string()
    } else {
        format!("https://{h}")
    }
}

#[tauri::command]
async fn anedya_call(http: State<'_, Http>, req: CallRequest) -> Result<CallResponse, String> {
    let method = req.method.clone().unwrap_or_else(|| "POST".into()).to_uppercase();
    let path = if req.path.starts_with('/') { req.path.clone() } else { format!("/{}", req.path) };
    let url = format!("{}{}", normalize_host(&req.host), path);

    let mut headers: Vec<(String, String)> = vec![
        ("Content-Type".into(), "application/json".into()),
        ("Accept".into(), "application/json".into()),
    ];
    match req.target.as_str() {
        "device" => {
            headers.push(("Auth-mode".into(), "key".into()));
            headers.push(("Authorization".into(), req.secret.trim().to_string()));
        }
        "platform" => {
            let key = req.secret.trim();
            let bearer = if key.to_lowercase().starts_with("bearer ") { key.to_string() } else { format!("Bearer {key}") };
            headers.push(("Authorization".into(), bearer));
        }
        other => return Err(format!("unknown target '{other}'")),
    }

    let body = if req.body.is_null() { String::new() } else { serde_json::to_string(&req.body).map_err(|e| e.to_string())? };

    let m = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
    let mut rb = http.0.request(m, &url);
    for (k, v) in &headers {
        rb = rb.header(k, v);
    }
    if !body.is_empty() && method != "GET" {
        rb = rb.body(body.clone());
    }

    let started = Instant::now();
    let mut out = CallResponse {
        method,
        url,
        request_headers: headers,
        request_body: body,
        status: 0,
        status_text: String::new(),
        elapsed_ms: 0,
        response_headers: vec![],
        response_body: String::new(),
        error: String::new(),
    };
    match rb.send().await {
        Ok(resp) => {
            out.status = resp.status().as_u16();
            out.status_text = resp.status().canonical_reason().unwrap_or("").to_string();
            out.response_headers = resp
                .headers()
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_str().unwrap_or("<binary>").to_string()))
                .collect();
            out.response_body = resp.text().await.unwrap_or_default();
        }
        Err(e) => {
            let mut msg = e.to_string();
            let mut src = std::error::Error::source(&e);
            while let Some(s) = src {
                msg.push_str(": ");
                msg.push_str(&s.to_string());
                src = s.source();
            }
            out.error = msg;
        }
    }
    out.elapsed_ms = started.elapsed().as_millis();
    Ok(out)
}

/// Only these files can be read or written from the UI.
fn store_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let file = match name {
        "state" => "profiles.json",
        "nodes" => "node-cache.json",
        other => return Err(format!("unknown store '{other}'")),
    };
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(file))
}

#[tauri::command]
fn load_store(app: AppHandle, name: String) -> Result<Value, String> {
    let p = store_path(&app, &name)?;
    if !p.exists() {
        return Ok(Value::Null);
    }
    let s = std::fs::read_to_string(&p).map_err(|e| e.to_string())?;
    serde_json::from_str(&s).map_err(|e| format!("{}: {e}", p.display()))
}

#[tauri::command]
fn save_store(app: AppHandle, name: String, value: Value) -> Result<String, String> {
    let p = store_path(&app, &name)?;
    let tmp = p.with_extension("json.tmp");
    let s = serde_json::to_string(&value).map_err(|e| e.to_string())?;
    std::fs::write(&tmp, s).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
    Ok(p.display().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AssetResult {
    path: String,
    size: u64,
    sha256: String,
    md5: String,
    elapsed_ms: u128,
    status: u16,
}

/// Download an OTA asset the way a device would, save it under
/// ~/Downloads/anedya-suite/, and report size and digests for comparison
/// against assetSize / assetChecksum.
#[tauri::command]
async fn download_asset(app: AppHandle, http: State<'_, Http>, url: String, name: String) -> Result<AssetResult, String> {
    let started = Instant::now();
    let resp = http.0.get(url.trim()).send().await.map_err(|e| e.to_string())?;
    let status = resp.status().as_u16();
    if !resp.status().is_success() {
        return Err(format!("asset download returned HTTP {status}"));
    }
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let dir = app
        .path()
        .download_dir()
        .unwrap_or_else(|_| std::env::temp_dir())
        .join("anedya-suite");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let safe: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || "._-".contains(c) { c } else { '_' })
        .collect();
    let file = dir.join(if safe.is_empty() { "asset.bin".into() } else { safe });
    tokio::fs::write(&file, &bytes).await.map_err(|e| e.to_string())?;
    Ok(AssetResult {
        path: file.display().to_string(),
        size: bytes.len() as u64,
        sha256: hex::encode(sha2::Sha256::digest(&bytes)),
        md5: hex::encode(md5::Md5::digest(&bytes)),
        elapsed_ms: started.elapsed().as_millis(),
        status,
    })
}

fn main() {
    let client = reqwest::Client::builder()
        .user_agent(concat!("anedya-suite/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(30))
        .connect_timeout(Duration::from_secs(10))
        .build()
        .expect("http client");

    tauri::Builder::default()
        .manage(Http(client))
        .manage(mqtt::Mqtt::default())
        .invoke_handler(tauri::generate_handler![anedya_call, load_store, save_store, download_asset, mqtt::mqtt_connect, mqtt::mqtt_publish, mqtt::mqtt_disconnect,
            updater::update_info, updater::update_set_token, updater::update_check, updater::update_install, updater::update_restart, updater::update_open])
        .run(tauri::generate_context!())
        .expect("error while running Anedya Suite");
}

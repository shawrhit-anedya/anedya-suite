/* Anedya Suite UI. Plain JS, no build step. Talks to Rust through Tauri invoke. */
'use strict';

/* ================================================================ runtime */

const TAURI = window.__TAURI__ && window.__TAURI__.core;
const PREVIEW = !TAURI;
const invoke = TAURI ? TAURI.invoke : (cmd, args) => Mock.invoke(cmd, args);

/* ================================================================ dom helpers */

function h(sel, attrs, ...kids) {
  const m = sel.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) for (const part of m[2].match(/[.#][\w-]+/g)) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
const $ = (s, r = document) => r.querySelector(s);
const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

const ICONS = {
  send: '<path d="M4 12h13M12 6l6 6-6 6"/>',
  copy: '<rect x="8" y="8" width="11" height="12" rx="1.5"/><path d="M5 15V5.5A1.5 1.5 0 0 1 6.5 4H15"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
  log: '<path d="M4 5h16M4 10h16M4 15h10M4 20h7"/>',
  play: '<path d="M7 5v14l12-7z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.3-4.3L4 9M4 4v5h5M4 13a8 8 0 0 0 14.3 4.3L20 15M20 20v-5h-5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  back: '<path d="M19 12H6M11 6l-6 6 6 6"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/>',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || '';
  return s;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
async function copy(text, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(what); }
  catch { const ta = h('textarea', { value: text }); document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(what); }
}
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const uid = () => Math.random().toString(36).slice(2, 10);
const short = (id) => (id ? String(id).slice(0, 8) : '');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

function toMs(v) {
  if (typeof v !== 'number' || !isFinite(v)) return null;
  if (v > 1e14) return v / 1000;          // microseconds
  if (v > 1e11) return v;                 // milliseconds
  if (v > 1e8) return v * 1000;           // seconds
  return null;
}
function fmtTime(v) {
  const ms = toMs(v); if (ms == null) return '';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
// Anedya rejects a `to` time that is even slightly ahead of its own clock
// (logs::invalidtimerange), so time-range queries end a few seconds back.
const safeNow = () => Date.now() - 10e3;
function ago(v) {
  const ms = toMs(v); if (ms == null) return '';
  let s = Math.round((Date.now() - ms) / 1000);
  const fut = s < 0; s = Math.abs(s);
  const t = s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
  return fut ? `in ${t}` : `${t} ago`;
}
const clock = (d = new Date()) => d.toTimeString().slice(0, 8);

/* ================================================================ state */

const DEFAULT_PROFILE = () => ({
  id: uid(), name: 'Bench board', region: 'ap-in-1', deviceHost: '', platformHost: '', mqttHost: '',
  apiKey: '', nodeId: '', connKey: '', deviceId: '', bindingSecret: '',
});
let S = { profiles: [DEFAULT_PROFILE()], active: null, theme: 'auto', logOpen: true, values: {}, page: 'dash', nodeFilter: 'all', nodeSort: 'best' };
let NODES = {};          // per profile id: { syncedAt, list: [details], health: {id: {...}}, healthAt }
let VARS = {};           // per profile id: [variables]
const LOG = [];
let selectedLog = null;

const prof = () => S.profiles.find((p) => p.id === S.active) || S.profiles[0];
const devHost = (p = prof()) => p.deviceHost || `device.${p.region || 'ap-in-1'}.anedya.io`;
const apiHost = (p = prof()) => p.platformHost || `api.${p.region || 'ap-in-1'}.anedya.io`;
const mqttHost = (p = prof()) => p.mqttHost || `mqtt.${p.region || 'ap-in-1'}.anedya.io`;
const nodeCache = () => (NODES[prof().id] ||= { syncedAt: 0, list: [], health: {}, healthAt: 0 });
// Per-profile load outcomes kept in memory only, so a restart always tries again.
const RUN = {};
const runState = () => (RUN[prof().id] ||= {});
const nodeById = (id) => nodeCache().list.find((n) => n.nodeid === id);

const saveState = debounce(async () => {
  try { await invoke('save_store', { name: 'state', value: S }); $('#savedNote') && ($('#savedNote').textContent = 'Saved'); }
  catch (e) { toast('Could not save profiles: ' + e); }
}, 400);
const saveNodes = debounce(() => invoke('save_store', { name: 'nodes', value: NODES }).catch(() => {}), 600);

function vals(opId) { const p = prof().id; S.values[p] ||= {}; return (S.values[p][opId] ||= {}); }

/* ================================================================ calls */

async function call(target, path, body, meta = {}) {
  const p = prof();
  const secret = meta.secret || (target === 'device' ? p.connKey : p.apiKey);
  const entry = { id: uid(), at: new Date(), target, path, section: meta.section || S.page, label: meta.label || path, res: null, json: null, ok: false };
  if (!secret) {
    const what = target === 'device' ? 'connection key' : 'API key';
    entry.res = { error: `No ${what} in profile "${p.name}". Add it under Profiles.`, status: 0, elapsedMs: 0, method: 'POST', url: path, requestHeaders: [], requestBody: JSON.stringify(body) };
    pushLog(entry);
    return entry;
  }
  try {
    entry.res = await invoke('anedya_call', { req: { target, host: target === 'device' ? devHost(p) : apiHost(p), path, secret, body } });
  } catch (e) {
    entry.res = { error: String(e), status: 0, elapsedMs: 0, method: 'POST', url: path, requestHeaders: [], requestBody: JSON.stringify(body) };
  }
  try { entry.json = entry.res.responseBody ? JSON.parse(entry.res.responseBody) : null; } catch { entry.json = null; }
  entry.ok = !entry.res.error && entry.res.status >= 200 && entry.res.status < 300 && !(entry.json && entry.json.success === false);
  if (!meta.quiet) pushLog(entry);
  return entry;
}
const api = (path, body, meta) => call('platform', path, body, meta);
const dev = (path, body, meta) => call('device', path, body, meta);

/* MQTT, as the Anedya SDK does it: TLS 8883, client ID and username = physical device ID,
   password = connection key, publish to $anedya/device/{id}/<op>/json, replies on .../response or .../errors. */
const MQTT_TOPIC = {
  '/v1/submitData': 'submitdata/json', '/v1/heartbeat': 'heartbeat/json', '/v1/logs/submitLogs': 'logs/submitLogs/json',
  '/v1/events/submit': 'events/submit/json', '/v1/valuestore/setValue': 'valuestore/setValue/json', '/v1/valuestore/getValue': 'valuestore/getValue/json',
  '/v1/valuestore/scan': 'valuestore/scan/json', '/v1/valuestore/delete': 'valuestore/delete/json', '/v1/commands/next': 'commands/next/json',
  '/v1/commands/list': 'commands/list/json', '/v1/commands/updateStatus': 'commands/updateStatus/json', '/v1/ota/next': 'ota/next/json',
  '/v1/ota/current': 'ota/current/json', '/v1/ota/updateStatus': 'ota/updateStatus/json', '/v1/device/bind': 'bindDevice/json',
};
function mqttEntry(path, meta) { return { id: uid(), at: new Date(), target: 'device', transport: 'mqtt', path, section: meta.section || S.page, label: meta.label || path, res: null, json: null, ok: false }; }
async function mqttConnect(sid, deviceId, secret, meta = {}) {
  const entry = mqttEntry('mqtt connect', meta);
  let r;
  try { r = await invoke('mqtt_connect', { req: { sid, host: mqttHost(), deviceId, secret, timeoutMs: 15000 } }); }
  catch (e) { r = { ok: false, url: `mqtts://${mqttHost()}:8883`, clientId: deviceId, elapsedMs: 0, refused: false, error: String(e) }; }
  entry.refused = !!r.refused;
  entry.res = { method: 'CONNECT', url: r.url, requestHeaders: [['client-id', r.clientId], ['username', r.clientId], ['password', maskSecret(secret)]], requestBody: '',
    status: r.ok ? 200 : r.refused ? 401 : 0, statusText: r.ok ? 'CONNACK' : r.refused ? 'refused' : '', elapsedMs: r.elapsedMs, responseHeaders: [],
    responseBody: r.ok ? JSON.stringify({ connected: true, subscribed: [`$anedya/device/${r.clientId}/response`, `$anedya/device/${r.clientId}/errors`] }) : '', error: r.ok ? '' : r.error };
  entry.json = r.ok ? JSON.parse(entry.res.responseBody) : null;
  entry.ok = !!r.ok;
  if (!meta.quiet) pushLog(entry);
  return entry;
}
async function mqttDev(sid, path, body, meta = {}) {
  const topic = MQTT_TOPIC[path] || path.replace(/^\/v1\//, '') + '/json';
  const entry = mqttEntry(topic, meta);
  let r;
  try { r = await invoke('mqtt_publish', { req: { sid, topic, payload: body, timeoutMs: meta.timeoutMs || 10000 } }); }
  catch (e) { r = { ok: false, url: `mqtts://${mqttHost()}:8883`, topic, requestBody: JSON.stringify(body), elapsedMs: 0, replyTopic: '', reply: '', error: String(e) }; }
  try { entry.json = r.reply ? JSON.parse(r.reply) : null; } catch { entry.json = null; }
  const refused = !!r.replyTopic && (!r.ok || (entry.json && entry.json.success === false));
  entry.res = { method: 'PUBLISH', url: `${r.url}/${r.topic}`, requestHeaders: [['client-id', r.clientId || ''], ['qos', '0']], requestBody: r.requestBody,
    status: r.replyTopic ? (refused ? 400 : 200) : 0, statusText: r.replyTopic ? r.replyTopic.split('/').pop() : '', elapsedMs: r.elapsedMs,
    responseHeaders: r.replyTopic ? [['topic', r.replyTopic]] : [], responseBody: r.reply || '', error: r.error || '' };
  entry.ok = !r.error && !!r.replyTopic && !refused;
  if (!meta.quiet) pushLog(entry);
  return entry;
}
function errText(e) {
  if (!e.res) return 'No response';
  if (e.res.error) return e.res.error;
  const j = e.json || {};
  return [j.reasonCode, j.error || j.reason || j.message, j.errorcode != null ? `errorcode ${j.errorcode}` : null].filter(Boolean).join(' · ') || `HTTP ${e.res.status}`;
}

/* ================================================================ call log */

function pushLog(entry) {
  LOG.unshift(entry); if (LOG.length > 400) LOG.pop();
  renderLog(); renderRail();
}
/* Device bench transport: HTTP, or one MQTT session ('bench') that connects on first send
   and reconnects when the profile's device ID, key or broker changes. */
const BENCH_MQ = { key: '', ok: false, at: 0, err: '' };
const benchMqtt = () => S.benchTransport === 'mqtt';
async function benchConnect(meta = {}) {
  const p = prof(); const key = `${p.deviceId}|${p.connKey}|${mqttHost(p)}`;
  if (BENCH_MQ.ok && BENCH_MQ.key === key) return null;
  const e = await mqttConnect('bench', (p.deviceId || '').trim(), p.connKey, { ...meta, label: 'MQTT connect' });
  Object.assign(BENCH_MQ, { key, ok: e.ok, at: Date.now(), err: e.ok ? '' : errText(e) });
  drawBenchStatus();
  return e.ok ? null : e;
}
async function benchDisconnect() { await invoke('mqtt_disconnect', { sid: 'bench' }).catch(() => {}); Object.assign(BENCH_MQ, { ok: false, key: '', err: '' }); drawBenchStatus(); }
async function benchDev(path, body, meta = {}) {
  if (!benchMqtt()) return dev(path, body, meta);
  const p = prof();
  if (!p.connKey || !(p.deviceId || '').trim()) {
    const entry = mqttEntry(MQTT_TOPIC[path] || path, meta);
    entry.res = { method: 'PUBLISH', url: `mqtts://${mqttHost()}:8883`, requestHeaders: [], requestBody: JSON.stringify(body), status: 0, elapsedMs: 0, responseHeaders: [], responseBody: '', error: p.connKey ? 'MQTT needs the physical device ID in the profile (client ID and username).' : 'No connection key in this profile.' };
    if (!meta.quiet) pushLog(entry);
    return entry;
  }
  const bad = await benchConnect(meta); if (bad) return bad;
  let e = await mqttDev('bench', path, body, meta);
  if (!e.ok && /not connected|connection lost|closed/i.test(e.res.error || '')) {
    BENCH_MQ.ok = false;
    const again = await benchConnect(meta); if (again) return again;
    e = await mqttDev('bench', path, body, meta);
  }
  return e;
}
function benchBar() {
  const p = prof(); const who = nodeById(p.nodeId); const mq = benchMqtt();
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Transport' }, [['http', 'HTTP'], ['mqtt', 'MQTT']].map(([k, l]) => h('button', { 'aria-pressed': String((S.benchTransport || 'http') === k), onclick: async () => { if (k !== 'mqtt' && BENCH_MQ.ok) await benchDisconnect(); S.benchTransport = k; saveState(); renderPage(); } }, l)));
  const name = h('b', who ? who.node_name : p.nodeId ? short(p.nodeId) : 'the node behind this connection key');
  const line = !p.connKey ? h('span.nomatch', 'No connection key in this profile. Pick a node on the Nodes page and press "Use as bench device", or paste one under Profiles.')
    : mq ? (p.deviceId ? ['Acting as ', name, ` over mqtts://${mqttHost()}:8883 as client `, h('code', p.deviceId)] : h('span.nomatch', 'MQTT needs the physical device ID (client ID and username). Add it under Profiles, or use a node from the Nodes page.'))
    : ['Acting as ', name, ` on ${devHost()}`];
  const el = h('div.bench-bar', h('div.suite-opts', h('span.k', 'Transport'), seg), h('p.bench-who', line), mq && p.connKey && p.deviceId ? h('div#benchMq') : null);
  setTimeout(drawBenchStatus, 0);
  return el;
}
function drawBenchStatus() {
  const s = $('#benchMq'); if (!s) return; clear(s);
  if (BENCH_MQ.ok) s.append(h('span.pill.good', h('span.pd'), 'Connected'), h('button.btn.sm.ghost', { onclick: benchDisconnect }, 'Disconnect'));
  else if (BENCH_MQ.err) s.append(h('span.pill.warn', h('span.pd'), 'Not connected'), h('span.nomatch', BENCH_MQ.err));
  else s.append(h('span.pill', h('span.pd'), 'Idle'), h('span.muted', 'Connects on the first send'));
}

function renderLog() {
  const list = clear($('#logList'));
  $('#logCount').textContent = LOG.length ? `${LOG.length}` : '';
  if (!LOG.length) { list.append(h('div.log-empty', 'Every request you send lands here with its status and timing. Click one to see the exact bytes on the wire.')); }
  for (const e of LOG.slice(0, 250)) {
    const st = e.res && e.res.status ? e.res.status : 'ERR';
    list.append(h('button.log-row', { class: (e.ok ? '' : 'bad') + (selectedLog === e.id ? ' sel' : ''), onclick: () => { selectedLog = e.id; renderLog(); renderLogDetail(); } },
      h('span.t', clock(e.at)),
      h('span.p', h('span.tg', e.transport === 'mqtt' ? 'mqtt ' : e.target === 'device' ? 'dev ' : 'api '), e.path.replace('/v1', '')),
      h('span.s', st),
      h('span.ms', e.res ? `${e.res.elapsedMs}ms` : '')));
  }
  renderLogDetail();
}
function renderLogDetail() {
  const d = $('#logDetail'); const e = LOG.find((x) => x.id === selectedLog);
  if (!e) { d.hidden = true; return; }
  d.hidden = false; clear(d);
  d.append(h('h3', 'Request'), h('div.url', `${e.res.method} ${e.res.url}`),
    h('pre.code', { html: jsonHtml(tryPretty(e.res.requestBody)) }),
    h('h3', `Response · ${e.res.status || 'no response'} · ${e.res.elapsedMs} ms`),
    h('pre.code', { html: e.res.error ? esc(e.res.error) : jsonHtml(tryPretty(e.res.responseBody)) }),
    h('div.actions', h('button.btn.sm', { onclick: () => copy(curlOf(e.res), e.transport === 'mqtt' ? 'mosquitto_pub command copied' : 'curl command copied') }, icon('copy'), e.transport === 'mqtt' ? 'mosquitto_pub' : 'curl'),
      h('button.btn.sm', { onclick: () => copy(cString(e.res.requestBody), 'C string copied') }, icon('copy'), 'C string')));
}

/* ================================================================ rendering of JSON / results */

function tryPretty(s) { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s || ''; } }
function jsonHtml(s) {
  return esc(s).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b)/g,
    (m, str, colon, b, n) => str ? (colon ? `<span class="k">${str}</span>${colon}` : `<span class="s">${str}</span>`) : b ? `<span class="b">${b}</span>` : `<span class="n">${n}</span>`);
}
function maskSecret(v) { if (!v) return v; const raw = v.replace(/^Bearer /, ''); const pre = v.startsWith('Bearer ') ? 'Bearer ' : ''; return raw.length <= 10 ? pre + '••••' : pre + raw.slice(0, 4) + '••••' + raw.slice(-4); }
function curlOf(r) {
  if (r.method === 'PUBLISH' || r.method === 'CONNECT') {
    const m = /^mqtts:\/\/([^:/]+):(\d+)\/?(.*)$/.exec(r.url || '') || [];
    const id = ((r.requestHeaders || []).find(([k]) => k === 'client-id') || [])[1] || '<device id>';
    return `mosquitto_pub -h ${m[1]} -p ${m[2] || 8883} --cafile anedya-root-ca3.pem -i '${id}' -u '${id}' -P '<connection key>' -q 0 \\\n  -t '${m[3] || ''}' -m '${String(r.requestBody || '').replace(/'/g, "'\\''")}'`;
  }
  const hs = (r.requestHeaders || []).map(([k, v]) => `  -H '${k}: ${v}'`).join(' \\\n');
  return `curl -X ${r.method} '${r.url}' \\\n${hs}${r.requestBody ? ` \\\n  -d '${r.requestBody.replace(/'/g, "'\\''")}'` : ''}`;
}
function cString(s) { return '"' + String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }

function flatten(v, path = '', out = []) {
  if (out.length > 600) return out;
  if (Array.isArray(v)) { if (!v.length) out.push([path, 'array', '[]']); v.forEach((x, i) => flatten(x, `${path}[${i}]`, out)); }
  else if (v && typeof v === 'object') { const ks = Object.keys(v); if (!ks.length) out.push([path, 'object', '{}']); ks.forEach((k) => flatten(v[k], path ? `${path}.${k}` : k, out)); }
  else out.push([path, v === null ? 'null' : typeof v === 'number' ? (Number.isInteger(v) ? 'int' : 'float') : typeof v, v]);
  return out;
}

const USE = {
  nodeId: ['nodeId', 'Use as profile node'], nodeid: ['nodeId', 'Use as profile node'],
  connectionKey: ['connKey', 'Use as connection key'], deviceId: ['deviceId', 'Use as device ID'],
};
function resultView(entry, caption) {
  const r = entry.res; const box = h('div.resp');
  const st = r.status ? `${r.status} ${r.statusText || ''}`.trim() : 'No response';
  const cls = !r.status ? 'bad' : entry.ok ? '' : 'bad';
  const tabs = ['Table', 'JSON', 'Request'];
  let tab = entry.json ? 'Table' : 'JSON';
  const body = h('div');
  const tabBar = h('div.tabs', { role: 'tablist' });
  const draw = () => {
    clear(tabBar); clear(body);
    for (const t of tabs) tabBar.append(h('button', { role: 'tab', 'aria-selected': String(t === tab), onclick: () => { tab = t; draw(); } }, t));
    if (tab === 'Table') body.append(fieldTable(entry.json));
    if (tab === 'JSON') body.append(h('pre.code', { html: r.error ? esc(r.error) : jsonHtml(tryPretty(r.responseBody)) }));
    if (tab === 'Request') body.append(
      h('pre.code', { html: `<span class="h">${esc(r.method)} ${esc(r.url)}\n${(r.requestHeaders || []).map(([k, v]) => esc(`${k}: ${k === 'Authorization' ? maskSecret(v) : v}`)).join('\n')}</span>\n\n${jsonHtml(tryPretty(r.requestBody))}` }),
      h('div.actions', h('button.btn.sm', { onclick: () => copy(curlOf(r), 'curl command copied (includes your key)') }, icon('copy'), 'Copy curl'),
        h('button.btn.sm', { onclick: () => copy(cString(r.requestBody), 'Body copied as a C string literal') }, icon('copy'), 'Copy as C string'),
        h('button.btn.sm', { onclick: () => copy(r.requestBody || '', 'Body copied') }, icon('copy'), 'Copy body')));
  };
  box.append(h('div.resp-cap', h('span.cap', caption || 'Response'), h('span.status', { class: cls }, st), h('span.muted', `${r.elapsedMs} ms`), h('span.muted', clock(entry.at)), tabBar));
  if (!entry.ok) box.append(h('div.errata', h('b', r.error ? 'Transport' : 'Rejected'), h('span', errText(entry)),
    entry.json && entry.json.reasonCode ? h('span.why', 'Check the request fields against the reason above, or switch to JSON to edit the body directly.') : null));
  box.append(body); draw();
  return box;
}
function fieldTable(json) {
  if (json == null) return h('div.empty-note', 'Empty or non-JSON body. See the JSON tab.');
  const t = h('table.ftab', h('thead', h('tr', h('th', 'Field'), h('th', 'Type'), h('th', 'Value'))));
  const tb = h('tbody');
  for (const [k, ty, v] of flatten(json)) {
    const leaf = k.split('.').pop().replace(/\[\d+\]$/, '');
    const td = h('td.v', { class: ty === 'boolean' ? `s-${v}` : '' }, String(v));
    if (/time|stamp|modified|created|issued|updated|start|expiry|at$/i.test(leaf) && typeof v === 'number' && toMs(v)) td.append(h('span.when', `${fmtTime(v)} · ${ago(v)}`));
    if (USE[leaf] && typeof v === 'string' && v) td.append(h('button.use', { onclick: () => { prof()[USE[leaf][0]] = v; saveState(); renderHead(); toast(`${USE[leaf][1]}: saved to "${prof().name}"`); } }, USE[leaf][1]));
    tb.append(h('tr', h('td.f', k || '(root)'), h('td.t', ty), td));
  }
  t.append(tb); return t;
}

/* ================================================================ field maps (the signature) */

/* field: {k, t: text|num|sel|bool|area|list|rows|kv|ts|secret, label, cap, opts, def, from, ph, wide, full, req, cols, hint, now} */
function fieldMap(opId, fields, onChange) {
  const v = vals(opId); const p = prof();
  const map = h('div.fmap');
  for (const f of fields) {
    if (v[f.k] === undefined) {
      if (f.from && p[f.from]) v[f.k] = f.t === 'list' ? p[f.from] : p[f.from];
      else if (f.def !== undefined) v[f.k] = typeof f.def === 'function' ? f.def() : JSON.parse(JSON.stringify(f.def));
    }
    const set = (x) => { v[f.k] = x; saveState(); onChange && onChange(); };
    const cell = h('div.cell', { class: (f.full || f.t === 'rows' || f.t === 'kv' ? 'full' : f.wide || f.t === 'area' ? 'wide' : '') + (f.from ? ' linked' : '') });
    cell.append(h('div.cell-top', h('span.f', { title: f.desc || '' }, f.label || f.k, f.req ? h('span.req', '*') : null), h('span.t', f.from && f.from !== '' ? `profile ${f.from}` : f.cap || '')));
    const val = v[f.k] ?? '';
    if (f.t === 'sel') cell.append(h('select', { onchange: (e) => set(e.target.value) }, f.opts.map((o) => h('option', { value: o, selected: String(val) === String(o) }, o))));
    else if (f.t === 'bool') cell.append(h('label.check', h('input', { type: 'checkbox', checked: !!val, onchange: (e) => set(e.target.checked) }), f.hint || 'true'));
    else if (f.t === 'area' || f.t === 'json') cell.append(h('textarea', { spellcheck: 'false', placeholder: f.ph || '', value: typeof val === 'string' ? val : JSON.stringify(val, null, 2), oninput: (e) => set(e.target.value) }));
    else if (f.t === 'rows') cell.append(rowsEditor(f, v[f.k] ||= [], () => { saveState(); onChange && onChange(); }));
    else if (f.t === 'kv') cell.append(rowsEditor({ cols: [{ k: 'key', ph: 'key' }, { k: 'value', ph: 'value' }] }, v[f.k] ||= [], () => { saveState(); onChange && onChange(); }));
    else {
      const inp = h('input', { type: f.t === 'num' || f.t === 'ts' ? 'text' : f.t === 'secret' ? 'password' : 'text', inputmode: f.t === 'num' || f.t === 'ts' ? 'numeric' : null, spellcheck: 'false', autocomplete: 'off', placeholder: f.ph || '', value: val, oninput: (e) => set(e.target.value) });
      const wrap = h('div.inline', inp);
      if (f.t === 'ts') {
        wrap.append(h('button.mini', { type: 'button', title: 'now, minus 10 s for server clock skew', onclick: () => { const t = safeNow(); inp.value = f.unit === 's' ? Math.floor(t / 1000) : t; set(inp.value); } }, 'now'));
        if (f.back) for (const [lbl, sec] of f.back) wrap.append(h('button.mini', { type: 'button', title: `${lbl} ago`, onclick: () => { const t = safeNow() - sec * 1000; inp.value = f.unit === 's' ? Math.floor(t / 1000) : t; set(inp.value); } }, `-${lbl}`));
      }
      if (f.from) wrap.append(h('button.mini', { type: 'button', title: 'Reset to the value from the active profile', onclick: () => { inp.value = prof()[f.from] || ''; set(inp.value); } }, 'profile'));
      cell.append(wrap);
    }
    if (f.hint && f.t !== 'bool') cell.append(h('div.hint', f.hint));
    map.append(cell);
  }
  return map;
}
function rowsEditor(f, rows, changed) {
  const wrap = h('div');
  const draw = () => {
    clear(wrap);
    const t = h('table.rows', h('thead', h('tr', f.cols.map((c) => h('th', c.label || c.k)), h('th', ''))));
    const tb = h('tbody');
    rows.forEach((r, i) => {
      tb.append(h('tr', f.cols.map((c) => h('td', c.t === 'sel'
        ? h('select', { onchange: (e) => { r[c.k] = e.target.value; changed(); } }, c.opts.map((o) => h('option', { selected: r[c.k] === o }, o)))
        : h('input', { spellcheck: 'false', placeholder: c.ph || '', value: r[c.k] ?? '', oninput: (e) => { r[c.k] = e.target.value; changed(); } }))),
        h('td.x', h('button.icon-btn', { type: 'button', title: 'Remove row', 'aria-label': 'Remove row', onclick: () => { rows.splice(i, 1); changed(); draw(); } }, icon('trash')))));
    });
    t.append(tb); wrap.append(t);
    wrap.append(h('div.rows-foot', h('button.btn.sm', { type: 'button', onclick: () => { const n = {}; f.cols.forEach((c) => n[c.k] = c.def ?? (c.opts ? c.opts[0] : '')); rows.push(n); changed(); draw(); } }, icon('plus'), 'Add row')));
  };
  draw(); return wrap;
}

const num = (x) => (x === '' || x == null ? undefined : Number(x));
const list = (x) => (Array.isArray(x) ? x : String(x || '').split(/[\s,]+/).filter(Boolean));
const prune = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '' || (typeof o[k] === 'number' && isNaN(o[k]))) delete o[k]; return o; };
const jsonOr = (s, fb) => { if (typeof s !== 'string') return s ?? fb; if (!s.trim()) return fb; return JSON.parse(s); };

/* An executable operation block. def: {id, n, title, target, path, note, fields, build, after, sendLabel} */
const opUI = {};
function opBlock(def) {
  const ui = (opUI[def.id] ||= { mode: 'map', last: null });
  const el = h('section.op', { id: 'op-' + def.id });
  const head = h('div.op-head', h('span.n', def.n || ''), h('h3', def.title), (def.target === 'device' && benchMqtt() ? h('span.route', h('span.verb', 'PUB'), h('code', MQTT_TOPIC[def.path] || def.path)) : h('span.route', h('span.verb', 'POST'), h('code', def.path))));
  el.append(head);
  if (def.note) el.append(h('p.op-note', def.note));
  const area = h('div'); el.append(area);
  const raw = h('textarea.raw-json', { spellcheck: 'false' });
  const sendBtn = h('button.btn.primary', { onclick: () => run() }, icon('send'), def.sendLabel || 'Send');
  const seg = h('div.seg', h('button', { 'aria-pressed': 'true', onclick: () => setMode('map') }, 'Field map'), h('button', { 'aria-pressed': 'false', onclick: () => setMode('json') }, 'JSON'));
  const extra = h('div.actions-extra');
  const out = h('div');
  const buildBody = () => (ui.mode === 'json' ? JSON.parse(raw.value || '{}') : def.build ? def.build(vals(def.id), prof()) : {});
  function setMode(m) {
    if (m === 'json') { try { raw.value = JSON.stringify(def.build ? def.build(vals(def.id), prof()) : {}, null, 2); raw.classList.remove('bad'); } catch (e) { raw.value = '{}'; toast(String(e.message || e)); } }
    ui.mode = m; seg.children[0].setAttribute('aria-pressed', String(m === 'map')); seg.children[1].setAttribute('aria-pressed', String(m === 'json'));
    clear(area); area.append(m === 'map' ? (def.fields && def.fields.length ? fieldMap(def.id, def.fields) : h('p.empty-note', 'No body fields. Sends {}')) : raw);
  }
  async function run() {
    let body;
    try { body = buildBody(); raw.classList.remove('bad'); } catch (e) { raw.classList.add('bad'); toast('Body is not valid JSON: ' + e.message); return; }
    sendBtn.classList.add('busy'); sendBtn.disabled = true;
    const entry = def.target === 'device' ? await benchDev(def.path, body, { label: def.title }) : await call(def.target, def.path, body, { label: def.title });
    sendBtn.classList.remove('busy'); sendBtn.disabled = false;
    ui.last = entry; drawOut();
    if (def.after && entry.ok) { try { def.after(entry.json, entry, extra); } catch (e) { console.error(e); } }
  }
  function drawOut() { clear(out); if (ui.last) out.append(resultView(ui.last, `Table ${def.n || ''} Response`)); }
  el.append(h('div.actions', sendBtn, h('span.kbd', 'Ctrl+Enter'), h('div.push'), seg), extra, out);
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  setMode(ui.mode); drawOut();
  el.run = run;
  return el;
}

/* ================================================================ bulk selection */

const plural = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
function selBox(checked, label, onToggle) {
  return h('input.sel-box', { type: 'checkbox', checked, 'aria-label': label, onclick: (e) => { e.stopPropagation(); onToggle(e.target.checked, e.shiftKey); } });
}
function headBox(total, selected, label, onToggle) {
  const b = selBox(total > 0 && selected >= total, label, onToggle);
  b.indeterminate = selected > 0 && selected < total;
  return b;
}
/* Sticky action bar. Deleting needs the count typed back, since none of this can be undone. */
function bulkBar(n, noun, onClear, doDelete) {
  if (!n) return null;
  const bar = h('div.bulk', { role: 'region', 'aria-label': 'Selection' });
  const prog = h('span.bulk-prog', 'Starting…');
  let stage = 'idle';
  const draw = () => {
    clear(bar).append(h('span.bulk-n', h('b', String(n)), ` ${noun}${n === 1 ? '' : 's'} selected`));
    if (stage === 'idle') {
      bar.append(h('button.btn.sm.ghost', { onclick: onClear }, 'Clear'), h('div.push'),
        h('button.btn.danger.solid', { onclick: () => { stage = 'confirm'; draw(); bar.querySelector('input').focus(); } }, icon('trash'), `Delete ${plural(n, noun)}`));
    } else if (stage === 'confirm') {
      const go = h('button.btn.danger.solid', { disabled: true, onclick: async () => { stage = 'run'; draw(); await doDelete((d) => { prog.textContent = `Deleting ${d} of ${n}…`; }); } }, 'Delete permanently');
      const inp = h('input.bulk-confirm', { placeholder: `Type ${n} to confirm`, inputmode: 'numeric', 'aria-label': `Type ${n} to confirm deleting`,
        oninput: (e) => { go.disabled = e.target.value.trim() !== String(n); },
        onkeydown: (e) => { if (e.key === 'Enter' && !go.disabled) go.click(); if (e.key === 'Escape') { stage = 'idle'; draw(); } } });
      bar.append(h('span.bulk-warn', 'This cannot be undone.'), h('div.push'), inp, go, h('button.btn.sm.ghost', { onclick: () => { stage = 'idle'; draw(); } }, 'Cancel'));
    } else bar.append(h('div.push'), prog);
  };
  draw();
  return bar;
}
async function runBulk(items, fn, onProgress) {
  const failed = []; let done = 0;
  await pool(items, 4, async (it) => { const e = await fn(it); if (!e.ok) failed.push([it, errText(e)]); onProgress(++done); });
  return failed;
}
function bulkReport(total, failed, noun) {
  if (!failed.length) toast(`Deleted ${plural(total, noun)}`);
  else toast(`Deleted ${total - failed.length} of ${total}. ${failed.length} failed: ${failed[0][1]}. Failed ones stay selected.`);
}
/* Shift-click selects the range between the last click and this one. */
function rangeToggle(list, idx, last, on, set, keyOf) {
  if (last != null && last >= 0) { const [a, b] = idx > last ? [last, idx] : [idx, last]; for (let i = a; i <= b; i++) on ? set.add(keyOf(list[i])) : set.delete(keyOf(list[i])); }
  else on ? set.add(keyOf(list[idx])) : set.delete(keyOf(list[idx]));
}

/* ================================================================ pages: registry */

const PAGES = {};
const RAIL = [
  { group: 'Command centre', items: [['dash', 'Overview'], ['nodes', 'Nodes'], ['vs-global', 'Global ValueStore'], ['vs-node', 'Node ValueStore'], ['commands', 'Commands'], ['ota', 'OTA & assets'], ['variables', 'Variables']] },
  { group: 'Device bench', items: [['d-bind', 'Bind device'], ['d-data', 'Submit data'], ['d-logs', 'Logs & events'], ['d-hb', 'Heartbeat'], ['d-ota', 'OTA client'], ['d-cmd', 'Command client'], ['d-vs', 'ValueStore client'], ['d-sim', 'Telemetry loop'], ['d-test', 'Device test suite']] },
  { group: 'Reference', items: [['explorer', 'Platform API'], ['raw', 'Raw request'], ['profiles', 'Profiles & keys'], ['updates', 'Updates']] },
];
const PAGE_GROUP = {}; RAIL.forEach((g) => g.items.forEach(([id]) => PAGE_GROUP[id] = g.group));

function go(page, arg) {
  S.page = page; S.pageArg = arg; saveState();
  renderRail(); renderPage(); renderUpBanner();
  $('#doc').scrollTop = 0;
}
function renderRail() {
  const rail = clear($('#rail'));
  RAIL.forEach((g, gi) => {
    rail.append(h('h2', h('span.n', `§${gi + 1}`), g.group));
    g.items.forEach(([id, title], ii) => {
      const calls = LOG.filter((e) => e.section === id);
      const errs = calls.filter((e) => !e.ok).length;
      const on = S.page === id || (S.page === 'node' && id === 'nodes');
      const right = id === 'd-sim' && SIM.timer ? h('span.live', 'running')
        : id === 'd-test' && TS.running ? h('span.live', 'running')
        : id === 'nodes' && nodeCache().list.length ? h('span.c', nodeCache().list.length)
        : calls.length ? h('span.c', { class: errs ? 'err' : '' }, errs ? `${errs}/${calls.length}` : calls.length) : h('span');
      rail.append(h('a', { href: '#', class: on ? 'on' : '', onclick: (e) => { e.preventDefault(); go(id); } }, h('span.n', `${gi + 1}.${ii + 1}`), title, right));
    });
  });
}
function secNo(id) { for (let gi = 0; gi < RAIL.length; gi++) { const ii = RAIL[gi].items.findIndex(([x]) => x === id); if (ii >= 0) return `${gi + 1}.${ii + 1}`; } return ''; }
function pageHead(id, title, desc) {
  return [h('div.page-head', h('span.n', secNo(id)), h('h1', title)), desc ? h('p.page-desc', { html: desc }) : null];
}
let lastRendered = null;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
function renderPage() {
  const page = clear($('#page'));
  const fn = PAGES[S.page] || PAGES.dash;
  page.classList.toggle('wide', ['dash', 'nodes', 'node', 'vs-global', 'vs-node', 'commands', 'ota', 'variables', 'd-test'].includes(S.page));
  const key = `${S.page}:${S.pageArg || ''}`;
  const fresh = key !== lastRendered; lastRendered = key;
  add(page, [fn(S.pageArg)]);
  if (fresh) { page.classList.remove('enter'); void page.offsetWidth; page.classList.add('enter'); $('#doc').scrollTop = 0; }
  countUp(page);
}
/* Numbers marked with data-count tick up from 0 the first time they appear. */
const COUNTED = new Set();
function countUp(root) {
  for (const el of root.querySelectorAll('[data-count]')) {
    const to = Number(el.dataset.count), id = el.dataset.countId || '';
    if (!isFinite(to) || REDUCED.matches || (id && COUNTED.has(id))) continue;
    if (id) COUNTED.add(id);
    const t0 = performance.now(), dur = 900, fmt = (n) => Math.round(n).toLocaleString();
    // The final value is always written by the timer, even if frames never run (hidden window).
    let done = false;
    const finish = () => { done = true; el.textContent = fmt(to); };
    const step = (t) => { if (done) return; const k = Math.max(0, Math.min(1, (t - t0) / dur)); el.textContent = fmt(to * (1 - Math.pow(2, -10 * k))); if (k < 1) requestAnimationFrame(step); else finish(); };
    requestAnimationFrame(step); setTimeout(finish, dur + 80);
  }
}

/* ================================================================ header */

function renderHead() {
  const sel = clear($('#profileSel'));
  for (const p of S.profiles) sel.append(h('option', { value: p.id, selected: p.id === S.active }, p.name || 'Untitled'));
  const p = prof();
  $('#metaRegion').textContent = p.region || 'ap-in-1';
  const n = p.nodeId ? nodeById(p.nodeId) : null;
  $('#metaNode').textContent = n ? (n.node_name || short(p.nodeId)) : p.nodeId ? short(p.nodeId) : 'none';
  const dots = clear($('#credDots'));
  for (const [k, l] of [['apiKey', 'API key'], ['connKey', 'Conn key'], ['deviceId', 'Device ID']]) dots.append(h('span.cred', { class: p[k] ? 'on' : '', title: p[k] ? `${l} set` : `${l} missing` }, l));
  const dark = document.documentElement.dataset.theme === 'dark';
  clear($('#themeBtn')).append(icon(dark ? 'sun' : 'moon'));
  clear($('#logBtn')).append(icon('log'));
  $('#logBtn').setAttribute('aria-pressed', String(S.logOpen));
  if (PREVIEW && !$('.preview-tag')) $('.brand').append(h('span.preview-tag', 'Preview, synthetic data'));
}
function applyTheme() {
  const dark = S.theme === 'dark' || (S.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
function applyLog() {
  const sh = $('#shell');
  sh.classList.toggle('log-hidden', !S.logOpen);
  sh.classList.toggle('log-open', S.logOpen);
}

/* ================================================================ 1.1 Overview dashboard */

/* Everything here is built from calls verified against the live API:
   health/status (who is online, last heartbeat), health/stats (daily heartbeats, seconds),
   data/latest (max 50 nodes per call) and data/getData (seconds) for recent data volume. */
let dashLoading = null;
const dashCache = () => nodeCache().dash || null;
function setDashNote(t) { const n = $('#dashNote'); if (n) n.textContent = t; }

/* A quiet (auto) refresh rereads health, latest data and platform counts every
   time, but the heavy parts (14-day heartbeat history and the 24 h point count)
   only when they are older than 15 minutes. */
const DASH_HEAVY_MS = 15 * 60e3;
async function loadDash(opts = {}) {
  if (dashLoading) return dashLoading;
  const quiet = !!opts.quiet;
  const prev = dashCache();
  const light = quiet && prev && prev.heavyAt && Date.now() - prev.heavyAt < DASH_HEAVY_MS;
  const note = quiet ? () => {} : setDashNote;
  if (quiet) setDashNote('Refreshing…');
  dashLoading = (async () => {
    const c = nodeCache();
    runState().dashTriedAt = Date.now();
    if (!c.list.length) { note('Loading the node list…'); await syncNodes(); }
    if (!c.list.length) return;
    note('Checking device health…'); await checkHealth();
    const now = Date.now(), nowS = Math.floor(safeNow() / 1000);
    const d = { at: now, heavyAt: light ? prev.heavyAt : now, hb: [], vars: [], nodeLast: {}, points24: 0, pointsSeries: 0, pointsCapped: false, counts: {} };

    // daily heartbeats for the last 14 days, from nodes that have ever sent one
    const seen = light ? [] : c.list.filter((n) => c.health[n.nodeid] != null).map((n) => n.nodeid);
    const days = new Map();
    let k = 0;
    await pool(seen, 6, async (id) => {
      const e = await api('/v1/health/stats', { node: id, from: nowS - 14 * 86400 }, { section: 'dash', quiet: true });
      if (e.ok) for (const r of e.json.data || []) {
        const day = Math.floor(toMs(r.timestamp) / 864e5);
        const x = days.get(day) || { day, count: 0, nodes: 0 }; x.count += r.hbCount || 0; if (r.hbCount > 0) x.nodes++; days.set(day, x);
      }
      note(`Reading heartbeat history ${++k} of ${seen.length}…`);
    });
    d.hb = light ? prev.hb : [...days.values()].sort((a, b) => a.day - b.day).slice(-14);

    // latest point of every variable on every node (data/latest takes at most 50 nodes)
    let vars = []; try { vars = await getVariables(!light); } catch {}
    const ids = c.list.map((n) => n.nodeid);
    const jobs = []; for (const v of vars) for (let i = 0; i < ids.length; i += 50) jobs.push([v, ids.slice(i, i + 50)]);
    const perVar = new Map(vars.map((v) => [v.variable, { variable: v.variable, name: v.name, type: v.type, n24: 0, n7: 0, last: 0, nodes: [] }]));
    const fresh = [];
    k = 0;
    await pool(jobs, 8, async ([v, batch]) => {
      const e = await api('/v1/data/latest', { nodes: batch, variable: v.variable }, { section: 'dash', quiet: true });
      if (e.ok && e.json.data) {
        const data = e.json.data;
        const entries = Array.isArray(data) ? data.map((x) => [x.node, x]) : Object.entries(data);
        for (const [nid, pt] of entries) {
          const t = toMs(pt.timestamp); if (!t) continue;
          const pv = perVar.get(v.variable);
          if (t > pv.last) pv.last = t;
          if (now - t < 864e5) { pv.n24++; fresh.push([v.variable, nid]); }
          if (now - t < 7 * 864e5) pv.n7++;
          if (!d.nodeLast[nid] || t > d.nodeLast[nid]) d.nodeLast[nid] = t;
        }
      }
      if (++k % 10 === 0) note(`Scanning data activity ${k} of ${jobs.length}…`);
    });
    d.vars = [...perVar.values()].map((x) => ({ ...x, nodes: undefined }));

    // data points in the last 24 h, counted from each fresh series (capped for speed)
    const series = light ? [] : fresh.slice(0, 200);
    if (light) Object.assign(d, { points24: prev.points24, pointsCapped: prev.pointsCapped, pointsSeries: prev.pointsSeries });
    else { d.pointsCapped = fresh.length > 200; d.pointsSeries = fresh.length; }
    k = 0;
    await pool(series, 8, async ([variable, nid]) => {
      const e = await api('/v1/data/getData', { variable, nodes: [nid], from: nowS - 86400, to: nowS, limit: 5000, order: 'desc' }, { section: 'dash', quiet: true });
      if (e.ok) { const dd = e.json.data; const raw = Array.isArray(dd) ? dd : dd ? (dd[nid] || Object.values(dd)[0] || []) : []; d.points24 += raw.length; }
      if (++k % 10 === 0) note(`Counting data points ${k} of ${series.length}…`);
    });

    // platform counts
    note('Reading platform counts…');
    const [cmd, assets, deps] = await Promise.all([
      api('/v1/commands/list', { filter: { status: ['pending'] }, limit: 1, offset: 0 }, { section: 'dash', quiet: true }),
      api('/v1/assets/list', { limit: 1, offset: 0 }, { section: 'dash', quiet: true }),
      api('/v1/deployments/list', { limit: 100, offset: 0 }, { section: 'dash', quiet: true }),
    ]);
    d.counts = {
      variables: vars.length,
      pending: cmd.ok ? cmd.json.totalCount ?? cmd.json.totalcount ?? null : null,
      assets: assets.ok ? assets.json.totalcount ?? assets.json.totalCount ?? null : null,
      storage: assets.ok ? assets.json.totalstorage ?? null : null,
      deployments: deps.ok ? (deps.json.data || []).length : null,
      activeDeps: deps.ok ? (deps.json.data || []).filter((x) => /active|running|scheduled|pending|progress/i.test(x.status || '')).length : null,
    };
    c.dash = d; saveNodes();
  })();
  try { await dashLoading; } catch (e) { runState().dashErr = String(e && e.message || e); } finally { dashLoading = null; }
  if (S.page === 'dash') renderPage();
}

PAGES.dash = () => {
  const c = nodeCache(); const d = dashCache(); const p = prof();
  const wrap = h('div.dash');
  wrap.append(h('div.dash-head',
    h('div', h('div.page-head', h('span.n', secNo('dash')), h('h1', 'Overview')),
      h('p.page-desc', `Fleet health and data activity for ${p.name || 'this profile'} on ${p.region || 'ap-in-1'}.`)),
    h('div.dash-actions', h('span.muted#dashNote', d ? `Updated ${clock(new Date(d.at))}` : ''),
      autoRefresh('dash', AR_DASH, () => S.page === 'dash', () => loadDash({ quiet: true })),
      h('button.btn', { onclick: () => loadDash() }, icon('sync'), 'Refresh'))));
  if (!p.apiKey) { wrap.append(h('div.dash-empty', h('h3', 'Add your API key to see the overview'), h('p', 'It stays on this machine and is only sent to Anedya.'), h('button.btn.primary', { onclick: () => go('profiles') }, 'Open Profiles & keys'))); return wrap; }
  // Automatic loads wait 60 s after the last attempt, so an empty or failing project never loops.
  const mayLoad = () => !dashLoading && Date.now() - (runState().dashTriedAt || 0) > 60e3;
  if (!c.list.length && runState().dashTriedAt && !dashLoading) {
    wrap.append(runState().syncErr
      ? h('div.dash-empty', h('h3', 'Could not load the node list'), h('p', runState().syncErr), h('button.btn.primary', { onclick: () => loadDash() }, icon('sync'), 'Try again'))
      : h('div.dash-empty', h('h3', 'No nodes in this project yet'), h('p', 'Create a node in the Anedya console, then refresh. The overview fills in once the project has nodes.'), h('button.btn.primary', { onclick: () => loadDash() }, icon('sync'), 'Refresh')));
    return wrap;
  }
  if (!c.list.length && !d) { if (mayLoad()) setTimeout(() => loadDash(), 0); wrap.append(h('div.dash-empty', h('h3', 'Building your overview'), h('p', 'Loading nodes, health and data activity. The first load reads every node, so it takes a little while.'))); return wrap; }

  const n = statusCounts();
  const never = n.never + n.unknown;
  const bound = c.list.filter((x) => x.bindingstatus).length;

  /* fleet hero */
  const seg = (key, v, cls) => v ? h('button.fseg', { class: cls, style: { flexGrow: String(v) }, title: `${STATUS_LABEL[key]}: ${v}`, onclick: () => { S.nodeFilter = key; saveState(); go('nodes'); } }) : null;
  const legend = (key, v, cls, hint) => h('button.fleg', { onclick: () => { S.nodeFilter = key; saveState(); go('nodes'); } },
    h('span.sw', { class: cls }), h('span.fl-k', STATUS_LABEL[key]), h('span.fl-v', { 'data-count': String(v), 'data-count-id': `fl-${key}` }, String(v)), h('span.fl-p', n.all ? `${Math.round((v / n.all) * 100)}%` : ''), hint ? h('span.fl-h', hint) : null);
  wrap.append(h('section.hero',
    h('div.hero-main',
      h('div.hero-v', h('b', { 'data-count': String(n.all), 'data-count-id': 'hero' }, String(n.all)), h('span', n.all === 1 ? 'device' : 'devices')),
      h('div.hero-sub', `${bound} bound · ${n.all ? Math.round((n.online / n.all) * 100) : 0}% online now`)),
    h('div.hero-fleet',
      h('div.fbar', seg('online', n.online, 'on'), seg('offline', n.offline, 'off'), seg('never', never, 'never')),
      h('div.flegs', legend('online', n.online, 'on', 'contact in 5 min'), legend('offline', n.offline, 'off', 'has a last heartbeat'), legend('never', never, 'never', 'no heartbeat')))));

  if (!d) { if (mayLoad()) setTimeout(() => loadDash(), 0); wrap.append(h('p.empty-note', runState().dashErr && !dashLoading ? `Activity failed to load: ${runState().dashErr}` : 'Reading activity…')); return wrap; }
  if (!COUNTED.has('dash-in')) { COUNTED.add('dash-in'); wrap.classList.add('dash-in'); }
  if (Date.now() - d.at > 10 * 60e3 && mayLoad()) setTimeout(() => loadDash(), 0);

  /* KPI row */
  const vars24 = d.vars.filter((v) => v.n24 > 0).length;
  const active24 = Object.values(d.nodeLast).filter((t) => Date.now() - t < 864e5).length;
  const kpi = (k, v, hint, onclick) => { const num = Number(String(v).replace(/,/g, '')); return h(onclick ? 'button.kpi.link' : 'div.kpi', { onclick }, h('div.kpi-k', k), h('div.kpi-v', isFinite(num) && v !== '—' ? { 'data-count': String(num), 'data-count-id': `kpi-${k}` } : null, v), hint ? h('div.kpi-h', hint) : null); };
  const bytes = (b) => b == null ? '' : b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`;
  wrap.append(h('div.kpis',
    kpi('Data points', d.points24.toLocaleString(), d.pointsCapped ? `24 h, sampled from 200 series` : `24 h, ${d.pointsSeries} series`),
    kpi('Active nodes', String(active24), `of ${n.all}, in 24 h`),
    kpi('Live variables', `${vars24}`, `of ${d.counts.variables}, in 24 h`, () => go('variables')),
    kpi('Pending cmds', d.counts.pending == null ? '—' : String(d.counts.pending), 'waiting for devices', () => go('commands')),
    kpi('OTA assets', d.counts.assets == null ? '—' : String(d.counts.assets), [bytes(d.counts.storage), d.counts.activeDeps ? ` · ${d.counts.activeDeps} live` : ''].join(''), () => go('ota'))));

  /* charts */
  wrap.append(h('div.dgrid',
    h('section.dcard.span2', h('div.dcard-h', h('h3', 'Heartbeats per day'), h('span.muted', 'last 14 days, all nodes')), hbChart(d.hb)),
    h('section.dcard', h('div.dcard-h', h('h3', 'Last seen'), h('span.muted', 'time since the last heartbeat')), lastSeenBars())));

  /* activity lists */
  const topVars = d.vars.filter((v) => v.last).sort((a, b) => b.n24 - a.n24 || b.last - a.last).slice(0, 8);
  const maxN = Math.max(1, ...topVars.map((v) => v.n24));
  const recent = Object.entries(d.nodeLast).sort((a, b) => b[1] - a[1]).slice(0, 8);
  wrap.append(h('div.dgrid',
    h('section.dcard', h('div.dcard-h', h('h3', 'Busiest variables'), h('span.muted', 'nodes reporting in 24 h')),
      topVars.length ? h('div.vbars', topVars.map((v) => h('div.vbar',
        h('div.vb-name', h('b', v.name || v.variable), h('code', v.variable)),
        h('div.vb-track', h('div.vb-fill', { style: { width: `${(v.n24 / maxN) * 100}%` } })),
        h('div.vb-n', String(v.n24)),
        h('div.vb-t', ago(v.last))))) : h('p.empty-note', 'No variable has data yet.')),
    h('section.dcard', h('div.dcard-h', h('h3', 'Recently sending data'), h('span.muted', 'latest data point per node')),
      recent.length ? h('div.rlist', recent.map(([id, t]) => { const nd = nodeById(id) || {}; const st = nodeStatus(id);
        return h('button.ritem', { onclick: () => go('node', id) }, h('span.dot', { class: st === 'online' ? 'on' : st === 'offline' ? 'off' : '' }),
          h('span.r-main', h('b', nd.node_name || short(id)), h('span', nd.node_desc || '')), h('span.r-t', { class: Date.now() - t < 600e3 ? 'fresh' : '' }, ago(t))); })) : h('p.empty-note', 'No node has sent data yet.'))));
  return wrap;
};

function lastSeenBars() {
  const c = nodeCache(); const now = Date.now();
  const B = [['Under 5 min', 300e3], ['Under 1 hour', 36e5], ['Under 24 hours', 864e5], ['Under 7 days', 6048e5], ['Under 30 days', 2592e6], ['Older', Infinity]];
  const counts = B.map(() => 0); let never = 0;
  for (const n of c.list) { const t = lastSeen(n.nodeid); if (!t) { never++; continue; } const age = now - t; counts[B.findIndex(([, lim]) => age < lim)]++; }
  const rows = [...B.map(([l], i) => [l, counts[i], i === 0 ? 'on' : 'off']), ['No heartbeat', never, 'never']];
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return h('div.lsbars', rows.map(([l, v, cls]) => h('div.lsb', h('span.lsb-k', l), h('span.lsb-track', h('span.lsb-fill', { class: cls, style: { width: v ? `max(4px, ${(v / max) * 100}%)` : '0' } })), h('span.lsb-v', String(v)))));
}

function hbChart(hb, opts = {}) {
  const box = h('div.hb');
  if (!hb.length) { box.append(h('p.empty-note', opts.empty || 'No heartbeat history in the last 14 days.')); return box; }
  const W = opts.w || 440, H = opts.h || 190, m = { l: 40, r: 6, t: 12, b: 24 };
  const max = Math.max(1, ...hb.map((x) => x.count));
  const ticks = niceTicks(0, max, 4); const top = ticks[ticks.length - 1] || max;
  const bw = (W - m.l - m.r) / hb.length;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (t, a = {}, txt) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (txt != null) e.textContent = txt; return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'hbsvg', role: 'img', 'aria-label': opts.label || 'Heartbeats per day over the last 14 days' });
  const Y = (v) => m.t + (1 - v / top) * (H - m.t - m.b);
  for (const t of ticks) { svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: 'grid' }), el('text', { x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'ax' }, fmtTick(t))); }
  const tip = h('div.tip', { hidden: true });
  hb.forEach((x, i) => {
    const d = new Date(x.day * 864e5);
    const bx = m.l + i * bw + 2, w = Math.max(2, bw - 4), y = Y(x.count), hgt = H - m.b - y;
    const g = el('g', { class: 'hbg', tabindex: '0' });
    g.append(el('rect', { x: m.l + i * bw, y: m.t, width: bw, height: H - m.t - m.b, class: 'hit' }));
    if (x.count) g.append(el('path', { d: `M${bx},${H - m.b}V${y + 4}q0,-4 4,-4h${w - 8}q4,0 4,4V${H - m.b}Z`, class: 'bar', style: `--i:${i}` }));
    if ((hb.length - 1 - i) % Math.max(2, Math.ceil(hb.length / 8)) === 0) svg.append(el('text', { x: bx + w / 2, y: H - 8, 'text-anchor': 'middle', class: 'ax' }, `${d.toLocaleString('en', { month: 'short' })} ${d.getDate()}`));
    const show = () => { tip.hidden = false; clear(tip).append(h('div.tv', `${x.count.toLocaleString()} heartbeats`), h('div.tt', opts.single ? `${d.toDateString()}${x.count ? ` · about one every ${dur(864e5 / x.count)}` : ' · silent'}` : `${d.toDateString()} · ${x.nodes} node${x.nodes === 1 ? '' : 's'} active`)); tip.style.left = `${((bx + w / 2) / W) * 100}%`; tip.style.top = `${(Math.min(y, H - m.b - 20) / H) * 100}%`; };
    g.addEventListener('pointerenter', show); g.addEventListener('focus', show);
    g.addEventListener('pointerleave', () => tip.hidden = true); g.addEventListener('blur', () => tip.hidden = true);
    svg.append(g);
  });
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'base' }));
  box.append(svg, tip);
  return box;
}

/* ================================================================ 1.1 Nodes: directory + fast search */

let nodeQuery = '';
let nodeSel = 0;
const NODE_PICK = new Set(); let nodePickLast = null;
const SELECTING = new Set();   // pages currently in select mode
function selectToggle(key, onOff, clearSel) {
  const on = SELECTING.has(key);
  return h('button.btn', { class: on ? 'selecting' : '', 'aria-pressed': String(on), onclick: () => { if (on) { SELECTING.delete(key); clearSel(); } else SELECTING.add(key); onOff(); } }, on ? 'Done' : 'Select');
}
let syncing = null;

async function syncNodes() {
  if (syncing) return syncing;
  const c = nodeCache();
  syncing = (async () => {
    setSyncNote('Listing nodes…');
    const ids = [];
    let offset = 0;
    for (let guard = 0; guard < 200; guard++) {
      const e = await api('/v1/node/list', { limit: 1000, offset, order: 'asc' }, { section: 'nodes', quiet: guard > 0 });
      if (!e.ok) { runState().syncErr = errText(e); runState().syncTriedAt = Date.now(); setSyncNote('Node list failed: ' + runState().syncErr, true); return; }
      const got = e.json.nodes || [];
      ids.push(...got);
      const total = e.json.totalCount ?? ids.length;
      if (!got.length || ids.length >= total) break;
      offset = e.json.offset && e.json.offset > offset ? e.json.offset : offset + got.length;
    }
    const batches = []; for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100));
    let done = 0; const details = [];
    await pool(batches, 4, async (b) => {
      const e = await api('/v1/node/details', { nodes: b }, { section: 'nodes', quiet: true });
      if (e.ok && e.json.data) for (const [id, d] of Object.entries(e.json.data)) details.push({ nodeid: id, ...d });
      done += b.length; setSyncNote(`Fetching details ${done}/${ids.length}…`);
    });
    c.list = details.sort((a, b) => (a.node_name || '').localeCompare(b.node_name || ''));
    c.syncedAt = Date.now(); runState().syncErr = ''; runState().syncTriedAt = c.syncedAt;
    saveNodes();
    setSyncNote(`${c.list.length} nodes synced`);
    if (S.page === 'nodes') renderNodeResults();
    renderRail(); renderHead();
    checkHealth();
  })();
  try { await syncing; } finally { syncing = null; }
}
async function checkHealth(ids) {
  const c = nodeCache(); ids = ids || c.list.map((n) => n.nodeid);
  const batches = []; for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100));
  await pool(batches, 4, async (b) => {
    const e = await api('/v1/health/status', { nodes: b, lastContactThreshold: 300 }, { section: 'nodes', quiet: true });
    if (e.ok && e.json.data && typeof e.json.data === 'object') Object.assign(c.health, e.json.data);
  });
  c.healthAt = Date.now(); saveNodes();
  if (S.page === 'nodes') renderNodeResults();
}
function health(id) {
  const v = nodeCache().health[id]; if (v == null) return { known: false };
  if (typeof v === 'boolean') return { known: true, online: v };
  const online = v.online ?? v.isOnline ?? (v.status ? /online|active|true/i.test(String(v.status)) : undefined);
  const last = v.lastHeartbeat ?? v.lastContact ?? v.lastSeen ?? v.lastHeartBeat ?? v.timestamp;
  return { known: true, online, last };
}
/* online | offline | never (no heartbeat on record) | unknown (health not checked yet) */
function nodeStatus(id) {
  const c = nodeCache();
  if (c.health[id] == null) return c.healthAt ? 'never' : 'unknown';
  return health(id).online ? 'online' : 'offline';
}
function lastSeen(id) { const hs = health(id); return hs.last ? toMs(hs.last) : null; }
const STATUS_LABEL = { all: 'All', online: 'Online', offline: 'Offline', never: 'Never seen', unknown: 'Unknown' };
function statusCounts() {
  const n = { all: 0, online: 0, offline: 0, never: 0, unknown: 0 };
  for (const x of nodeCache().list) { n.all++; n[nodeStatus(x.nodeid)]++; }
  return n;
}
function setSyncNote(t, bad) { const n = $('#syncNote'); if (n) { n.textContent = t; n.classList.toggle('bad', !!bad); } }

function nodeHay(n) {
  return [n.node_name, n.node_desc, n.deviceId, n.nodeid, n.nodeIdentifier, ...(n.tags || []).map((t) => `${t.key}:${t.value} ${t.key} ${t.value}`)].filter(Boolean).join(' \u0001 ').toLowerCase();
}
function searchNodes(q) {
  const all = nodeCache().list;
  const toks = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!toks.length) return all;
  const scored = [];
  for (const n of all) {
    const hay = n._hay || (n._hay = nodeHay(n));
    let score = 0, okAll = true;
    for (const t of toks) {
      const i = hay.indexOf(t);
      if (i < 0) { okAll = false; break; }
      const name = (n.node_name || '').toLowerCase(); const desc = (n.node_desc || '').toLowerCase();
      score += name.startsWith(t) ? 6 : name.includes(t) ? 4 : desc.includes(t) ? 3 : 1;
    }
    if (okAll) scored.push([score, n]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}
function mark(text, q) {
  const s = esc(text || ''); const toks = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!toks.length) return s;
  const re = new RegExp('(' + toks.map((t) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return s.replace(re, '<mark>$1</mark>');
}

PAGES.nodes = () => {
  const c = nodeCache(); const p = prof();
  const input = h('input.search-input', { type: 'search', placeholder: 'Search name, description, device ID, tag, node ID…', value: nodeQuery, spellcheck: 'false', 'aria-label': 'Search nodes' });
  const wrap = h('div',
    ...pageHead('nodes', 'Nodes', 'Every node in the project, searchable by description, name, physical device ID, tags or UUID. Results come from a local cache, so search is instant; sync to refresh it.'),
    h('div.searchbar', icon('search'), input, h('span.kbd', 'Ctrl+K'),
      h('button.btn', { onclick: () => syncNodes() }, icon('sync'), c.syncedAt ? 'Sync' : 'Sync nodes'),
      h('button.btn', { onclick: () => checkHealth().then(() => toast('Health refreshed')) }, 'Health')),
    h('div#nodeTiles'),
    h('div#nodeCtrl.node-ctrl'),
    h('div.sync-line', h('span#syncNote', c.syncedAt ? `${c.list.length} nodes · synced ${ago(c.syncedAt)}` : p.apiKey ? 'Not synced yet' : 'Add an API key under Profiles to load nodes'),
      c.healthAt ? h('span', ` · health ${ago(c.healthAt)} (offline after 5 min without contact)`) : null),
    h('div#nodeResults'));
  input.addEventListener('input', () => { nodeQuery = input.value; nodeSel = 0; renderNodeResults(); });
  input.addEventListener('keydown', (e) => {
    const res = searchNodes(nodeQuery);
    if (e.key === 'ArrowDown') { nodeSel = Math.min(nodeSel + 1, res.length - 1); renderNodeResults(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { nodeSel = Math.max(nodeSel - 1, 0); renderNodeResults(); e.preventDefault(); }
    if (e.key === 'Enter' && res[nodeSel]) go('node', res[nodeSel].nodeid);
  });
  setTimeout(() => {
    renderNodeResults(); input.focus();
    if (!c.syncedAt && p.apiKey && !syncing) syncNodes();
    else if (c.list.length && p.apiKey && Date.now() - (c.healthAt || 0) > 60e3) checkHealth();
  }, 0);
  return wrap;
};
function nodeSummary() {
  const c = nodeCache(); if (!c.list.length) return null;
  const n = statusCounts();
  const bound = c.list.filter((x) => x.bindingstatus).length;
  const tile = (key, v, cls, hint) => h('button.tile', { class: (cls || '') + (S.nodeFilter === key ? ' on' : ''), 'aria-pressed': String(S.nodeFilter === key),
    title: key === 'all' ? 'Show all nodes' : `Show only ${STATUS_LABEL[key].toLowerCase()} nodes`,
    onclick: () => { S.nodeFilter = S.nodeFilter === key && key !== 'all' ? 'all' : key; nodeSel = 0; saveState(); renderNodeResults(); } },
    h('div.k', key === 'all' ? 'All nodes' : STATUS_LABEL[key]), h('div.v', String(v)), hint ? h('div.h', hint) : null);
  return h('div.tiles', tile('all', n.all, '', `${bound} bound to a device`), tile('online', n.online, 'good', 'contact in the last 5 min'),
    tile('offline', n.offline, n.offline ? 'warn' : '', 'has a last heartbeat'), tile('never', n.never + n.unknown, 'quiet', c.healthAt ? 'no heartbeat on record' : 'health not checked yet'));
}
function nodeControls() {
  const sorts = [['best', 'Best match'], ['lastseen', 'Last seen'], ['status', 'Status'], ['name', 'Name']];
  return [h('label.inline-label', 'Sort',
      h('select', { onchange: (e) => { S.nodeSort = e.target.value; saveState(); renderNodeResults(); } }, sorts.map(([v, l]) => h('option', { value: v, selected: S.nodeSort === v }, l)))),
    S.nodeFilter !== 'all' ? h('span.chip', `${STATUS_LABEL[S.nodeFilter]} only`, h('button', { 'aria-label': 'Clear status filter', onclick: () => { S.nodeFilter = 'all'; saveState(); renderNodeResults(); } }, '×')) : null,
    h('div.push'),
    selectToggle('nodes', () => renderNodeResults(), () => NODE_PICK.clear())];
}
const STATUS_RANK = { online: 0, offline: 1, never: 2, unknown: 3 };
function filteredNodes() {
  let res = searchNodes(nodeQuery);
  if (S.nodeFilter && S.nodeFilter !== 'all') res = res.filter((n) => { const st = nodeStatus(n.nodeid); return S.nodeFilter === 'never' ? st === 'never' || st === 'unknown' : st === S.nodeFilter; });
  const ls = (n) => lastSeen(n.nodeid) || 0;
  if (S.nodeSort === 'lastseen') res = [...res].sort((a, b) => ls(b) - ls(a));
  else if (S.nodeSort === 'status') res = [...res].sort((a, b) => STATUS_RANK[nodeStatus(a.nodeid)] - STATUS_RANK[nodeStatus(b.nodeid)] || ls(b) - ls(a));
  else if (S.nodeSort === 'name' || (S.nodeSort === 'best' && !nodeQuery.trim())) res = [...res].sort((a, b) => (a.node_name || '').localeCompare(b.node_name || '', undefined, { numeric: true }));
  return res;
}
function lastSeenCell(n) {
  const st = nodeStatus(n.nodeid), t = lastSeen(n.nodeid);
  if (st === 'online') return h('td.seen', h('span.seen-on', 'Online'), t ? h('span.seen-t', ago(t)) : null);
  if (st === 'offline') return h('td.seen', { title: t ? `Last heartbeat ${fmtTime(t)}` : '' }, h('span.seen-off', t ? ago(t) : 'Offline'), t ? h('span.seen-t', fmtTime(t).slice(0, 16)) : null);
  if (st === 'never') return h('td.seen', h('span.seen-never', 'Never'));
  return h('td.seen', h('span.seen-never', '…'));
}
function renderNodeResults() {
  const box = $('#nodeResults'); if (!box) return; clear(box);
  const tl = $('#nodeTiles'); if (tl) { clear(tl); const t = nodeSummary(); if (t) tl.append(t); }
  const ctl = $('#nodeCtrl'); if (ctl) { clear(ctl); add(ctl, nodeControls()); }
  const c = nodeCache(); const res = filteredNodes();
  if (!c.list.length) { box.append(h('p.empty-note', syncing ? 'Loading…' : 'No nodes cached yet.')); return; }
  if (!res.length) { box.append(h('p.empty-note', nodeQuery ? `No ${S.nodeFilter !== 'all' ? STATUS_LABEL[S.nodeFilter].toLowerCase() + ' ' : ''}node matches "${nodeQuery}". Search covers name, description, device ID, tags and node ID.` : `No ${STATUS_LABEL[S.nodeFilter].toLowerCase()} nodes.`)); return; }
  const picking = SELECTING.has('nodes');
  for (const id of [...NODE_PICK]) if (!nodeById(id)) NODE_PICK.delete(id);
  const picked = res.filter((n) => NODE_PICK.has(n.nodeid)).length;
  const redraw = () => renderNodeResults();
  if (SELECTING.has('nodes')) box.append(bulkBar(NODE_PICK.size, 'node', () => { NODE_PICK.clear(); redraw(); }, async (progress) => {
    const ids = [...NODE_PICK];
    const failed = await runBulk(ids, (id) => api('/v1/node/delete', { nodeid: id }, { section: 'nodes' }), progress);
    const bad = new Set(failed.map((f) => f[0]));
    const c2 = nodeCache(); c2.list = c2.list.filter((n) => !NODE_PICK.has(n.nodeid) || bad.has(n.nodeid));
    NODE_PICK.clear(); bad.forEach((id) => NODE_PICK.add(id)); saveNodes();
    bulkReport(ids.length, failed, 'node'); redraw(); renderRail();
  }));
  const t = h('table.ntab', { class: picking ? 'picking' : '' }, h('thead', h('tr',
    picking ? h('th.pick', headBox(res.length, picked, `Select all ${res.length} matching nodes`, (on) => { res.forEach((n) => on ? NODE_PICK.add(n.nodeid) : NODE_PICK.delete(n.nodeid)); nodePickLast = null; redraw(); })) : null,
    h('th.st', ''), h('th.nmh', 'Name'), h('th', 'Description'), h('th.seenh', 'Last seen'), h('th.devh', 'Device ID'), h('th.idh', 'Node'))));
  const tb = h('tbody');
  res.slice(0, 300).forEach((n, i) => {
    const hs = health(n.nodeid);
    const nst = nodeStatus(n.nodeid);
    const dot = h('span.dot', { class: nst === 'online' ? 'on' : nst === 'offline' ? 'off' : '', title: STATUS_LABEL[nst] + (hs.last ? `, last heartbeat ${ago(hs.last)}` : '') });
    const on = NODE_PICK.has(n.nodeid);
    tb.append(h('tr', { class: (i === nodeSel ? 'sel' : '') + (on ? ' picked' : ''), onclick: () => go('node', n.nodeid) },
      picking ? h('td.pick', { onclick: (e) => e.stopPropagation() }, selBox(on, `Select ${n.node_name || n.nodeid}`, (v, shift) => { rangeToggle(res, i, shift ? nodePickLast : null, v, NODE_PICK, (x) => x.nodeid); nodePickLast = i; redraw(); })) : null,
      h('td', dot), h('td.nm', { html: mark(n.node_name || '(unnamed)', nodeQuery) }),
      h('td.ds', h('div', { html: mark(n.node_desc || '', nodeQuery) }), (n.tags || []).length ? h('div.tg', (n.tags || []).slice(0, 4).map((t) => h('span.tag', { html: mark(`${t.key}: ${t.value}`, nodeQuery) }))) : null),
      lastSeenCell(n),
      h('td.mono', { html: mark(n.deviceId || '', nodeQuery) }),
      h('td.mono.id', { html: mark(short(n.nodeid), nodeQuery) })));
  });
  t.append(tb); box.append(t);
  if (res.length > 300) box.append(h('p.empty-note', `Showing 300 of ${res.length}. Narrow the search to see the rest.`));
  if (!NODE_PICK.size) { const sel = tb.children[nodeSel]; if (sel) sel.scrollIntoView({ block: 'nearest' }); }
}

/* ================================================================ node cockpit */

PAGES.node = (id) => {
  const n = nodeById(id) || { nodeid: id };
  const p = prof();
  const wrap = h('div.cockpit');
  const isBench = p.nodeId === id;
  wrap.append(h('button.btn.ghost.back', { onclick: () => go('nodes') }, icon('back'), 'All nodes'),
    h('div.page-head', h('span.n', secNo('nodes')), h('h1', n.node_name || short(id)), h('span#nodePill', statusPill(health(id)))),
    n.node_desc ? h('p.page-desc', n.node_desc) : null);
  if (p.apiKey) wrap.append(activityStrip(id));
  const hs = health(id);
  const dl = h('dl.spec');
  const row = (k, v, opts = {}) => { if (v == null || v === '') return; dl.append(h('dt', k), h('dd', { id: opts.id || null, class: opts.mono ? 'mono' : '', title: opts.mono && !opts.reveal ? String(v) : null }, h('span.sv', v), opts.copy ? h('button.use', { onclick: () => copy(String(opts.copy), `${k} copied`) }, 'copy') : null, opts.reveal ? revealBtn(opts.reveal) : null)); };
  row('Node ID', id, { mono: true, copy: id });
  row('Device ID', n.deviceId, { mono: true, copy: n.deviceId });
  row('Bound', n.bindingstatus === undefined ? null : n.bindingstatus ? 'Yes, a physical device is bound' : 'No device bound');
  row('Binding key', n.nodebindingkey ? '••••••••' : null, { mono: true, copy: n.nodebindingkey, reveal: n.nodebindingkey });
  row('Connection key', n.connectionKey ? '••••••••' : null, { mono: true, copy: n.connectionKey, reveal: n.connectionKey });
  row('Created', n.created ? `${fmtTime(n.created)} · ${ago(n.created)}` : null);
  row('Modified', n.modified ? `${fmtTime(n.modified)} · ${ago(n.modified)}` : null);
  if ((n.tags || []).length) dl.append(h('dt', 'Tags'), h('dd', n.tags.map((t) => h('span.tag', `${t.key}: ${t.value}`))));
  wrap.append(h('div.cockpit-top', dl, h('div.cockpit-actions',
    h('button.btn.primary', { disabled: isBench, onclick: () => benchFromNode(n) }, icon('chip'), isBench ? 'Bench device' : 'Use as bench device'),
    h('button.btn', { onclick: async () => { const e = await api('/v1/node/details', { nodes: [id] }); if (e.ok && e.json.data && e.json.data[id]) { Object.assign(n, e.json.data[id], { _hay: null }); if (!nodeById(id)) nodeCache().list.push(n); saveNodes(); go('node', id); } else toast(errText(e)); } }, icon('sync'), 'Refresh'))));

  wrap.append(h('div.panel-tools', h('button.btn.sm.ghost', { onclick: () => toggleAllPanels(wrap, true) }, 'Expand all'), h('button.btn.sm.ghost', { onclick: () => toggleAllPanels(wrap, false) }, 'Collapse all')));
  wrap.append(panel('Variables', 'Most recently updated first. Click one to chart it.', () => latestPanel(id), { key: 'vars', open: true }));
  wrap.append(panel('Node ValueStore', `Keys in this node's namespace.`, () => vsBrowser({ scope: 'node', id, fixed: true }), { key: 'vs' }));
  wrap.append(panel('Commands', 'Recent commands for this node, and send a new one.', () => commandsPanel(id), { key: 'cmd' }));
  wrap.append(panel('Device logs', 'Logs the device submitted through /v1/logs/submitLogs.', () => logsPanel(id), { key: 'logs' }));
  wrap.append(panel('Child nodes', null, () => childPanel(id), { key: 'child' }));
  wrap.append(panel('Edit node', null, () => editPanel(n), { key: 'edit' }));
  return wrap;
};
/* ---------------------------------------------------------------- heartbeat (node view) */
function hbText(id) {
  const hs = health(id); const c = nodeCache();
  if (hs.last) return `${fmtTime(hs.last)} · ${ago(hs.last)}`;
  return c.healthAt || (c.hbChecked || {})[id] ? 'None on record' : 'Checking…';
}
async function refreshNodeHealth(id) {
  const c = nodeCache();
  const e = await api('/v1/health/status', { nodes: [id], lastContactThreshold: 300 }, { section: 'nodes', quiet: true });
  if (!e.ok) return e;
  const v = e.json.data && e.json.data[id];
  if (v != null) c.health[id] = v; else delete c.health[id];
  (c.hbChecked ||= {})[id] = Date.now(); saveNodes();
  const pill = $('#nodePill'); if (pill && S.page === 'node' && S.pageArg === id) clear(pill).append(statusPill(health(id)));
  const row = $('#nodeHbRow'); if (row) { const sv = row.querySelector('.sv'); if (sv) sv.textContent = hbText(id); }
  return e;
}
/* Heartbeat calendar: 26 weeks of daily heartbeat counts, one cell per day.
   Shading is relative to this node's own usual day (the median of its active
   days), so a day that only got half its heartbeats stands out instead of
   looking the same as a full one. Today is judged against the part of the day
   that has passed. */
const ACT_WEEKS = 26;
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
function activityStrip(id) {
  const st = (opUI['act-' + id] ||= { counts: null, err: null });
  const box = h('section.act', { 'aria-label': 'Heartbeat activity' });
  const draw = () => {
    clear(box);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = new Date(today); start.setDate(start.getDate() - (ACT_WEEKS - 1) * 7 - ((today.getDay() + 6) % 7));
    const days = []; for (const d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) days.push(new Date(d));
    const counts = st.counts || new Map();
    const vals = days.map((d) => counts.get(dayKey(d)) || 0);
    const full = vals.slice(0, -1).filter((v) => v > 0).sort((a, b) => a - b);
    const usual = full.length ? full[Math.floor(full.length / 2)] : 0;
    const elapsed = Math.max(0.02, (Date.now() - today.getTime()) / 864e5);
    const expect = (i) => (i === days.length - 1 ? usual * elapsed : usual);
    const level = (v, i) => { if (!v) return 0; if (!usual) return 4; const r = v / expect(i); return r < 0.25 ? 1 : r < 0.75 ? 2 : r < 0.95 ? 3 : 4; };
    const total = vals.reduce((a, v) => a + v, 0);
    const active = vals.filter(Boolean).length;
    const first = vals.findIndex(Boolean);
    let gap = 0, run = 0; if (first >= 0) for (let i = first; i < vals.length - 1; i++) { run = vals[i] ? 0 : run + 1; gap = Math.max(gap, run); }

    // calendar
    const cal = h('div.act-cal', { style: { '--weeks': String(Math.ceil(days.length / 7)) } });
    const months = h('div.act-months');
    let lastCol = -9;
    days.forEach((d, i) => {
      const col = Math.floor(i / 7);
      if (d.getDate() <= 7 && (i % 7 === 0 || i === 0) && col - lastCol >= 3) { months.append(h('span', { style: { gridColumn: `${col + 1} / span 3` } }, d.toLocaleString('en', { month: 'short' }))); lastCol = col; }
    });
    const grid = h('div.act-grid', { role: 'img', 'aria-label': st.counts ? `${total.toLocaleString()} heartbeats over the last ${ACT_WEEKS} weeks, on ${active} of ${days.length} days` : 'Loading heartbeat activity' });
    days.forEach((d, i) => grid.append(h('i', { class: `l${st.counts ? level(vals[i], i) : 0}${i === days.length - 1 ? ' today' : ''}`, 'data-i': i })));
    const tip = h('div.tip', { hidden: true });
    grid.addEventListener('pointerover', (e) => {
      const i = e.target.dataset && e.target.dataset.i; if (i == null || !st.counts) return;
      const d = days[i], v = vals[i];
      const share = v && usual ? Math.round((v / expect(+i)) * 100) : null;
      clear(tip).append(h('div.tv', v ? `${v.toLocaleString()} heartbeat${v === 1 ? '' : 's'}` : 'No heartbeats'),
        h('div.tt', `${d.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${v ? ` · one every ${dur(((+i === days.length - 1 ? elapsed : 1) * 864e5) / v)}` : ''}${share != null && usual ? ` · ${share}% of usual${+i === days.length - 1 ? ' so far' : ''}` : ''}`));
      const r = e.target.getBoundingClientRect(), b = box.getBoundingClientRect();
      tip.style.left = `${r.left - b.left + r.width / 2}px`; tip.style.top = `${r.top - b.top - 6}px`; tip.hidden = false;
    });
    grid.addEventListener('pointerleave', () => { tip.hidden = true; });
    const legend = h('div.act-legend', h('span', 'Silent'), [0, 1, 2, 3, 4].map((l) => h('i', { class: `l${l}`, title: ['No heartbeats', 'Under 25% of a usual day', '25 to 75%', '75 to 95%', 'A full day'][l] })), h('span', 'Full day'));
    cal.append(months, h('div.act-body', h('div.act-wd', h('span', 'Mon'), h('span', ''), h('span', 'Wed'), h('span', ''), h('span', 'Fri'), h('span', ''), h('span', '')), grid), legend);

    // facts
    const hs = health(id);
    const status = !hs.known ? ((nodeCache().hbChecked || {})[id] ? 'never' : 'unknown') : hs.online ? 'online' : 'offline';
    const fact = (k, v, sub, cls) => h('div.act-fact', { class: cls || '' }, h('div.k', k), h('div.v', v), sub ? h('div.s', sub) : null);
    const facts = h('div.act-facts',
      fact('Last heartbeat', hs.last ? ago(hs.last) : status === 'never' ? 'Never' : '…', hs.last ? (() => { const d = new Date(toMs(hs.last)); return `${d.toLocaleDateString('en', { day: 'numeric', month: 'short' })}, ${clock(d)}`; })() : null, `st-${status}`),
      fact(`Past ${ACT_WEEKS} weeks`, st.counts ? total.toLocaleString() : '…', st.counts ? `on ${active} of ${days.length} days` : null),
      fact('Usual day', usual ? usual.toLocaleString() : st.counts ? '0' : '…', usual ? `one every ${dur(864e5 / usual)}` : null),
      fact('Longest silence', st.counts ? (first < 0 ? '—' : gap ? `${gap} day${gap === 1 ? '' : 's'}` : 'None') : '…', first >= 0 ? `since ${days[first].toLocaleDateString('en', { day: 'numeric', month: 'short' })}` : null, gap >= 2 ? 'warn' : ''));
    box.append(h('div.act-in', cal, facts), tip);
    if (st.err) box.append(h('p.act-err', `Heartbeat history unavailable: ${st.err}`));
  };
  const load = async () => {
    const from = Math.floor(safeNow() / 1000) - (ACT_WEEKS * 7 + 7) * 86400;
    const [, e] = await Promise.all([refreshNodeHealth(id), api('/v1/health/stats', { node: id, from }, { section: 'nodes', quiet: true })]);
    if (e.ok) {
      const m = new Map();
      for (const r of e.json.data || []) { const t = toMs(r.timestamp); if (!t) continue; const k = dayKey(new Date(t)); m.set(k, (m.get(k) || 0) + (r.hbCount || 0)); }
      st.counts = m; st.err = null; st.at = Date.now();
    } else st.err = errText(e);
    if (box.isConnected) draw();
  };
  draw();
  if (!st.at || Date.now() - st.at > 60e3) setTimeout(load, 0);
  return box;
}
function statusPill(hs) {
  if (!hs.known) return h('span.pill', nodeCache().healthAt ? 'Never seen' : 'Health unknown');
  return h('span.pill', { class: hs.online ? 'good' : 'warn' }, h('span.pd'), hs.online ? 'Online' : 'Offline', hs.last ? h('span.pl', ` · ${ago(hs.last)}`) : null);
}
function revealBtn(secret) {
  return h('button.use', { onclick: (e) => { const dd = e.target.parentElement; dd.firstChild.textContent = secret; e.target.remove(); } }, 'reveal');
}
/* Collapsible section. With a body function the content is built (and its API calls made)
   only the first time it opens. Open/closed state is remembered per section. */
function panel(title, desc, body, opts = {}) {
  if (typeof body !== 'function') return h('section.panel', h('div.op-head', h('h3', title), desc ? h('span.route', desc) : null), body);
  const mem = (S.panelOpen ||= {});
  let open = opts.key && mem[opts.key] != null ? mem[opts.key] : !!opts.open;
  let built = false;
  const content = h('div.panel-body');
  const sec = h('section.panel.fold');
  const btn = h('button.fold-head', { 'aria-expanded': String(open), onclick: () => set(!open) },
    h('span.fold-chev', icon('chevron')), h('h3', title), desc ? h('span.route', desc) : null);
  const set = (v) => {
    open = v; sec.classList.toggle('open', v); btn.setAttribute('aria-expanded', String(v));
    if (v && !built) { built = true; add(content, [body()]); }
    if (opts.key) { mem[opts.key] = v; saveState(); }
  };
  sec._fold = set;
  sec.append(btn, content);
  set(open);
  return sec;
}
function toggleAllPanels(root, v) { for (const s of root.querySelectorAll('section.fold')) s._fold && s._fold(v); }
async function benchFromNode(n) {
  const p = prof();
  let key = n.connectionKey;
  if (!key) { const e = await api('/v1/node/getConnectionKey', { nodeid: n.nodeid }); if (e.ok) key = e.json.connectionKey; }
  p.nodeId = n.nodeid; if (key) p.connKey = key; if (n.deviceId) p.deviceId = n.deviceId;
  saveState(); renderHead(); go('node', n.nodeid);
  toast(`Device bench now acts as ${n.node_name || short(n.nodeid)}`);
}

async function getVariables(force) {
  const pid = prof().id;
  if (VARS[pid] && !force) return VARS[pid];
  const all = [];
  for (let offset = 0, guard = 0; guard < 100; guard++) {
    const e = await api('/v1/variables/list', { limit: 100, offset }, { section: 'variables', quiet: true });
    if (!e.ok) throw new Error(errText(e));
    const page = e.json.nodeparams || [];
    all.push(...page);
    if (page.length < 100) break;
    offset += page.length;
  }
  return (VARS[pid] = all);
}
const VAR_WINDOWS = [['1 hour', 3600], ['24 hours', 86400], ['7 days', 604800], ['All', 0]];
/* Auto refresh: a small interval picker that re-runs a panel's quiet reload.
   It stops itself when the panel leaves the page and skips ticks while the
   window is hidden or the previous reload is still running. The interval is
   remembered per kind (logs, data), not per node. */
const AR_RUN = {};   // per kind: { timer, gen, busy }, so re-rendering a page never stacks timers
function autoRefresh(kind, choices, root, tick) {
  const mem = (S.autoRefresh ||= {});
  const run = (AR_RUN[kind] ||= { timer: null, gen: 0, busy: false });
  const alive = () => (typeof root === 'function' ? root() : root.isConnected);
  const shown = () => typeof root === 'function' || root.getClientRects().length > 0;
  const sel = h('select', { 'aria-label': 'Auto refresh interval', onchange: (e) => { mem[kind] = Number(e.target.value); saveState(); arm(); } },
    choices.map(([l, sec]) => h('option', { value: sec, selected: (mem[kind] || 0) === sec }, l)));
  const el = h('label.ar', { class: (mem[kind] ? 'on' : '') + (run.busy ? ' busy' : '') }, h('span.ar-dot'), h('span', 'Auto'), sel);
  const arm = () => {
    clearTimeout(run.timer); run.timer = null;
    const gen = ++run.gen;
    el.classList.toggle('on', !!mem[kind]);
    if (!mem[kind]) return;
    const step = async () => {
      if (gen !== run.gen || !alive()) return;
      if (!run.busy && !document.hidden && shown()) {
        run.busy = true; el.classList.add('busy');
        try { await tick(); } finally { run.busy = false; el.classList.remove('busy'); }
      }
      if (gen === run.gen && alive() && mem[kind]) run.timer = setTimeout(step, mem[kind] * 1000);
    };
    run.timer = setTimeout(step, mem[kind] * 1000);
  };
  setTimeout(arm, 0);
  return el;
}
const AR_LOGS = [['Off', 0], ['5 s', 5], ['10 s', 10], ['30 s', 30], ['1 min', 60]];
const AR_DATA = [['Off', 0], ['10 s', 10], ['30 s', 30], ['1 min', 60], ['5 min', 300]];
const AR_DASH = [['Off', 0], ['30 s', 30], ['1 min', 60], ['5 min', 300], ['15 min', 900]];
function latestPanel(id) {
  const box = h('div.varpanel');
  const st = (opUI['vars-' + id] ||= { win: 86400, q: '', rows: null, open: null, allCards: false, allRows: false, showQuiet: false });
  const chartBox = h('div');
  const tableBox = h('div');
  const q = h('input.filter', { type: 'search', placeholder: 'Find a variable on this node', value: st.q, oninput: (e) => { st.q = e.target.value.toLowerCase(); draw(); } });
  const winSeg = h('div.seg');
  const drawSeg = () => { clear(winSeg); for (const [l, s] of VAR_WINDOWS) winSeg.append(h('button', { 'aria-pressed': String(st.win === s), onclick: () => { st.win = s; drawSeg(); draw(); } }, l)); };
  const upd = h('span.upd');
  const load = async (quiet) => {
    if (quiet !== true) clear(tableBox).append(h('p.empty-note', 'Reading the latest point of every variable…'));
    let vars;
    try { vars = await getVariables(quiet !== true); } catch (err) { if (quiet !== true) clear(tableBox).append(h('div.errata', h('b', 'Failed'), h('span', String(err.message)))); else upd.textContent = `Refresh failed: ${err.message}`; return; }
    const before = new Map((st.rows || []).map((r) => [r.v.variable, r.ts]));
    const rows = await pool(vars, 6, async (v) => {
      const e = await api('/v1/data/latest', { nodes: [id], variable: v.variable }, { section: 'nodes', quiet: true });
      let point = null;
      if (e.ok) { const d = e.json.data; point = Array.isArray(d) ? d.find((x) => x.node === id) || null : d && d[id] || null; }
      return { v, point, ts: point ? toMs(point.timestamp) : null, err: e.ok ? null : errText(e) };
    });
    if (!box.isConnected && quiet === true) return;
    rows.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    // Variables whose latest point moved since the last read flash once.
    st.bumped = new Set(quiet === true ? rows.filter((r) => r.ts && before.has(r.v.variable) && r.ts !== before.get(r.v.variable)).map((r) => r.v.variable) : []);
    st.rows = rows;
    st.loadedAt = Date.now();
    upd.textContent = `Updated ${clock()}${st.bumped.size ? ` · ${st.bumped.size} new` : ''}`;
    if (st.chartEl && st.bumped.has(st.chartVar) && st.chartEl._refresh) st.chartEl._refresh();
    draw();
  };
  // The open chart keeps its DOM (zoom, hover, live timer) across redraws.
  const chartFor = (r) => {
    if (!st.chartEl || st.chartVar !== r.v.variable) { st.chartEl = seriesChart(id, r.v, r.ts); st.chartVar = r.v.variable; }
    return st.chartEl;
  };
  function draw() {
    clear(tableBox);
    if (!st.rows) return;
    const cutoff = st.win ? Date.now() - st.win * 1000 : 0;
    const match = (r) => !st.q || `${r.v.variable} ${r.v.name} ${r.v.desc || ''}`.toLowerCase().includes(st.q);
    const active = st.rows.filter((r) => r.ts && r.ts >= cutoff && match(r));
    const quiet = st.rows.filter((r) => !(r.ts && r.ts >= cutoff) && match(r));
    const label = VAR_WINDOWS.find(([, s]) => s === st.win)[0].toLowerCase();
    tableBox.append(h('p.var-sum', h('b', `${active.length}`), st.win ? ` variable${active.length === 1 ? '' : 's'} received data in the last ${label}` : ` variable${active.length === 1 ? '' : 's'} have data`, quiet.length ? h('span.muted', ` · ${quiet.length} quiet`) : null));
    const CARDS = 4, ROWS = 8;
    tableBox.append(signalGrid(id, st.allCards ? active : active.slice(0, CARDS), st, draw));
    if (active.length > CARDS) tableBox.append(h('button.more', { onclick: () => { st.allCards = !st.allCards; draw(); } }, st.allCards ? 'Show fewer cards' : `Show all ${active.length} cards`));
    const row = (r) => {
      const on = st.open === r.v.variable;
      const val = r.point ? (typeof r.point.value === 'object' ? JSON.stringify(r.point.value) : String(r.point.value)) : r.err ? r.err : 'no data';
      return h('tr', { class: (r.ts ? 'click' : 'dim') + (on ? ' sel' : '') + (st.bumped && st.bumped.has(r.v.variable) ? ' bump' : ''), tabindex: r.ts ? '0' : null,
        onclick: () => { if (!r.ts) return; st.open = on ? null : r.v.variable; draw(); },
        onkeydown: (e) => { if (e.key === 'Enter' && r.ts) { st.open = on ? null : r.v.variable; draw(); } } },
        h('td.f', r.v.variable, r.v.name && r.v.name !== r.v.variable ? h('span.vname', r.v.name) : null), h('td.t', r.v.type),
        h('td.v', { class: r.err ? 'nomatch' : '' }, val),
        h('td.t.age', r.ts ? h('span', { class: Date.now() - r.ts < 600e3 ? 'fresh' : '' }, ago(r.ts)) : ''),
        h('td.t', r.ts ? fmtTime(r.ts) : ''));
    };
    const t = h('table.ftab.vartab', h('thead', h('tr', h('th', 'Variable'), h('th', 'Type'), h('th', 'Last value'), h('th', 'Age'), h('th', 'Timestamp'))));
    const tb = h('tbody');
    const openIdx = active.findIndex((r) => r.v.variable === st.open);
    const limit = st.allRows || st.q ? active.length : Math.max(ROWS, st.keepOpenRow ? openIdx + 1 : 0);
    active.slice(0, limit).forEach((r) => { tb.append(row(r)); if (st.open === r.v.variable) tb.append(h('tr.chart-row', h('td', { colspan: 5 }, chartFor(r)))); });
    if (active.length > ROWS && !st.q) tb.append(h('tr.more-row', h('td', { colspan: 5 }, h('button.more', { onclick: () => { if (limit > ROWS) { st.allRows = false; st.keepOpenRow = false; if (openIdx >= ROWS) st.open = null; } else st.allRows = true; draw(); } }, limit > ROWS ? 'Show fewer' : `Show ${active.length - limit} more active variable${active.length - limit === 1 ? '' : 's'}`))));
    if (!active.length) tb.append(h('tr', h('td.empty-cell', { colspan: 5 }, st.q ? 'No active variable matches.' : `Nothing submitted in the last ${label}.`)));
    if (quiet.length) {
      const showQ = st.showQuiet || !!st.q;
      tb.append(h('tr.grp.quiet-head', h('td', { colspan: 5 }, h('button.fold-inline', { 'aria-expanded': String(showQ), onclick: () => { st.showQuiet = !showQ; if (showQ && quiet.some((r) => r.v.variable === st.open)) st.open = null; draw(); } },
        h('span.fold-chev', icon('chevron')), h('b', `Quiet · ${quiet.length}`), h('span.muted', st.win ? ` no data in the last ${label}` : ' never submitted')))));
      if (showQ) quiet.forEach((r) => { tb.append(row(r)); if (st.open === r.v.variable && r.ts) tb.append(h('tr.chart-row', h('td', { colspan: 5 }, chartFor(r)))); });
    }
    t.append(tb); tableBox.append(t);
  }
  drawSeg();
  box.append(h('div.vs-bar', q, winSeg, h('button.btn', { onclick: () => load() }, icon('sync'), 'Refresh'), autoRefresh('data', AR_DATA, box, () => load(true)), upd), tableBox, chartBox);
  st.chartEl = null;
  setTimeout(load, 0);
  return box;
}

/* Signal cards: one per recently active variable, with the last day of data before its latest point. */
function signalGrid(nodeId, rows, st, redraw) {
  const grid = h('div.signals');
  st.spark ||= {};
  for (const r of rows.slice(0, 12)) {
    const on = st.open === r.v.variable;
    const val = r.point ? (typeof r.point.value === 'object' ? (r.point.value && r.point.value.lat != null ? `${(+r.point.value.lat).toFixed(4)}, ${(+r.point.value.long).toFixed(4)}` : JSON.stringify(r.point.value)) : String(r.point.value)) : '';
    const fresh = Date.now() - r.ts < 600e3;
    const spark = h('div.spark');
    const card = h('button.signal', { class: (on ? 'on' : '') + (st.bumped && st.bumped.has(r.v.variable) ? ' bump' : ''), 'aria-pressed': String(on), title: `Chart ${r.v.variable}`,
      onclick: () => { st.open = on ? null : r.v.variable; st.keepOpenRow = !on; redraw(); if (!on) setTimeout(() => { const c = document.querySelector('.chart-row'); c && c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30); } },
      h('div.sig-top', h('span.sig-name', r.v.name || r.v.variable), h('span.sig-age', { class: fresh ? 'fresh' : '' }, fresh ? h('span.live-dot') : null, ago(r.ts))),
      h('div.sig-val', val.length > 14 ? val.slice(0, 14) + '…' : val),
      h('div.sig-id', r.v.variable),
      spark);
    grid.append(card);
    const draw = (pts) => {
      clear(spark);
      const nums = (pts || []).filter((p) => typeof p.v === 'number');
      if (nums.length < 2) { spark.append(h('span.sig-none', r.v.type === 'geo' ? 'location' : nums.length ? 'single point' : '')); return; }
      spark.append(sparkSvg(nums));
      const lo = Math.min(...nums.map((p) => p.v)), hi = Math.max(...nums.map((p) => p.v));
      spark.append(h('div.sig-range', h('span', `min ${fmtNum(lo)}`), h('span', `max ${fmtNum(hi)}`)));
    };
    const key = `${r.v.variable}@${r.ts}`;
    st.sparkBy ||= {};
    const prev = st.sparkBy[r.v.variable];
    const keep = (pts) => { st.spark[key] = pts; st.sparkBy[r.v.variable] = { ts: r.ts, pts }; };
    if (st.spark[key]) draw(st.spark[key]);
    else if (r.v.type !== 'geo' && prev && prev.ts < r.ts && r.ts - prev.ts < 864e5) {
      // Auto refresh: fetch only the gap since the last card and slide the window.
      draw(prev.pts);
      api('/v1/data/getData', { variable: r.v.variable, nodes: [nodeId], from: Math.floor(prev.ts / 1000), to: Math.floor(r.ts / 1000) + 1, limit: 600, order: 'desc' }, { section: 'nodes', quiet: true }).then((e) => {
        if (!e.ok) return;
        const d = e.json.data; const raw = Array.isArray(d) ? d : d ? (d[nodeId] || Object.values(d)[0] || []) : [];
        const seen = new Set(prev.pts.map((p) => p.t));
        const add = raw.map((p) => ({ t: toMs(p.timestamp), v: p.value })).filter((p) => p.t != null && !seen.has(p.t));
        const pts = prev.pts.concat(add).filter((p) => p.t >= r.ts - 864e5).sort((a, b) => a.t - b.t);
        keep(pts); draw(pts);
      });
    }
    else if (r.v.type !== 'geo') {
      spark.append(h('span.sig-none', '…'));
      const to = Math.floor(r.ts / 1000) + 1;
      api('/v1/data/getData', { variable: r.v.variable, nodes: [nodeId], from: to - 86400, to, limit: 600, order: 'desc' }, { section: 'nodes', quiet: true }).then((e) => {
        const d = e.ok ? e.json.data : null;
        const raw = Array.isArray(d) ? d : d ? (d[nodeId] || Object.values(d)[0] || []) : [];
        keep(raw.map((p) => ({ t: toMs(p.timestamp), v: p.value })).filter((p) => p.t != null).sort((a, b) => a.t - b.t));
        draw(st.spark[key]);
      });
    } else draw([]);
  }
  if (rows.length > 12) grid.append(h('div.sig-more', `${rows.length - 12} more in the table below`));
  return rows.length ? grid : h('span');
}
const fmtNum = (x) => (Math.abs(x) >= 1000 || Number.isInteger(x) ? String(+x.toFixed(2)) : String(+x.toPrecision(4)));
function sparkSvg(pts) {
  const W = 200, H = 44, NS = 'http://www.w3.org/2000/svg';
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
  let lo = Infinity, hi = -Infinity; for (const p of pts) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }
  if (lo === hi) { lo -= 1; hi += 1; }
  const X = (t) => ((t - t0) / Math.max(1, t1 - t0)) * (W - 4) + 2, Y = (v) => H - 4 - ((v - lo) / (hi - lo)) * (H - 8);
  let d = ''; pts.forEach((p, i) => { d += `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`; });
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'sparkline'); svg.setAttribute('aria-hidden', 'true');
  const area = document.createElementNS(NS, 'path'); area.setAttribute('d', `${d}L${X(t1).toFixed(1)},${H}L${X(t0).toFixed(1)},${H}Z`); area.setAttribute('class', 'sa');
  const line = document.createElementNS(NS, 'path'); line.setAttribute('d', d); line.setAttribute('class', 'sl');
  const last = pts[pts.length - 1]; const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', X(last.t)); c.setAttribute('cy', Y(last.v)); c.setAttribute('r', 2.6); c.setAttribute('class', 'se');
  svg.append(area, line, c); return svg;
}

/* ---------------------------------------------------------------- time-series chart */

const CHART_RANGES = [['15m', 900], ['1h', 3600], ['6h', 21600], ['24h', 86400], ['7d', 604800], ['30d', 2592000]];
function seriesChart(nodeId, v, lastTs) {
  const key = `chart-${nodeId}-${v.variable}`;
  const st = (opUI[key] ||= { range: 86400, pts: null, view: null, live: false, mode: 'chart', limitHit: false });
  const root = h('div.chart');
  const ctrl = h('div.chart-ctrl');
  const stats = h('div.chart-stats');
  const plot = h('div.plot');
  const note = h('div.chart-note');
  let timer = null;

  const fetchData = async (quiet) => {
    if (!quiet) { clear(plot).append(h('p.empty-note', 'Loading points…')); }
    const to = Math.min(st.anchor || Infinity, safeNow()), from = to - st.range * 1000;
    const e = await api('/v1/data/getData', { variable: v.variable, nodes: [nodeId], from: Math.floor(from / 1000), to: Math.floor(to / 1000), limit: 5000, order: 'desc' }, { section: 'nodes', quiet: true });
    if (!e.ok) { clear(plot).append(h('div.errata', h('b', 'getData failed'), h('span', errText(e)))); return; }
    const d = e.json.data;
    let raw = Array.isArray(d) ? d : d ? (d[nodeId] || Object.values(d)[0] || []) : [];
    st.limitHit = raw.length >= 5000;
    st.pts = raw.map((p) => ({ t: toMs(p.timestamp), v: p.value })).filter((p) => p.t != null).sort((a, b) => a.t - b.t);
    st.from = from; st.to = to;
    if (!quiet) st.view = null;
    render();
  };
  const setLive = (on) => {
    st.live = on; clearInterval(timer); timer = null;
    if (on) timer = setInterval(() => { if (!root.isConnected) { clearInterval(timer); return; } fetchData(true); }, 10000);
    drawCtrl();
  };
  function drawCtrl() {
    clear(ctrl);
    const seg = h('div.seg');
    for (const [l, s] of CHART_RANGES) seg.append(h('button', { 'aria-pressed': String(st.range === s), onclick: () => { st.range = s; fetchData(); drawCtrl(); } }, l));
    const mode = h('div.seg', h('button', { 'aria-pressed': String(st.mode === 'chart'), onclick: () => { st.mode = 'chart'; drawCtrl(); render(); } }, 'Chart'), h('button', { 'aria-pressed': String(st.mode === 'table'), onclick: () => { st.mode = 'table'; drawCtrl(); render(); } }, 'Table'));
    add(ctrl, [h('span.chart-title', v.name || v.variable), seg,
      h('label.check.live', h('input', { type: 'checkbox', checked: st.live, onchange: (e) => setLive(e.target.checked) }), 'Live'),
      st.view ? h('button.btn.sm', { onclick: () => { st.view = null; drawCtrl(); render(); } }, 'Reset zoom') : null,
      st.anchor ? h('button.btn.sm', { title: 'Showing a past window', onclick: () => { st.anchor = null; drawCtrl(); fetchData(); } }, `Ending ${fmtTime(st.anchor).slice(0, 16)} · back to now`) : null,
      h('div.push'), mode,
      h('button.btn.sm', { title: 'Copy points as CSV', 'aria-label': 'Copy points as CSV', onclick: () => copy('timestamp_ms,iso,value\n' + (st.pts || []).map((p) => `${p.t},${new Date(p.t).toISOString()},${typeof p.v === 'object' ? JSON.stringify(p.v).replace(/,/g, ';') : p.v}`).join('\n'), `${(st.pts || []).length} points copied as CSV`) }, icon('copy'))]);
  }

  function render() {
    clear(plot); clear(stats); clear(note);
    const pts = st.pts || [];
    const numeric = pts.filter((p) => typeof p.v === 'number' && isFinite(p.v));
    if (!pts.length) {
      const lt = lastTs && lastTs < st.from ? lastTs : null;
      plot.append(h('div.chart-empty', h('p', lt ? `No points in this range. The last point arrived ${ago(lt)}, on ${fmtTime(lt)}.` : 'No points in this range. Try a longer range.'),
        lt ? h('button.btn', { onclick: () => { st.anchor = lt + 1000; drawCtrl(); fetchData(); } }, 'Show the data around the last point') : null));
      return;
    }
    // stats
    const vs = numeric.map((p) => p.v);
    const iv = []; for (let i = 1; i < pts.length; i++) iv.push(pts[i].t - pts[i - 1].t);
    const med = iv.length ? [...iv].sort((a, b) => a - b)[Math.floor(iv.length / 2)] : 0;
    const gapAt = med ? Math.max(med * 3, 5000) : Infinity;
    const gaps = iv.filter((x) => x > gapAt).length;
    const fmtV = (x) => (Math.abs(x) >= 1000 || Number.isInteger(x) ? String(+x.toFixed(2)) : String(+x.toPrecision(5)));
    const items = [['Last', numeric.length ? fmtV(vs[vs.length - 1]) : '—'], ['Min', vs.length ? fmtV(Math.min(...vs)) : '—'], ['Max', vs.length ? fmtV(Math.max(...vs)) : '—'],
      ['Mean', vs.length ? fmtV(vs.reduce((a, b) => a + b, 0) / vs.length) : '—'], ['Points', String(pts.length)], ['Interval', med ? dur(med) : '—'], ['Gaps', String(gaps)]];
    for (const [k, val] of items) stats.append(h('div', h('div.k', k), h('div.v', { class: k === 'Gaps' && gaps ? 'warnv' : '' }, val)));
    if (st.limitHit) note.append(h('span', 'Showing the most recent 5000 points in this range. Pick a shorter range for full detail. '));
    if (gaps) note.append(h('span', `A gap is any silence longer than ${dur(gapAt)} (3x the usual sample period); the line breaks there.`));

    if (st.mode === 'table' || !numeric.length) {
      if (!numeric.length) note.append(h('span', ' Values are not numeric, so they are listed instead of plotted.'));
      plot.append(h('div.pt-table', h('table.ftab', h('thead', h('tr', h('th', 'Timestamp'), h('th', 'Value'))),
        h('tbody', pts.slice().reverse().slice(0, 500).map((p) => h('tr', h('td.t', fmtTime(p.t)), h('td.v', typeof p.v === 'object' ? JSON.stringify(p.v) : String(p.v))))))));
      return;
    }
    drawSvg(numeric, gapAt);
  }

  function drawSvg(pts, gapAt) {
    const W = Math.max(320, plot.clientWidth || root.clientWidth || 760), H = 260;
    const m = { l: 56, r: 16, t: 12, b: 30 };
    const x0 = st.view ? st.view[0] : st.from, x1 = st.view ? st.view[1] : st.to;
    const vis = pts.filter((p) => p.t >= x0 && p.t <= x1);
    const src = vis.length ? vis : pts;
    let lo = Math.min(...src.map((p) => p.v)), hi = Math.max(...src.map((p) => p.v));
    if (lo === hi) { lo -= Math.abs(lo) * 0.05 || 1; hi += Math.abs(hi) * 0.05 || 1; }
    const yt = niceTicks(lo, hi, 5); lo = Math.min(lo, yt[0]); hi = Math.max(hi, yt[yt.length - 1]);
    const X = (t) => m.l + ((t - x0) / (x1 - x0)) * (W - m.l - m.r);
    const Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const NS = 'http://www.w3.org/2000/svg';
    const el = (tag, at = {}, txt) => { const e = document.createElementNS(NS, tag); for (const [k, val] of Object.entries(at)) e.setAttribute(k, val); if (txt != null) e.textContent = txt; return e; };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'ts', role: 'img', 'aria-label': `${v.variable} over time, ${pts.length} points` });
    // grid + y axis
    for (const t of yt) {
      svg.append(el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: 'grid' }));
      svg.append(el('text', { x: m.l - 8, y: Y(t) + 4, class: 'ax', 'text-anchor': 'end' }, fmtTick(t)));
    }
    // x ticks
    for (const t of timeTicks(x0, x1, Math.max(3, Math.floor((W - m.l - m.r) / 110)))) {
      svg.append(el('line', { x1: X(t), x2: X(t), y1: H - m.b, y2: H - m.b + 4, class: 'tick' }));
      svg.append(el('text', { x: X(t), y: H - 10, class: 'ax', 'text-anchor': 'middle' }, timeLabel(t, x1 - x0)));
    }
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'base' }));
    // clip so zoomed lines stay inside the plot
    const cid = 'c' + uid();
    const cp = el('clipPath', { id: cid }); cp.append(el('rect', { x: m.l, y: m.t - 4, width: W - m.l - m.r, height: H - m.t - m.b + 8 })); svg.append(cp);
    const g = el('g', { 'clip-path': `url(#${cid})` }); svg.append(g);
    // gap bands + line segments
    let d = '', area = '', segStart = null;
    const closeArea = (lastX) => { if (segStart != null) area += `L${lastX},${Y(lo)}L${segStart},${Y(lo)}Z`; };
    pts.forEach((p, i) => {
      const x = X(p.t).toFixed(1), y = Y(p.v).toFixed(1);
      const brk = i === 0 || p.t - pts[i - 1].t > gapAt;
      if (brk && i > 0) { closeArea(X(pts[i - 1].t).toFixed(1)); g.append(el('rect', { x: X(pts[i - 1].t), y: m.t, width: Math.max(1, X(p.t) - X(pts[i - 1].t)), height: H - m.t - m.b, class: 'gapband' })); }
      d += `${brk ? 'M' : 'L'}${x},${y}`;
      if (brk) { segStart = x; area += `M${x},${Y(lo)}L${x},${y}`; } else area += `L${x},${y}`;
    });
    closeArea(X(pts[pts.length - 1].t).toFixed(1));
    g.append(el('path', { d: area, class: 'area' }));
    g.append(el('path', { d, class: 'line' }));
    const visCount = vis.length;
    if (visCount && visCount <= 60) for (const p of vis) g.append(el('circle', { cx: X(p.t), cy: Y(p.v), r: 3.5, class: 'pt' }));
    // last point marker + direct label
    const last = pts[pts.length - 1];
    if (last.t >= x0 && last.t <= x1) { g.append(el('circle', { cx: X(last.t), cy: Y(last.v), r: 4.5, class: 'pt last' })); }
    // hover layer
    const hair = el('line', { y1: m.t, y2: H - m.b, class: 'hair', visibility: 'hidden' });
    const dot = el('circle', { r: 5, class: 'pt hov', visibility: 'hidden' });
    const brush = el('rect', { y: m.t, height: H - m.t - m.b, class: 'brush', visibility: 'hidden' });
    svg.append(hair, dot, brush);
    const tip = h('div.tip', { hidden: true });
    const hit = el('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: 'transparent', class: 'hit', tabindex: '0' });
    svg.append(hit);
    const tAt = (cx) => x0 + ((cx - m.l) / (W - m.l - m.r)) * (x1 - x0);
    const nearest = (t) => { let a = 0, b = pts.length - 1; while (b - a > 1) { const c = (a + b) >> 1; pts[c].t < t ? (a = c) : (b = c); } return Math.abs(pts[a].t - t) < Math.abs(pts[b].t - t) ? pts[a] : pts[b]; };
    const svgX = (ev) => { const r = svg.getBoundingClientRect(); return ((ev.clientX - r.left) / r.width) * W; };
    let down = null, kIdx = pts.length - 1;
    const show = (p) => {
      const x = X(p.t), y = Y(p.v);
      hair.setAttribute('x1', x); hair.setAttribute('x2', x); hair.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('visibility', 'visible');
      tip.hidden = false; clear(tip).append(h('div.tv', fmtV2(p.v)), h('div.tt', `${fmtTime(p.t)} · ${ago(p.t)}`));
      const px = (x / W) * plot.clientWidth;
      tip.style.left = `${Math.min(Math.max(px, 70), plot.clientWidth - 70)}px`; tip.style.top = `${(y / H) * 260 - 8}px`;
    };
    const hide = () => { hair.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    hit.addEventListener('pointermove', (ev) => {
      const cx = Math.min(Math.max(svgX(ev), m.l), W - m.r);
      if (down != null) { brush.setAttribute('x', Math.min(down, cx)); brush.setAttribute('width', Math.abs(cx - down)); brush.setAttribute('visibility', 'visible'); }
      show(nearest(tAt(cx)));
    });
    hit.addEventListener('pointerleave', () => { if (down == null) hide(); });
    hit.addEventListener('pointerdown', (ev) => { down = Math.min(Math.max(svgX(ev), m.l), W - m.r); hit.setPointerCapture(ev.pointerId); });
    hit.addEventListener('pointerup', (ev) => {
      const cx = Math.min(Math.max(svgX(ev), m.l), W - m.r);
      const a = down; down = null; brush.setAttribute('visibility', 'hidden');
      if (a != null && Math.abs(cx - a) > 8) { st.view = [tAt(Math.min(a, cx)), tAt(Math.max(a, cx))]; drawCtrl(); render(); }
    });
    hit.addEventListener('dblclick', () => { if (st.view) { st.view = null; drawCtrl(); render(); } });
    hit.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft') kIdx = Math.max(0, kIdx - 1); else if (ev.key === 'ArrowRight') kIdx = Math.min(pts.length - 1, kIdx + 1); else return;
      ev.preventDefault(); show(pts[kIdx]);
    });
    hit.addEventListener('blur', hide);
    plot.append(svg, tip, h('div.chart-hint', 'Drag to zoom, double-click to reset, arrow keys step through points.'));
  }
  const fmtV2 = (x) => String(+Number(x).toPrecision(6));

  drawCtrl();
  root.append(ctrl, stats, plot, note);
  new ResizeObserver(debounce(() => { if (root.isConnected && st.pts) render(); }, 120)).observe(root);
  if (st.pts) setTimeout(render, 0); else fetchData();
  if (st.live) setLive(true);
  root._refresh = () => { if (!st.anchor && !st.live) fetchData(true); };
  return root;
}
function dur(ms) {
  const s = ms / 1000;
  return s < 1 ? `${Math.round(ms)} ms` : s < 120 ? `${+s.toFixed(1)} s` : s < 7200 ? `${+(s / 60).toFixed(1)} min` : s < 172800 ? `${+(s / 3600).toFixed(1)} h` : `${+(s / 86400).toFixed(1)} d`;
}
function niceTicks(lo, hi, n) {
  const span = hi - lo; const raw = span / Math.max(1, n - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw))); const f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  const out = []; for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.5; v += step) out.push(+v.toPrecision(12));
  return out;
}
function fmtTick(v) { const a = Math.abs(v); return a >= 1e6 ? `${+(v / 1e6).toFixed(2)}M` : a >= 1e4 ? `${+(v / 1e3).toFixed(1)}k` : String(+v.toPrecision(6)); }
function timeTicks(a, b, n) {
  const steps = [1e3, 5e3, 15e3, 30e3, 6e4, 3e5, 6e5, 9e5, 18e5, 36e5, 72e5, 108e5, 216e5, 432e5, 864e5, 1728e5, 6048e5];
  const want = (b - a) / n; const step = steps.find((s) => s >= want) || steps[steps.length - 1];
  const tz = new Date().getTimezoneOffset() * 6e4;
  const out = []; for (let t = Math.ceil((a - tz) / step) * step + tz; t <= b; t += step) out.push(t);
  return out;
}
function timeLabel(t, span) {
  const d = new Date(t); const p = (n) => String(n).padStart(2, '0');
  if (span <= 3 * 864e5) return `${p(d.getHours())}:${p(d.getMinutes())}${span < 6e5 ? ':' + p(d.getSeconds()) : ''}`;
  return `${d.toLocaleString('en', { month: 'short' })} ${d.getDate()}${span < 10 * 864e5 ? ' ' + p(d.getHours()) + ':00' : ''}`;
}

/* Notes on global ValueStore namespaces and keys. They live in the profile, on this computer only. */
const noteId = (ns, key) => JSON.stringify(key == null ? [ns] : [ns, key]);
const gNotes = () => prof().vsNotes || {};
const gNote = (ns, key) => gNotes()[noteId(ns, key)] || '';
function setGNote(id, text) {
  const notes = (prof().vsNotes ||= {}); const t = text.trim();
  if (t) notes[id] = t; else delete notes[id];
  saveState();
}

/* ValueStore browser: {scope: 'global'|'node', id?, fixed?} */
function vsBrowser(opts) {
  const box = h('div.vs');
  const st = { rows: [], filter: '', open: null, value: {}, pick: new Set(), last: null };
  const tableBox = h('div');
  const rkey = (r) => `${r.namespace.id}/${r.key}`;
  const selKey = `vs-${opts.scope}-${opts.id || 'all'}`;
  const filterIn = h('input.filter', { type: 'search', placeholder: opts.scope === 'global' ? 'Filter by namespace, key or note' : 'Filter by node name, description or key', oninput: (e) => { st.filter = e.target.value.toLowerCase(); draw(); } });
  // Node keys are scanned one namespace at a time: one node (cockpit) or every cached node.
  const nsIds = () => opts.fixed ? [opts.id] : nodeCache().list.map((n) => n.nodeid);
  const scanOne = async (id, loud) => {
    const out = [];
    for (let offset = 0, guard = 0; guard < 50; guard++) {
      const e = await api('/v1/valuestore/scan', { filter: { namespace: { scope: opts.scope, id } }, orderby: 'key', order: 'asc', limit: 100, offset }, { section: opts.fixed ? 'nodes' : `vs-${opts.scope}`, quiet: !loud || guard > 0 });
      if (!e.ok) return { error: errText(e), rows: out };
      const d = e.json.data || []; out.push(...d);
      if (d.length < 100) break; offset += d.length;
    }
    return { rows: out };
  };
  // An unfiltered scan sorted by namespace returns every global key first, then the node
  // keys, so we keep the global rows and stop at the first page that reaches node keys.
  const scanGlobal = async () => {
    const out = [];
    for (let offset = 0; ;) {
      const e = await api('/v1/valuestore/scan', { orderby: 'namespace', order: 'asc', offset }, { section: 'vs-global', quiet: offset > 0 });
      if (!e.ok) return { error: errText(e), rows: out };
      const d = e.json.data || [];
      const g = d.filter((x) => x.namespace && x.namespace.scope === 'global');
      out.push(...g); offset += d.length;
      if (!d.length || g.length < d.length || offset >= (e.json.totalCount ?? 0)) return { rows: out };
    }
  };
  const isGlobal = opts.scope === 'global';
  const squash = (t) => t.toLowerCase().replace(/\s+/g, ' ');
  const notesOf = (r) => isGlobal ? squash(`${gNote(r.namespace.id)} ${gNote(r.namespace.id, r.key)}`) : '';
  const noteBtn = (ns, key) => {
    const id = noteId(ns, key); const has = !!gNotes()[id];
    return h('button.btn.sm.ghost', { 'aria-label': `${has ? 'Edit' : 'Add'} note for ${key == null ? `namespace ${ns}` : key}`, onclick: (e) => {
      e.stopPropagation(); st.note = st.note && st.note.id === id ? null : { id, text: gNotes()[id] || '', focus: true }; draw();
    } }, has ? 'Edit note' : 'Add note');
  };
  const noteText = (t) => t ? h('div.vs-note', t) : null;
  const noteRow = (id, span) => {
    if (!st.note || st.note.id !== id) return null;
    const n = st.note;
    const save = () => { setGNote(id, n.text); st.note = null; draw(); toast(n.text.trim() ? 'Note saved' : 'Note removed'); };
    const ta = h('textarea.raw-json.note-in', { value: n.text, placeholder: 'What this is for, who changes it, safe values…', 'aria-label': 'Note', oninput: (e) => { n.text = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.stopPropagation(); st.note = null; draw(); } } });
    if (n.focus) { n.focus = false; setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0); }
    return h('tr.val', h('td', { colspan: span }, h('div.val-edit', ta, h('div.actions',
      h('button.btn.primary.sm', { onclick: save }, 'Save note'), h('button.btn.sm', { onclick: () => { st.note = null; draw(); } }, 'Cancel'),
      h('span.muted.note-hint', 'Saved on this computer only. Clear the text to remove the note.')))));
  };
  // Notes whose namespace or key is gone stay visible, so nothing written is lost silently.
  const drawStrayNotes = () => {
    if (!isGlobal || !st.loaded || (st.errors && st.errors.length)) return;
    const live = new Set(st.rows.flatMap((r) => [noteId(r.namespace.id), noteId(r.namespace.id, r.key)]));
    const stray = Object.entries(gNotes()).filter(([id, t]) => !live.has(id) && (!st.filter || squash(`${JSON.parse(id).join(' ')} ${t}`).includes(squash(st.filter))));
    if (!stray.length) return;
    tableBox.append(h('div.stray', h('h4', 'Notes for keys that no longer exist'), stray.map(([id, t]) => h('div.stray-row',
      h('div', h('code', JSON.parse(id).join(' / ')), noteText(t)),
      h('button.btn.sm.danger', { onclick: (e) => { const b = e.currentTarget; if (b.dataset.c !== '1') { b.dataset.c = '1'; b.textContent = 'Confirm remove'; return; } setGNote(id, ''); draw(); } }, 'Remove note')))));
  };
  const sortRows = () => st.rows.sort((a, b) => nsLabel(a.namespace).localeCompare(nsLabel(b.namespace)) || a.key.localeCompare(b.key));
  const load = async () => {
    if (opts.scope === 'global') {
      clear(tableBox).append(h('p.empty-note', 'Scanning…'));
      const r = await scanGlobal();
      st.rows = r.rows; st.value = {}; st.errors = r.error ? [['', r.error]] : [];
      st.loaded = true; sortRows(); draw(); return;
    }
    if (opts.scope === 'node' && !opts.fixed && !nodeCache().list.length && prof().apiKey) { clear(tableBox).append(h('p.empty-note', 'Loading the node list first…')); await syncNodes(); }
    const ids = nsIds();
    st.rows = []; st.errors = []; st.scanned = 0; st.total = ids.length;
    if (!ids.length) { draw(); return; }
    clear(tableBox).append(h('p.empty-note', 'Scanning…'));
    let done = 0;
    await pool(ids, opts.scope === 'node' && !opts.fixed ? 8 : 4, async (id, i) => {
      const r = await scanOne(id, i === 0);
      st.rows.push(...r.rows.map((x) => ({ ...x, namespace: x.namespace || { scope: opts.scope, id } })));
      if (r.error) st.errors.push([id, r.error]);
      done++; st.scanned = done;
      if (!opts.fixed && done % 10 === 0) { const n = tableBox.querySelector('.empty-note'); if (n) n.textContent = `Scanning ${done} of ${ids.length} namespaces…`; }
    });
    sortRows(); draw();
  };
  const getVal = async (r) => {
    const k = `${r.namespace.id}/${r.key}`;
    st.open = st.open === k ? null : k; draw();
    if (st.open && !st.value[k]) {
      const e = await api('/v1/valuestore/getValue', { namespace: r.namespace, key: r.key }, { section: `vs-${opts.scope}`, quiet: true });
      st.value[k] = e.ok ? e.json : { error: errText(e) }; draw();
    }
  };
  const del = async (r) => {
    const k = `${r.namespace.id}/${r.key}`;
    if (st.confirm !== k) { st.confirm = k; draw(); return; }
    const e = await api('/v1/valuestore/delete', { namespace: r.namespace, key: r.key }, { section: `vs-${opts.scope}` });
    st.confirm = null;
    if (e.ok) { st.rows = st.rows.filter((x) => x !== r); toast(`Deleted ${r.key}`); } else toast(errText(e));
    draw();
  };
  function draw() { drawKeys(); drawStrayNotes(); }
  function drawKeys() {
    clear(tableBox);
    const rows = st.rows.filter((r) => !st.filter || `${r.namespace.id} ${nsLabel(r.namespace)} ${nsDesc(r.namespace)} ${r.key}`.toLowerCase().includes(st.filter) || notesOf(r).includes(squash(st.filter)));
    if (st.errors && st.errors.length) tableBox.append(h('div.errata', h('b', opts.scope === 'global' ? 'Scan failed' : 'Some scans failed'), h('span', opts.scope === 'global' ? st.errors[0][1] : `${st.errors.length} namespace${st.errors.length > 1 ? 's' : ''}: ${st.errors[0][1]}`)));
    if (opts.scope === 'node' && !opts.fixed && !nodeCache().list.length) { tableBox.append(h('p.empty-note', 'Sync nodes on the Nodes page first. Node keys are scanned node by node.')); return; }
    if (opts.scope === 'node' && !opts.fixed && st.total) { const withKeys = new Set(st.rows.map((r) => r.namespace.id)).size; tableBox.append(h('p.var-sum', h('b', String(withKeys)), ` of ${st.total} nodes have keys · ${st.rows.length} keys in total`)); }
    if (opts.scope === 'global' && st.rows.length) { const n = new Set(st.rows.map((r) => r.namespace.id)).size; tableBox.append(h('p.var-sum', h('b', String(st.rows.length)), ` key${st.rows.length === 1 ? '' : 's'} in ${n} namespace${n === 1 ? '' : 's'}`)); }
    if (!st.rows.length) { if (opts.scope === 'global' && st.errors && st.errors.length) return; tableBox.append(h('p.empty-note', opts.scope === 'global' ? 'No global keys in this project yet. Create one below.' : opts.fixed ? 'No keys in this node namespace yet.' : 'No node has ValueStore keys yet.')); return; }
    if (!rows.length) { tableBox.append(h('p.empty-note', `No ${isGlobal ? 'current ' : ''}keys match "${st.filter}".`)); return; }
    const groups = new Map(); for (const r of rows) { const g = r.namespace.id || '(no id)'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
    const live = new Set(st.rows.map(rkey)); for (const k of [...st.pick]) if (!live.has(k)) st.pick.delete(k);
    const picking = SELECTING.has(selKey);
    if (picking) tableBox.append(bulkBar(st.pick.size, 'key', () => { st.pick.clear(); draw(); }, async (progress) => {
      const sel = st.rows.filter((r) => st.pick.has(rkey(r)));
      const failed = await runBulk(sel, (r) => api('/v1/valuestore/delete', { namespace: r.namespace, key: r.key }, { section: opts.fixed ? 'nodes' : `vs-${opts.scope}` }), progress);
      const bad = new Set(failed.map((f) => rkey(f[0])));
      st.rows = st.rows.filter((r) => !st.pick.has(rkey(r)) || bad.has(rkey(r)));
      st.pick = bad; bulkReport(sel.length, failed, 'key'); draw();
    }));
    const selShown = rows.filter((r) => st.pick.has(rkey(r))).length;
    const t = h('table.ftab.vs-tab', h('thead', h('tr', picking ? h('th.pick', headBox(rows.length, selShown, 'Select all shown keys', (on) => { rows.forEach((r) => on ? st.pick.add(rkey(r)) : st.pick.delete(rkey(r))); draw(); })) : null,
      h('th', opts.fixed ? 'Key' : opts.scope === 'global' ? 'Namespace / key' : 'Node / key'), h('th', 'Type'), h('th', 'Size'), h('th', ''))));
    const tb = h('tbody');
    for (const [g, rs] of groups) {
      const gSel = rs.filter((r) => st.pick.has(rkey(r))).length;
      if (!opts.fixed) tb.append(h('tr.grp', picking ? h('td.pick', headBox(rs.length, gSel, `Select every key in ${nsLabel(rs[0].namespace)}`, (on) => { rs.forEach((r) => on ? st.pick.add(rkey(r)) : st.pick.delete(rkey(r))); draw(); })) : null,
        h('td', { colspan: 4 },
          h('div.grp-line', h('b', nsLabel(rs[0].namespace)), opts.scope === 'node' ? h('span.mono.muted', short(g)) : null, h('span.muted', `${rs.length} key${rs.length > 1 ? 's' : ''}`),
            opts.scope === 'node' ? h('button.btn.sm.ghost.grp-open', { onclick: () => go('node', g) }, 'Open node') : null,
            isGlobal ? h('span.grp-open', noteBtn(g)) : null),
          nsDesc(rs[0].namespace) ? h('div.grp-desc', nsDesc(rs[0].namespace)) : null, isGlobal ? noteText(gNote(g)) : null)));
      if (isGlobal) { const nr = noteRow(noteId(g), picking ? 5 : 4); if (nr) tb.append(nr); }
      for (const r of rs) {
        const k = `${r.namespace.id}/${r.key}`;
        const idx = rows.indexOf(r);
        tb.append(h('tr.click', { class: (st.pick.has(k) ? 'picked' : '') + (st.confirm === k || st.open === k ? ' armed' : ''), onclick: () => getVal(r) },
          picking ? h('td.pick', { onclick: (e) => e.stopPropagation() }, selBox(st.pick.has(k), `Select ${r.key}`, (on, shift) => { rangeToggle(rows, idx, shift ? st.last : null, on, st.pick, rkey); st.last = idx; draw(); })) : null,
          h('td.f', r.key, isGlobal ? noteText(gNote(g, r.key)) : null), h('td.t', r.type), h('td.t', r.size != null ? `${r.size} B` : ''),
          h('td.x', isGlobal ? noteBtn(g, r.key) : null, h('button.btn.sm.danger', { onclick: (e) => { e.stopPropagation(); del(r); } }, st.confirm === k ? 'Confirm delete' : 'Delete'))));
        if (isGlobal) { const nr = noteRow(noteId(g, r.key), picking ? 5 : 4); if (nr) tb.append(nr); }
        if (st.open === k) {
          const v = st.value[k];
          tb.append(h('tr.val', h('td', { colspan: picking ? 5 : 4 }, !v ? 'Loading…' : v.error ? h('span.nomatch', v.error) : valueEditor(r, v, opts))));
        }
      }
    }
    t.append(tb); tableBox.append(t);
  }
  const head = h('div.vs-bar', filterIn, h('button.btn', { onclick: load }, icon('sync'), 'Rescan'), selectToggle(selKey, () => { draw(); swapSel(); }, () => st.pick.clear()));
  const swapSel = () => { const b = selectToggle(selKey, () => { draw(); swapSel(); }, () => st.pick.clear()); head.lastChild.replaceWith(b); };
  box.append(head, tableBox, newKeyForm(opts, () => load()));
  setTimeout(load, 0);
  return box;
}
function nsLabel(ns) {
  if (ns.scope === 'node') { const n = nodeById(ns.id); return n ? n.node_name || short(ns.id) : short(ns.id) || '(node)'; }
  return ns.id || '(no namespace ID)';
}
const nsDesc = (ns) => ns.scope === 'node' ? (nodeById(ns.id) || {}).node_desc || '' : '';
function valueEditor(r, v, opts) {
  const shown = r.type === 'binary' ? safeB64(v.value) : typeof v.value === 'object' ? JSON.stringify(v.value) : String(v.value ?? '');
  const ta = h('textarea.raw-json', { spellcheck: 'false', value: shown, style: { minHeight: '70px', marginTop: '0' } });
  const ty = h('select', ['string', 'float', 'boolean', 'binary'].map((t) => h('option', { selected: t === (v.type || r.type) }, t)));
  return h('div.val-edit',
    h('div.val-meta', h('span', `modified ${v.modified ? fmtTime(v.modified) + ' · ' + ago(v.modified) : 'unknown'}`), r.type === 'binary' ? h('span', ' · binary shown decoded from base64') : null),
    ta,
    h('div.actions', h('label.inline-label', 'Type ', ty),
      h('button.btn.primary.sm', { onclick: async () => {
        const e = await vsSet(r.namespace, r.key, ty.value, ta.value, `vs-${opts.scope}`);
        toast(e.ok ? `Saved ${r.key}` : errText(e));
      } }, 'Save value'),
      h('button.btn.sm', { onclick: () => copy(shown, 'Value copied') }, icon('copy'), 'Copy')));
}
// Node keys are written the way the device writes them: device API, node's own connection key.
const CONN_KEYS = {};
async function nodeConnKey(nodeId) {
  const p = prof();
  if (p.nodeId === nodeId && p.connKey) return p.connKey;
  const n = nodeById(nodeId);
  if (n && n.connectionKey) return n.connectionKey;
  if (CONN_KEYS[nodeId]) return CONN_KEYS[nodeId];
  const e = await api('/v1/node/getConnectionKey', { nodeid: nodeId }, { section: 'nodes', quiet: true });
  if (e.ok && e.json && e.json.connectionKey) return (CONN_KEYS[nodeId] = e.json.connectionKey);
  return '';
}
const deviceVsValue = (v, type) => type === 'float' ? Number(v) : type === 'boolean' ? /^(true|1|yes|on)$/i.test(String(v).trim()) : encodeVsValue(v, type);
async function vsSet(ns, key, type, raw, section) {
  if (ns.scope !== 'node') return api('/v1/valuestore/setValue', { namespace: ns, key, type, value: encodeVsValue(raw, type) }, { section });
  const secret = await nodeConnKey(ns.id);
  if (!secret) return { ok: false, res: { error: 'No connection key for this node. Check the API key can read node connection keys.' }, json: null };
  return dev('/v1/valuestore/setValue', { key, value: deviceVsValue(raw, type), type }, { section, secret });
}
function safeB64(s) { try { return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))); } catch { return String(s); } }
function encodeVsValue(v, type) {
  if (type === 'float') return v;
  if (type === 'boolean') return String(/^(true|1|yes|on)$/i.test(String(v).trim()));
  if (type === 'binary') return btoa(String.fromCharCode(...new TextEncoder().encode(v)));
  return v;
}
function newKeyForm(opts, done) {
  const id = `vsnew-${opts.scope}${opts.fixed ? '-' + opts.id : ''}`;
  const fields = [
    opts.fixed ? null : opts.scope === 'global' ? { k: 'nsid', label: 'namespace.id', req: true, ph: 'e.g. fleet-config', hint: 'An existing namespace, or a new name. Case matters.' } : { k: 'nsid', label: 'namespace.id (node)', req: true, ph: 'node UUID or pick from list', def: opts.scope === 'node' ? prof().nodeId || '' : '', hint: opts.scope === 'node' ? 'Paste a node ID, or type a node name and pick it' : null, list: opts.scope === 'node' },
    { k: 'key', req: true, ph: 'e.g. report_interval' },
    { k: 'type', t: 'sel', opts: ['string', 'float', 'boolean', 'binary'], def: 'string' },
    { k: 'value', t: 'area', req: true, ph: 'Binary is base64-encoded for you' },
  ].filter(Boolean);
  const form = h('div.newkey', h('h4', 'Set a key'), fieldMap(id, fields));
  if (opts.scope === 'node' && !opts.fixed) {
    const dlId = 'nodes-dl'; form.append(h('datalist', { id: dlId }, nodeCache().list.slice(0, 2000).map((n) => h('option', { value: n.nodeid }, `${n.node_name} ${n.node_desc || ''}`))));
    setTimeout(() => { const inp = form.querySelector('.cell input'); if (inp) inp.setAttribute('list', dlId); }, 0);
  }
  form.append(h('div.actions', h('button.btn.primary', { onclick: async () => {
    const v = vals(id);
    const body = { namespace: { scope: opts.scope, id: opts.fixed ? opts.id : (v.nsid || '').trim() }, key: (v.key || '').trim(), type: v.type || 'string', value: encodeVsValue(v.value || '', v.type || 'string') };
    if (!body.namespace.id) { toast(opts.scope === 'global' ? 'Namespace ID is required' : 'Pick a node'); return; }
    if (!body.key) { toast('Key is required'); return; }
    const e = await vsSet(body.namespace, body.key, body.type, v.value || '', opts.fixed ? 'nodes' : `vs-${opts.scope}`);
    toast(e.ok ? `Set ${body.key}` : errText(e)); if (e.ok) done();
  } }, icon('send'), 'Set value')));
  return form;
}

PAGES['vs-global'] = () => h('div', ...pageHead('vs-global', 'Global ValueStore', 'Keys shared by every device in the project, grouped by namespace. Click a key to read and edit its value, and add notes that stay on this computer. Devices read these with <code>/v1/valuestore/getValue</code> and scope <code>global</code>.'), vsBrowser({ scope: 'global' }));
PAGES['vs-node'] = () => h('div', ...pageHead('vs-node', 'Node ValueStore', 'Keys private to each node, grouped by node name. A device writes its own namespace with <code>/v1/valuestore/setValue</code>; open a node in Nodes to see just its keys.'), vsBrowser({ scope: 'node' }));

/* commands */
function commandsPanel(nodeId) {
  const box = h('div');
  const listBox = h('div');
  const load = async () => {
    clear(listBox).append(h('p.empty-note', 'Loading commands…'));
    const filter = {}; if (nodeId) filter.nodeId = nodeId;
    const st = vals('cmd-filter').status; if (!nodeId && st && st !== 'any') filter.status = [st];
    const e = await api('/v1/commands/list', { filter, limit: 50, offset: 0 }, { section: nodeId ? 'nodes' : 'commands', quiet: !!nodeId });
    clear(listBox);
    if (!e.ok) { listBox.append(h('div.errata', h('b', 'Failed'), h('span', errText(e)))); return; }
    const data = e.json.data || e.json.commands || [];
    if (!data.length) { listBox.append(h('p.empty-note', 'No commands found.')); return; }
    const t = h('table.ftab', h('thead', h('tr', !nodeId ? h('th', 'Node') : null, h('th', 'Command'), h('th', 'Status'), h('th', 'Issued'), h('th', 'Data'), h('th', ''))));
    const tb = h('tbody');
    for (const c of data) {
      const cid = c.commandId || c.id;
      const nn = nodeById(c.nodeId || c.nodeid);
      tb.append(h('tr', !nodeId ? h('td', nn ? nn.node_name : short(c.nodeId || c.nodeid)) : null, h('td.f', c.command || c.identifier),
        h('td', h('span.status', { class: /fail|invalid/.test(c.status) ? 'bad' : /success/.test(c.status) ? '' : 'warn' }, c.status || '?')),
        h('td.t', c.issuedAt || c.issued ? ago(c.issuedAt || c.issued) : ''), h('td.v', String(c.data ?? '').slice(0, 80)),
        h('td.x', /pending|received|processing/.test(c.status) ? h('button.btn.sm.danger', { onclick: async () => { const r = await api('/v1/commands/invalidate', { id: cid }, { section: 'commands' }); toast(r.ok ? 'Invalidated' : errText(r)); load(); } }, 'Invalidate') : null)));
    }
    t.append(tb); listBox.append(t);
  };
  const sendFields = [
    nodeId ? null : { k: 'nodeId', label: 'nodeId', req: true, from: 'nodeId' },
    { k: 'command', req: true, ph: 'e.g. reboot' }, { k: 'type', t: 'sel', opts: ['string', 'binary'], def: 'string' },
    { k: 'expiry', label: 'expires in', t: 'num', cap: 'hours', ph: '168 (7 days)' }, { k: 'data', t: 'area', req: true, ph: 'Payload. Binary is base64-encoded for you.' },
  ].filter(Boolean);
  const fid = nodeId ? `cmdsend-${nodeId}` : 'cmdsend';
  box.append(listBox, h('div.newkey', h('h4', 'Send command'), fieldMap(fid, sendFields),
    h('div.actions', h('button.btn.primary', { onclick: async () => {
      const v = vals(fid);
      // Anedya wants expiry as an absolute Unix time in milliseconds (the docs say seconds-from-now; the API rejects that).
      const hours = num(v.expiry) || 168;
      const body = { nodeId: (nodeId || v.nodeId || '').trim(), command: (v.command || '').trim(), data: v.type === 'binary' ? encodeVsValue(v.data || '', 'binary') : v.data || '', type: v.type || 'string', expiry: Date.now() + Math.round(hours * 36e5) };
      if (!body.nodeId || !body.command) { toast('Node and command are required'); return; }
      const e = await api('/v1/commands/send', body, { section: nodeId ? 'nodes' : 'commands' });
      toast(e.ok ? 'Command queued' : errText(e)); if (e.ok) load();
    } }, icon('send'), 'Send command'), h('button.btn', { onclick: load }, icon('sync'), 'Refresh list'))));
  setTimeout(load, 0);
  return box;
}
PAGES.commands = () => h('div', ...pageHead('commands', 'Commands', 'Project-wide command queue. Commands wait up to their expiry (7 days by default) for the device to fetch them with <code>/v1/commands/next</code> or over MQTT.'),
  fieldMap('cmd-filter', [{ k: 'status', t: 'sel', opts: ['any', 'pending', 'received', 'processing', 'success', 'failure', 'invalidated'], def: 'any', cap: 'filter' }], () => go('commands')),
  commandsPanel(null));

function logsPanel(nodeId) {
  const st = (opUI['logs-' + nodeId] ||= { win: 3600, lines: null });
  const box = h('div'); const out = h('div'); const seg = h('div.seg'); const upd = h('span.upd');
  const lkey = (l) => `${l.timestamp}|${l.log}`;
  const line = (l, fresh) => h('span.ll', { class: fresh ? 'new' : '' }, h('span.lt', fmtTime(l.timestamp)), '  ', l.log);
  let pre = null;
  const render = () => {
    clear(out); pre = null;
    if (!st.lines.length) { out.append(h('p.empty-note', 'No logs in this window.')); return; }
    pre = h('pre.code.logs', st.lines.map((l) => line(l)));
    out.append(pre);
  };
  const load = async (quiet) => {
    if (!quiet || !st.lines) clear(out).append(h('p.empty-note', 'Loading logs…'));
    const e = await api('/v1/logs/getLogs', { nodeid: nodeId, from: safeNow() - st.win * 1000, to: safeNow(), order: 'desc', limit: 500 }, { section: 'nodes', quiet: true });
    if (!e.ok) {
      if (quiet && st.lines) { upd.textContent = `Refresh failed: ${errText(e)}`; return; }
      clear(out).append(h('div.errata', h('b', 'Failed'), h('span', errText(e)))); return;
    }
    const d = e.json.data || [];
    if (quiet && st.lines && pre && pre.isConnected) {
      // Prepend only the new lines so a reader scrolled further down stays in place.
      const had = new Set(st.lines.map(lkey));
      const fresh = d.filter((l) => !had.has(lkey(l)));
      if (fresh.length) {
        const h0 = pre.scrollHeight, top = pre.scrollTop;
        pre.prepend(...fresh.map((l) => line(l, true)));
        if (top > 0) pre.scrollTop = top + (pre.scrollHeight - h0);
        while (pre.childNodes.length > 500) pre.lastChild.remove();
      }
      st.lines = fresh.concat(st.lines).slice(0, 500);
      upd.textContent = `Updated ${clock()}${fresh.length ? ` · ${fresh.length} new` : ''}`;
      return;
    }
    st.lines = d;
    upd.textContent = `Updated ${clock()}`;
    render();
  };
  const drawSeg = () => { clear(seg); for (const [l, sec] of [['15 min', 900], ['1 hour', 3600], ['24 hours', 86400], ['7 days', 604800]]) seg.append(h('button', { 'aria-pressed': String(st.win === sec), onclick: () => { st.win = sec; drawSeg(); load(); } }, l)); };
  drawSeg();
  box.append(h('div.vs-bar', seg, h('button.btn', { onclick: () => load() }, icon('sync'), 'Refresh'), autoRefresh('logs', AR_LOGS, box, () => load(true)), upd), out);
  setTimeout(() => load(), 0);
  return box;
}
function childPanel(parentId) {
  const box = h('div');
  const load = async () => {
    const e = await api('/v1/node/child/list', { parentId, limit: 100, offset: 0 }, { section: 'nodes', quiet: true });
    clear(box);
    if (!e.ok) { box.append(h('div.errata', h('b', 'Failed'), h('span', errText(e)))); return; }
    const d = e.json.data || [];
    if (!d.length) box.append(h('p.empty-note', 'No child nodes.'));
    else box.append(h('table.ftab', h('tbody', d.map((c) => { const n = nodeById(c.childId); return h('tr.click', { onclick: () => go('node', c.childId) }, h('td.f', c.alias), h('td', n ? n.node_name : ''), h('td.mono.t', c.childId)); }))));
  };
  setTimeout(load, 0); return box;
}
function editPanel(n) {
  const id = `edit-${n.nodeid}`;
  const v = vals(id); v.node_name ??= n.node_name || ''; v.node_desc ??= n.node_desc || '';
  const box = h('div', fieldMap(id, [{ k: 'node_name' }, { k: 'node_desc', t: 'area' }, { k: 'tag_key', label: 'add tag: key' }, { k: 'tag_value', label: 'add tag: value' }]));
  box.append(h('div.actions', h('button.btn.primary', { onclick: async () => {
    const updates = [];
    if (v.node_name !== (n.node_name || '')) updates.push({ type: 'node_name', value: v.node_name });
    if (v.node_desc !== (n.node_desc || '')) updates.push({ type: 'node_desc', value: v.node_desc });
    if (v.tag_key) updates.push({ type: 'key', tag: { key: v.tag_key, value: v.tag_value || '' } });
    if (!updates.length) { toast('Nothing changed'); return; }
    const e = await api('/v1/node/update', { nodeid: n.nodeid, updates }, { section: 'nodes' });
    if (!e.ok) { toast(errText(e)); return; }
    Object.assign(n, { node_name: v.node_name, node_desc: v.node_desc, _hay: null });
    if (v.tag_key) (n.tags ||= []).push({ key: v.tag_key, value: v.tag_value || '' });
    v.tag_key = v.tag_value = ''; saveNodes(); toast('Node updated'); go('node', n.nodeid);
  } }, 'Save changes'),
  (n.tags || []).length ? h('span.muted', 'Remove tag:') : null,
  (n.tags || []).map((t) => h('button.btn.sm', { onclick: async () => {
    const e = await api('/v1/node/update', { nodeid: n.nodeid, updates: [{ type: 'deletetag', tag: { key: t.key, value: t.value } }] }, { section: 'nodes' });
    if (e.ok) { n.tags = n.tags.filter((x) => x !== t); n._hay = null; saveNodes(); go('node', n.nodeid); } else toast(errText(e));
  } }, `${t.key} ×`))));
  return box;
}

/* variables */
/* Data activity per variable. data/latest finds which nodes ever reported (50 nodes per call),
   then data/getData counts points over 7 days for just those nodes (also 50 per call, 5000 points max). */
let varActRun = null;
async function scanVarActivity(vars, progress) {
  if (varActRun) return varActRun;
  varActRun = (async () => {
    const c = nodeCache(); if (!c.list.length) await syncNodes();
    const ids = c.list.map((n) => n.nodeid);
    const now = Date.now(), nowS = Math.floor(safeNow() / 1000), CAP = 5000;
    const by = {}; for (const v of vars) by[v.variable] = { nodes: [], last: 0, n24: 0, n7: 0, p24: 0, p7: 0, capped: false };
    const jobs = []; for (const v of vars) for (let i = 0; i < ids.length; i += 50) jobs.push([v.variable, ids.slice(i, i + 50)]);
    let k = 0;
    await pool(jobs, 8, async ([variable, batch]) => {
      const e = await api('/v1/data/latest', { nodes: batch, variable }, { section: 'variables', quiet: true });
      const a = by[variable];
      if (e.ok && e.json.data) for (const [nid, pt] of Object.entries(e.json.data)) {
        const t = toMs(pt.timestamp); if (!t) continue;
        if (t > a.last) a.last = t;
        if (now - t < 864e5) a.n24++;
        if (now - t < 6048e5) { a.n7++; a.nodes.push(nid); }
      }
      progress(`Finding reporting nodes ${++k} of ${jobs.length}`);
    });
    const cnt = []; for (const [variable, a] of Object.entries(by)) for (let i = 0; i < a.nodes.length; i += 50) cnt.push([variable, a.nodes.slice(i, i + 50)]);
    k = 0;
    await pool(cnt, 6, async ([variable, batch]) => {
      const e = await api('/v1/data/getData', { variable, nodes: batch, from: nowS - 7 * 86400, to: nowS, limit: CAP, order: 'desc' }, { section: 'variables', quiet: true });
      const a = by[variable];
      if (e.ok) {
        const d = e.json.data || {}; const series = Array.isArray(d) ? [d] : Object.values(d);
        let n = 0; for (const pts of series) for (const pt of pts || []) { n++; if (now - toMs(pt.timestamp) < 864e5) a.p24++; }
        a.p7 += n; if (n >= CAP) a.capped = true;
      }
      progress(`Counting data points ${++k} of ${cnt.length}`);
    });
    for (const a of Object.values(by)) delete a.nodes;
    c.varAct = { at: Date.now(), by }; saveNodes();
  })();
  try { await varActRun; } finally { varActRun = null; }
}

PAGES.variables = () => {
  const box = h('div');
  const load = async () => {
    clear(box).append(h('p.empty-note', 'Loading…'));
    let vs; try { vs = await getVariables(true); } catch (e) { clear(box).append(h('div.errata', h('b', 'Failed'), h('span', e.message))); return; }
    list = vs; draw();
    const va = nodeCache().varAct;
    if (prof().apiKey && (!va || Date.now() - va.at > 15 * 60e3)) scan();
  };
  let list = [], q = '', last = null, scanning = '', sort = S.varSort || 'most';
  const scan = async () => {
    scanning = 'Starting…'; draw();
    try { await scanVarActivity(list, (t) => { scanning = t; const n = $('#varScanNote'); if (n) n.textContent = t; }); }
    catch (e) { toast(e.message); }
    scanning = ''; if (S.page === 'variables') draw();
  };
  const pick = new Set();
  const filt = h('input.filter', { type: 'search', placeholder: 'Filter variables by identifier, name or description', oninput: (e) => { q = e.target.value.toLowerCase(); last = null; draw(); } });
  const fmtN = (n, cap) => n == null ? '—' : `${n.toLocaleString()}${cap ? '+' : ''}`;
  const draw = () => {
    const fy = document.activeElement === filt;
    clear(box);
    for (const k of [...pick]) if (!list.some((v) => v.variable === k)) pick.delete(k);
    const va = nodeCache().varAct; const act = (v) => va && va.by[v.variable];
    let shown = list.filter((v) => !q || `${v.variable} ${v.name} ${v.desc || ''}`.toLowerCase().includes(q));
    const p7 = (v) => (act(v) || {}).p7 ?? -1;
    if (sort === 'most') shown = [...shown].sort((a, b) => p7(b) - p7(a) || ((act(b) || {}).last || 0) - ((act(a) || {}).last || 0));
    else if (sort === 'least') shown = [...shown].sort((a, b) => p7(a) - p7(b) || ((act(a) || {}).last || 0) - ((act(b) || {}).last || 0));
    else if (sort === 'recent') shown = [...shown].sort((a, b) => ((act(b) || {}).last || 0) - ((act(a) || {}).last || 0));
    else shown = [...shown].sort((a, b) => a.variable.localeCompare(b.variable));
    const sel = shown.filter((v) => pick.has(v.variable)).length;
    const sortSel = h('label.inline-label', 'Sort', h('select', { onchange: (e) => { sort = S.varSort = e.target.value; saveState(); draw(); } },
      [['most', 'Most data'], ['least', 'Least data'], ['recent', 'Last data'], ['id', 'Identifier']].map(([v, l]) => h('option', { value: v, selected: sort === v }, l))));
    box.append(h('div.vs-bar', filt, sortSel,
      h('button.btn', { onclick: scan, disabled: !!scanning }, icon('sync'), scanning ? 'Scanning' : 'Rescan activity'),
      selectToggle('variables', () => draw(), () => pick.clear())));

    /* activity summary */
    if (va) {
      const rows = list.map((v) => ({ v, a: act(v) })).filter((x) => x.a);
      const busy = rows.filter((x) => x.a.p7 > 0).sort((a, b) => b.a.p7 - a.a.p7);
      const max = Math.max(1, ...busy.map((x) => x.a.p7));
      const median = busy.length ? busy[Math.floor(busy.length / 2)].a.p7 : 0;
      const low = busy.filter((x) => x.a.p7 < Math.max(10, median * 0.05)).reverse();
      const none = rows.filter((x) => !x.a.p7);
      const silentLong = none.filter((x) => !x.a.last).length;
      const total7 = busy.reduce((s, x) => s + x.a.p7, 0);
      const bar = (x) => h('button.vrank', { onclick: () => { q = x.v.variable.toLowerCase(); filt.value = x.v.variable; draw(); } },
        h('span.vr-name', h('b', x.v.name || x.v.variable), h('code', x.v.variable)),
        h('span.vr-track', h('span.vr-fill', { style: { width: `max(3px, ${(x.a.p7 / max) * 100}%)` } })),
        h('span.vr-n', fmtN(x.a.p7, x.a.capped)));
      box.append(h('div.var-act',
        h('section.dcard', h('div.dcard-h', h('h3', 'Most data'), h('span.muted', 'points in the last 7 days')),
          busy.length ? h('div.vranks', busy.slice(0, 6).map(bar)) : h('p.empty-note', 'No variable got data in the last 7 days.')),
        h('section.dcard', h('div.dcard-h', h('h3', 'Low or no data'), h('span.muted', '7 days')),
          h('div.lowstats',
            h('div', h('b', String(none.length)), h('span', 'no data in 7 days'), h('small', silentLong ? `${silentLong} never received any` : 'all have older data')),
            h('div', h('b', String(low.length)), h('span', 'trickling in'), h('small', `under ${Math.max(10, Math.round(median * 0.05)).toLocaleString()} points`))),
          h('div.lowlist', [...low.slice(0, 4).map((x) => h('span.lowchip.low', { title: `${x.a.p7} points in 7 days` }, x.v.variable, h('em', String(x.a.p7)))),
            ...none.slice(0, 10 - Math.min(4, low.length)).map((x) => h('span.lowchip', { title: x.a.last ? `Last data ${fmtTime(x.a.last)}` : 'Never received data' }, x.v.variable, h('em', x.a.last ? ago(x.a.last) : 'never')))]),
          none.length + low.length > 10 ? h('button.btn.sm.ghost', { onclick: () => { sort = S.varSort = 'least'; saveState(); draw(); } }, `Show all ${none.length + low.length} in the table`) : null)));
      box.append(h('p.var-sum', h('b', String(list.length)), ' variables · ', h('b', total7.toLocaleString()), ' points in 7 days', q ? ` · ${shown.length} match` : '',
        h('span.muted', scanning ? h('span#varScanNote', ` · ${scanning}`) : ` · counted ${ago(va.at)}`)));
    } else box.append(h('p.var-sum', h('b', String(list.length)), ' variables', q ? ` · ${shown.length} match` : '', scanning ? h('span.muted#varScanNote', ` · ${scanning}`) : null));

    const picking = SELECTING.has('variables');
    if (picking) box.append(bulkBar(pick.size, 'variable', () => { pick.clear(); draw(); }, async (progress) => {
      const ids = [...pick];
      const failed = await runBulk(ids, (id) => api('/v1/variables/delete', { variable: id }, { section: 'variables' }), progress);
      pick.clear(); failed.forEach((f) => pick.add(f[0]));
      bulkReport(ids.length, failed, 'variable'); load();
    }));
    const maxP = Math.max(1, ...list.map((v) => (act(v) || {}).p7 || 0));
    const actCells = (v) => {
      const a = act(v);
      if (!a) return [h('td.num.muted', scanning ? '…' : '—'), h('td.num.muted', '—'), h('td.num.muted', '—'), h('td.muted', '—')];
      return [
        h('td.num', a.p24 ? fmtN(a.p24) : h('span.muted', '0')),
        h('td.num.p7', h('span.p7bar', h('span', { style: { width: a.p7 ? `max(2px, ${(a.p7 / maxP) * 100}%)` : '0' } })), a.p7 ? fmtN(a.p7, a.capped) : h('span.muted', '0')),
        h('td.num', a.n7 ? String(a.n7) : h('span.muted', '0')),
        h('td.lastd', a.last ? h('span', { class: Date.now() - a.last < 864e5 ? 'fresh' : '', title: fmtTime(a.last) }, ago(a.last)) : h('span.badge-none', 'Never')),
      ];
    };
    box.append(h('table.ftab.vtab', h('thead', h('tr', picking ? h('th.pick', headBox(shown.length, sel, 'Select all shown variables', (on) => { shown.forEach((v) => on ? pick.add(v.variable) : pick.delete(v.variable)); draw(); })) : null,
      h('th', 'Identifier'), h('th', 'Name'), h('th', 'Type'), h('th.num', 'Points 24 h'), h('th.num', 'Points 7 d'), h('th.num', 'Nodes'), h('th', 'Last data'), h('th', 'Description'))),
      h('tbody', shown.map((v, i) => h('tr', { class: picking ? 'click' + (pick.has(v.variable) ? ' picked' : '') : '', onclick: () => { if (!picking) return; pick.has(v.variable) ? pick.delete(v.variable) : pick.add(v.variable); last = i; draw(); } },
        picking ? h('td.pick', selBox(pick.has(v.variable), `Select ${v.variable}`, (on, shift) => { rangeToggle(shown, i, shift ? last : null, on, pick, (x) => x.variable); last = i; draw(); })) : null,
        h('td.f', v.variable), h('td', v.name), h('td.t', v.type), ...actCells(v), h('td.desc', { title: v.ttldays != null ? `TTL ${v.ttldays} days` : '' }, v.desc || ''))))));
    if (!list.length) box.append(h('p.empty-note', 'No variables yet.'));
    if (fy) { filt.focus(); }
  };
  setTimeout(load, 0);
  return h('div', ...pageHead('variables', 'Variables', 'Variables a device can submit to with <code>/v1/submitData</code>, ranked by how much data they got. Click a variable under Most data to find it in the table. Use Select to delete several at once.'), box,
    opBlock({ id: 'var-create', n: '', title: 'Create variable', target: 'platform', path: '/v1/variables/create',
      fields: [{ k: 'variable', req: true, ph: 'temperature', hint: 'Identifier the firmware uses' }, { k: 'name', req: true, ph: 'Temperature' }, { k: 'type', t: 'sel', opts: ['float', 'geo'], def: 'float' }, { k: 'ttl', t: 'num', ph: 'days' }, { k: 'desc', t: 'area' }],
      build: (v) => prune({ variable: v.variable, name: v.name, type: v.type, ttl: num(v.ttl), desc: v.desc }), after: () => load() }));
};

/* OTA */
PAGES.ota = () => {
  const assets = h('div'); const deps = h('div');
  const loadAssets = async () => {
    const e = await api('/v1/assets/list', { limit: 100, offset: 0 }, { section: 'ota' });
    clear(assets);
    if (!e.ok) { assets.append(h('div.errata', h('b', 'Failed'), h('span', errText(e)))); return; }
    const d = e.json.data || [];
    assets.append(h('table.ftab', h('thead', h('tr', h('th', 'Asset'), h('th', 'Version'), h('th', 'Status'), h('th', 'Size'), h('th', 'Created'))),
      h('tbody', d.map((a) => h('tr.click', { onclick: async () => { const r = await api('/v1/assets/get', { assetId: a.assetId }, { section: 'ota' }); if (r.ok) showAsset(r.json); } },
        h('td.f', a.assetIdentifier), h('td', a.assetCurrentVersion), h('td', h('span.status', { class: a.assetStatus === 'deployable' ? '' : /fail/.test(a.assetStatus) ? 'bad' : 'warn' }, a.assetStatus)),
        h('td.t', a.assetSize != null ? `${(a.assetSize / 1024).toFixed(1)} KiB` : ''), h('td.t', a.created ? ago(a.created) : ''))))));
    if (!d.length) assets.append(h('p.empty-note', 'No assets uploaded.'));
  };
  const detail = h('div');
  const showAsset = (a) => { clear(detail).append(h('div.card', h('h4', `${a.assetIdentifier} ${a.assetVersion || ''}`), h('dl', ...Object.entries(a).filter(([k]) => !['success', 'error', 'errcode', 'reasonCode'].includes(k)).flatMap(([k, v]) => [h('dt', k), h('dd', typeof v === 'object' ? JSON.stringify(v) : String(v))])),
    a.assetURL ? h('div.row', h('button.btn', { onclick: () => downloadAsset(a.assetURL, `${a.assetIdentifier}-${a.assetVersion}.bin`, a.checksum, null, detail) }, icon('down'), 'Download and verify')) : null)); };
  const loadDeps = async () => {
    const e = await api('/v1/deployments/list', { limit: 100, offset: 0 }, { section: 'ota' });
    clear(deps);
    if (!e.ok) { deps.append(h('div.errata', h('b', 'Failed'), h('span', errText(e)))); return; }
    const d = e.json.data || [];
    deps.append(h('table.ftab', h('thead', h('tr', h('th', 'Deployment'), h('th', 'Status'), h('th', 'Stage'), h('th', 'Done / fail / skip'), h('th', 'Started'), h('th', ''))),
      h('tbody', d.map((x) => h('tr', h('td', x.deploymentName || short(x.deploymentId)), h('td', h('span.status', { class: /abort|fail/.test(x.status) ? 'bad' : /complete|success/.test(x.status) ? '' : 'warn' }, x.status)),
        h('td.t', x.stage ?? ''), h('td.t', `${x.success ?? 0} / ${x.failure ?? 0} / ${x.skipped ?? 0}`), h('td.t', x.startTime ? ago(x.startTime) : ''),
        h('td.x', /active|running|scheduled|pending/i.test(x.status) ? h('button.btn.sm.danger', { onclick: async (ev) => { if (ev.target.textContent !== 'Confirm abort') { ev.target.textContent = 'Confirm abort'; return; } const r = await api('/v1/deployments/abort', { deploymentId: x.deploymentId }, { section: 'ota' }); toast(r.ok ? 'Aborted' : errText(r)); loadDeps(); } }, 'Abort') : null))))));
    if (!d.length) deps.append(h('p.empty-note', 'No deployments.'));
  };
  setTimeout(() => { loadAssets(); loadDeps(); }, 0);
  return h('div', ...pageHead('ota', 'OTA & assets', 'Firmware assets and rollouts. Upload and new deployments are in the Platform API reference under Asset Management and OTA Deployments.'),
    panel('Assets', null, h('div', assets, detail)), panel('Deployments', null, deps));
};
async function downloadAsset(url, name, checksum, size, into) {
  const card = h('div.card', h('p.empty-note', 'Downloading…')); into.append(card);
  try {
    const r = await invoke('download_asset', { url, name });
    const want = String(checksum || '').toLowerCase().replace(/^(sha256|md5):/, '');
    const match = want ? (want === r.sha256 ? 'sha256' : want === r.md5 ? 'md5' : null) : undefined;
    clear(card).append(h('h4', 'Downloaded like a device would'), h('dl',
      h('dt', 'Saved to'), h('dd', r.path), h('dt', 'Size'), h('dd', `${r.size} bytes`, size != null ? h('span', { class: Number(size) === r.size ? 'match' : 'nomatch' }, Number(size) === r.size ? '  matches assetSize' : `  assetSize says ${size}`) : null),
      h('dt', 'SHA-256'), h('dd', r.sha256), h('dt', 'MD5'), h('dd', r.md5),
      h('dt', 'Checksum'), h('dd', match === undefined ? 'No checksum supplied' : match ? h('span.match', `Matches (${match})`) : h('span.nomatch', `Does not match ${checksum}`)),
      h('dt', 'Time'), h('dd', `${r.elapsedMs} ms`)));
  } catch (e) { clear(card).append(h('div.errata', h('b', 'Download failed'), h('span', String(e)))); }
}

/* ================================================================ device bench */

function devicePage(id, title, desc, ops) {
  const n = secNo(id);
  return h('div', ...pageHead(id, title, desc),
    benchBar(),
    ops.map((o, i) => opBlock({ ...o, n: `${n}.${i + 1}`, target: 'device' })));
}
PAGES['d-bind'] = () => devicePage('d-bind', 'Bind device', 'First call a fresh device makes: ties its physical device ID to the node using the node\'s binding secret.', [
  { id: 'd.bind', title: 'Bind physical device', path: '/v1/device/bind', fields: [{ k: 'deviceid', req: true, from: 'deviceId' }, { k: 'bindingsecret', req: true, from: 'bindingSecret' }],
    build: (v) => ({ deviceid: v.deviceid, bindingsecret: v.bindingsecret }) }]);
PAGES['d-data'] = () => devicePage('d-data', 'Submit data', 'Push data points exactly as firmware would. Empty timestamps are filled with the current time in milliseconds.', [
  { id: 'd.data', title: 'Submit data points', path: '/v1/submitData',
    fields: [{ k: 'data', t: 'rows', cols: [{ k: 'variable', ph: 'temperature' }, { k: 'type', t: 'sel', opts: ['float', 'geo', 'string'] }, { k: 'value', ph: '24.6  or  lat,long' }, { k: 'timestamp', ph: 'now (ms)' }], def: [{ variable: 'temperature', type: 'float', value: '24.6', timestamp: '' }] }],
    build: (v) => ({ data: (v.data || []).map((r) => {
      let value = r.value;
      if (r.type === 'float') value = Number(r.value);
      if (r.type === 'geo') { const [lat, long] = String(r.value).split(',').map(Number); value = { lat, long }; }
      return { variable: r.variable, value, timestamp: r.timestamp ? Number(r.timestamp) : Date.now() };
    }) }) }]);
PAGES['d-logs'] = () => devicePage('d-logs', 'Logs & events', 'Device logs land in the node\'s log view. Events feed the rules engine; values are sent as strings.', [
  { id: 'd.logs', title: 'Submit logs', path: '/v1/logs/submitLogs',
    fields: [{ k: 'data', t: 'rows', cols: [{ k: 'log', ph: 'boot ok, fw 1.4.2' }, { k: 'timestamp', ph: 'now (ms)' }], def: [{ log: 'boot ok', timestamp: '' }] }],
    build: (v) => ({ data: (v.data || []).map((r) => ({ log: r.log, timestamp: r.timestamp ? Number(r.timestamp) : Date.now() })) }) },
  { id: 'd.event', title: 'Submit event', path: '/v1/events/submit',
    fields: [{ k: 'eventType', req: true, ph: 'door_open' }, { k: 'timestamp', t: 'ts', ph: 'now', cap: 'ms' }, { k: 'data', t: 'kv', def: [{ key: 'zone', value: 'A' }] }],
    build: (v) => ({ eventType: v.eventType, timestamp: v.timestamp ? Number(v.timestamp) : Date.now(), data: Object.fromEntries((v.data || []).filter((r) => r.key).map((r) => [r.key, String(r.value ?? '')])) }) }]);
PAGES['d-hb'] = () => devicePage('d-hb', 'Heartbeat', 'Keeps the node marked online in device health.', [{ id: 'd.hb', title: 'Send heartbeat', path: '/v1/heartbeat', fields: [], build: () => ({}) }]);
PAGES['d-ota'] = () => devicePage('d-ota', 'OTA client', 'Walk the firmware update flow: ask for the next deployment, download the asset, then report start and the outcome.', [
  { id: 'd.otanext', title: 'Check for next deployment', path: '/v1/ota/next', fields: [], build: () => ({}),
    after: (j, e, extra) => {
      clear(extra);
      if (!j.deploymentAvailable) { extra.append(h('p.empty-note', 'No deployment queued for this node.')); return; }
      const d = j.data || {}; const a = d.asset || {};
      const url = a.asseturl || a.assetURL || d.asseturl; const size = a.assetSize ?? d.assetSize; const sum = a.assetChecksum ?? d.assetChecksum;
      vals('d.otastatus').deploymentId = d.deploymentId; saveState();
      extra.append(h('div.card', h('h4', `Deployment ${short(d.deploymentId)}: ${d.assetIdentifier || ''} ${d.assetVersion || ''}`),
        h('div.row', url ? h('button.btn', { onclick: () => downloadAsset(url, `${d.assetIdentifier || 'asset'}-${d.assetVersion || ''}.bin`, sum, size, extra) }, icon('down'), 'Download and verify') : null,
          h('button.btn', { onclick: () => reportOta(d.deploymentId, 'start') }, 'Report start'),
          h('button.btn', { onclick: () => reportOta(d.deploymentId, 'success') }, 'Report success'),
          h('button.btn.danger', { onclick: () => reportOta(d.deploymentId, 'failure') }, 'Report failure'))));
    } },
  { id: 'd.otacur', title: 'Current deployment', path: '/v1/ota/current', fields: [], build: () => ({}) },
  { id: 'd.otastatus', title: 'Update deployment status', path: '/v1/ota/updateStatus', fields: [{ k: 'deploymentId', req: true, wide: true, hint: 'Filled from the last ota/next' }, { k: 'status', t: 'sel', opts: ['start', 'success', 'failure', 'skipped'], def: 'start' }],
    build: (v) => ({ deploymentId: v.deploymentId, status: v.status }) }]);
async function reportOta(deploymentId, status) {
  const e = await benchDev('/v1/ota/updateStatus', { deploymentId, status }, { section: 'd-ota' });
  toast(e.ok ? `Reported ${status}` : errText(e));
}
PAGES['d-cmd'] = () => devicePage('d-cmd', 'Command client', 'Fetch commands the way a polling device does, then acknowledge them.', [
  { id: 'd.cmdnext', title: 'Fetch next command', path: '/v1/commands/next', fields: [], build: () => ({}),
    after: (j, e, extra) => { clear(extra); if (j.available === false) { extra.append(h('p.empty-note', 'Queue is empty.')); return; } if (j.commandId) { vals('d.cmdack').commandId = j.commandId; saveState(); extra.append(h('p.empty-note', `Command ${j.command} (${short(j.commandId)}) ready. Its ID is filled in below for the acknowledgement.`)); } } },
  { id: 'd.cmdlist', title: 'List pending commands', path: '/v1/commands/list', fields: [{ k: 'limit', t: 'num', def: '10' }, { k: 'offset', t: 'num', def: '0' }], build: (v) => prune({ limit: num(v.limit), offset: num(v.offset) }) },
  { id: 'd.cmdack', title: 'Update command status', path: '/v1/commands/updateStatus',
    fields: [{ k: 'commandId', req: true, wide: true }, { k: 'status', t: 'sel', opts: ['received', 'processing', 'success', 'failure'], def: 'success' }, { k: 'ackdatatype', t: 'sel', opts: ['string', 'binary'], def: 'string' }, { k: 'ackdata', t: 'area', ph: 'optional reply' }],
    build: (v) => prune({ commandId: v.commandId, status: v.status, ackdata: v.ackdata ? (v.ackdatatype === 'binary' ? encodeVsValue(v.ackdata, 'binary') : v.ackdata) : undefined, ackdatatype: v.ackdata ? v.ackdatatype : undefined }) }]);
PAGES['d-vs'] = () => devicePage('d-vs', 'ValueStore client', 'What the device itself can do with ValueStore. Writes go to its own node namespace; reads can target node or global scope.', [
  { id: 'd.vsset', title: 'Set value (own namespace)', path: '/v1/valuestore/setValue', fields: [{ k: 'key', req: true }, { k: 'type', t: 'sel', opts: ['string', 'float', 'boolean', 'binary'], def: 'string' }, { k: 'value', t: 'area', req: true }],
    build: (v) => ({ key: v.key, value: v.type === 'float' ? Number(v.value) : v.type === 'boolean' ? /^(true|1)$/i.test(v.value) : v.type === 'binary' ? encodeVsValue(v.value || '', 'binary') : v.value, type: v.type || 'string' }) },
  { id: 'd.vsget', title: 'Get value', path: '/v1/valuestore/getValue', fields: [{ k: 'scope', t: 'sel', opts: ['node', 'global'], def: 'node' }, { k: 'id', label: 'namespace.id', from: 'nodeId', hint: 'Node ID for node scope, namespace name for global' }, { k: 'key', req: true }],
    build: (v) => ({ namespace: { scope: v.scope, id: v.id }, key: v.key }) },
  { id: 'd.vsscan', title: 'List keys', path: '/v1/valuestore/scan', fields: [{ k: 'limit', t: 'num', def: '20' }, { k: 'offset', t: 'num', def: '0' }], build: (v) => prune({ limit: num(v.limit), offset: num(v.offset) }) },
  { id: 'd.vsdel', title: 'Delete key', path: '/v1/valuestore/delete', fields: [{ k: 'key', req: true }], build: (v) => ({ key: v.key }) }]);

/* telemetry loop */
const SIM = { timer: null, sent: 0, ok: 0, fail: 0, last: null, t0: 0, tick: 0 };
function simValue(r, t) {
  const lo = Number(r.min || 0), hi = Number(r.max || 100);
  switch (r.mode) {
    case 'constant': return lo;
    case 'sine': return +(lo + (hi - lo) * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / Math.max(1, Number(r.period || 60))))).toFixed(3);
    case 'ramp': return +(lo + ((t / Math.max(1, Number(r.period || 60))) % 1) * (hi - lo)).toFixed(3);
    default: return +(lo + Math.random() * (hi - lo)).toFixed(3);
  }
}
async function simTick() {
  const v = vals('d.sim'); const t = (Date.now() - SIM.t0) / 1000; const now = Date.now();
  const data = (v.rows || []).filter((r) => r.variable).map((r) => ({ variable: r.variable, value: simValue(r, t), timestamp: now }));
  SIM.tick++;
  if (data.length) { const e = await benchDev('/v1/submitData', { data }, { section: 'd-sim' }); SIM.sent++; e.ok ? SIM.ok++ : SIM.fail++; SIM.last = e; }
  if (v.heartbeat && SIM.tick % Math.max(1, Number(v.hbEvery || 1)) === 0) await benchDev('/v1/heartbeat', {}, { section: 'd-sim', quiet: true });
  if (S.page === 'd-sim') drawSimStats();
}
function drawSimStats() {
  const b = $('#simStats'); if (!b) return; clear(b);
  for (const [k, val, bad] of [['Requests', SIM.sent], ['Accepted', SIM.ok], ['Rejected', SIM.fail, SIM.fail > 0], ['Last', SIM.last ? `${SIM.last.res.status || 'ERR'} · ${SIM.last.res.elapsedMs}ms` : '']]) b.append(h('div', h('div.k', k), h('div.v', { class: bad ? 'bad' : '' }, val)));
}
PAGES['d-sim'] = () => {
  const v = vals('d.sim');
  v.rows ||= [{ variable: 'temperature', mode: 'sine', min: '20', max: '30', period: '120' }, { variable: 'humidity', mode: 'random', min: '40', max: '60', period: '' }];
  v.interval ??= '10'; v.heartbeat ??= true; v.hbEvery ??= '3';
  const btn = h('button.btn.primary', { onclick: () => {
    if (SIM.timer) { clearInterval(SIM.timer); SIM.timer = null; }
    else { if (!prof().connKey) { toast('Set a connection key first'); return; } Object.assign(SIM, { sent: 0, ok: 0, fail: 0, last: null, t0: Date.now(), tick: 0 }); simTick(); SIM.timer = setInterval(simTick, Math.max(1, Number(v.interval || 10)) * 1000); }
    go('d-sim');
  } }, icon(SIM.timer ? 'stop' : 'play'), SIM.timer ? 'Stop loop' : 'Start loop');
  const el = h('div', ...pageHead('d-sim', 'Telemetry loop', 'Behave like a running board: submit generated values on a fixed interval, with periodic heartbeats. Keeps running while you use other pages.'),
    devicePageWho(),
    fieldMap('d.sim', [
      { k: 'rows', label: 'signals', t: 'rows', cols: [{ k: 'variable', ph: 'temperature' }, { k: 'mode', t: 'sel', opts: ['sine', 'random', 'ramp', 'constant'] }, { k: 'min', ph: '0' }, { k: 'max', ph: '100' }, { k: 'period', label: 'period s', ph: '60' }] },
      { k: 'interval', t: 'num', cap: 'seconds', req: true }, { k: 'heartbeat', t: 'bool', hint: 'send heartbeats' }, { k: 'hbEvery', label: 'heartbeat every', t: 'num', cap: 'ticks' }]),
    h('div.actions', btn, SIM.timer ? h('span.muted', `Running every ${v.interval}s`) : null),
    h('div.sim-stats#simStats'));
  setTimeout(drawSimStats, 0);
  return el;
};
function devicePageWho() { return benchBar(); }

/* ================================================================ device submission test suite (HTTP or MQTT) */

const SUITE_GROUPS = [
  ['auth', 'Authentication', true],
  ['data', 'Submit data', true],
  ['round', 'Round trip', true],
  ['logs', 'Logs & events', true],
  ['valid', 'Input validation', true],
  ['perf', 'Latency', true],
  ['edge', 'Timestamp edge cases', false],
];
const TS = { running: false, stop: false, results: [], startedAt: 0, endedAt: 0, done: 0, total: 0 };
const BAD_KEY = 'anedya-suite-wrong-connection-key';
const pct = (arr, p) => { if (!arr.length) return 0; const s = arr.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function suiteTests(cfg) {
  const fv = cfg.floatVar, sv = cfg.strVar, gv = cfg.geoVar;
  const pt = (value, ts = Date.now(), variable = fv) => ({ variable, value, timestamp: ts });
  const val = () => +(Math.random() * 100).toFixed(3);
  const T = [];
  const simple = (g, name, expect, path, body, opts = {}) => T.push({ g, name, expect, path, body, ...opts });

  if (cfg.mqtt) {
    T.push({ g: 'auth', name: 'Connect over TLS with the profile connection key', expect: 'accept', connect: true, run: async (ctx) => {
      const e = await mqttConnect('suite', cfg.deviceId, prof().connKey, ctx.meta);
      TS.mqttDown = !e.ok;
      return { status: e.ok ? 'pass' : 'fail', e, note: e.ok ? `Connected and subscribed as ${cfg.deviceId} in ${e.res.elapsedMs} ms` : errText(e) };
    } });
    T.push({ g: 'auth', name: 'Connect with a wrong connection key is refused', expect: 'reject', connect: true, run: async (ctx) => {
      const e = await mqttConnect('suite-bad', cfg.deviceId, BAD_KEY, ctx.meta);
      invoke('mqtt_disconnect', { sid: 'suite-bad' }).catch(() => {});
      if (e.ok) return { status: 'fail', e, note: 'Connected with a wrong key' };
      // Anedya may drop the socket instead of answering CONNACK; that still counts once the right key connects.
      return { status: e.refused || !TS.mqttDown ? 'pass' : 'fail', e, note: `Refused: ${errText(e)}` };
    } });
    simple('auth', 'Heartbeat over the connection', 'accept', '/v1/heartbeat', () => ({}));
  } else {
    simple('auth', 'Heartbeat with the profile connection key', 'accept', '/v1/heartbeat', () => ({}));
    simple('auth', 'Wrong connection key is refused', 'reject', '/v1/heartbeat', () => ({}), { secret: BAD_KEY });
    simple('auth', 'Submit data with a wrong key is refused', 'reject', '/v1/submitData', () => ({ data: [pt(val())] }), { secret: BAD_KEY });
  }

  simple('data', 'One float point, timestamp in ms', 'accept', '/v1/submitData', () => ({ data: [pt(val())] }));
  simple('data', 'Timestamp 0 (server assigns the time)', 'probe', '/v1/submitData', () => ({ data: [pt(val(), 0)] }));
  simple('data', 'Batch of 10 points, one variable', 'accept', '/v1/submitData', () => { const n = Date.now(); return { data: Array.from({ length: 10 }, (_, i) => pt(val(), n - (10 - i) * 1000)) }; });
  simple('data', 'Batch of 100 points', 'probe', '/v1/submitData', () => { const n = Date.now(); return { data: Array.from({ length: 100 }, (_, i) => pt(val(), n - (100 - i) * 500)) }; });
  simple('data', 'String value', 'accept', '/v1/submitData', () => ({ data: [pt('anedya-suite test', Date.now(), sv)] }), { needs: sv ? null : 'Set a string variable to run this' });
  simple('data', 'Geo value', 'accept', '/v1/submitData', () => ({ data: [pt({ lat: 28.6139, long: 77.209 }, Date.now(), gv)] }), { needs: gv ? null : 'Set a geo variable to run this' });
  simple('data', 'Several variables in one request', 'accept', '/v1/submitData', () => ({ data: [pt(val()), sv ? pt('mixed', Date.now(), sv) : pt({ lat: 12.97, long: 77.59 }, Date.now(), gv)] }), { needs: sv || gv ? null : 'Set a string or geo variable to run this' });

  T.push({ g: 'round', name: 'Submitted point readable through data/latest', expect: 'accept', platform: true, run: async (ctx) => {
    const marker = +(9000 + Math.random() * 999).toFixed(3);
    const e = await ctx.dev('/v1/submitData', { data: [pt(marker)] });
    if (!e.ok) return { status: 'fail', e, note: `Submit failed: ${errText(e)}` };
    for (let i = 0; i < 8 && !TS.stop; i++) {
      await pause(1500);
      const r = await ctx.api('/v1/data/latest', { nodes: [ctx.nodeId], variable: fv });
      if (!r.ok) return { status: 'fail', e: r, note: `data/latest failed: ${errText(r)}` };
      const d = r.json.data; const p = Array.isArray(d) ? d.find((x) => x.node === ctx.nodeId) : d && d[ctx.nodeId];
      if (p && Number(p.value) === marker) return { status: 'pass', e: r, ms: Date.now() - ctx.t0, note: `Value ${marker} visible after ${((Date.now() - ctx.t0) / 1000).toFixed(1)} s` };
      ctx.last = p;
    }
    return { status: 'fail', note: `Value ${marker} not visible after 12 s. Latest is ${ctx.last ? ctx.last.value : 'empty'} (another sender or a future timestamp can mask it).` };
  } });
  T.push({ g: 'round', name: 'Submitted log readable through logs/getLogs', expect: 'accept', platform: true, run: async (ctx) => {
    const marker = `anedya-suite round trip ${Math.random().toString(36).slice(2, 10)}`;
    // Timestamped 20 s back so it falls inside a query window that ends 10 s back.
    const e = await ctx.dev('/v1/logs/submitLogs', { data: [{ log: marker, timestamp: Date.now() - 20e3 }] });
    if (!e.ok) return { status: 'fail', e, note: `Submit failed: ${errText(e)}` };
    for (let i = 0; i < 8 && !TS.stop; i++) {
      await pause(1500);
      const r = await ctx.api('/v1/logs/getLogs', { nodeid: ctx.nodeId, from: Date.now() - 600e3, to: safeNow(), order: 'desc', limit: 200 });
      if (!r.ok) return { status: 'fail', e: r, note: `getLogs failed: ${errText(r)}` };
      if ((r.json.data || []).some((l) => String(l.log).includes(marker))) return { status: 'pass', e: r, ms: Date.now() - ctx.t0, note: `Log visible after ${((Date.now() - ctx.t0) / 1000).toFixed(1)} s` };
    }
    return { status: 'fail', note: 'Log line not visible after 12 s.' };
  } });
  T.push({ g: 'round', name: 'Heartbeat marks the node online', expect: 'accept', platform: true, run: async (ctx) => {
    const e = await ctx.dev('/v1/heartbeat', {});
    if (!e.ok) return { status: 'fail', e, note: `Heartbeat failed: ${errText(e)}` };
    await pause(1500);
    const r = await ctx.api('/v1/health/status', { nodes: [ctx.nodeId], lastContactThreshold: 300 });
    if (!r.ok) return { status: 'fail', e: r, note: `health/status failed: ${errText(r)}` };
    const v = (r.json.data || {})[ctx.nodeId];
    const online = v && (typeof v === 'boolean' ? v : v.online);
    return { status: online ? 'pass' : 'fail', e: r, note: online ? 'Node reports online' : 'Node not reported online' };
  } });

  simple('logs', 'One log line', 'accept', '/v1/logs/submitLogs', () => ({ data: [{ log: 'anedya-suite: single log line', timestamp: Date.now() }] }));
  simple('logs', 'Batch of 20 log lines', 'accept', '/v1/logs/submitLogs', () => { const n = Date.now(); return { data: Array.from({ length: 20 }, (_, i) => ({ log: `anedya-suite: batch line ${i + 1}/20`, timestamp: n - (20 - i) * 100 })) }; });
  simple('logs', 'Log line of 2 KB', 'probe', '/v1/logs/submitLogs', () => ({ data: [{ log: 'anedya-suite: long line '.padEnd(2048, 'x'), timestamp: Date.now() }] }));
  simple('logs', 'Event with key/value data', 'probe', '/v1/events/submit', () => ({ eventType: 'suite_test', timestamp: Date.now(), data: { source: 'anedya-suite', run: String(TS.startedAt) } }));

  simple('valid', 'Unknown variable is refused', 'reject', '/v1/submitData', () => ({ data: [pt(1, Date.now(), 'anedya_suite_no_such_variable')] }));
  simple('valid', 'Text where a float is expected is refused', 'reject', '/v1/submitData', () => ({ data: [pt('not a number')] }));
  simple('valid', 'Point without a value is refused', 'reject', '/v1/submitData', () => ({ data: [{ variable: fv, timestamp: Date.now() }] }));
  simple('valid', 'Empty data array', 'probe', '/v1/submitData', () => ({ data: [] }));
  simple('valid', 'Body without a data field is refused', 'reject', '/v1/submitData', () => ({}));

  T.push({ g: 'perf', name: `Latency over ${cfg.n} sequential submits`, expect: 'accept', run: async (ctx) => {
    const ms = []; let bad = 0; let last;
    for (let i = 0; i < cfg.n && !TS.stop; i++) { last = await ctx.dev('/v1/submitData', { data: [pt(val())] }); last.ok ? ms.push(last.res.elapsedMs) : bad++; }
    const note = ms.length ? `min ${Math.min(...ms)} · p50 ${pct(ms, 50)} · p95 ${pct(ms, 95)} · max ${Math.max(...ms)} ms` : 'No request accepted';
    return { status: bad ? 'fail' : 'pass', e: last, ms: pct(ms, 50), note: bad ? `${bad} of ${cfg.n} refused. ${note}` : note };
  } });
  T.push({ g: 'perf', name: cfg.mqtt ? '5 publishes in flight at once' : '5 submits in parallel', expect: 'accept', run: async (ctx) => {
    const t = Date.now();
    const es = await Promise.all(Array.from({ length: 5 }, (_, i) => ctx.dev('/v1/submitData', { data: [pt(val(), Date.now() - i)] })));
    const bad = es.filter((e) => !e.ok);
    return { status: bad.length ? 'fail' : 'pass', e: bad[0] || es[0], ms: Date.now() - t, note: bad.length ? `${bad.length} of 5 refused: ${errText(bad[0])}` : `All accepted in ${Date.now() - t} ms wall time` };
  } });

  simple('edge', 'Timestamp in seconds instead of ms', 'probe', '/v1/submitData', () => ({ data: [pt(val(), Math.floor(Date.now() / 1000))] }));
  simple('edge', 'Timestamp 1 hour in the future', 'probe', '/v1/submitData', () => ({ data: [pt(val(), Date.now() + 36e5)] }));
  simple('edge', 'Timestamp 30 days old', 'probe', '/v1/submitData', () => ({ data: [pt(val(), Date.now() - 30 * 864e5)] }));
  simple('edge', 'Timestamp 1 year old', 'probe', '/v1/submitData', () => ({ data: [pt(val(), Date.now() - 365 * 864e5)] }));

  return T;
}

async function runSuite() {
  const v = vals('d.test'); const p = prof();
  const mq = v.transport === 'mqtt';
  const cfg = { floatVar: (v.floatVar || '').trim(), strVar: (v.strVar || '').trim(), geoVar: (v.geoVar || '').trim(), n: Math.min(100, Math.max(1, Number(v.n) || 10)), mqtt: mq, deviceId: (v.deviceId || p.deviceId || '').trim() };
  if (!p.connKey) { toast('Set a connection key first'); return; }
  if (mq && !cfg.deviceId) { toast('MQTT needs the physical device ID (client ID)'); return; }
  if (!cfg.floatVar) { toast('Pick a float variable to test with'); return; }
  const groups = v.groups || {};
  const tests = suiteTests(cfg).filter((t) => groups[t.g]);
  if (!tests.length) { toast('Turn on at least one group'); return; }
  Object.assign(TS, { transport: mq ? 'mqtt' : 'http', mqttDown: false, running: true, stop: false, results: tests.map((t) => ({ t, status: 'queued' })), startedAt: Date.now(), endedAt: 0, done: 0, total: tests.length });
  drawSuite(); renderRail();
  for (const r of TS.results) {
    if (TS.stop) { r.status = 'skip'; r.note = 'Stopped'; continue; }
    const t = r.t;
    r.status = 'running'; drawSuite();
    const meta = { section: 'd-test', label: t.name };
    const ctx = { t0: Date.now(), nodeId: p.nodeId, meta,
      dev: (path, body) => mq ? mqttDev('suite', path, body, meta) : call('device', path, body, meta),
      api: (path, body) => call('platform', path, body, { section: 'd-test', label: t.name }) };
    try {
      if (t.needs) Object.assign(r, { status: 'skip', note: t.needs });
      else if (mq && TS.mqttDown && !t.connect) Object.assign(r, { status: 'skip', note: 'Not connected to the MQTT broker' });
      else if (t.platform && !(p.apiKey && p.nodeId)) Object.assign(r, { status: 'skip', note: 'Needs an API key and node ID in the profile' });
      else if (t.run) Object.assign(r, await t.run(ctx));
      else {
        const e = mq ? await mqttDev('suite', t.path, t.body(), meta) : await call('device', t.path, t.body(), { ...meta, secret: t.secret });
        const reason = errText(e);
        r.e = e; r.ms = e.res && e.res.elapsedMs;
        if (t.expect === 'probe') Object.assign(r, { status: 'info', note: e.ok ? 'Accepted' : `Refused: ${reason}` });
        else if (t.expect === 'accept') Object.assign(r, { status: e.ok ? 'pass' : 'fail', note: e.ok ? 'Accepted' : reason });
        else Object.assign(r, { status: !e.ok && e.res.status ? 'pass' : 'fail', note: e.ok ? 'Accepted, but should have been refused' : reason });
      }
    } catch (err) { Object.assign(r, { status: 'fail', note: String(err.message || err) }); }
    if (r.e && r.ms == null) r.ms = r.e.res && r.e.res.elapsedMs;
    TS.done++; drawSuite();
  }
  if (mq) invoke('mqtt_disconnect', { sid: 'suite' }).catch(() => {});
  TS.running = false; TS.endedAt = Date.now();
  drawSuite(); renderRail();
  const c = suiteCounts(); toast(`Suite finished: ${c.pass} passed, ${c.fail} failed`);
}
function suiteCounts() { const c = { pass: 0, fail: 0, info: 0, skip: 0 }; for (const r of TS.results) if (c[r.status] != null) c[r.status]++; return c; }
const SUITE_LABEL = { pass: 'Pass', fail: 'Fail', info: 'Info', skip: 'Skipped', queued: 'Queued', running: 'Running' };
const EXPECT_LABEL = { accept: 'Accepted', reject: 'Refused', probe: 'Observe' };
function suiteReport() {
  const p = prof(); const c = suiteCounts();
  const mq = TS.transport === 'mqtt';
  const lines = [`# Anedya device submission test (${mq ? 'MQTT' : 'HTTP'})`, '', `Host: ${mq ? `mqtts://${mqttHost()}:8883` : devHost()}  `, ...(mq ? [`Client ID: ${(vals('d.test').deviceId || p.deviceId || '')}  `] : []), `Node: ${p.nodeId || 'unknown'}  `, `Run: ${new Date(TS.startedAt).toISOString()}  `, `Result: ${c.pass} pass, ${c.fail} fail, ${c.info} info, ${c.skip} skipped`, '',
    `| # | Group | Test | Expected | Result | ${mq ? 'Reply' : 'HTTP'} | ms | Detail |`, '|---|---|---|---|---|---|---|---|'];
  TS.results.forEach((r, i) => lines.push(`| ${i + 1} | ${SUITE_GROUPS.find((g) => g[0] === r.t.g)[1]} | ${r.t.name} | ${EXPECT_LABEL[r.t.expect]} | ${SUITE_LABEL[r.status]} | ${r.e && r.e.res ? (mq ? r.e.res.statusText || 'none' : r.e.res.status || 'ERR') : ''} | ${r.ms ?? ''} | ${String(r.note || '').replace(/\|/g, '\\|')} |`));
  return lines.join('\n');
}
function showInLog(e) { if (!e) return; selectedLog = e.id; if (!S.logOpen) { S.logOpen = true; applyLog(); renderHead(); saveState(); } renderLog(); }
function drawSuite() {
  const box = $('#suiteBox'); if (!box) return; clear(box);
  if (!TS.results.length) { box.append(h('p.empty-note', 'No run yet. Pick a variable, choose the groups and press Run suite.')); return; }
  const c = suiteCounts();
  const elapsed = ((TS.endedAt || Date.now()) - TS.startedAt) / 1000;
  box.append(h('div.suite-sum',
    h('div.ss', h('div.k', 'Passed'), h('div.v.good', c.pass)),
    h('div.ss', h('div.k', 'Failed'), h('div.v', { class: c.fail ? 'bad' : '' }, c.fail)),
    h('div.ss', h('div.k', 'Observed'), h('div.v', c.info)),
    h('div.ss', h('div.k', 'Skipped'), h('div.v.dim', c.skip)),
    h('div.ss', h('div.k', TS.running ? 'Progress' : 'Took'), h('div.v', TS.running ? `${TS.done}/${TS.total}` : `${elapsed.toFixed(1)} s`))),
    h('div.suite-bar', h('i', { style: `width:${(TS.done / TS.total) * 100}%` })));
  const tb = h('tbody');
  let lastG = null;
  TS.results.forEach((r, i) => {
    if (r.t.g !== lastG) { lastG = r.t.g; tb.append(h('tr.grp', h('td', { colspan: 6 }, SUITE_GROUPS.find((g) => g[0] === r.t.g)[1]))); }
    tb.append(h('tr', { class: (r.e ? 'click ' : '') + `st-${r.status}`, title: r.e ? 'Show this request in the call log' : '', onclick: () => showInLog(r.e) },
      h('td.n', i + 1),
      h('td.nm', r.t.name),
      h('td.ex', EXPECT_LABEL[r.t.expect]),
      h('td', h('span.res', { class: r.status }, SUITE_LABEL[r.status])),
      h('td.mono', r.e && r.e.res ? `${(r.e.transport === 'mqtt' ? r.e.res.statusText || 'no reply' : r.e.res.status) || 'ERR'}${r.ms != null ? ` · ${r.ms} ms` : ''}` : r.ms != null ? `${r.ms} ms` : ''),
      h('td.det', r.note || '')));
  });
  box.append(h('table.stab', h('thead', h('tr', h('th', '#'), h('th', 'Test'), h('th', 'Expected'), h('th', 'Result'), h('th', TS.transport === 'mqtt' ? 'Reply' : 'HTTP'), h('th', 'Detail'))), tb));
  if (!TS.running) box.append(h('div.actions', h('button.btn.sm', { onclick: () => copy(suiteReport(), 'Report copied as Markdown') }, icon('copy'), 'Copy report'),
    h('button.btn.sm', { onclick: () => copy(JSON.stringify(TS.results.map((r) => ({ group: r.t.g, test: r.t.name, expected: r.t.expect, result: r.status, transport: TS.transport, status: r.e && r.e.res ? (r.e.transport === 'mqtt' ? r.e.res.statusText || null : r.e.res.status) : null, ms: r.ms ?? null, detail: r.note || '', request: r.e && r.e.res ? r.e.res.requestBody : null, response: r.e && r.e.res ? r.e.res.responseBody : null })), null, 2), 'Results copied as JSON') }, icon('copy'), 'Copy JSON')));
}
const SUITE_VARS_ASKED = new Set();
PAGES['d-test'] = () => {
  const v = vals('d.test');
  v.groups ||= Object.fromEntries(SUITE_GROUPS.map(([k, , on]) => [k, on]));
  v.n ??= '10';
  v.transport ||= 'http';
  const mq = v.transport === 'mqtt';
  const known = VARS[prof().id] || [];
  if (!v.floatVar && known.length) { v.floatVar = (known.find((x) => /float|number/i.test(x.type)) || {}).variable || ''; v.strVar ??= (known.find((x) => /string/i.test(x.type)) || {}).variable || ''; v.geoVar ??= (known.find((x) => /geo/i.test(x.type)) || {}).variable || ''; }
  if (!VARS[prof().id] && prof().apiKey && !SUITE_VARS_ASKED.has(prof().id)) { SUITE_VARS_ASKED.add(prof().id); getVariables().then((l) => { if (S.page === 'd-test' && l.length && !v.floatVar) renderPage(); }).catch(() => {}); }
  const dl = h('datalist#suiteVars', known.map((x) => h('option', { value: x.variable }, `${x.name || x.variable} (${x.type})`)));
  const groups = h('div.suite-groups', SUITE_GROUPS.map(([k, label]) => h('label.check', h('input', { type: 'checkbox', checked: !!v.groups[k], onchange: (e) => { v.groups[k] = e.target.checked; saveState(); renderPage(); } }), label)));
  const fm = fieldMap('d.test', [
    { k: 'floatVar', label: 'float variable', req: true, ph: 'temperature', hint: 'Every data test writes to this variable' },
    { k: 'strVar', label: 'string variable', ph: 'optional' },
    { k: 'geoVar', label: 'geo variable', ph: 'optional' },
    { k: 'n', label: 'latency samples', t: 'num', cap: mq ? 'publishes' : 'requests' },
    ...(mq ? [{ k: 'deviceId', label: 'device ID', req: true, from: 'deviceId', hint: 'Physical device ID: the MQTT client ID and username' }] : [])]);
  for (const k of ['floatVar', 'strVar', 'geoVar']) { const inp = fm.querySelectorAll('.cell')[['floatVar', 'strVar', 'geoVar'].indexOf(k)]?.querySelector('input'); if (inp) inp.setAttribute('list', 'suiteVars'); }
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Transport' }, [['http', 'HTTP'], ['mqtt', 'MQTT']].map(([k, l]) => h('button', { 'aria-pressed': String(v.transport === k), disabled: TS.running, onclick: () => { v.transport = k; saveState(); renderPage(); } }, l)));
  const who = mq ? h('p.bench-who', prof().connKey ? ['Connecting as ', h('b', v.deviceId || prof().deviceId || 'no device ID'), ` to mqtts://${mqttHost()}:8883`] : h('span.nomatch', 'No connection key in this profile.')) : h('p.bench-who', prof().connKey ? ['Acting as ', h('b', (nodeById(prof().nodeId) || {}).node_name || short(prof().nodeId) || 'this connection key'), ` on ${devHost()}`] : h('span.nomatch', 'No connection key in this profile.'));
  const run = h('button.btn.primary', { onclick: () => { if (TS.running) { TS.stop = true; run.disabled = true; return; } runSuite().then(() => { if (S.page === 'd-test') renderPage(); }); renderPage(); } }, icon(TS.running ? 'stop' : 'play'), TS.running ? 'Stop' : 'Run suite');
  const el = h('div', ...pageHead('d-test', 'Device test suite', mq
      ? 'Runs device submissions over MQTT the way the Anedya SDK does: TLS on port 8883, the physical device ID as client ID and username, the connection key as password. Each publish carries a reqId and waits for its reply on the response or errors topic. Same checks as HTTP: authentication, data, logs and events, malformed input, round trip through the platform API, and latency.'
      : 'Runs the device HTTP API through a fixed set of checks: authentication, data, logs and events, malformed input, round trip through the platform API, and latency. Each request lands in the call log; click a result to see its exact bytes.'),
    h('div.suite-opts', h('span.k', 'Transport'), seg),
    who,
    h('p.suite-warn', 'The suite writes real points and logs to this node. Run it against a test node, not one whose data matters. Timestamp edge cases are off by default because a future timestamp hides newer values in data/latest for an hour.'),
    dl, fm, h('div.suite-opts', h('span.k', 'Groups'), groups),
    h('div.actions', run, TS.running ? h('span.muted', 'Running…') : null),
    h('div#suiteBox'));
  setTimeout(drawSuite, 0);
  return el;
};

/* ================================================================ platform API explorer (generated from the OpenAPI reference) */

let explorerQuery = '';
// Search boxes start empty on every profile switch.
function resetSearches() { nodeQuery = ''; nodeSel = 0; explorerQuery = ''; for (const st of Object.values(opUI)) if (st && typeof st === 'object' && 'q' in st) st.q = ''; }
const explorerOpen = new Set();
function schemaFields(op) {
  const props = (op.body && op.body.props) || {}; const req = new Set(op.body.req || []);
  const ex = op.example || {};
  return Object.entries(props).map(([k, s]) => {
    const f = { k, req: req.has(k), desc: s.desc, hint: s.desc ? s.desc.slice(0, 140) : null, schema: s };
    if (s.enum) Object.assign(f, { t: 'sel', opts: ['', ...s.enum], cap: s.type });
    else if (s.type === 'boolean') Object.assign(f, { t: 'bool', hint: s.desc ? s.desc.slice(0, 90) : k });
    else if (s.type === 'integer' || s.type === 'number') {
      const isTime = /^(from|to|timestamp|deploymentStart|deploymentExpiry|issuedAfter|issuedBefore)$/.test(k);
      const secs = isTime && op.path === '/v1/data/getData';
      Object.assign(f, { t: isTime ? 'ts' : 'num', cap: isTime ? (secs ? 'unix s' : 'ms') : s.type, unit: secs ? 's' : 'ms', back: isTime && k === 'from' ? [['1h', 3600], ['24h', 86400]] : null, def: s.def != null ? String(s.def) : undefined });
    }
    else if (s.type === 'array' && s.items && ['string', 'integer'].includes(s.items.type)) Object.assign(f, { t: 'list', cap: 'list, comma separated', ph: /node/i.test(k) ? 'node IDs' : '' });
    else if (s.type === 'object' || s.type === 'array' || s.type === 'any') Object.assign(f, { t: 'json', full: true, cap: 'JSON', def: JSON.stringify(ex[k] ?? (s.type === 'array' ? [] : {}), null, 2) });
    else Object.assign(f, { t: 'text', cap: s.fmt || s.type });
    if (/^(nodeid|nodeId|node|parentId)$/.test(k)) f.from = 'nodeId';
    if (k === 'nodes') f.from = 'nodeId';
    if (k === 'deviceid' || k === 'preauth_id') f.from = 'deviceId';
    return f;
  });
}
function schemaBuild(op, fields) {
  return (v) => {
    const out = {};
    for (const f of fields) {
      let x = v[f.k];
      if (x === undefined || x === '' || (f.t === 'bool' && x === undefined)) continue;
      if (f.t === 'num' || f.t === 'ts') x = Number(x);
      else if (f.t === 'list') { x = list(x); if (f.schema.items.type === 'integer') x = x.map(Number); if (!x.length) continue; }
      else if (f.t === 'json') { x = jsonOr(x, undefined); if (x === undefined) continue; }
      else if (f.t === 'bool') x = !!x;
      out[f.k] = x;
    }
    return out;
  };
}
PAGES.explorer = () => {
  const cat = window.PLATFORM_CATALOG || [];
  const input = h('input.search-input', { type: 'search', placeholder: 'Filter endpoints by name, path or group…', value: explorerQuery, 'aria-label': 'Filter endpoints' });
  const list = h('div');
  const draw = () => {
    clear(list);
    const q = explorerQuery.toLowerCase();
    const groups = new Map();
    for (const op of cat) {
      if (q && !`${op.title} ${op.path} ${op.tag}`.toLowerCase().includes(q)) continue;
      if (!groups.has(op.tag)) groups.set(op.tag, []); groups.get(op.tag).push(op);
    }
    let gi = 0;
    for (const [tag, ops] of groups) {
      gi++;
      list.append(h('h2.group', h('span.n', `${secNo('explorer')}.${gi}`), tag));
      ops.forEach((op, oi) => {
        const id = 'x.' + op.id; const n = `${secNo('explorer')}.${gi}.${oi + 1}`;
        const open = explorerOpen.has(id) || (q && ops.length <= 3);
        const row = h('button.ep', { 'aria-expanded': String(open), onclick: () => { open ? explorerOpen.delete(id) : explorerOpen.add(id); draw(); } },
          h('span.n', n), h('span.tt', op.title), h('span.verb', op.method), h('code', op.path));
        list.append(row);
        if (open) {
          const fields = schemaFields(op);
          list.append(h('div.ep-body', h('p.op-note', op.desc), opBlock({ id, n, title: op.title, target: 'platform', path: op.path, fields, build: schemaBuild(op, fields) })));
        }
      });
    }
    if (!groups.size) list.append(h('p.empty-note', 'No endpoint matches.'));
  };
  input.addEventListener('input', () => { explorerQuery = input.value; draw(); });
  draw();
  return h('div', ...pageHead('explorer', 'Platform API', `All ${cat.length} endpoints from the Anedya Platform API reference, with field maps built from the published schemas. Node fields default to the profile's node.`),
    h('div.searchbar', icon('search'), input), list);
};

/* ================================================================ raw request */

PAGES.raw = () => h('div', ...pageHead('raw', 'Raw request', 'Send any path to the device or platform host with the active profile\'s credentials.'),
  (() => {
    const v = vals('raw'); v.target ??= 'platform'; v.path ??= '/v1/node/list'; v.body ??= '{\n  "limit": 10\n}';
    const def = { id: 'raw.op', n: '', title: 'Request', fields: [], build: () => ({}) };
    const el = h('div');
    const draw = () => {
      clear(el);
      el.append(fieldMap('raw', [{ k: 'target', t: 'sel', opts: ['platform', 'device'], cap: v.target === 'device' ? devHost() : apiHost() }, { k: 'path', wide: true, req: true }, { k: 'body', t: 'json', full: true }], () => {}),
        h('div.actions', h('button.btn.primary', { onclick: async (e) => {
          let body; try { body = jsonOr(v.body, {}); } catch (err) { toast('Body is not valid JSON'); return; }
          e.currentTarget.classList.add('busy');
          const r = await call(v.target, v.path, body, { section: 'raw' });
          def.last = r; draw();
        } }, icon('send'), 'Send')), def.last ? resultView(def.last) : null);
    };
    draw(); return el;
  })());

/* ================================================================ profiles */

PAGES.profiles = () => {
  const p = prof();
  const secretCell = (k, label, ph) => {
    const inp = h('input', { type: 'password', value: p[k] || '', placeholder: ph, spellcheck: 'false', autocomplete: 'off', oninput: (e) => { p[k] = e.target.value.trim(); saveState(); renderHead(); } });
    return h('div.cell.wide', h('div.cell-top', h('span.f', label), h('span.t', 'secret')), h('div.secret-wrap', inp, h('button', { type: 'button', title: 'Show or hide', 'aria-label': `Show or hide ${label}`, onclick: () => inp.type = inp.type === 'password' ? 'text' : 'password' }, icon('eye'))));
  };
  const textCell = (k, label, ph, cap, wide) => h('div.cell', { class: wide ? 'wide' : '' }, h('div.cell-top', h('span.f', label), h('span.t', cap || '')),
    h('input', { value: p[k] || '', placeholder: ph, spellcheck: 'false', oninput: (e) => { p[k] = e.target.value.trim(); saveState(); renderHead(); if (k === 'name') renderHead(); } }));
  return h('div', ...pageHead('profiles', 'Profiles & keys', 'One profile per board or project. Everything is stored only on this machine, in a file readable by your user alone.'),
    h('div.fmap',
      textCell('name', 'profile name', 'Bench board', '', true),
      textCell('region', 'region', 'ap-in-1', 'default ap-in-1'),
      textCell('deviceHost', 'device host', devHost(), 'override'),
      textCell('platformHost', 'platform host', apiHost(), 'override'),
      textCell('mqttHost', 'MQTT broker', mqttHost(), 'override, port 8883'),
      secretCell('apiKey', 'API key', 'Platform API key from Project > API keys'),
      secretCell('connKey', 'connection key', 'Node connection key'),
      textCell('nodeId', 'node ID', 'UUID', 'for platform calls', true),
      textCell('deviceId', 'physical device ID', 'UUID the firmware uses', 'for bind', true),
      secretCell('bindingSecret', 'binding secret', 'Node binding key')),
    h('div.prof-bar',
      h('button.btn', { onclick: () => { const n = DEFAULT_PROFILE(); n.name = `Profile ${S.profiles.length + 1}`; S.profiles.push(n); S.active = n.id; resetSearches(); saveState(); renderHead(); go('profiles'); } }, icon('plus'), 'New profile'),
      h('button.btn', { onclick: () => { const n = { ...JSON.parse(JSON.stringify(p)), id: uid(), name: p.name + ' copy' }; S.profiles.push(n); S.active = n.id; resetSearches(); saveState(); renderHead(); go('profiles'); } }, icon('copy'), 'Duplicate'),
      S.profiles.length > 1 ? h('button.btn.danger', { onclick: (e) => { if (e.currentTarget.dataset.c !== '1') { e.currentTarget.dataset.c = '1'; e.currentTarget.lastChild.textContent = 'Confirm delete'; return; } S.profiles = S.profiles.filter((x) => x !== p); S.active = S.profiles[0].id; resetSearches(); saveState(); renderHead(); go('profiles'); } }, icon('trash'), 'Delete profile') : null,
      h('span.saved#savedNote', '')));
};

/* ================================================================ boot */

async function boot() {
  try { const st = await invoke('load_store', { name: 'state' }); if (st && st.profiles && st.profiles.length) S = { ...S, ...st }; } catch (e) { console.warn(e); }
  try { const nc = await invoke('load_store', { name: 'nodes' }); if (nc && typeof nc === 'object') NODES = nc; } catch (e) { console.warn(e); }
  if (!S.active || !S.profiles.find((p) => p.id === S.active)) S.active = S.profiles[0].id;
  if (!PAGES[S.page]) S.page = 'dash';
  if (PREVIEW && location.hash.length > 1) {
    const [pg, arg] = decodeURIComponent(location.hash.slice(1)).split(':');
    S.page = pg; if (/^dark$/.test(new URLSearchParams(location.search).get('theme') || '')) S.theme = 'dark';
    if (pg === 'node') { Mock.init(); S.pageArg = Mock.nodes[Number(arg) || 0].nodeid; nodeCache().list = Mock.nodes.slice(); nodeCache().syncedAt = Date.now(); }
  }
  applyTheme(); applyLog(); renderHead(); renderRail(); renderLog(); renderPage();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); renderHead(); });
  $('#profileSel').addEventListener('change', (e) => { S.active = e.target.value; resetSearches(); saveState(); renderHead(); renderRail(); renderPage(); });
  $('#themeBtn').addEventListener('click', () => { S.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; applyTheme(); renderHead(); saveState(); });
  $('#logBtn').addEventListener('click', () => { S.logOpen = !S.logOpen; applyLog(); renderHead(); saveState(); });
  $('#logClear').addEventListener('click', () => { LOG.length = 0; selectedLog = null; renderLog(); renderRail(); });
  upStart();
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (S.page !== 'nodes') go('nodes'); else $('.search-input') && $('.search-input').focus(); }
  });
}

/* ================================================================ preview mock (browser only, never used inside the app) */

/* ================================================================ updates */
// Checks GitHub for a newer release a few seconds after start and every six hours.
// On Ubuntu (installed from the .deb) it installs the update itself; elsewhere it links the release.
const UP = { info: null, check: null, err: '', checking: false, busy: false, stage: '', got: 0, total: 0, done: '', hidden: false };
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
async function upInfo() { try { UP.info = await invoke('update_info'); } catch (e) { UP.info = null; } return UP.info; }
async function upCheck(quiet) {
  if (UP.checking || UP.busy) return;
  UP.checking = true; UP.err = ''; upDraw();
  try { await upInfo(); UP.check = await invoke('update_check'); S.updateChecked = Date.now(); saveState(); }
  catch (e) { UP.err = String(e); if (!quiet) toast('Update check failed'); }
  UP.checking = false; upDraw();
}
async function upInstall() {
  if (UP.busy) return;
  Object.assign(UP, { busy: true, err: '', stage: 'download', got: 0, total: UP.check ? UP.check.size : 0, done: '' }); upDraw();
  try { UP.done = await invoke('update_install'); UP.stage = 'done'; }
  catch (e) { UP.err = String(e); UP.stage = ''; }
  UP.busy = false; upDraw();
}
function upDraw() {
  renderUpBanner();
  if (S.page === 'updates') { const b = $('#upBody'); if (b) b.replaceWith(upBody()); }
}
const upAvailable = () => UP.check && UP.check.newer;
const upCanInstall = () => UP.info && UP.info.kind !== 'manual' && UP.check && UP.check.package;
function upAction(primary) {
  const c = UP.check;
  if (UP.stage === 'done') return h('button.btn.primary', { class: primary ? '' : 'sm', onclick: () => invoke('update_restart') }, `Restart into ${UP.done}`);
  if (upCanInstall()) return h('button.btn.primary', { class: (primary ? '' : 'sm') + (UP.busy ? ' busy' : ''), disabled: UP.busy, onclick: () => { if (S.page !== 'updates') go('updates'); upInstall(); } }, UP.info.kind === 'deb' ? 'Update now' : 'Install the Ubuntu package');
  return h('button.btn.primary', { class: primary ? '' : 'sm', onclick: () => invoke('update_open', { url: c.url }).catch((e) => toast(String(e))) }, 'Open the download page');
}
function renderUpBanner() {
  let b = $('#upBanner');
  const show = upAvailable() && !UP.hidden && S.page !== 'updates' && S.updateSkip !== UP.check.latest;
  if (!show) { if (b) b.remove(); return; }
  const nb = h('div.up-banner#upBanner', { role: 'status' },
    h('div', h('b', `Anedya Suite ${UP.check.latest} is available`), h('span.muted', `You have ${UP.check.current}`)),
    h('div.up-acts', upAction(false), h('button.btn.sm', { onclick: () => go('updates') }, "What's new"),
      h('button.btn.sm.ghost', { onclick: () => { UP.hidden = true; renderUpBanner(); } }, 'Later')));
  if (b) b.replaceWith(nb); else document.body.append(nb);
}
function upProgress() {
  const steps = [['download', 'Download'], ['verify', 'Check'], ['auth', 'Password and install'], ['done', 'Done']];
  const at = steps.findIndex(([k]) => k === UP.stage);
  const pct = UP.total ? Math.min(100, Math.round((UP.got / UP.total) * 100)) : 0;
  const line = UP.stage === 'download' ? `Downloading ${mb(UP.got)}${UP.total ? ` of ${mb(UP.total)}` : ''}`
    : UP.stage === 'verify' ? 'Checking the download against its checksum'
    : UP.stage === 'auth' ? 'Enter your password in the system dialog. apt then installs the update and anything it needs.'
    : UP.stage === 'done' ? `Version ${UP.done} is installed. Restart to use it.` : '';
  return h('div.up-prog',
    h('ol.up-steps', steps.map(([k, l], i) => h('li', { class: i < at ? 'past' : i === at ? 'now' : '' }, l))),
    UP.stage === 'download' ? h('div.up-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, h('i', { style: { width: `${pct}%` } })) : null,
    h('p.up-line', line));
}
function upBody() {
  const i = UP.info, c = UP.check;
  const box = h('div#upBody');
  const kind = !i ? '' : i.kind === 'deb' ? 'Installed from the Ubuntu package. Updates install themselves after you confirm with your password.'
    : i.kind === 'local' ? 'This copy was installed from source. Installing the Ubuntu package once makes later updates automatic.'
    : 'On this system the app tells you about new versions and opens the download page.';
  box.append(h('div.up-now',
    h('div', h('div.up-ver', i ? i.version : '…'), h('div.muted', 'installed')),
    h('div.up-kind', kind),
    h('button.btn', { class: UP.checking ? 'busy' : '', disabled: UP.checking || UP.busy, onclick: () => upCheck(false) }, icon('sync'), UP.checking ? 'Checking…' : 'Check now')));
  if (UP.err) box.append(h('div.errata', h('b', UP.busy ? 'Update failed' : 'Problem'), h('span', { style: { whiteSpace: 'pre-wrap' } }, UP.err)));
  if (c) {
    const pub = Date.parse(c.published); const when = pub ? `released ${fmtTime(pub).slice(0, 10)}, ${ago(pub)}` : '';
    box.append(h('section.panel.up-rel',
      h('div.up-rel-head', h('div', h('h3', c.newer ? `Version ${c.latest} is available` : `You're up to date`), h('span.muted', c.newer ? when : `${c.latest} is the latest release${when ? ', ' + when : ''}`)),
        c.newer || UP.stage === 'done' ? upAction(true) : null),
      c.newer && !c.package && i && i.kind !== 'manual' ? h('p.muted', 'This release has no Ubuntu package yet. Its build may still be running; check again in a few minutes.') : null,
      UP.stage ? upProgress() : null,
      c.newer && c.notes ? h('div.up-notes', h('h4', "What's new"), h('pre', c.notes.replace(/^#+\s*/gm, '').replace(/^\s*[*-]\s+/gm, '• ').replace(/\*\*(.+?)\*\*/g, '$1').replace(/https:\/\/github\.com\/\S+\/compare\/(\S+)/g, '$1'))) : null,
      c.newer && S.updateSkip !== c.latest && UP.stage !== 'done' ? h('button.btn.sm.ghost', { onclick: () => { S.updateSkip = c.latest; saveState(); toast(`Won't remind you about ${c.latest}`); upDraw(); } }, 'Skip this version') : null));
  }
  box.append(h('div.newkey',
    h('h4', 'Check automatically'),
    h('label.check', h('input', { type: 'checkbox', checked: S.updateAuto !== false, onchange: (e) => { S.updateAuto = e.target.checked; saveState(); } }), 'Look for a new version when the app starts and every six hours'),
    S.updateChecked ? h('p.muted', `Last checked ${ago(S.updateChecked)}.`) : null));
  box.append(upTokenBox());
  return box;
}
function upTokenBox() {
  const i = UP.info || {};
  const inp = h('input.mono', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'GitHub token' });
  const save = async (t) => { try { await invoke('update_set_token', { token: t }); toast(t ? 'Token saved' : 'Token removed'); await upInfo(); upCheck(true); } catch (e) { toast(String(e)); } };
  const status = i.token === 'saved' ? 'Using the token saved on this computer.' : i.token === 'gh' ? 'Using your GitHub CLI login.' : 'No token yet. The repository is private, so the update check needs one.';
  return h('div.newkey',
    h('h4', 'GitHub access'),
    h('p.muted', `Releases come from ${i.repo || 'GitHub'}, which is private. Create a fine-grained token on GitHub (Settings, Developer settings, Personal access tokens) with read access to Contents on that repository, and paste it here. It is stored on this computer only, readable by your user, and sent only to GitHub.`),
    h('p', status),
    h('div.proj-row', inp, h('button.btn.primary', { onclick: () => inp.value.trim() ? save(inp.value.trim()) : toast('Paste a token first') }, 'Save token'),
      i.token === 'saved' ? h('button.btn', { onclick: () => save('') }, 'Remove') : null));
}
PAGES.updates = () => {
  if (!UP.info) upInfo().then(upDraw);
  if (!UP.check && !UP.checking && !UP.err) setTimeout(() => upCheck(true), 0);
  setTimeout(renderUpBanner, 0);
  return h('div', ...pageHead('updates', 'Updates', 'New versions come from the suite\'s GitHub releases.'), upBody());
};
function upStart() {
  if (window.__TAURI__ && window.__TAURI__.event) window.__TAURI__.event.listen('update-progress', (e) => {
    const p = e.payload || {}; UP.stage = p.stage === 'auth' ? 'auth' : p.stage; UP.got = p.got || UP.got; UP.total = p.total || UP.total;
    if (p.stage === 'download' || p.stage === 'verify' || p.stage === 'auth') upDraw();
  });
  const tick = () => { if (S.updateAuto !== false) upCheck(true); };
  setTimeout(tick, 4000); setInterval(tick, 6 * 3600e3);
}

const Mock = {
  nodes: null,
  init() {
    if (this.nodes) return;
    const sites = ['Pune plant', 'Chakan line 3', 'Nashik warehouse', 'Bengaluru lab', 'Hosur cold room', 'Ahmedabad solar'];
    const kinds = [['Modem gateway', 'Cellular gateway, Modbus RTU to cloud'], ['Solar inverter', 'Grid-tie inverter monitor'], ['Chiller unit', 'Chiller remote unit, ESP32-S3'], ['Air quality', 'Indoor air quality node, PM2.5 and CO2'], ['PLC bridge', 'PLC data bridge over Modbus TCP']];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const hex = (n) => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');
    const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
    this.nodes = Array.from({ length: 64 }, (_, i) => {
      const [k, d] = kinds[i % kinds.length]; const site = sites[Math.floor(rnd() * sites.length)];
      return { nodeid: uuid(), node_name: `${k} ${String(i + 1).padStart(2, '0')}`, node_desc: `${d}. ${site}.`, deviceId: uuid(), bindingstatus: rnd() > 0.2, connectionKey: hex(32), nodebindingkey: hex(16), created: Date.now() - Math.floor(rnd() * 3e10), modified: Date.now() - Math.floor(rnd() * 5e8), tags: [{ key: 'site', value: site.split(' ')[0].toLowerCase() }, { key: 'fw', value: `1.${Math.floor(rnd() * 6)}.${Math.floor(rnd() * 9)}` }], _online: rnd() > 0.3 };
    });
  },
  respond(path, body) {
    this.init();
    const ok = (o) => ({ success: true, error: '', reasonCode: '', ...o });
    const n0 = this.nodes;
    switch (path) {
      case '/v1/node/list': return ok({ nodes: n0.map((n) => n.nodeid), totalCount: n0.length, currentCount: n0.length, offset: n0.length });
      case '/v1/node/details': return ok({ data: Object.fromEntries(n0.filter((n) => body.nodes.includes(n.nodeid)).map((n) => [n.nodeid, n])) });
      case '/v1/health/status': return ok({ data: Object.fromEntries(n0.filter((n) => body.nodes.includes(n.nodeid)).map((n) => [n.nodeid, { online: n._online, lastHeartbeat: Date.now() - (n._online ? 40e3 : 9e6) }])) });
      case '/v1/variables/list': return ok({ nodeparams: [['temperature', 'Temperature', 'float'], ['humidity', 'Humidity', 'float'], ['pv_power', 'PV power', 'float'], ['location', 'Location', 'geo'], ['pm25', 'PM2.5', 'float'], ['co2', 'CO2', 'float'], ['rssi', 'Signal strength', 'float'], ['grid_voltage', 'Grid voltage', 'float'], ['door_open', 'Door open', 'float'], ['legacy_temp2', 'Old probe 2', 'float'], ['battery_mv', 'Battery', 'float']].map(([variable, name, type], i) => ({ variableId: String(i), variable, name, type, ttldays: 365, desc: '' })), totalCount: 11 });
      case '/v1/data/latest': if (body.nodes.length > 1) {
        const cov = { temperature: 3, humidity: 3, pv_power: 5, location: 9, pm25: 2, co2: 2, rssi: 1, grid_voltage: 7, door_open: 40, legacy_temp2: 0, battery_mv: 0 }[body.variable] ?? 3;
        const old = body.variable === 'battery_mv';
        const out = {}; body.nodes.forEach((id, i) => { const nn = n0.find((x) => x.nodeid === id); if (old && i < 3) out[id] = { timestamp: Math.floor(Date.now() / 1000) - 40 * 86400, value: 3700 }; else if (cov && nn && nn._online && i % cov === 0) out[id] = { timestamp: Math.floor(Date.now() / 1000) - ((i * 977) % 7200), value: 22.5 }; }); return ok({ data: out }); }
      {
        const sub = this.sub.data[body.variable]; if (sub) return ok({ data: [{ node: body.nodes[0], value: sub.value, timestamp: sub.timestamp }], count: 1 });
        const age = { temperature: 42e3, humidity: 9e5, pv_power: 3 * 864e5 }[body.variable];
        return age == null ? ok({ data: [], count: 0 }) : ok({ data: [{ node: body.nodes[0], value: +(20 + Math.random() * 10).toFixed(2), timestamp: Date.now() - age }], count: 1 });
      }
      case '/v1/data/getData': {
        if (body.nodes.length > 1) { const per = { temperature: 1440, humidity: 1440, pv_power: 288, location: 24, pm25: 2880, co2: 2880, rssi: 96, grid_voltage: 600, door_open: 2 }[body.variable] ?? 50; const out = {}; for (const id of body.nodes) { const n = Math.min(per * 7, body.limit); out[id] = Array.from({ length: n }, (_, j) => ({ timestamp: Math.floor(Date.now() / 1000) - Math.floor(j * (7 * 86400 / (per * 7))), value: 1 })); } return ok({ data: out, count: 0 }); }
        const pts = []; const step = 60e3; const end = body.to * 1000, start = Math.max(body.from * 1000, end - 864e5);
        for (let t = start; t <= end; t += step) {
          if (t > end - 9e6 && t < end - 7.2e6) continue;
          const hr = (t / 36e5) % 24;
          pts.push({ timestamp: Math.floor(t / 1000), value: +(24 + 4 * Math.sin((hr / 24) * 2 * Math.PI) + Math.sin(t / 7e5) * 0.6 + (Math.random() - 0.5) * 0.4).toFixed(2) });
        }
        return ok({ variable: body.variable, count: pts.length, data: { [body.nodes[0]]: pts.reverse().slice(0, body.limit || 1000) } });
      }
      case '/v1/valuestore/scan': {
        const g = [['fleet-config', 'report_interval', 'float', 8], ['fleet-config', 'mqtt_qos', 'float', 8], ['fleet-config', 'ntp_server', 'string', 15], ['fw-flags', 'enable_modbus_tcp', 'boolean', 1], ['fw-flags', 'ca_bundle', 'binary', 1840]];
        const nn = [['last_boot_reason', 'string', 12], ['slave_map', 'binary', 412], ['calib_offset', 'float', 8]];
        const ns = body.filter ? body.filter.namespace : { scope: 'global' };
        const data = ns.scope === 'global' ? g.map(([id, key, type, size]) => ({ namespace: { scope: 'global', id }, key, type, size }))
          : (ns.id ? [ns.id] : n0.slice(0, 6).map((n) => n.nodeid)).flatMap((id) => nn.map(([key, type, size]) => ({ namespace: { scope: 'node', id }, key, type, size })));
        return ok({ data, count: data.length, next: 0 });
      }
      case '/v1/valuestore/getValue': return ok({ namespace: body.namespace, key: body.key, value: body.key === 'report_interval' ? 30 : body.key === 'last_boot_reason' ? 'POWERON_RESET' : 'pool.ntp.org', type: 'string', modified: Date.now() - 3.6e6 });
      case '/v1/commands/list': return ok({ totalCount: 14, data: [{ commandId: 'c1', nodeId: body.filter.nodeId || n0[0].nodeid, command: 'reboot', status: 'success', issuedAt: Date.now() - 7.2e6, data: '' }, { commandId: 'c2', nodeId: body.filter.nodeId || n0[3].nodeid, command: 'set_interval', status: 'pending', issuedAt: Date.now() - 6e5, data: '30' }], count: 2 });
      case '/v1/logs/getLogs': return ok({ data: [...this.sub.logs.map((l) => ({ log: l.log, timestamp: l.timestamp })), ...['I (312) gw: modem ready, RSSI -71', 'I (1840) anedya: bound, time synced', 'W (60210) modbus: slave 3 timeout, retrying', 'I (60450) anedya: submitData 12 points ok'].map((log, i) => ({ log, timestamp: (this.t0 ||= Date.now()) - (4 - i) * 61000 }))], count: 4 });
      case '/v1/node/child/list': return ok({ data: [], count: 0 });
      case '/v1/health/stats': { const out = []; const now = Math.floor(Date.now() / 1000); const seed = body.node.charCodeAt(0) + body.node.charCodeAt(1); const off0 = 60 + (seed % 50), off1 = off0 - 12;
        for (let t = Math.max(body.from, now - 200 * 86400), i = 0; t < now; t += 86400, i++) { const back = Math.floor((now - t) / 86400); if (back <= off0 && back > off1) continue; if ((i * 7 + seed) % 23 === 0) continue; const part = (i * 13 + seed) % 17 === 0 ? 0.4 : (i * 5 + seed) % 11 === 0 ? 0.85 : 1; out.push({ timestamp: t, hbCount: Math.round(2880 * part) }); }
        return ok({ data: out }); }
      case '/v1/assets/list': return ok({ data: [], totalcount: 27, totalstorage: 23475824 });
      case '/v1/deployments/list': return ok({ data: [{ deploymentId: 'd1', status: 'active' }] });
      default: return ok({});
    }
  },
  // Preview-only device API: plausible accept/refuse behaviour so the test suite has something to show.
  sub: { data: {}, logs: [] },
  device(path, body, secret) {
    const no = (code, msg) => [400, { success: false, error: msg, reasonCode: code }];
    if (/wrong/.test(secret)) return [401, { success: false, error: 'invalid connection key', reasonCode: 'auth::invalidkey' }];
    const known = ['temperature', 'humidity', 'pv_power', 'location', 'pm25', 'co2', 'rssi', 'grid_voltage', 'door_open', 'status_text'];
    if (path === '/v1/submitData') {
      if (!Array.isArray(body.data)) return no('data::invalidbody', 'data is required');
      if (body.data.length > 50) return no('data::toomanypoints', 'too many data points');
      for (const d of body.data) {
        if (!known.includes(d.variable)) return no('data::invalidvariable', `variable ${d.variable} not found`);
        if (d.value === undefined) return no('data::invalidvalue', 'value missing');
        if (d.variable !== 'status_text' && d.variable !== 'location' && typeof d.value !== 'number') return no('data::invalidtype', 'value type mismatch');
        this.sub.data[d.variable] = d;
      }
    }
    if (path === '/v1/logs/submitLogs') { for (const l of body.data || []) { if (String(l.log).length > 1024) return no('logs::toolong', 'log too long'); this.sub.logs.push(l); } }
    return [200, { success: true, error: '', reasonCode: '' }];
  },
  async invoke(cmd, args) {
    await new Promise((r) => setTimeout(r, 120 + Math.random() * 200));
    if (cmd === 'load_store') { try { return JSON.parse(localStorage.getItem('as-' + args.name)); } catch { return null; } }
    if (cmd === 'save_store') { try { localStorage.setItem('as-' + args.name, JSON.stringify(args.value)); } catch {} return 'localStorage'; }
    if (cmd === 'anedya_call') {
      const r = args.req; const [status, resp] = r.target === 'device' ? this.device(r.path, r.body || {}, r.secret) : [200, this.respond(r.path, r.body)];
      return { method: 'POST', url: `https://${r.host}${r.path}`, requestHeaders: [['Content-Type', 'application/json'], ['Authorization', r.target === 'device' ? r.secret : 'Bearer ' + r.secret]], requestBody: JSON.stringify(r.body), status, statusText: status === 200 ? 'OK' : 'Error', elapsedMs: 90 + Math.floor(Math.random() * 120), responseHeaders: [], responseBody: JSON.stringify(resp), error: '' };
    }
    if (cmd === 'mqtt_connect') {
      const r = args.req; const url = `mqtts://${r.host}:8883`;
      if (!r.deviceId) return { ok: false, url, clientId: '', elapsedMs: 0, refused: false, error: 'No physical device ID in the profile' };
      if (/wrong/.test(r.secret)) return { ok: false, url, clientId: r.deviceId, elapsedMs: 140, refused: true, error: 'broker refused the connection: NotAuthorized' };
      (this.mq ||= {})[r.sid] = { url, id: r.deviceId, secret: r.secret };
      return { ok: true, url, clientId: r.deviceId, elapsedMs: 260 + Math.floor(Math.random() * 180), refused: false, error: '' };
    }
    if (cmd === 'update_info') return { version: '1.0.0', kind: 'deb', token: 'saved', repo: 'shawrhit-anedya/anedya-suite' };
    if (cmd === 'update_check') return { current: '1.0.0', latest: '1.1.0', newer: true, name: 'v1.1.0', notes: "## What's Changed\n* Ubuntu package with self-update\n* Notes on global ValueStore keys", url: 'https://github.com/shawrhit-anedya/anedya-suite/releases/tag/v1.1.0', published: new Date(Date.now() - 7.2e6).toISOString(), package: 'anedya-suite_1.1.0_amd64.deb', size: 5.4e6 };
    if (cmd === 'update_install') { for (let g = 0; g <= 5.4e6; g += 9e5) { Object.assign(UP, { stage: 'download', got: g, total: 5.4e6 }); upDraw(); await new Promise((r) => setTimeout(r, 120)); } UP.stage = 'auth'; upDraw(); await new Promise((r) => setTimeout(r, 400)); return '1.1.0'; }
    if (cmd === 'update_set_token' || cmd === 'update_restart' || cmd === 'update_open') return null;
    if (cmd === 'mqtt_disconnect') { if (this.mq) delete this.mq[args.sid]; return null; }
    if (cmd === 'mqtt_publish') {
      const r = args.req; const ses = (this.mq || {})[r.sid];
      if (!ses) return { ok: false, url: '', clientId: '', topic: r.topic, reqId: '', requestBody: JSON.stringify(r.payload), elapsedMs: 0, replyTopic: '', reply: '', error: 'MQTT session is not connected' };
      const reqId = r.payload.reqId || Math.random().toString(16).slice(2, 10); const payload = { ...r.payload, reqId };
      const path = Object.keys(MQTT_TOPIC).find((k) => MQTT_TOPIC[k] === r.topic) || '/v1/' + r.topic.replace(/\/json$/, '');
      const { reqId: _, ...body } = payload;
      const [status, resp] = this.device(path, body, ses.secret);
      const pre = `$anedya/device/${ses.id}/`;
      return { ok: status === 200, url: ses.url, clientId: ses.id, topic: pre + r.topic, reqId, requestBody: JSON.stringify(payload), elapsedMs: 40 + Math.floor(Math.random() * 60),
        replyTopic: pre + (status === 200 ? 'response' : 'errors'), reply: JSON.stringify({ reqId, success: status === 200, error: resp.error || '', errCode: status === 200 ? 0 : 4001 }), error: '' };
    }
    throw new Error('preview: ' + cmd);
  },
};
if (PREVIEW) { S.profiles[0].apiKey = 'preview-key'; S.profiles[0].connKey = 'preview-conn'; }

boot();

/* Views: navigation, node page, overview, side panel, motion and colour. Builds on app.js. */

/* ---- navigation: 9 places instead of 20; related pages become tabs */
const GROUPS = {
  vs: { title: 'ValueStore', tabs: [['vs-global', 'Shared'], ['vs-node', 'Per node']] },
  bench: { title: 'Device bench', tabs: [['d-data', 'Data'], ['d-hb', 'Heartbeat'], ['d-logs', 'Logs and events'], ['d-cmd', 'Commands'], ['d-vs', 'ValueStore'], ['d-ota', 'OTA'], ['d-bind', 'Bind'], ['d-sim', 'Telemetry loop'], ['d-test', 'Test suite']] },
  api: { title: 'API', tabs: [['explorer', 'Endpoints'], ['raw', 'Raw request']] },
  settings: { title: 'Settings', tabs: [['profiles', 'Profiles and keys'], ['updates', 'Updates']] },
};
const groupOf = (page) => Object.keys(GROUPS).find((k) => GROUPS[k].tabs.some(([id]) => id === page));
const NAV4 = [
  ['', [['dash', 'Overview', 'grid'], ['nodes', 'Nodes', 'chip'], ['variables', 'Variables', 'chart'], ['vs', 'ValueStore', 'db'], ['commands', 'Commands', 'term'], ['ota', 'Firmware', 'pkg']]],
  ['Tools', [['bench', 'Device bench', 'pulse'], ['api', 'API', 'code']]],
  ['', [['settings', 'Settings', 'key']]],
];
renderRail = function () {
  const rail = clear($('#rail'));
  const pending = ((nodeCache().dash || {}).counts || {}).pending;
  const cur = S.page === 'node' ? 'nodes' : groupOf(S.page) || S.page;
  for (const [title, items] of NAV4) {
    rail.append(title ? h('h2', title) : h('div.rail-gap'));
    for (const [id, label, ic] of items) {
      const running = id === 'bench' && (SIM.timer || TS.running);
      const right = running ? 'running' : id === 'nodes' && nodeCache().list.length ? nodeCache().list.length : id === 'commands' && pending ? `${pending} pending` : null;
      rail.append(h('a', { href: '#', class: cur === id ? 'on' : '', 'aria-current': cur === id ? 'page' : null,
        onclick: (e) => { e.preventDefault(); go(GROUPS[id] ? (S.lastTab || {})[id] || GROUPS[id].tabs[0][0] : id); } }, icon(ic), h('span.tt', label), right != null ? h('span.c', String(right)) : null));
    }
  }
};
function tabStrip(label, tabs, cur, pick) {
  return h('div.tabs4', { role: 'tablist', 'aria-label': label }, tabs.map(([id, t], i) => h('button', { role: 'tab', 'aria-selected': String(id === cur), tabindex: id === cur ? '0' : '-1', onclick: () => pick(id),
    onkeydown: (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; const n = tabs[(i + d + tabs.length) % tabs.length][0]; pick(n); setTimeout(() => { const b = document.querySelector('.tabs4 [aria-selected=true]'); b && b.focus(); }, 0); } }, t)));
}
const _renderPage = renderPage;
renderPage = function () {
  _renderPage();
  document.body.dataset.page = S.page;
  if (S.page === 'ota') { const t = $('#page h1'); if (t) t.textContent = 'Firmware'; }
  const g = groupOf(S.page); if (!g) return;
  (S.lastTab ||= {})[g] = S.page;
  const head = $('#page .page-head'); if (!head) return;
  head.querySelector('h1').textContent = GROUPS[g].title;
  head.after(tabStrip(GROUPS[g].title, GROUPS[g].tabs, S.page, (id) => go(id)));
};

/* ---- side sheet: forms you use now and then open on request */
const sheet4 = h('dialog.sheet4', { 'aria-labelledby': 'sheet4t' }); document.body.append(sheet4);
sheet4.addEventListener('click', (e) => { if (e.target === sheet4) sheet4.close(); });
function openSheet(title, body, note) {
  clear(sheet4).append(h('div.sheet4-in', h('div.sheet4-h', h('h2', { id: 'sheet4t' }, title), h('button.icon-btn', { 'aria-label': 'Close', onclick: () => sheet4.close() }, '×')), note ? h('p.page-desc', note) : '', body, h('p.sheet4-err', { role: 'alert' })));
  sheet4.showModal(); const f = sheet4.querySelector('input, select, textarea'); f && f.focus();
}
const _toast = toast;
toast = function (m) {
  if (sheet4.open) { if (/^(Set |Command queued|Node updated)/.test(m)) sheet4.close(); else { sheet4.querySelector('.sheet4-err').textContent = m; return; } }
  _toast(m);
};
const LABELS = { command: 'Command', type: 'Type', 'expires in': 'Expires in', data: 'Data', key: 'Key', value: 'Value', 'namespace.id': 'Namespace', 'namespace.id (node)': 'Node', nodeId: 'Node', node_name: 'Name', node_desc: 'Description', 'add tag: key': 'New tag', 'add tag: value': 'Tag value' };
const _fieldMap = fieldMap;
fieldMap = function (id, fields, cb) {
  return _fieldMap(id, /^(vsnew|cmdsend|edit-)/.test(id) ? fields.map((f) => ({ ...f, label: LABELS[f.label || f.k] || f.label })) : fields, cb);
};
const liftForm = (box, bar, label, title, note) => {
  const form = box.querySelector(':scope > .newkey'); if (!form) return box;
  form.remove(); const t = form.querySelector('h4'); t && t.remove(); form.removeAttribute('style');
  bar.append(h('button.btn.primary', { onclick: () => openSheet(title, form, note) }, label));
  return box;
};
const _vs = vsBrowser;
vsBrowser = (o) => { const b = _vs(o); return liftForm(b, b.querySelector('.vs-bar'), 'Set a key', 'Set a key', 'An existing key with the same name is overwritten.'); };
const _cmd = commandsPanel;
commandsPanel = (id) => { const b = _cmd(id); return liftForm(b, b.querySelector('.vs-bar'), 'Send command', 'Send command', 'The command waits until the device fetches it or it expires.'); };

/* ---- node page: identity on top, one job per tab */
const NODE_TABS = [['home', 'Overview'], ['data', 'Data'], ['vs', 'ValueStore'], ['cmd', 'Commands'], ['logs', 'Logs']];
let nodeShown = null;   // opening another node starts on its overview
PAGES.node = (id) => {
  const n = nodeById(id) || { nodeid: id }, isBench = prof().nodeId === id;
  if (nodeShown && nodeShown !== id) S.nodeTab = 'home'; nodeShown = id;
  const tab = NODE_TABS.some(([t]) => t === S.nodeTab) ? S.nodeTab : 'home', body = h('div.node4-body', { role: 'tabpanel' });
  const build = { data: () => nodeData(id), vs: () => vsBrowser({ scope: 'node', id, fixed: true }), cmd: () => commandsPanel(id), logs: () => logsPanel(id), home: () => h('div', prof().apiKey ? activityStrip(id) : null, nodeAbout(n)) };
  body.append(build[tab]());
  if (tab !== 'home') setTimeout(() => refreshNodeHealth(id), 0);
  return h('div.node4',
    h('button.btn.sm.ghost.back', { onclick: () => go('nodes') }, icon('back'), 'Nodes'),
    h('div.page-head', h('h1', n.node_name || short(id)), h('span#nodePill', statusPill(health(id))),
      h('button.btn', { onclick: () => openSheet('Edit node', editPanel(n)) }, 'Edit'),
      h('button.btn', { disabled: isBench, title: 'Device bench will send as this node', onclick: () => benchFromNode(n) }, isBench ? 'On the bench' : 'Use on bench')),
    n.node_desc ? h('p.page-desc', n.node_desc) : null,
    tabStrip('Node', NODE_TABS, tab, (t) => { S.nodeTab = t; saveState(); renderPage(); }), body);
};
function nodeAbout(n) {
  const row = (k, v, o = {}) => v == null || v === '' ? null : h('div.kv4', h('span.kv4-k', k), h('span.kv4-v', { class: o.mono ? 'mono' : '' }, h('span.sv', v)), h('span.kv4-a', o.secret ? h('button.btn.sm.ghost', { onclick: (e) => { const s = e.target.closest('.kv4').querySelector('.sv'), on = s.textContent !== o.secret; s.textContent = on ? o.secret : '••••••••'; e.target.textContent = on ? 'Hide' : 'Show'; } }, 'Show') : null, o.copy ? h('button.btn.sm.ghost', { 'aria-label': `Copy ${k}`, onclick: () => copy(String(o.copy), `${k} copied`) }, 'Copy') : null));
  const sec = (t, ...r) => h('section.sec4', h('h3', t), h('div', r));
  return h('div.about4',
    sec('Identity', row('Node ID', n.nodeid, { mono: 1, copy: n.nodeid }), row('Device ID', n.deviceId, { mono: 1, copy: n.deviceId }), row('Device', n.bindingstatus === undefined ? null : n.bindingstatus ? 'Bound' : 'Not bound'), (n.tags || []).length ? row('Tags', n.tags.map((t) => `${t.key}: ${t.value}`).join(', ')) : null),
    sec('Keys', row('Connection key', n.connectionKey ? '••••••••' : null, { mono: 1, copy: n.connectionKey, secret: n.connectionKey }), row('Binding key', n.nodebindingkey ? '••••••••' : null, { mono: 1, copy: n.nodebindingkey, secret: n.nodebindingkey })),
    sec('History', row('Created', n.created ? `${fmtTime(n.created)}, ${ago(n.created)}` : null), row('Modified', n.modified ? `${fmtTime(n.modified)}, ${ago(n.modified)}` : null)),
    sec('Child nodes', childPanel(n.nodeid)));
}
/* variables on the left, one or more of them charted on the right */
const MAX_CHARTS = 6;
function nodeData(id) {
  const st = (opUI['n4-' + id] ||= { win: 86400, q: '', rows: null, picks: [], quiet: false, charts: {} });
  const list = h('div.vl4', { 'aria-label': 'Variables' }), stack = h('div.stack4'), view = h('div.vv4'), upd = h('span.upd');
  const grp = chartGroup(st.charts), made = new Map();
  let shown = null;
  const val = (r) => showVal(r.point && r.point.value);
  const pick = (name, more) => {
    if (!more) st.picks = [name];
    else if (st.picks.includes(name)) { if (st.picks.length > 1) st.picks = st.picks.filter((x) => x !== name); }
    else if (st.picks.length < MAX_CHARTS) st.picks = [...st.picks, name];
    draw();
  };
  // Charts that stay keep their drawing; only the ones that come or go change.
  const show = () => {
    const rows = st.picks.map((p) => st.rows.find((r) => r.v.variable === p)), key = st.picks.join('\n');
    if (!rows.length) { shown = null; clear(view).append(h('p.empty-note', 'No data from this node yet.')); return; }
    if (shown === key) return;
    const first = shown == null; shown = key; if (first) clear(view).append(grp.bar, stack, grp.foot);
    grp.charts = rows.map((r) => {
      const name = r.v.variable; let c = made.get(name);
      if (!c) {
        c = seriesChart(id, r.v, r.ts, grp, () => pick(name, true)); made.set(name, c); c.now(r.point && r.point.value, r.ts); c.el.classList.add('draw4');
        c.el.style.setProperty('--data', varColor(name).replace('var(--text-3)', '#1fa2ff'));
      }
      return c;
    });
    for (const [name, c] of made) if (!grp.charts.includes(c)) { c.el.remove(); made.delete(name); }
    grp.charts.forEach((c, i) => { if (stack.children[i] !== c.el) stack.insertBefore(c.el, stack.children[i] || null); });
    stack.classList.toggle('many', grp.charts.length > 1);
    grp.redraw();
    if (first && st.charts.live) grp.live(true); else grp.load(true);
  };
  const draw = () => {
    if (!st.rows) return; clear(list);
    const cut = st.win ? Date.now() - st.win * 1000 : 0, m = (r) => !st.q || `${r.v.variable} ${r.v.name}`.toLowerCase().includes(st.q);
    const act = st.rows.filter((r) => r.ts && r.ts >= cut && m(r)), quiet = st.rows.filter((r) => !(r.ts && r.ts >= cut) && m(r));
    st.picks = st.picks.filter((p) => st.rows.some((r) => r.v.variable === p && r.ts));
    if (!st.picks.length) { const r = act[0] || st.rows.find((x) => x.ts); if (r) st.picks = [r.v.variable]; }
    const full = st.picks.length >= MAX_CHARTS;
    const row = (r) => {
      const name = r.v.variable, label = r.v.name || name, on = st.picks.includes(name), only = on && st.picks.length === 1;
      return h('div.vr4-row', { class: on ? 'on' : '' }, h('button.vr4', { 'aria-pressed': String(on), disabled: !r.ts, title: r.ts ? 'Show only this graph. Ctrl-click adds it.' : null, onclick: (e) => pick(name, e.ctrlKey || e.metaKey) },
        h('span.vr4-n', label), h('span.vr4-v', val(r) || (r.err ? 'failed' : '')), h('span.vr4-t', r.ts ? ago(r.ts) : 'no data')),
        r.ts && !only ? h('button.icon-btn.vr4-add', { disabled: full && !on, 'aria-label': on ? `Remove the ${label} graph` : `Add a ${label} graph`, title: on ? 'Remove this graph' : full ? `Up to ${MAX_CHARTS} graphs at a time` : 'Add this graph', onclick: () => pick(name, true) }, icon(on ? 'tick' : 'plus')) : null);
    };
    act.forEach((r) => list.append(row(r)));
    if (!act.length) list.append(h('p.empty-note', st.q ? 'No match among reporting variables.' : 'Nothing reported in this period.'));
    if (quiet.length) { const on = st.quiet || !!st.q; list.append(h('button.fold-inline.vq4', { 'aria-expanded': String(on), onclick: () => { st.quiet = !st.quiet; draw(); } }, h('span.fold-chev', icon('chevron')), `${quiet.length} quiet`)); if (on) quiet.forEach((r) => list.append(row(r))); }
    show();
  };
  const load = async (quiet) => {
    if (!st.rows) list.append(h('p.empty-note', 'Reading variables…'));
    let vars; try { vars = await getVariables(quiet !== true); } catch (e) { upd.textContent = `Refresh failed: ${e.message}`; return; }
    st.rows = (await pool(vars, 6, async (v) => { const e = await api('/v1/data/latest', { nodes: [id], variable: v.variable }, { section: 'nodes', quiet: true }); const d = e.ok ? e.json.data : null; const point = Array.isArray(d) ? d.find((x) => x.node === id) || null : d && d[id] || null; return { v, point, ts: point ? toMs(point.timestamp) : null, err: e.ok ? null : errText(e) }; })).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    upd.textContent = `Updated ${clock()}`;
    let news = false;
    for (const c of grp.charts) { const r = st.rows.find((x) => x.v.variable === c.id); if (r && r.ts) { news = c.seen(r.ts) || news; c.now(r.point.value, r.ts); } }
    if (news && !st.charts.anchor && !st.charts.live) grp.load(true);
    draw();
  };
  const root = h('div.data4');
  root.append(h('div.vl4-col', h('div.vl4-top', h('input.filter', { type: 'search', placeholder: 'Find a variable', 'aria-label': 'Find a variable', value: st.q, oninput: (e) => { st.q = e.target.value.toLowerCase(); draw(); } }),
      h('select', { 'aria-label': 'Reported within', onchange: (e) => { st.win = Number(e.target.value); draw(); } }, VAR_WINDOWS.map(([l, s]) => h('option', { value: s, selected: st.win === s }, l)))), list,
      h('div.vl4-foot', upd, autoRefresh('data', AR_DATA, root, () => load(true)), h('button.icon-btn', { title: 'Refresh', 'aria-label': 'Refresh', onclick: () => load() }, icon('sync')))), view);
  setTimeout(() => { draw(); load(); }, 0);
  return root;
}

/* ---- overview: the fleet leads, then totals, then who is quiet, what reports and who sent last */
const _dash = PAGES.dash;
PAGES.dash = () => {
  const wrap = _dash(), lead = wrap.querySelector('.dgrid.lead'); if (!lead) return wrap;
  const d = dashCache(), c = nodeCache(), n = statusCounts(), never = n.never + n.unknown, pct = (v) => (n.all ? Math.round((v / n.all) * 100) : 0);
  const open = (key) => { S.nodeFilter = key; saveState(); go('nodes'); };
  const st = [['online', n.online, 'on', 'contact in 5 min'], ['offline', n.offline, '', 'has a last heartbeat'], ['never', never, 'never', 'no heartbeat']];
  const fleet = h('section.fleet4', { 'aria-label': 'Devices' },
    h('div.fleet4-n', h('b', n.all.toLocaleString()), h('span', n.all === 1 ? 'device' : 'devices'), h('small', `${c.list.filter((x) => x.bindingstatus).length} bound, ${pct(n.online)}% online now`)),
    h('div', h('div.fbar', { 'aria-hidden': 'true' }, st.map(([, v, cls]) => v ? h('i', { class: cls, style: { flexGrow: String(v) } }) : null)),
      h('div.fleet4-s', st.map(([key, v, cls, hint]) => h('button', { title: `Show ${STATUS_LABEL[key].toLowerCase()} nodes`, onclick: () => open(key) },
        h('span.fleet4-k', h('span.dot', { class: cls }), STATUS_LABEL[key]), h('b', v.toLocaleString()), h('span.muted', `${pct(v)}%, ${hint}`))))));
  const lists = wrap.querySelector('.dgrid:not(.lead)');
  lead.remove(); wrap.querySelector('.page-head').after(fleet);
  if (!d || !lists) { fleet.after(h('p.empty-note', runState().dashErr && !dashLoading ? `Activity failed to load: ${runState().dashErr}` : 'Reading activity…')); return wrap; }

  const now = Date.now(), B = [['Under 5 min', 300e3], ['Under 1 hour', 36e5], ['Under 24 hours', 864e5], ['Under 7 days', 6048e5], ['Under 30 days', 2592e6], ['Older', Infinity]];
  const counts = B.map(() => 0); let none = 0;
  for (const x of c.list) { const t = lastSeen(x.nodeid); if (!t) none++; else counts[B.findIndex(([, lim]) => now - t < lim)]++; }
  const seen = [...B.map(([l], i) => [l, counts[i], i === 0]), ['No heartbeat', none, false]], max = Math.max(1, ...seen.map((r) => r[1]));
  const bar = (v, m, cls) => h('span.b4', { class: cls || '' }, h('i', { style: { width: v ? `max(4px, ${(v / m) * 100}%)` : '0' } }));
  const top = d.vars.filter((v) => v.last).sort((a, b) => b.n24 - a.n24 || b.last - a.last).slice(0, 8), topN = Math.max(1, ...top.map((v) => v.n24));
  const recent = Object.entries(d.nodeLast).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const col = (t, sub, rows, none4) => h('section', h('h3', t), h('p.muted', sub), rows.length ? rows : h('p.empty-note', none4));
  lists.replaceWith(h('div.dash4',
    col('Last seen', 'time since the last heartbeat', seen.map(([l, v, on]) => h('div.d4-seen', { class: v ? '' : 'zero' }, h('span', l), bar(v, max, on ? 'on' : ''), h('b', String(v))))),
    col('Busiest variables', 'nodes reporting in 24 h', top.map((v) => h('div.d4-row', h('span.d4-m', h('b', v.name || v.variable), h('code', v.variable)), bar(v.n24, topN, 'data'), h('span.d4-e', h('b', String(v.n24)), h('small', ago(v.last))))), 'No variable has data yet.'),
    col('Recently sending data', 'latest data point per node', recent.map(([id, t]) => { const x = nodeById(id) || {}, s = nodeStatus(id); return h('button.d4-row.node', { onclick: () => go('node', id) }, h('span.dot', { class: s === 'online' ? 'on' : '', title: STATUS_LABEL[s] }), h('span.d4-m', h('b', x.node_name || short(id)), h('small', x.node_desc || '')), h('small', ago(t))); }), 'No node has sent data yet.')));
  return wrap;
};

/* ================================================================ motion
   Plays when something opens or changes, never on a loop. Values move from what was last on
   screen, so a refresh only moves the numbers and bars that actually changed. */
const EASE4 = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
const still4 = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
const MO = { num: {}, bar: {}, view: null, tab: null };
function countTo(el, key) {
  const to = Number(el.textContent.replace(/,/g, '')); if (!Number.isFinite(to)) return;
  const from = MO.num[key] ?? 0; MO.num[key] = to; if (from === to || still4()) return;
  const t0 = performance.now(), D = 700;
  const step = (t) => { if (!el.isConnected || el.dataset.done) return; const p = Math.max(0, Math.min(1, (t - t0) / D)); el.textContent = Math.round(from + (to - from) * (1 - (1 - p) ** 3)).toLocaleString(); if (p < 1) requestAnimationFrame(step); };
  const final = el.textContent; requestAnimationFrame(step);
  setTimeout(() => { el.textContent = final; el.dataset.done = '1'; }, D + 60);   // always lands on the real value
}
function growBar(el, key, size, i) {
  const from = MO.bar[key] ?? 0; MO.bar[key] = size; if (from === size || !size || still4()) return;
  el.style.transformOrigin = '0 50%';
  el.animate([{ transform: `scaleX(${from / size})` }, { transform: 'none' }], { duration: 520, delay: i * 30, easing: EASE4, fill: 'backwards' });
}
function animateDash() {
  const root = $('#page .dash'); if (!root) return;
  root.querySelectorAll('.fleet4 b').forEach((el, i) => countTo(el, `fleet${i}`));
  root.querySelectorAll('.kpi').forEach((el) => countTo(el.querySelector('.kpi-v'), el.querySelector('.kpi-k').textContent));
  const f = root.querySelector('.fleet4 .fbar'); if (f) growBar(f, 'fleet', 1, 0);
  root.querySelectorAll('.d4-seen, .d4-row:not(.node)').forEach((el, i) => { const b = el.querySelector('.b4 i'); if (b) growBar(b, `${el.className.slice(0, 7)}${el.firstChild.textContent}`, parseFloat((b.style.width.match(/([\d.]+)%/) || [0, 0])[1]), i % 8); });
}
/* the tab underline slides from the tab you left */
function slideTab() {
  const strip = $('#page .tabs4'); if (!strip) { MO.tab = null; return; }
  const on = strip.querySelector('[aria-selected="true"]'); if (!on) return;
  const ink = h('span.ink4', { 'aria-hidden': 'true', style: { left: `${on.offsetLeft}px`, width: `${on.offsetWidth}px` } }); strip.append(ink);
  const id = strip.getAttribute('aria-label'), was = MO.tab; MO.tab = { id, x: on.offsetLeft, w: on.offsetWidth };
  if (was && was.id === id && was.x !== on.offsetLeft && !still4()) ink.animate([{ transform: `translateX(${was.x - on.offsetLeft}px) scaleX(${was.w / on.offsetWidth})` }, { transform: 'none' }], { duration: 240, easing: EASE4 });
}
const _render4 = renderPage;
renderPage = function () {
  const view = `${S.page}:${S.pageArg || ''}`, full = `${view}:${S.page === 'node' ? S.nodeTab || 'home' : ''}`;
  const id = S.page === 'node' ? S.pageArg : null, firstCal = id && !(opUI['act-' + id] || {}).counts;
  _render4(); slideTab(); animateDash();
  const page = $('#page');
  if (firstCal) { const a = page.querySelector('.act'); if (a) a.classList.add('wave4'); }
  if (MO.view === full || still4()) { MO.view = full; return; }
  const sameGroup = MO.view && (MO.view.startsWith(view) || (groupOf(S.page) && groupOf(S.page) === groupOf(MO.view.split(':')[0])));
  MO.view = full;
  /* same place, other tab: only the content under the tabs moves */
  const strip = page.querySelector('.tabs4');
  const parts = sameGroup && strip ? [...strip.parentElement.children].slice([...strip.parentElement.children].indexOf(strip) + 1) : [page.firstElementChild];
  for (const el of parts) el && el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE4 });
};
/* the panel leaves the way it came */
const _closeSheet = sheet4.close.bind(sheet4);
sheet4.close = () => { if (!sheet4.open || sheet4.classList.contains('out')) return; if (still4()) return _closeSheet(); sheet4.classList.add('out'); setTimeout(() => { sheet4.classList.remove('out'); _closeSheet(); }, 160); };
sheet4.addEventListener('cancel', (e) => { e.preventDefault(); if (!menuJustClosed()) sheet4.close(); });
/* ================================================================ colour
   Section colour = where you are. Variable colour = which variable, the same on every screen.
   Family colour = nodes that share a name, such as "Solar inverter 07". Status keeps green, amber, red. */
const SEC4 = { dash: 1, nodes: 3, node: 3, variables: 7, vs: 2, commands: 5, ota: 4, bench: 6, api: 1, settings: 0 };
const cvar = (i) => (i ? `var(--c${i})` : 'var(--text-3)');
const VAR_ORDER = [1, 2, 3, 4, 5, 6, 7, 9];   // red is left out: it means an error
const varColor = (name) => { const i = (VARS[prof().id] || []).findIndex((v) => v.variable === name); return i >= 0 && i < VAR_ORDER.length ? cvar(VAR_ORDER[i]) : 'var(--text-3)'; };
const familyOf = (n) => (n.node_name || '').replace(/[\s_-]*\d+$/, '').trim();
let FAM = { n: -1, map: {} };
function familyColor(n) {
  const list = nodeCache().list;
  if (FAM.n !== list.length) { const c = {}; list.forEach((x) => { const f = familyOf(x); if (f) c[f] = (c[f] || 0) + 1; }); FAM = { n: list.length, map: Object.fromEntries(Object.keys(c).filter((f) => c[f] > 1).sort().slice(0, 7).map((f, i) => [f, cvar([3, 7, 2, 5, 1, 4, 6][i])])) }; }
  return FAM.map[familyOf(n)] || 'var(--text-3)';
}
const tile4 = (ic, color, cls) => { const e = h('span.tile4', { class: cls || '', 'aria-hidden': 'true' }, icon(ic)); e.style.setProperty('--t', color); return e; };
const swatch = (color) => h('i.sw4', { 'aria-hidden': 'true', style: { background: color } });

const _rail5 = renderRail;
renderRail = function () { _rail5(); const ids = NAV4.flatMap(([, items]) => items.map(([id]) => id)); document.querySelectorAll('#rail a').forEach((a, i) => a.style.setProperty('--sec', cvar(SEC4[ids[i]]))); };
function paint() {
  const page = $('#page');
  for (const el of page.querySelectorAll('.ftab td.f, .vb-name code, .d4-m code, .vartab td.f')) {
    if (el.dataset.c4) continue; el.dataset.c4 = '1';
    const name = (el.firstChild && el.firstChild.nodeType === 3 ? el.firstChild.textContent : '').trim(); if (!(VARS[prof().id] || []).some((v) => v.variable === name)) continue;
    const c = varColor(name), row = el.closest('.vb-name') ? el.closest('.vb-name').parentElement : el.closest('.d4-row, tr'); if (row) row.style.setProperty('--data', c);
    if (el.tagName === 'TD') el.prepend(swatch(c));
  }
}
new MutationObserver(paint).observe($('#page'), { childList: true, subtree: true });
const _render5 = renderPage;
renderPage = function () {
  const g = groupOf(S.page) || S.page; document.body.style.setProperty('--sec', cvar(SEC4[g] ?? 1)); document.body.dataset.page = S.page;
  _render5();
  const h1 = $('#page .page-head h1'); if (!h1 || h1.querySelector('.tile4')) return;
  const ic = S.page === 'node' ? 'chip' : (NAV4.flatMap(([, it]) => it).find(([id]) => id === g) || [])[2];
  if (ic && S.page !== 'dash') h1.prepend(tile4(ic, S.page === 'node' ? familyColor(nodeById(S.pageArg) || {}) : 'var(--sec)', 'lg'));
  const K = ['chart:1', 'chip:3', 'chart:7', 'term:5', 'pkg:4'];
  document.querySelectorAll('.dash .kpi').forEach((k, i) => { const [a, b] = K[i].split(':'); k.prepend(tile4(i ? a : 'up', cvar(+b))); });
  document.querySelectorAll('.d4-row.node').forEach((r) => { const n = nodeCache().list.find((x) => x.node_name === r.querySelector('.d4-m b').textContent); if (n) { const t = tile4('chip', familyColor(n)); t.append(r.querySelector('.dot')); r.prepend(t); } });
};
const _nodes5 = renderNodeResults;
renderNodeResults = function () { _nodes5(); document.querySelectorAll('#nodeResults td.nm').forEach((td) => { const n = nodeCache().list.find((x) => x.node_name === td.textContent); td.prepend(tile4('chip', familyColor(n || {}))); }); };
const _nd5 = nodeData;
nodeData = function (id) {
  const root = _nd5(id);
  new MutationObserver(() => {
    root.querySelectorAll('.vr4:not([data-c4])').forEach((b) => { b.dataset.c4 = '1'; const v = (VARS[prof().id] || []).find((x) => (x.name || x.variable) === b.querySelector('.vr4-n').textContent); b.querySelector('.vr4-n').prepend(swatch(varColor(v && v.variable))); });
  }).observe(root, { childList: true, subtree: true });
  return root;
};

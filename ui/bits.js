/* Branched Menu and Activity Ribbon, adapted from React Bits to plain JavaScript.
   Copyright (c) 2026 David Haz. MIT + Commons Clause, see licenses/react-bits.md. */

/* ---- sidebar: a section unfolds into branches, and a line traces to the page you are on */
const BM = { row: 28, pad: 4, trunk: 20, end: 34, r: 8, el: null, open: new Set() };
const bmY = (k) => BM.pad + k * BM.row + BM.row / 2;
const bmBranch = (k) => `A ${BM.r} ${BM.r} 0 0 0 ${BM.trunk + BM.r} ${bmY(k)} H ${BM.end}`;
const svg4 = (t, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) e.setAttribute(k, a[k]); return e; };
function buildRail() {
  const rail = clear($('#rail')); BM.el = {};
  for (const [title, items] of NAV4) {
    rail.append(title ? h('h2', title) : h('div.rail-gap'));
    for (const [id, label, ic] of items) {
      const g = GROUPS[id], badge = h('span.c');
      const head = h('button.bm-head', { onclick: () => {
        if (!g) return go(id);
        if (S.sideMin) return sideFly(id, head);
        if (BM.open.has(id) && groupOf(S.page) === id) { BM.open.delete(id); return renderRail(); }
        BM.open.add(id); if (groupOf(S.page) === id) renderRail(); else go((S.lastTab || {})[id] || g.tabs[0][0]);
      } }, icon(ic), h('span.tt', label), badge, g ? h('span.bm-chev', { 'aria-hidden': 'true' }, icon('chevron')) : null);
      const sec = h('div.bm-sec', head); sec.style.setProperty('--sec', cvar(SEC4[id])); rail.append(sec);
      const it = BM.el[id] = { sec, head, badge, kids: [] };
      if (!g) continue;
      const H = BM.pad * 2 + g.tabs.length * BM.row, svg = svg4('svg', { width: BM.end + 2, height: H, 'aria-hidden': 'true', class: 'bm-lines' });
      svg.append(svg4('path', { class: 'bm-base', d: `M ${BM.trunk} 0 V ${bmY(g.tabs.length - 1) - BM.r}` }));
      g.tabs.forEach((_, k) => svg.append(svg4('path', { class: 'bm-base', d: `M ${BM.trunk} ${bmY(k) - BM.r} ${bmBranch(k)}` })));
      const tree = h('div.bm-tree', svg); tree.style.height = `${H}px`;
      g.tabs.forEach(([pid, t], k) => {
        const line = svg4('path', { class: 'bm-reach', pathLength: 1, d: `M ${BM.trunk} 0 V ${bmY(k) - BM.r} ${bmBranch(k)}` }); svg.append(line);
        const b = h('button.bm-item', { onclick: () => go(pid) }, h('span', t)); tree.append(b); it.kids.push({ pid, line, b });
      });
      it.body = h('div.bm-body', h('div.bm-fold', tree)); sec.append(it.body);
    }
  }
}
let bmGroup = null;
renderRail = function () {
  if (!BM.el || !$('#rail .bm-sec')) buildRail();
  const cur = S.page === 'node' ? 'nodes' : groupOf(S.page) || S.page, pending = ((nodeCache().dash || {}).counts || {}).pending;
  /* arriving in a section opens it and folds the one you left */
  if (bmGroup !== cur) { if (bmGroup) BM.open.delete(bmGroup); if (GROUPS[cur]) BM.open.add(cur); bmGroup = cur; }
  for (const [id, it] of Object.entries(BM.el)) {
    const on = id === cur, open = BM.open.has(id);
    it.head.classList.toggle('on', on); it.sec.classList.toggle('open', open);
    if (on && !it.body) it.head.setAttribute('aria-current', 'page'); else it.head.removeAttribute('aria-current');
    if (it.body) { it.head.setAttribute('aria-expanded', String(open)); it.body.inert = !open; }
    it.badge.textContent = id === 'bench' && (SIM.timer || TS.running) ? 'running' : id === 'nodes' && nodeCache().list.length ? nodeCache().list.length : id === 'commands' && pending ? pending : '';
    it.head.classList.toggle('run', it.badge.textContent === 'running');
    for (const k of it.kids) { const here = k.pid === S.page; k.line.style.strokeDashoffset = here ? 0 : 1; k.line.style.opacity = here ? 1 : 0; k.b.classList.toggle('on', here); if (here) k.b.setAttribute('aria-current', 'page'); else k.b.removeAttribute('aria-current'); }
  }
};

/* ---- collapsed sidebar: icons only; a section's pages open in a small menu beside its icon */
let flyEl = null, flyShut = { id: null, at: 0 };
function sideFly(id, head) {
  if (flyShut.id === id && performance.now() - flyShut.at < 300) { flyShut.id = null; return; }   // the same click just closed it
  const g = GROUPS[id], el = flyEl = h('div.side-fly', { popover: 'auto', role: 'group', 'aria-label': g.title }, h('b', g.title),
    g.tabs.map(([pid, t]) => h('button.bm-item', { class: pid === S.page ? 'on' : '', 'aria-current': pid === S.page ? 'page' : null, onclick: () => { el.hidePopover(); go(pid); } }, t)));
  el.style.setProperty('--sec', cvar(SEC4[id])); document.body.append(el);
  el.addEventListener('toggle', (e) => { if (e.newState === 'closed') { el.remove(); if (flyEl === el) flyEl = null; } });
  el.addEventListener('beforetoggle', (e) => { if (e.newState === 'closed') flyShut = { id, at: performance.now() }; });
  el.addEventListener('keydown', (e) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); const b = [...el.querySelectorAll('button')]; b[(b.indexOf(document.activeElement) + d + b.length) % b.length].focus(); });
  el.showPopover(); const at = head.getBoundingClientRect();
  el.style.left = `${at.right + 12}px`; el.style.top = `${Math.max(8, Math.min(at.top - 4, innerHeight - el.offsetHeight - 8))}px`;
  (el.querySelector('.on') || el.querySelector('button')).focus();
}
const sideBtn = h('button.side-btn', { onclick: () => setSide(!S.sideMin) }, icon('side'), h('span', 'Collapse')); $('.side').append(h('div.side-end', sideBtn));
function drawSide() {
  const min = !!S.sideMin, what = min ? 'Expand sidebar' : 'Collapse sidebar'; $('#shell').classList.toggle('side-min', min);
  sideBtn.title = `${what} (${MOD} B)`; sideBtn.setAttribute('aria-label', what); sideBtn.setAttribute('aria-expanded', String(!min));
  for (const { head } of Object.values(BM.el || {})) { const t = head.querySelector('.tt').textContent, c = head.querySelector('.c').textContent; if (min) { head.title = c ? `${t}, ${c}` : t; head.setAttribute('aria-label', head.title); } else { head.removeAttribute('title'); head.removeAttribute('aria-label'); } }
}
function setSide(min) { S.sideMin = min; if (flyEl) flyEl.hidePopover(); menuClose(); saveState(); drawSide(); }
const _railMin = renderRail; renderRail = function () { _railMin(); drawSide(); };
const _headMin = renderHead; renderHead = function () { _headMin(); const p = $('#profilePick'); p.dataset.i = ([...(prof().name || 'Untitled').trim()][0] || 'U').toUpperCase(); if (!p.title) p.title = `Profile: ${prof().name || 'Untitled'}`; };
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); setSide(!S.sideMin); } });

/* ---- one Refresh button, in the same place on every page that shows live data */
const REFRESH = new Set(['nodes', 'node', 'variables', 'vs-global', 'vs-node', 'commands', 'ota']);
async function refreshPage() {
  if (S.page === 'nodes') { await syncNodes(); if (runState().syncErr) toast('Refresh failed'); return; }
  const id = S.pageArg, part = [...$('#page').querySelectorAll('div')].find((e) => e.reload);
  if (S.page !== 'node') return part && part.reload();
  const tab = S.nodeTab, read = api('/v1/node/details', { nodes: [id] }, { section: 'nodes', quiet: true });
  if (part) await Promise.all([part.reload(), refreshNodeHealth(id)]);
  const e = await read, d = e.ok && e.json.data && e.json.data[id], n = nodeById(id);
  if (d && n) { Object.assign(n, d); delete n._hay; saveNodes(); }
  if (!e.ok) toast(`Refresh failed: ${errText(e)}`);
  if (!part && S.page === 'node' && S.pageArg === id && S.nodeTab === tab) { (opUI['act-' + id] ||= { counts: null, err: null }).at = 0; renderPage(); }
}
const _renderRefresh = renderPage;
renderPage = function () {
  _renderRefresh(); const head = $('#page .page-head'); if (!head || !REFRESH.has(S.page) || !prof().apiKey) return;
  const b = h('button.btn.refresh4', { title: `Refresh (${MOD} R)`, onclick: async () => {
    if (b.disabled) return; b.disabled = true; b.classList.add('busy'); b.setAttribute('aria-busy', 'true');
    try { await refreshPage(); } catch (e) { toast(`Refresh failed: ${e.message || e}`); } finally { b.disabled = false; b.classList.remove('busy'); b.removeAttribute('aria-busy'); }
  } }, icon('sync'), 'Refresh');
  head.append(b);
};
document.addEventListener('keydown', (e) => { if (e.key !== 'F5' && !((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r')) return; e.preventDefault(); const b = $('#page .refresh4'); if (b && !$('dialog[open]')) b.click(); });

/* ---- ribbon: scrub to read any hour */
function activityRibbon({ data, label, unit, index }) {
  const n = data.length, vals = data.map((p) => Math.max(0, p.value)), peak = Math.max(...vals) || 1, order = 10 ** Math.floor(Math.log10(peak)), top = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((m) => m * order >= peak) * order;
  const y = vals.map((v) => 100 - (v / top) * 100), last = n - 1, step = 1000 / last;
  const tan = y.map((v, i) => { const l = v - y[i - 1], r = y[i + 1] - v; return i === 0 ? r : i === last ? l : l * r > 0 ? (2 * l * r) / (l + r) : 0; });
  const d = y.map((v, i) => (i ? `C${(i - 2 / 3) * step} ${y[i - 1] + tan[i - 1] / 3} ${(i - 1 / 3) * step} ${v - tan[i] / 3} ${i * step} ${v}` : `M0 ${v}`)).join('');
  const yAt = (f) => { const i = Math.min(Math.floor(f * last), last - 1), u = f * last - i; return y[i] + (y[i + 1] - y[i]) * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * tan[i] - u * tan[i + 1]); };
  let at = index ?? last, f = at / last, raf = 0;
  const num = h('span.ar-num'), delta = h('span.ar-delta'), when = h('span.muted'), stamp = h('span.ar-stamp');
  const svg = svg4('svg', { viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'ar-curve' });
  svg.innerHTML = `<defs><linearGradient id="ar4" x1="0" x2="0" y1="0" y2="100" gradientUnits="userSpaceOnUse"><stop style="stop-color:var(--data)" stop-opacity=".4"/><stop offset="1" style="stop-color:var(--data)" stop-opacity=".02"/></linearGradient></defs><path d="${d}" class="ar-rest"/><g class="ar-done"><path d="${d}L1000 100H0Z" fill="url(#ar4)"/><path d="${d}" class="ar-line"/></g>`;
  const ticks = [0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4), last].map((i) => { const t = h('span.ar-tick', data[i].label); t.style.left = `${(i / last) * 100}%`; t.style.transform = `translateX(-${(i / last) * 100}%)`; t.dataset.i = i; return t; });
  const plot = h('div.ar-plot', { role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(last) }, [0, 50, 100].map((t) => { const g = h('i.ar-guide'); g.style.top = `${t}%`; return g; }), svg, h('i.ar-hair'), h('i.ar-pt'), ticks, stamp);
  const place = (v) => { f = v; plot.style.setProperty('--ac-x', `${v * 100}%`); plot.style.setProperty('--ac-y', `${yAt(v)}%`); const w = plot.clientWidth || 700; for (const t of ticks) t.style.opacity = Math.abs((t.dataset.i / last - v) * w) < 62 ? 0 : 1; };
  const digits = (text, dir) => {
    const old = [...num.children].map((c) => c.dataset.c); clear(num);
    [...text].forEach((c, i) => { const s = h('span.ar-d', c); s.dataset.c = c; num.append(s); if (dir && !still4() && old[i + old.length - text.length] !== c) s.animate([{ transform: `translateY(${dir * 60}%)`, opacity: 0, filter: 'blur(1px)' }, { transform: 'none', opacity: 1, filter: 'none' }], { duration: 170, easing: EASE4 }); });
  };
  const show = (i, dir) => {
    at = i; const p = data[i], prev = i ? vals[i - 1] : 0, text = p.value.toLocaleString(); digits(text, dir);
    const pc = prev ? ((p.value - prev) / prev) * 100 : null; delta.hidden = pc == null; if (pc != null) { delta.textContent = `${pc > 0 ? '+' : ''}${pc.toFixed(1)}%`; delta.title = 'Compared with the hour before'; delta.dataset.up = String(pc >= 0); }
    when.textContent = `${unit}, ${p.range}`; stamp.textContent = p.label; plot.setAttribute('aria-valuenow', String(i)); plot.setAttribute('aria-valuetext', `${text} ${unit}, ${p.range}`);
  };
  const pick = (i) => {
    i = Math.max(0, Math.min(last, Math.round(i))); if (i === at) return; const dir = i > at ? 1 : -1, from = f, to = i / last, t0 = performance.now(), D = still4() ? 0 : Math.min(260, 80 + Math.abs(from - to) * 350);
    show(i, dir); cancelAnimationFrame(raf); const go2 = (t) => { const p = D ? Math.max(0, Math.min(1, (t - t0) / D)) : 1; place(to + (from - to) * (1 - p) ** 3); if (p < 1) raf = requestAnimationFrame(go2); }; go2(t0);
  };
  const point = (e) => { const b = plot.getBoundingClientRect(); pick(((e.clientX - b.left) / b.width) * last); };
  plot.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || plot.hasPointerCapture(e.pointerId)) point(e); });
  plot.addEventListener('pointerdown', (e) => { plot.setPointerCapture(e.pointerId); point(e); });
  plot.addEventListener('keydown', (e) => { const m = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last, PageUp: at + 6, PageDown: at - 6 }; if (e.key in m) { e.preventDefault(); pick(m[e.key]); } });
  show(at); place(f); new ResizeObserver(() => place(f)).observe(plot);
  const kf = new Intl.NumberFormat('en', { notation: 'compact' });
  return h('section.rib', h('div.ar-h', h('h3', label), delta), h('div.ar-read', num, when), h('div.ar-chart', plot, h('div.ar-scale', { 'aria-hidden': 'true' }, [top, top / 2, 0].map((v) => h('span', kf.format(v))))));
}

/* ---- ASCII horizon: one canvas, moved between the header and the loading screen */
const ASC = { el: h('div.asc4', { 'aria-hidden': 'true' }), api: undefined };
const ASC_LOOK = { colors: ['#1e3fd8', '#1fa2ff', '#a5d8ff', '#00d4ae', '#257de0'], gradientOpacity: 0.55, glow: 0.7 };
function ascii(into, big) {
  into[big ? 'prepend' : 'append'](ASC.el); ASC.el.classList.toggle('big', !!big);
  if (ASC.api === undefined) { try { ASC.api = makeGradientASCII(ASC.el, { ...ASC_LOOK, cellSize: 14, fontFamily: '"Geist Mono", monospace', grain: 0.04, dpr: 1.5, glyphOpacity: 1, density: 0.95, flicker: 0.35, scrambleRadius: 0.16, clickEffect: 1, playFor: 20 }); } catch (e) { console.warn(e); ASC.api = null; } }
  document.documentElement.toggleAttribute('data-ascii', !!ASC.api);
  if (ASC.api) ASC.api.set({ cellSize: big ? 20 : 16 });
}
let ascWas = null;
const _render6 = renderPage;
renderPage = function () {
  _render6();
  const strip = $('#page > div > .tabs4'); if (strip && groupOf(S.page)) { const g = GROUPS[groupOf(S.page)], t = (g.tabs.find(([id]) => id === S.page) || [])[1]; strip.remove(); const h1 = $('#page h1'); h1.lastChild.textContent = t; h1.after(h('span.crumb4', g.title)); }
  if (S.page !== 'dash') { ascWas = null; return; }
  const fleet = $('#page .fleet4'), empty = $('#page .dash-empty'), d = dashCache();
  if (empty) { ascii(empty, true); if (ASC.api) ASC.api.play(dashLoading ? 60 : 8); ascWas = 'big'; return; }
  if (!fleet) return;
  ascii($('#page .dash') || fleet.parentElement); if (ascWas !== 'band' && ASC.api) ASC.api.play(20); ascWas = 'band';
  const lists = $('#page .dash4'); if (!lists || !d.hours || !d.hours.some(Boolean) || $('#page .rib')) return;
  const end = d.hoursAt || d.at, hm = (t) => clock(new Date(t)).slice(0, 5);
  const seen = lists.firstElementChild;
  seen.before(activityRibbon({ label: 'Data received per hour', unit: 'points', data: d.hours.map((value, i) => ({ value, label: hm(end - (24 - i) * 36e5), range: `${hm(end - (24 - i) * 36e5)} to ${hm(end - (23 - i) * 36e5)}` })) }));
  if (d.pointsCapped || d.hoursCapped) $('#page .rib').append(h('p.muted', 'Counted from a sample, so busy projects read low.'));
};

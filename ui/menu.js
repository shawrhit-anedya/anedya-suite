/* Dropdown menu. Every <select> and every input with a suggestion list opens this menu
   instead of the system one. The field stays the source of truth: choosing sets its value
   and fires the usual input and change events. */
const MENU = { el: null, field: null, rows: [], at: -1, typed: '', typedAt: 0, closedAt: 0 };
const menuJustClosed = () => performance.now() - MENU.closedAt < 80;   // Escape closes the menu, not the panel behind it
const isSelect = (f) => f && f.tagName === 'SELECT';
function menuRows(f, filter) {
  if (isSelect(f)) return [...f.options].map((o) => ({ value: o.value, label: o.text, on: o.selected, off: o.disabled }));
  const q = filter ? f.value.trim().toLowerCase() : '', list = document.getElementById(f.dataset.list);
  const all = list ? [...list.options].map((o) => ({ value: o.value, label: (o.text || o.value).trim(), sub: o.text && o.text !== o.value ? o.value : '', on: o.value === f.value })) : [];
  const hit = all.filter((o) => !q || o.value.toLowerCase().includes(q) || o.label.toLowerCase().includes(q)), first = (o) => (q && o.label.toLowerCase().startsWith(q) ? 0 : 1);
  return hit.sort((a, b) => first(a) - first(b)).slice(0, 100);
}
function menuClose() {
  const { el, field } = MENU; if (!el) return;
  Object.assign(MENU, { el: null, field: null, rows: [], at: -1, typed: '', closedAt: performance.now() });
  watchField.disconnect(); el.remove(); field.setAttribute('aria-expanded', 'false'); field.removeAttribute('aria-activedescendant'); field.removeAttribute('aria-controls');
}
const watchField = new MutationObserver(() => { if (MENU.field && !MENU.field.isConnected) menuClose(); });
function menuPlace() {
  const { el, field } = MENU, r = (field.closest('.profile-pick') || field).getBoundingClientRect(), gap = 4, edge = 8;
  el.style.minWidth = `${field.closest('.side-min .profile-pick') ? 200 : r.width}px`; el.style.maxWidth = `${Math.min(420, innerWidth - edge * 2)}px`; el.style.maxHeight = 'none';
  const need = Math.min(el.offsetHeight, 340), below = innerHeight - r.bottom - gap - edge, above = r.top - gap - edge, up = below < need && above > below;
  const height = Math.min(need, up ? above : below); el.style.maxHeight = `${height}px`;
  el.style.top = `${up ? r.top - gap - height : r.bottom + gap}px`; el.style.left = `${Math.max(edge, Math.min(r.left, innerWidth - el.offsetWidth - edge))}px`;
  return up;
}
function menuMark(i, scroll = true) {
  MENU.at = i; [...MENU.el.children].forEach((o, k) => o.classList.toggle('at', k === i));
  const o = MENU.el.children[i]; if (!o || i < 0) { MENU.field.removeAttribute('aria-activedescendant'); return; }
  MENU.field.setAttribute('aria-activedescendant', o.id); if (scroll) o.scrollIntoView({ block: 'nearest' });
}
function menuFill(filter) {
  const { el, field } = MENU; MENU.rows = menuRows(field, filter);
  clear(el).append(...MENU.rows.map((r, i) => h('div', { role: 'option', id: `menu4-${i}`, 'aria-selected': String(!!r.on), 'aria-disabled': r.off ? 'true' : null,
    onpointermove: () => { if (MENU.at !== i && !r.off) menuMark(i, false); }, onclick: () => menuPick(i) }, h('span', r.label, r.sub ? h('small', r.sub) : null), icon('tick'))));
}
function menuOpen(f, filter) {
  menuClose(); if (f.disabled) return;
  MENU.field = f; MENU.el = h('div.menu4', { id: 'menu4', role: 'listbox', popover: 'manual', class: isSelect(f) ? '' : 'typed', 'aria-label': f.getAttribute('aria-label') || 'Options', onmousedown: (e) => e.preventDefault() });
  menuFill(filter); if (!MENU.rows.length) { MENU.el = MENU.field = null; return; }
  (f.closest('dialog') || document.body).append(MENU.el); if (MENU.el.showPopover) MENU.el.showPopover();
  f.setAttribute('aria-haspopup', 'listbox'); f.setAttribute('aria-expanded', 'true'); f.setAttribute('aria-controls', 'menu4');
  const up = menuPlace(); menuMark(MENU.rows.findIndex((r) => r.on)); watchField.observe(document.body, { childList: true, subtree: true });
  if (!still4()) MENU.el.animate([{ opacity: 0, transform: `translateY(${up ? 4 : -4}px)` }, { opacity: 1, transform: 'none' }], { duration: 120, easing: EASE4 });
}
function menuPick(i) {
  const f = MENU.field, r = MENU.rows[i]; if (!r || r.off) return;
  menuClose(); const changed = isSelect(f) ? f.selectedIndex !== i : f.value !== r.value; if (!changed) return;
  if (isSelect(f)) f.selectedIndex = i; else f.value = r.value;
  f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true }));
}
function menuStep(from, dir) { for (let i = from + dir; i >= 0 && i < MENU.rows.length; i += dir) if (!MENU.rows[i].off) return menuMark(i); }
const menuField = (t) => (t instanceof Element ? t.closest('select, input[data-list]') : null);
/* suggestion lists: take over from the system popup as soon as the field is used */
const takeList = (e) => { const t = e.target; if (t instanceof Element && t.matches('input[list]')) { t.dataset.list = t.getAttribute('list'); t.removeAttribute('list'); t.setAttribute('role', 'combobox'); t.setAttribute('autocomplete', 'off'); } };
document.addEventListener('focusin', takeList, true); document.addEventListener('pointerover', takeList, true);
document.addEventListener('mousedown', (e) => {
  if (MENU.el && MENU.el.contains(e.target)) return;
  const f = menuField(e.target), was = MENU.field; menuClose();
  if (!f || e.button || f.disabled) return;
  if (isSelect(f)) { e.preventDefault(); f.focus({ preventScroll: true }); }
  if (was !== f) menuOpen(f);
}, true);
document.addEventListener('input', (e) => { const f = menuField(e.target); if (!f || isSelect(f) || !e.isTrusted) return; if (MENU.field !== f) return menuOpen(f, true); menuFill(true); if (!MENU.rows.length) return menuClose(); menuPlace(); menuMark(-1); }, true);
document.addEventListener('keydown', (e) => {
  const f = menuField(e.target); if (!f || e.ctrlKey || e.metaKey) return;
  const open = MENU.field === f, sel = isSelect(f), k = e.key, take = () => { e.preventDefault(); e.stopPropagation(); };
  if (!open) { if (k === 'ArrowDown' || k === 'ArrowUp' || (sel && (k === 'Enter' || k === ' '))) { take(); menuOpen(f); } else if (sel && k.length === 1) { take(); menuOpen(f); menuType(k); } return; }
  if (k === 'Escape') { take(); menuClose(); }
  else if (k === 'Tab') menuClose();
  else if (k === 'ArrowDown') { take(); e.altKey ? menuClose() : menuStep(MENU.at, 1); }
  else if (k === 'ArrowUp') { take(); e.altKey ? menuClose() : menuStep(MENU.at < 0 ? MENU.rows.length : MENU.at, -1); }
  else if (sel && k === 'Home') { take(); menuStep(-1, 1); }
  else if (sel && k === 'End') { take(); menuStep(MENU.rows.length, -1); }
  else if (k === 'Enter' || (sel && k === ' ' && (!MENU.typed || performance.now() - MENU.typedAt > 700))) { if (MENU.at >= 0) { take(); menuPick(MENU.at); } else menuClose(); }
  else if (sel && k.length === 1) { take(); menuType(k); }
}, true);
/* typing a few letters jumps to the first option that starts with them */
function menuType(c) {
  if (!MENU.el) return; const now = performance.now(); MENU.typed = (now - MENU.typedAt > 700 ? '' : MENU.typed) + c.toLowerCase(); MENU.typedAt = now;
  const i = MENU.rows.findIndex((r) => !r.off && r.label.toLowerCase().startsWith(MENU.typed)); if (i >= 0) menuMark(i);
}
document.addEventListener('focusout', (e) => { if (e.target === MENU.field) menuClose(); }, true);
document.addEventListener('scroll', (e) => { if (MENU.el && e.target !== MENU.el) menuClose(); }, true);
addEventListener('resize', menuClose); addEventListener('blur', menuClose);

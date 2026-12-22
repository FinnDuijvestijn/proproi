// Small helpers for building pages. h`...` escapes every value put into it, unless the value was
// itself made with h. Never build markup any other way: names and notes are typed by hand.

class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const CODES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const text = x => (x == null ? '' : Array.isArray(x) ? x.map(text).join('')
  : x instanceof Html ? x.s : String(x).replace(/[&<>"']/g, c => CODES[c]));
export const h = (parts, ...values) => new Html(parts.reduce((s, part, i) => s + text(values[i - 1]) + part));
export const put = (el, x) => { el.innerHTML = text(x); };
export const $ = (q, root = document) => root.querySelector(q);

// data-act="name" on a button and data-on="name" on a field run these; data-arg is passed along.
const acts = {};
export const actions = more => Object.assign(acts, more);
const run = (attr, e) => {
  const el = e.target.closest?.(`[${attr}]`);
  if (el) acts[el.getAttribute(attr)]?.(el.dataset.arg, el, e);
};
document.addEventListener('click', e => run('data-act', e));
document.addEventListener('input', e => run('data-on', e));
document.addEventListener('change', e => run('data-change', e));
document.addEventListener('submit', e => { e.preventDefault(); run('data-submit', e); });

export const tip = t => h`data-t="${t}"`;
// A small ? that explains a line on hover or tap.
export const help = t => h`<span class="q" tabindex="0" role="note" aria-label="${t}" ${tip(t)}>?</span>`;
export const dot = firm => h`<span class="dot" style="background:var(--${firm})"></span>`;
export const fact = (name, value, small, cls = '') =>
  h`<div><dt>${name}</dt><dd class="${cls}">${value}</dd>${small ? h`<small>${small}</small>` : ''}</div>`;

// A section that opens on a tap: title and one line stay in view. What was opened stays open on a redraw.
const unfolded = new Set();
export const fold = (id, title, line, body) => h`<details class="fold" data-fold="${id}" ${unfolded.has(id) ? h`open` : ''}><summary><h2>${title}</h2><span class="mut">${line}</span></summary>${body}</details>`;
document.addEventListener('toggle', e => {
  const id = e.target.dataset?.fold;
  if (id) unfolded[e.target.open ? 'add' : 'delete'](id);
}, true);

// Rows become stacked blocks on a phone, so the roles are written out: display:block drops them.
export const table = (label, cols, rows) => h`<div class="panel scroll"><table role="table" aria-label="${label}"><thead role="rowgroup"><tr role="row">${
  cols.map(c => h`<th role="columnheader">${c}</th>`)}</tr></thead><tbody role="rowgroup">${rows.map(r =>
  h`<tr role="row" class="${r.on ? 'on' : ''}">${r.cells.map((c, i) => {
    const { v, cls = '' } = c?.v !== undefined ? c : { v: c };
    return h`<td role="cell" data-l="${cols[i]}" class="${cls}">${v}</td>`;
  })}</tr>`)}</tbody></table></div>`;

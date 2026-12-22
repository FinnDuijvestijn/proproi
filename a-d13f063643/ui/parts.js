// The parts every page is built from, and the time ranges they share.

import { $, actions, dot, h, help, put } from './html.js';
import { addDays, col, nice, pl, sg, usd } from './format.js';
import { CHOICES, RANGES, S, app, firms, scope, today, types } from './state.js';
import { ic } from './icons.js';

export const iconButton = (icon, label, act, arg = '', cls = '') => h`<button type="button" class="round ${cls}" aria-label="${label}" data-act="${act}" data-arg="${arg}">${ic(icon, 22)}</button>`;
// A page you came to from another one: a back arrow, a small title in the middle, one button on the right.
export const pushHead = (name, sub = '', right = '') => h`<header class="push">${iconButton('left', 'Back', 'back')}<div><h1>${name}</h1>${sub ? h`<p>${sub}</p>` : ''}</div>${right || h`<span class="round"></span>`}</header>`;
// A PC has room for a menu on the left, columns, and the filters in view.
export const wide = () => innerWidth >= 1000;
// kinds: the filters this page listens to
export const tabHead = (name, kinds = ['firm', 'type']) => h`<header class="tab"><h1>${name}</h1>${!kinds.length ? '' : wide() ? h`<div class="pills">${kinds.map(pill)}</div>` : iconButton('filter', 'Filter', 'filterSheet')}</header>`;
const EVERY = { firm: 'All firms', type: 'All types', per: 'All time', stage: 'All accounts' };
const pill = k => h`<label class="pillsel"><select aria-label="${EVERY[k]}" data-change="pickSel" data-arg="${k}">${(k === 'firm' ? ['All', ...firms()] : k === 'type' ? ['All', ...types()] : CHOICES[k]).map(x => h`<option value="${x}" ${S[k] === x ? h`selected` : ''}>${x === 'All' ? EVERY[k] : x}</option>`)}</select></label>`;
export const box = (inner, id = '') => h`<section class="box" ${id ? h`id="${id}"` : ''}>${inner}</section>`;
// rows: [{ cells: [value or { v, cls }], act, arg, on }]
export const grid = (label, cols, rows) => h`<table class="tb" aria-label="${label}"><thead><tr>${cols.map(c => h`<th>${c}</th>`)}</tr></thead><tbody>${rows.map(r => h`<tr class="${r.on ? 'on' : ''} ${r.act ? 'go' : ''}" ${r.act ? h`data-act="${r.act}" data-arg="${r.arg}" tabindex="0"` : ''}>${r.cells.map(c => (c?.v !== undefined ? h`<td class="${c.cls ?? ''}">${c.v}</td>` : h`<td>${c}</td>`))}</tr>`)}</tbody></table>`;
addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches?.('tr[data-act]')) e.target.click(); });
export const title = (name, right = '') => h`<div class="title"><h2>${name}</h2>${right}</div>`;
export const amount = (v, cls = '') => h`<b class="${col(v)} ${cls}">${sg(v)}</b>`;
export const who = (firm, label) => h`${dot(firm)}${app.name(label)}`;

// One row of a list: name and small line on the left, value and small line on the right. With act it can be tapped.
export function item({ name, small, value = '', under, act, arg = '', icon, chevron = !!act, cls = '' }) {
  const inner = h`${icon ? ic(icon, 22) : ''}<span class="a"><span class="n">${name}</span>${small ? h`<small>${small}</small>` : ''}</span><span class="v">${value}${under ? h`<small>${under}</small>` : ''}</span>${chevron ? h`<span class="chev">${ic('right', 18)}</span>` : ''}`;
  return act ? h`<button type="button" class="it ${cls}" data-act="${act}" data-arg="${arg}">${inner}</button>` : h`<div class="it ${cls}">${inner}</div>`;
}
export const list = (rows, id = '') => h`<div class="lst" ${id ? h`id="${id}"` : ''}>${rows}</div>`;
export const seg = (options, on, act, label, id = '') => h`<div class="seg" role="group" aria-label="${label}" ${id ? h`id="${id}"` : ''}>${options.map(([k, name]) => h`<button type="button" aria-pressed="${String(k) === String(on)}" data-act="${act}" data-arg="${k}">${name}</button>`)}</div>`;
export const foot = h`<p class="foot">Values assume random trades with no edge.</p>`;

export const winBar = (done, of) => h`<span class="wins" aria-hidden="true">${Array.from({ length: of }, (_, i) => h`<i class="${i < done ? 'got' : ''}"></i>`)}</span>`;
export const winsHave = a => (a.step?.kind === 'withdraw' ? a.win_days_needed : Math.min(a.win_days, a.win_days_needed));

// ---------------------------------------------------------------- the two parts of open value
export const readyText = b => `${pl(b.accounts, 'account')} past the buffer. The hard part is done: ${usd(b.yours)} of profit at your 90% sits in ${b.accounts === 1 ? 'it' : 'them'}, waiting to be paid out. Worth a bit less than that, as caps and the amount you must leave in slow it down.`;
export const buildingText = b => `${pl(b.rest, 'account')} not past the buffer yet. Each pays only if it gets there, so most end at $0 and a few pay a lot. This is the average.`;

// ---------------------------------------------------------------- filters
export function chips(kinds) {
  if (wide()) return '';
  const on = kinds.filter(k => S[k] !== 'All');
  return on.length ? h`<div class="chips">${on.map(k => h`<button type="button" data-act="filter" data-arg="${k}:All" aria-label="Remove filter ${S[k]}">${k === 'firm' ? dot(S.firm) : ''}${S[k]}${ic('x', 14, { w: 2.4 })}</button>`)}</div>` : '';
}

// ---------------------------------------------------------------- time ranges
export const SHORT = { '7 days': '1W', '30 days': '1M', '90 days': '3M', 'This year': 'YTD', 'All time': 'All' };
export const PAST = { '7 days': 'past week', '30 days': 'past month', '90 days': 'past 3 months', 'This year': 'this year', 'All time': 'all time', Custom: 'these dates' };
// what a line covers: the chosen period, or from the first logged day when that came later
export const covers = c => (c.since ? `since ${nice(c.since)}` : PAST[S.range]);
export const rangeBar = act => h`<div class="rng" role="group" aria-label="Time range">${RANGES.filter(r => SHORT[r]).map(r => h`<button type="button" aria-label="${r}" aria-pressed="${S.range === r}" data-act="${act}" data-arg="${r}"><span>${SHORT[r]}</span></button>`)}</div>`;
// The chosen dates as { a, b }, or { err } when they can't be used. start: the first day there is anything.
export function span(start) {
  let a, b = today();
  if (S.range === 'Custom') {
    a = S.ca; b = S.cb;
    if (!a || !b) return { err: 'Pick both dates.' };
    if (a > b) return { err: 'The first date is after the second.' };
  } else a = S.range === 'All time' ? '' : S.range === 'This year' ? today().slice(0, 4) + '-01-01' : addDays(today(), 1 - parseInt(S.range, 10));
  if (start && a < start) a = start;
  if (b > today()) b = today();
  return a > b ? { err: 'You had no accounts between these dates.' } : { a, b };
}

// ---------------------------------------------------------------- the ? bubble
const tip = $('#tip');
document.addEventListener('click', e => {
  const q = e.target.closest?.('.q');
  if (!q || tip.dataset.of === q.dataset.t) { tip.className = ''; tip.dataset.of = ''; return; }
  ($('#dlg').open ? $('#dlg') : document.body).append(tip);       // above an open panel
  tip.textContent = tip.dataset.of = q.dataset.t;
  tip.className = 'show';
  const b = q.getBoundingClientRect(), w = tip.offsetWidth, below = b.bottom + 10 + tip.offsetHeight < innerHeight - 150;
  tip.style.left = Math.max(16, Math.min(innerWidth - w - 16, b.left + b.width / 2 - w / 2)) + 'px';
  tip.style.top = (below ? b.bottom + 10 : b.top - 10 - tip.offsetHeight) + 'px';
});
addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.q')) { e.preventDefault(); e.target.click(); } });
addEventListener('scroll', () => { tip.className = ''; tip.dataset.of = ''; }, { passive: true, capture: true });

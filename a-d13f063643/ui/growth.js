// Expected profit over time: the line on Home and on Daily, what it is made of, and the dates it covers.

import { $, actions, h, put } from './html.js';
import { addDays, nice } from './format.js';
import { S, app, days, keepUrl, pastEv, scope, today } from './state.js';
import { list, seg, span } from './parts.js';
import { open } from './dialog.js';

let mode = 'trading';                       // what the line counts, remembered on this device
try { if (localStorage.getItem('proproi-ev') === 'all') mode = 'all'; } catch { /* private window */ }
export const trading = () => mode === 'trading';
export const weekday = d => ![0, 6].includes(new Date(d).getUTCDay());
const quiet = (p, i, l, was) => !weekday(p.date) && i < l.length - 1 && Math.abs(p.v - (l[i - 1]?.v ?? was)) < 0.5;     // a weekend in which nothing happened
// pts: [{ date, v, level }]. It starts the day before, at the level the period began at, so the first day's own change shows too.
export function trim(pts, base, start) {
  const kept = pts.filter((p, i, l) => !quiet(p, i, l, base));
  return [{ ...kept[0], date: addDays(kept[0].date, -1), v: base, level: start }, ...kept];
}

// The change since `from` (null: since nothing), day by day and starting at 0: from trading only, or all of it.
export function evLine(L, from, only) {
  const base = from ? from.actual : 0;
  let sum = 0;
  return [0, ...L.map(d => (only ? sum += d.trading : d.actual - base))];
}
// The chosen dates for a filter: { pts } or { none: why there is no line }. all: every day in them; from: the day before.
export function growth(f, only = trading()) {
  const P = pastEv(f), own = days(f), first = own.first_logged, s = span(own.days[0]?.date);
  if (s.err) return { none: s.err };
  const H = P.days.map((d, i) => ({ ...d, trading: own.days[i].trading })), counts = only && !!first;
  if (only && !first) return { none: 'No results logged yet.' };
  const a = counts && first > s.a ? first : s.a, i0 = H.findIndex(d => d.date >= a), all = i0 < 0 ? [] : H.slice(i0).filter(d => d.date <= s.b), from = i0 > 0 ? H[i0 - 1] : null;
  if (!all.length) return { none: only ? 'No results logged in this period.' : 'Nothing in this period.' };
  const start = from ? from.actual : 0, line = evLine(all, from, only);
  const pts = trim(all.map((d, i) => ({ date: d.date, v: line[i + 1], level: d.actual })), 0, start), notes = [], odd = [...new Set(all.flatMap(d => d.untabled))].sort();
  if (!only && all.some(d => d.estimated) && P.logged_from) notes.push(`Before ${nice(P.logged_from)} the path is assumed from your purchase, pass and payout dates.`);
  if (!only && odd.length) notes.push(`${odd.join(' and ')} count at their cost, with no EV.`);
  return { pts, base: 0, trading: only, since: counts && first > s.a ? first : null, notes: notes.join(' '), parts: () => evParts(all, from, first) };
}
// What the whole change is made of, in whole dollars that add up. Trading counts from the first logged day; what fits
// nowhere else (the assumed path before that day, adjustments after it) is `rest`, under `name`.
export function evParts(all, from, first) {
  const start = from ? from.actual : 0;
  let trade = 0, buying = 0, expenses = 0, before = 0, later = 0, was = start;
  for (const d of all) {
    const on = first && d.date >= first, t = on ? d.trading : 0, r = d.actual - was - d.buying + d.expenses - t;
    trade += t; buying += d.buying; expenses += d.expenses; was = d.actual;
    if (on) later += r; else before += r;
  }
  [trade, buying, expenses] = [trade, buying, expenses].map(Math.round);
  const total = Math.round(all.at(-1).actual - start), a = Math.abs(before) >= 0.5, z = Math.abs(later) >= 0.5;
  if (!a && !z) return { total, trading: trade, buying: total - trade + expenses, expenses, rest: 0, name: '' };
  return { total, trading: trade, buying, expenses, rest: total - trade - buying + expenses, name: a && z ? 'Other' : a ? 'Before logging' : 'Adjusted' };
}
// Everything since the first purchase, whatever dates the chart shows.
export function allParts(f = {}) {
  const P = pastEv(f), own = days(f);
  return evParts(P.days.map((d, i) => ({ ...d, trading: own.days[i].trading })), null, own.first_logged);
}

// ---------------------------------------------------------------- the sheet with dates
export function datesSheet(modes) {
  const start = days({}).days[0]?.date ?? today(), now = { ca: S.ca, cb: S.cb }, s = span(days(scope()).days[0]?.date);
  if (!s.err) Object.assign(now, { ca: s.a, cb: s.b });          // start from what the chart shows now
  const date = (k, name) => h`<label class="it fld" for="${k}"><span class="a"><span class="n">${name}</span></span><input type="date" id="${k}" min="${start}" max="${today()}" value="${now[k] || today()}" data-change="clearProblem"></label>`;
  open('Chart', h`<h2>Chart</h2>${modes ? h`<div class="set"><span>Expected profit</span>${modeSeg()}</div>` : ''}<div class="set"><span>Dates</span></div>${list([date('ca', 'From'), date('cb', 'To')])}<div class="btns"><p class="err" id="problem" role="alert"></p><button type="button" class="main" data-act="useDates">Show these dates</button></div>`, 'sheet');
}
export const modeSeg = () => seg([['trading', 'Trading only'], ['all', 'With buying']], mode, 'evMode', 'What the line counts');
export const evMode = m => {
  mode = m;
  try { localStorage.setItem('proproi-ev', m); } catch { /* private window: lasts until reload */ }
  document.querySelectorAll('[data-act=evMode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === m));
};
actions({
  clearProblem() { put($('#problem'), ''); },
  useDates() {
    const old = { range: S.range, ca: S.ca, cb: S.cb };
    Object.assign(S, { range: 'Custom', ca: $('#ca').value, cb: $('#cb').value });
    const { err } = span(days({}).days[0]?.date);
    if (err) { Object.assign(S, old); $('#problem').textContent = err; return; }
    $('#dlg').close(); keepUrl(); app.redraw();
  },
});

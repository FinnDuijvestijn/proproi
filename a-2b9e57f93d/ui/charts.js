// Charts as SVG. Widths match the real pixels, so chart text stays 13px at any size.

import { $, h, help, tip } from './html.js';
import { month, near, nice, niceW, odds, pc, pl, sg, soon, usd } from './format.js';
import { app, today } from './state.js';

export const phone = () => innerWidth <= 820;
export const full = () => Math.max(260, $('#page').clientWidth - (phone() ? 32 : 48));
const half = () => (phone() ? full() : Math.max(260, ($('#page').clientWidth - 20) / 2 - 48));
const empty = t => h`<p class="mut" style="margin:0">${t}</p>`;

// The money bar, on one dollar scale. Colour says how sure it is: bright is yours, darker is ready to pay, striped is
// an average. o: { ready, building } in dollars, or null.
// Ahead: what you spent, then the profit on top of it. Behind: what came in, with what you spent marked underneath.
export function moneyLine(spent, rec, o) {
  const ready = o ? o.ready : 0, building = o ? o.building : 0, end = rec + ready + building, max = Math.max(end, spent, 1), ahead = rec >= spent;
  const parts = [
    ...(ahead ? [['spent', 'Spent', spent, usd(spent), ''], ['paid', 'Profit now', rec - spent, sg(rec - spent), 'g']] : [['paid', 'Paid out', rec, usd(rec), 'g']]),
    ['ready', 'Ready to pay', ready, sg(ready), ''], ['building', 'Still building', building, sg(building), 'mut'],
    ['short', 'Not earned back', spent - end, usd(spent - end), 'l'],
  ].filter(p => p[2] >= 1);
  const W = full(), px = v => v / max * W, cols = list => `grid-template-columns:${list.map(v => `minmax(0,${v.toFixed(0)}fr)`).join(' ')}`;
  const fits = parts.every(([, name, v, amount]) => px(v) >= Math.max(name.length * 7, amount.length * 10.5) + 8);
  const label = ([k, name, , amount, c]) => h`<div class="m-${k}">${fits ? '' : h`<i class="${k}"></i>`}<span>${name}</span><b class="${c}">${amount}</b></div>`;
  const under = ahead ? [[rec, 'Paid out', ''], [end - rec, 'Still to come', 'soft']] : [[spent, 'Spent', ''], [max - spent, '', '']];
  const sums = under.filter(u => u[0] >= 1), brace = ([v, name, c]) => h`<div>${name && px(v) >= 90 ? h`<i class="${c}"></i><span>${name}</span> <b>${usd(v)}</b>` : ''}</div>`;
  return h`<div class="money" role="img" aria-label="${parts.map(([, name, , amount]) => `${name} ${amount}`).join(', ')}">${fits ? h`<div class="mlabels" style="${cols(parts.map(p => p[2]))}">${parts.map(label)}</div>` : ''}
  <div class="mbar" style="${cols(parts.map(p => p[2]))}">${parts.map(([k, name, , amount]) => h`<i class="${k}" ${tip(`${name}: ${amount}`)}></i>`)}</div>
  <div class="msums" style="${cols(sums.map(u => u[0]))}">${sums.map(brace)}</div>${fits ? '' : h`<div class="mlist">${parts.map(label)}</div>`}</div>`;
}

// Bust floor to the target, for one open account.
export function runway(a, start) {
  if (a.unvalued) return h`<span class="run-none">Not valued</span>`;
  const lo = a.floor, hi = Math.max(a.goal, a.balance), x = v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)), b = x(a.balance);
  const room = usd(a.balance - lo), left = a.goal - a.balance;
  // past the buffer only winning days are missing, so those are what it shows
  if (a.step.kind === 'wait' || a.step.kind === 'withdraw') {
    const n = a.win_days_needed, done = a.step.kind === 'withdraw' ? n : Math.min(a.win_days, n), says = done >= n ? 'payout ready' : `${done} of ${n} winning days`;
    return h`<span class="run wins" ${tip(`${room} above the bust floor\n${says}`)}><span>${Array.from({ length: n }, (_, i) => h`<i class="${i < done ? 'won' : ''}"></i>`)}</span><em style="left:0">${room} to bust</em><em style="right:0">${says}</em></span>`;
  }
  const goal = left <= 0.5 ? (a.buffered ? 'ready to pay' : 'at target') : `${usd(left)} to ${a.phase === 'eval' ? 'pass' : a.payouts_taken ? 'next step' : 'cash out'}`;
  return h`<span class="run" ${tip(`${room} above the bust floor\n${left > 0.5 ? usd(left) + ' to go' : 'At the target'}`)}><i class="t"></i><i style="left:0;width:${b}%;background:var(--${a.balance >= start ? 'gain' : 'loss'})"></i>${
    start > lo ? h`<i class="st" style="left:${x(start)}%"></i>` : ''}<i class="m" style="left:${b}%"></i><em style="left:0">${room} to bust</em><em style="right:0">${goal}</em></span>`;
}

// ---------------------------------------------------------------- cash over time
let CASH = null;
// all: every day from the first money on, with running totals. from: where the chart starts.
// A smooth line through points that never overshoots them (monotone cubic, Fritsch-Carlson),
// so a running total that only goes up is drawn as a calm curve that only goes up.
function smooth(P) {
  const n = P.length, f = v => v.toFixed(1);
  if (n < 3) return P.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join('');
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / ((P[i + 1][0] - P[i][0]) || 1e-9));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], t = a * a + b * b;
    if (t > 9) { const k = 3 / Math.sqrt(t); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  let out = `M${f(P[0][0])} ${f(P[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h3 = (P[i + 1][0] - P[i][0]) / 3;
    out += `C${f(P[i][0] + h3)} ${f(P[i][1] + m[i] * h3)} ${f(P[i + 1][0] - h3)} ${f(P[i + 1][1] - m[i + 1] * h3)} ${f(P[i + 1][0])} ${f(P[i + 1][1])}`;
  }
  return out;
}

export function cashChart(all, from) {
  CASH = null;
  const before = from ? all.filter(d => d.date < from).at(-1) : null, L = from ? all.filter(d => d.date >= from) : all;
  const s0 = before?.spent || 0, r0 = before?.received || 0;
  const sp = L.map(d => d.spent - s0), rc = L.map(d => d.received - r0);
  if (!L.length || (sp.at(-1) < 0.5 && rc.at(-1) < 0.5)) return empty('Nothing in this period.');
  const n = Math.max(1, L.length - 1), W = half(), H = phone() ? 230 : 308, R = 68, max = Math.max(...sp, ...rc, 1) * 1.08;
  const x = i => i / n * (W - R), y = v => H - 24 - v / max * (H - 40);
  CASH = { L, sp, rc, n, W, R };
  const path = s => smooth(s.map((v, i) => [x(i), y(v)]));
  const dot = (v, c) => h`<circle cx="${x(n)}" cy="${y(v)}" r="4.5" fill="${c}" stroke="var(--panel)" stroke-width="2"/>`;
  const st = [50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000].find(s => max / s <= 4) || 50000, ticks = [];
  for (let v = 0; v < max; v += st) ticks.push(v);
  let e1 = y(rc.at(-1)), e2 = y(sp.at(-1));
  if (Math.abs(e1 - e2) < 34) {
    const up = e1 <= e2, m = Math.min(H - 56, Math.max(24, (e1 + e2) / 2));
    e1 = m + (up ? -17 : 17); e2 = m + (up ? 17 : -17);
  }
  const end = (v, yy, name) => h`<text class="s" x="${W - R + 8}" y="${Math.min(yy, H - 34)}">${usd(v)}</text><text x="${W - R + 8}" y="${Math.min(yy, H - 34) + 15}">${name}</text>`;
  return h`<svg id="cash" viewBox="0 0 ${W} ${H}" role="img" aria-label="Paid out ${usd(rc.at(-1))} and spent ${usd(sp.at(-1))} since ${nice(L[0].date)}">${
    ticks.map(v => h`<line x1="0" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/>`)}<defs><linearGradient id="cashfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--gain)" stop-opacity=".16"/><stop offset="1" stop-color="var(--gain)" stop-opacity="0"/></linearGradient></defs><path d="${path(rc)}L${x(n).toFixed(1)} ${y(0).toFixed(1)}L0 ${y(0).toFixed(1)}Z" fill="url(#cashfill)"/><path d="${path(sp)}" fill="none" stroke="var(--loss)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><path d="${path(rc)}" fill="none" stroke="var(--gain)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${dot(sp.at(-1), 'var(--loss)')}${dot(rc.at(-1), 'var(--gain)')}${
    ticks.slice(1).map(v => h`<text class="halo" x="0" y="${y(v) - 4}">${usd(v)}</text>`)}${end(rc.at(-1), e1, 'paid out')}${end(sp.at(-1), e2, 'spent')}<text x="0" y="${H - 4}">${nice(L[0].date)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${L.at(-1).date === today() ? 'Today' : nice(L.at(-1).date)}</text><line id="cross" y1="6" y2="${H - 24}" stroke="var(--ink)" visibility="hidden"/></svg>`;
}

// ---------------------------------------------------------------- results
export function funnel(f, firm) {
  const bars = (top, rows) => h`<div class="fun">${rows.map(([v, name, note]) => h`<div><p><b>${v}</b> ${name} <span class="mut">${note}</span></p><span class="bar" style="width:${v / top * 100}%"></span></div>`)}</div>`;
  const times = (n, who) => h`<p class="mut" style="margin:16px 0 0">${who} paid you ${n === 1 ? 'once' : `${n} times`}.</p>`;
  const { eval: e, instant: a } = f, evals = e.bought || e.passed, alpha = a.bought || a.open;
  if (!evals && !alpha) return empty('Nothing bought of this kind.');
  if (!evals) return h`${bars(Math.max(a.bought, 1), [[a.bought, 'accounts bought', `(${a.open} still open)`], [a.paid, 'got paid', `of ${a.bought} bought`], [a.busted, 'busted', `of ${a.bought} bought`]])}${
    times(a.payouts, a.paid === 1 ? 'That account' : `Those ${a.paid} accounts`)}`;
  return h`${bars(Math.max(e.bought, e.passed, 1), [[e.bought, 'evals bought', `(${e.open} still open)`], [e.passed, 'passed', `of ${e.finished} finished`], [e.paid, 'got paid', `of ${e.funded_finished} finished`]])}${
    times(e.payouts, `Those ${e.paid} funded accounts`)}${alpha && firm === 'All' ? h`<p class="note">Alpha skips the eval: ${a.bought} bought, ${a.paid} got paid, ${a.busted} busted, ${a.open} still open.</p>` : ''}`;
}

export function luck(l, midLife) {
  if (!l.eval && !l.instant) return empty('Luck shows up once accounts have finished.');
  const parts = [];
  if (l.eval) {
    const { finished: n, actual, expected: mu, sd, low, high, chance_this_or_fewer: less, chance_this_or_more: more } = l.eval;
    const say = more < 0.1 ? 'Luckier than random.' : less < 0.1 ? 'Unluckier than random.' : Math.abs(actual - mu) <= sd / 2 ? 'Right on average.' : actual > mu ? 'A little lucky.' : 'A little unlucky.';
    parts.push(h`<p style="margin:0 0 10px"><b>${say}</b> <span class="mut">${actual} of your ${n} finished evals passed. Random trading would pass about ${Math.round(mu)}.</span></p>`);
    if (sd > 0.5) {
      const W = half(), a = Math.min(mu - 3.4 * sd, actual - 1), b = Math.max(mu + 3.4 * sd, actual + 1), x = v => (v - a) / (b - a) * W;
      const d = Array.from({ length: 81 }, (_, i) => { const v = a + i / 80 * (b - a); return `${i ? 'L' : 'M'}${x(v).toFixed(1)} ${(110 - 86 * Math.exp(-((v - mu) ** 2) / 2 / sd / sd)).toFixed(1)}`; }).join('');
      const X = x(actual);
      parts.push(h`<svg viewBox="0 0 ${W} 136" role="img" aria-label="${actual} passes against ${Math.round(mu)} expected"><path d="${d}L${W} 110L0 110Z" fill="var(--sunk)" stroke="var(--line)"/><line x1="${X}" x2="${X}" y1="20" y2="110" stroke="var(--ink)" stroke-width="3"/><text class="s" x="${X}" y="13" text-anchor="${X < 30 ? 'start' : X > W - 30 ? 'end' : 'middle'}">You, ${actual}</text><text x="${Math.max(0, x(low))}" y="130" text-anchor="${x(low) < 32 ? 'start' : 'middle'}">${Math.round(low)}, unlucky</text><text x="${x(high)}" y="130" text-anchor="${x(high) > W - 32 ? 'end' : 'middle'}">${Math.round(high)}, lucky</text></svg>`);
    }
  }
  if (l.instant) parts.push(h`<p style="margin:${l.eval ? 14 : 0}px 0 0"><b>Alpha:</b> <span class="mut">${l.instant.paid} of ${l.instant.accounts} accounts got paid so far. Random trading would get about ${l.instant.expected.toFixed(1)} paid in the end. From where they stand now, yours should reach about ${l.instant.now.toFixed(1)}.</span></p>`);
  parts.push(h`<p class="note">All time.${midLife && l.eval ? ' Your open evals are counted as part of the ones you bought.' : ''}</p>`);
  return h`${parts}`;
}

export function months(rows) {
  if (!rows.length) return empty('Nothing in this period.');
  const W = full(), bw = W / rows.length, mx = Math.max(...rows.flatMap(r => [r.received, r.spent]), 1), b = Math.min(30, bw / 2 - 3), y = v => v / mx * 145;
  const skip = Math.ceil(34 / bw);     // many months: label every other one
  const short = v => (v < 1000 ? usd(v) : `$${(v / 1000).toFixed(1)}k`);
  // amounts above the bars when both fit, else only on hover
  const amount = (v, x, side) => (bw >= 70 && v >= 0.5 ? h`<text class="amt" text-anchor="${side}" x="${x}" y="${160 - y(v)}">${short(v)}</text>` : '');
  return h`<svg viewBox="0 0 ${W} 192" role="img" aria-label="Paid out and spent per month">${rows.map((r, i) => {
    const c = i * bw + bw / 2, n = month(r.month);
    return h`<g ${tip(`${n} ${r.month.slice(0, 4)}\nPaid out ${usd(r.received)}\nSpent ${usd(r.spent)}\nResult ${sg(r.profit)}`)}><rect x="${i * bw}" y="0" width="${bw}" height="192" fill="transparent"/><rect x="${c - b - 1}" y="${165 - y(r.received)}" width="${b}" height="${y(r.received)}" rx="3" fill="var(--gain)"/><rect x="${c + 1}" y="${165 - y(r.spent)}" width="${b}" height="${y(r.spent)}" rx="3" fill="var(--loss)"/>${amount(r.received, c - 2, 'end')}${amount(r.spent, c + 2, 'start')}${i % skip ? '' : h`<text text-anchor="middle" x="${c}" y="186">${n}</text>`}</g>`;
  })}<line x1="0" x2="${W}" y1="165" y2="165" stroke="var(--line)"/></svg>`;
}

// ---------------------------------------------------------------- EV over time
let GROW = null;
// The line: 0, then each day's total since the range started. L: history days in the range, each with that day's own
// trading (core/daily.js); `from`: the day before it (null: the range starts at the first day).
export function evLine(L, from, trading) {
  const base = from ? from.actual : 0;
  let sum = 0;
  return [0, ...L.map(d => (trading ? sum += d.trading : d.actual - base))];
}
// What the whole change is made of, in whole dollars that add up. Trading counts from the first logged day; what fits
// nowhere else (the assumed path before that day, adjustments after it) is `rest`, under `name`.
export function evParts(L, from, first) {
  let trading = 0, buying = 0, expenses = 0, before = 0, later = 0, was = from ? from.actual : 0;
  for (const d of L) {
    const on = first && d.date >= first, t = on ? d.trading : 0, r = d.actual - was - d.buying + d.expenses - t;
    trading += t; buying += d.buying; expenses += d.expenses; was = d.actual;
    if (on) later += r; else before += r;
  }
  [trading, buying, expenses] = [trading, buying, expenses].map(Math.round);
  const total = Math.round(evLine(L, from, false).at(-1)), a = Math.abs(before) >= 0.5, z = Math.abs(later) >= 0.5;
  if (!a && !z) return { total, trading, buying: total - trading + expenses, expenses, rest: 0, name: '' };
  return { total, trading, buying, expenses, rest: total - trading - buying + expenses, name: a && z ? 'Other' : a ? 'Before logging' : 'Adjusted' };
}

// One line from $0. Trading: green above zero and red below it. With buying: one neutral line.
export function evChart(L, v, trading, picked) {
  const n = L.length, W = full(), H = phone() ? 236 : 310, side = q => (q >= 0.5 ? 1 : q <= -0.5 ? -1 : 0);
  let lo = Math.min(...v), hi = Math.max(...v);
  const few = trading && n < 10;       // a few days don't fill the chart: $0 stays in the middle, and each day gets a dot
  if (few) { hi = Math.max(250, hi, -lo); lo = -hi; }
  const pad = Math.max((hi - lo) * 0.05, (100 - hi + lo) / 2);
  const flat = hi === lo;
  if (hi > 0 || flat) hi += pad;
  if (lo < 0 || flat) lo -= pad;
  const st = [50, 100, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000].find(q => Math.floor(hi / q) + Math.floor(-lo / q) < (phone() ? 4 : 5)) || 100000, ticks = [];
  for (let q = Math.ceil(lo / st) * st; q <= hi; q += st) ticks.push(q || 0);
  const short = q => (q ? (q < 0 ? '−' : '+') + '$' + (Math.abs(q) < 1000 ? Math.abs(q) : Math.abs(q) / 1000 + 'k') : '$0');
  const R = Math.max(...ticks.map(q => short(q).length)) * 7.5 + 12;       // the price axis, on the right
  const x = i => i / n * (W - R), y = q => 8 + (hi - q) / (hi - lo) * (H - 40), p = (i, q) => `${x(i).toFixed(1)} ${y(q).toFixed(1)}`;
  const line = { 1: '', 0: '', '-1': '' };
  let was = null;
  const add = (s, i, a, j, b) => { line[s] += `${s === was ? '' : `M${p(i, a)}`}L${p(j, b)}`; was = s; };
  for (let i = 1; i <= n; i++) {
    const a = v[i - 1], b = v[i], s = side(a), z = side(b);
    if (s * z < 0) { const k = i - 1 + a / (a - b); add(s, i - 1, a, k, 0); add(z, k, 0, i, b); } else add(s || z, i - 1, a, i, b);
  }
  const all = v.map((q, i) => p(i, q)).join('L'), y0 = y(0), ink = q => (trading ? ['var(--loss)', 'var(--mut)', 'var(--gain)'][side(q) + 1] : 'var(--ink)');
  const stop = (o, q, a) => h`<stop offset="${o}" stop-color="${ink(q)}" stop-opacity="${a}"/>`, mid = ((y0 - 8) / (H - 40)).toFixed(4), deep = trading ? 0.3 : 0.12;
  const stroke = (path, c) => (path ? h`<path d="${path}" fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : '');
  const k = L.findIndex(d => d.date === picked) + 1, name = i => (L[i - 1].date === today() ? 'Today' : nice(L[i - 1].date));
  const every = Math.max(1, Math.round(n / 5)), dates = [];              // a phone shows the first and last date only
  if (!phone()) for (let i = 1 + every; x(n) - x(i) > 100; i += every) if (x(i) - x(1) > 90) dates.push(i);
  GROW = { L, v, W, R, n, x, y, ink };
  return h`<svg id="grow" viewBox="0 0 ${W} ${H}" role="img" aria-label="${trading ? 'EV from trading' : 'EV with buying'} ${sg(v[n])}, ${nice(L[0].date)} to ${name(n)}"><defs><linearGradient id="evfill" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="8" y2="${H - 32}">${stop(0, 1, deep)}${stop(mid, 1, 0.04)}${stop(mid, -1, 0.04)}${stop(1, -1, deep)}</linearGradient></defs><rect width="${W}" height="${H}" fill="transparent"/>${
    ticks.map(q => h`<line x1="0" x2="${W - R}" y1="${y(q)}" y2="${y(q)}" stroke="var(--${q ? 'line' : 'mut'})"/><text x="${W}" y="${y(q) + 4.5}" text-anchor="end">${short(q)}</text>`)}<path d="M${p(0, 0)}L${all}L${p(n, 0)}Z" fill="url(#evfill)"/>${
    trading ? h`${stroke(line[0], ink(0))}${stroke(line[1], ink(1))}${stroke(line[-1], ink(-1))}` : stroke(`M${all}`, ink(0))}${few ? L.slice(1).map((_, i) => h`<circle cx="${x(i + 1)}" cy="${y(v[i + 1])}" r="3.5" fill="${ink(v[i + 1])}"/>`) : ''}<circle cx="${x(n)}" cy="${y(v[n])}" r="5" fill="${ink(v[n])}" stroke="var(--panel)" stroke-width="2"/>${
    k && k < n ? h`<circle cx="${x(k)}" cy="${y(v[k])}" r="6" fill="var(--panel)" stroke="${ink(v[k])}" stroke-width="3"/>` : ''}${
    n > 1 ? h`<text x="${x(1)}" y="${H - 4}" text-anchor="${x(1) > 26 ? 'middle' : 'start'}">${name(1)}</text>` : ''}${dates.map(i => h`<text x="${x(i)}" y="${H - 4}" text-anchor="middle">${name(i)}</text>`)}<text x="${W - R}" y="${H - 4}" text-anchor="end">${name(n)}</text><line id="gcross" y1="8" y2="${H - 32}" stroke="var(--mut)" visibility="hidden"/><circle id="gdot" r="5" stroke="var(--panel)" stroke-width="2" visibility="hidden"/></svg>`;
}
const growAt = e => {
  const b = $('#grow').getBoundingClientRect(), g = GROW;
  return Math.max(1, Math.min(g.n, Math.round((e.clientX - b.left) / b.width * g.W / (g.W - g.R) * g.n)));
};
// The day under the pointer on the EV chart, or null.
export const dayAt = e => (GROW && e.target.closest?.('#grow') ? GROW.L[growAt(e) - 1].date : null);

// Results added up day by day, from $0.
export function runningChart(L) {
  const n = L.length, tot = [0, ...L.map(d => d.total)], W = full(), H = phone() ? 230 : 260, R = 30;
  const top = Math.max(100, ...tot.map(Math.abs)) * 1.08, x = i => i / n * (W - R), y = v => (H - 24) / 2 * (1 - v / top), p = (i, v) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
  const all = [...tot.keys()], line = `M${all.map(i => p(i, tot[i])).join('L')}`, side = tot[n] < 0 ? 'loss' : 'gain', w = (W - R) / n;
  return h`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Total P&L ${sg(tot[n])} over ${pl(n, 'day')}"><line x1="0" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--mut)"/><path d="${line}" fill="none" stroke="var(--${side})" stroke-width="3" stroke-linejoin="round"/><circle cx="${x(n)}" cy="${y(tot[n])}" r="5.5" fill="var(--${side})" stroke="var(--panel)" stroke-width="2"/><text x="${W - R + 11}" y="${y(0) + 5}">$0</text><text x="0" y="${H - 4}">${nice(L[0].date)}</text>${n > 1 ? h`<text x="${W - R}" y="${H - 4}" text-anchor="end">${L[n - 1].date === today() ? 'Today' : nice(L[n - 1].date)}</text>` : ''}${
    L.map((d, i) => h`<rect x="${x(i) + (i ? w / 2 : 0)}" y="0" width="${i && i < n - 1 ? w : w * 1.5}" height="${H - 24}" fill="transparent" ${tip(`${nice(d.date)}\nDay ${sg(d.pnl)}\nTotal ${sg(d.total)}`)}/>`)}</svg>`;
}

// ---------------------------------------------------------------- payouts
let PAID = null;
// t: a payout timeline: expected payouts added up, with a dot at the likely date of each coming payout inside the span.
export function payoutCurve(t, to) {
  const W = full(), H = phone() ? 260 : 320, R = 84, n = t.dates.length, a = Date.parse(today()), z = Math.max(Date.parse(to), a + 864e5);
  const max = Math.max(...t.total, 100) * 1.12, X = d => (Date.parse(d) - a) / (z - a) * (W - R), x = i => X(t.dates[i]), y = v => H - 24 - v / max * (H - 40);
  const st = [50, 100, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000].find(s => max / s <= 4) || 50000, ticks = [];
  for (let v = 0; v < max; v += st) ticks.push(v);
  PAID = { t, W, R, x, n };
  const all = [...t.dates.keys()];
  // from $0 today through each date to the right edge, as a smooth curve (points on the same x merge)
  const pts = s => {
    const P = [[0, y(0)]];
    for (const i of all) { const q = [x(i), y(s[i])]; if (q[0] - P.at(-1)[0] < 0.5) P[P.length - 1] = [P.at(-1)[0], q[1]]; else P.push(q); }
    if (W - R - P.at(-1)[0] >= 0.5) P.push([W - R, P.at(-1)[1]]);
    return P;
  };
  const line = s => (n ? smooth(pts(s)) : `M0 ${y(0)}H${W - R}`);
  const mid = new Date((a + z) / 2).toISOString().slice(0, 10), e = Math.max(20, y(t.expected));
  const lab = (yy, v, name, cls = '') => h`<text class="${cls}" x="${W - R + 9}" y="${yy}">${usd(near(v))}</text><text x="${W - R + 9}" y="${yy + 15}">${name}</text>`;
  // One dot per date, on the expected line; accounts paying the same day stack upwards and share one tooltip.
  const groups = new Map();
  for (const q of t.next) if (q.date && q.date <= to && q.date >= today()) groups.set(q.date, [...(groups.get(q.date) || []), q]);
  const at = d => { let i = 0; while (i < n - 1 && t.dates[i + 1] <= d) i++; return n ? t.total[i] : 0; };
  const dots = [...groups].map(([d, qs]) => {
    const cx = X(d), cy = y(at(d)), say = qs.map(q => `${app.name(q.label)}, ${q.firm} ${q.last ? 'last payout' : `payout ${q.nth}`}\n${niceW(q.date)}\n${usd(near(q.amount, 10))} if it pays\n${odds(q.chance)} chance`).join('\n\n');
    return h`<g class="pay" ${tip(say)}><circle cx="${cx}" cy="${cy - Math.min(qs.length - 1, 2) * 3.5}" r="15" fill="transparent"/>${
      qs.slice(0, 3).map((q, k) => h`<circle cx="${cx}" cy="${cy - k * 7}" r="5.5" fill="var(--${q.firm})" stroke="var(--panel)" stroke-width="2.5"/>`)}</g>`;
  });
  const firms = [...new Set([...groups.values()].flat().map(q => q.firm))];
  const out = h`<svg id="paid" viewBox="0 0 ${W} ${H}" role="img" aria-label="Expected payouts add up to ${usd(near(t.expected))} by ${soon(to)}"><rect width="${W}" height="${H}" fill="transparent"/>${
    ticks.map(v => h`<line x1="0" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/>`)}<path d="${n ? `${line(t.total)}L${W - R} ${y(0)}L0 ${y(0)}Z` : ''}" fill="var(--ready)"/><path d="${line(t.total)}" fill="none" stroke="var(--gain)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${W - R}" cy="${y(n ? t.total.at(-1) : 0)}" r="4.5" fill="var(--gain)" stroke="var(--panel)" stroke-width="2"/>${
    ticks.slice(1).map(v => h`<text class="halo" x="0" y="${y(v) - 4}">${usd(v)}</text>`)}${lab(e, t.expected, 'expected', 's')}<text x="0" y="${H - 4}">Today</text><text x="${(W - R) / 2}" y="${H - 4}" text-anchor="middle">${soon(mid)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${soon(to)}</text><line id="pcross" y1="8" y2="${H - 24}" stroke="var(--ink)" visibility="hidden"/>${dots}</svg>`;
  return h`${out}<p class="key2"><span><i class="ln" style="background:var(--gain)"></i>expected ${help('The average over thousands of simulated futures, so it rises smoothly; each dot is the likely date of one payout.')}</span>${
    firms.length ? h`<span><i class="pd" style="background:${firms.length > 1 ? 'linear-gradient(90deg,var(--Lucid) 50%,var(--Alpha) 50%)' : `var(--${firms[0]})`}"></i>likely payout date</span>` : ''}</p>`;
}

// The ? texts for the two parts of open value: accounts past their buffer, and the ones still building to it.
export const readyHelp = b => help(`${pl(b.accounts, 'account')} past the buffer. The hard part is done: ${usd(b.yours)} of profit at your 90% sits in ${b.accounts === 1 ? 'it' : 'them'}, waiting to be paid out. Worth a bit less than that, as caps and the amount you must leave in slow it down.`);
export const buildingHelp = b => help(`${pl(b.rest, 'account')} not past the buffer yet. Each pays only if it gets there, so most end at $0 and a few pay a lot. This is the average.`);

// ---------------------------------------------------------------- payout sizing
// Average take-home per funded account against the profit it cashes out at, with You, Your target and Best marked.
export function sizeCurve({ curve, you, target, best }, judged) {
  const W = full(), H = phone() ? 260 : 290, G = 52, R = 22, vals = curve.map(c => c.value), lo0 = Math.min(...vals), hi0 = Math.max(...vals);
  const lo = Math.floor((lo0 - (hi0 - lo0) * 0.35) / 100) * 100, hi = hi0 + (hi0 - lo0) * 0.32, a = curve[0].F, z = curve.at(-1).F;
  const x = F => G + (Math.max(a, Math.min(z, F)) - a) / (z - a) * (W - G - R), y = v => 10 + (hi - v) / (hi - lo) * (H - 56);
  const ticks = [], st = [50, 100, 200, 250, 500, 1000].find(s => (hi - lo) / s <= 4) || 2000;
  for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) ticks.push(v);
  const X = [x(target.F), x(best.F)], same = best.F === target.F, tight = !same && Math.abs(X[1] - X[0]) < 92;
  const mark = (px, v, name, money, below, side, fill) => {
    const w = Math.max(name.length, money.length) * 3.7, anchor = side || (px - w < G ? 'start' : px + w > W ? 'end' : 'middle'), tx = anchor === 'start' ? Math.max(px - (side ? 0 : 6), 0) : anchor === 'end' && !side ? W : px, ty = y(v) + (below ? 25 : -31);
    return h`<circle cx="${px}" cy="${y(v)}" r="7" fill="${fill}" stroke="var(--${fill === 'var(--panel)' ? 'gain' : 'panel'})" stroke-width="3" ${tip(`${name}: cash out at ${money}\n${usd(v)} per funded account on average`)}/><text class="s halo" x="${tx}" y="${ty}" text-anchor="${anchor}">${name}</text><text class="halo" x="${tx}" y="${ty + 15}" text-anchor="${anchor}">${money}</text>`;
  };
  const step = phone() ? 4 : 2;
  return h`<p class="mut small" style="margin:0 0 6px">Average take-home per funded account, by the profit you cash out at</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cashing out at ${usd(target.F)} takes home ${usd(target.value)} per funded account on average, ${usd(best.F)} takes home ${usd(best.value)}">${
    ticks.map(v => h`<line x1="${G}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="0" y="${y(v) + 4.5}">${usd(v)}</text>`)}<path d="${curve.map((c, i) => `${i ? 'L' : 'M'}${x(c.F).toFixed(1)} ${y(c.value).toFixed(1)}`).join('')}" fill="none" stroke="var(--gain)" stroke-width="2.5" stroke-linejoin="round"/>${
    curve.map((c, i) => (i % step ? '' : h`<text x="${x(c.F)}" y="${H - 6}" text-anchor="${i === curve.length - 1 ? 'end' : i ? 'middle' : 'start'}">$${c.F / 1000}k</text>`))}${
    curve.map(c => h`<rect x="${x(c.F) - 9}" y="0" width="18" height="${H - 30}" fill="transparent" ${tip(`Cash out at ${usd(c.F)}\n${usd(c.value)} per funded account on average\n${pc(c.reach)} get paid`)}/>`)}${
    mark(X[0], target.value, same ? 'Your target, best' : 'Your target', usd(target.F), false, tight ? 'end' : '', 'var(--gain)')}${same ? '' : mark(X[1], best.value, 'Best', usd(best.F), false, tight ? 'start' : '', 'var(--panel)')}${
    judged ? mark(x(you.size), you.fair, 'You', usd(near(you.size)), true, '', 'var(--ink)') : ''}</svg>`;
}

// Value per funded account by cash-out target, from $0 up so small differences look small. Tap a target to try it.
export function targetCurve({ curve, best }, F, name) {
  const W = full(), H = phone() ? 190 : 210, a = curve[0].F, z = curve.at(-1).F, at = curve.find(c => c.F === F), same = best.F === F;
  const x = f => 8 + (f - a) / (z - a) * (W - 16), y = v => H - 26 - v / best.value * (H - 80), line = curve.map(c => `${x(c.F).toFixed(1)} ${y(c.value).toFixed(1)}`).join('L');
  const tight = !same && Math.abs(x(best.F) - x(F)) < 110, left = F < best.F, w = (W - 16) / (curve.length - 1);
  // side: when the two marks are close, their labels move apart and share one height
  const mark = (c, label, side, cls) => {
    const px = x(c.F), anchor = side || (px < 50 ? 'start' : px > W - 50 ? 'end' : 'middle');
    const tx = side === 'end' ? px + 6 : side === 'start' ? px - 6 : anchor === 'start' ? 0 : anchor === 'end' ? W : px, top = y(tight ? Math.max(c.value, at.value, best.value) : c.value);
    return h`<text x="${tx}" y="${top - 32}" text-anchor="${anchor}">${label}</text><text class="s" x="${tx}" y="${top - 16}" text-anchor="${anchor}">${usd(c.value)}</text><circle cx="${px}" cy="${y(c.value)}" r="7" class="${cls}"/>`;
  };
  return h`<svg class="aim" viewBox="0 0 ${W} ${H}" role="img" aria-label="Cashing out at ${usd(F)} is worth ${usd(at.value)} per funded account, ${usd(best.F)} is worth ${usd(best.value)}"><path d="M${line}L${x(z)} ${H - 26}L${x(a)} ${H - 26}Z" fill="var(--gain)" fill-opacity=".13"/><path d="M${line}" fill="none" stroke="var(--gain)" stroke-width="3" stroke-linejoin="round"/>${
    same ? '' : mark(best, 'Best', tight ? (left ? 'start' : 'end') : '', 'best')}${mark(at, same ? `${name}, best` : name, tight ? (left ? 'end' : 'start') : '', 'at')}${
    curve.filter(c => c.F % 2000 === 0).map(c => h`<text x="${c.F === a ? 0 : c.F === z ? W : x(c.F)}" y="${H - 4}" text-anchor="${c.F === a ? 'start' : c.F === z ? 'end' : 'middle'}">$${c.F / 1000}k</text>`)}${
    curve.map(c => h`<rect x="${x(c.F) - w / 2}" y="0" width="${w}" height="${H}" fill="transparent" data-act="aim" data-arg="${c.F}" ${tip(`Cash out at ${usd(c.F)}\n${usd(c.value)} per funded account\n${pc(c.reach)} get paid`)}/>`)}</svg>`;
}

// Finished funded accounts by number of payouts, next to what the target would give on average.
export function payoutSpread({ you, target }) {
  const n = Math.max(you.counts.length, target.counts.length), W = half(), bw = W / n, b = Math.min(26, bw / 2 - 3);
  const mine = k => you.counts[k] || 0, exp = k => (target.counts[k] || 0) * you.finished, mx = Math.max(1, ...Array.from({ length: n }, (_, k) => Math.max(mine(k), exp(k)))), y = v => v / mx * 130;
  return h`<p style="margin:0 0 4px"><b>Payouts per funded account</b></p><p class="key2" style="margin:0 0 14px"><span><i style="background:var(--ink)"></i>you</span><span><i style="background:var(--gainbg)"></i>expected at ${usd(target.F)}</span></p><svg viewBox="0 0 ${W} 190" role="img" aria-label="${Array.from({ length: n }, (_, k) => `${k} payouts: you ${mine(k)}, expected ${exp(k).toFixed(1)}`).join('; ')}">${Array.from({ length: n }, (_, k) => {
    const c = k * bw + bw / 2;
    return h`<g ${tip(`${pl(k, 'payout')}\nYou: ${pl(mine(k), 'account')}\nExpected: ${exp(k).toFixed(1)}`)}><rect x="${k * bw}" y="0" width="${bw}" height="190" fill="transparent"/><rect x="${c - b - 1}" y="${152 - y(mine(k))}" width="${b}" height="${y(mine(k))}" rx="3" fill="var(--ink)"/><rect x="${c + 1}" y="${152 - y(exp(k))}" width="${b}" height="${y(exp(k))}" rx="3" fill="var(--gainbg)"/>${
      mine(k) ? h`<text class="s" text-anchor="middle" x="${c - b / 2 - 1}" y="${146 - y(mine(k))}">${mine(k)}</text>` : ''}${exp(k) >= 0.05 ? h`<text text-anchor="middle" x="${c + b / 2 + 1}" y="${146 - y(exp(k))}">${exp(k).toFixed(1)}</text>` : ''}<text text-anchor="middle" x="${c}" y="171">${k}</text></g>`;
  })}<line x1="0" x2="${W}" y1="152" y2="152" stroke="var(--line)"/><text x="${W / 2}" y="189" text-anchor="middle">payouts taken</text></svg>`;
}

// ---------------------------------------------------------------- plan
export function planBars(successes, n) {
  let cum = 0;
  const cut = successes.findIndex(s => (cum += s.p) > 0.99), show = successes.slice(0, Math.min(phone() ? 6 : 9, Math.max(2, cut + 1)));
  const mx = Math.max(...show.map(s => s.p)), W = full(), bw = W / show.length;
  return h`<svg viewBox="0 0 ${W} 200" role="img" aria-label="Chance of each number of successful accounts">${show.map(({ k, p, net }) => {
    const y = p / mx * 125, X = k * bw + bw / 2, w = Math.min(bw - 6, 90);
    return h`<g ${tip(`${k} of ${n} succeed: ${(p * 100).toFixed(1)}%\nResult ${sg(net)}`)}><rect x="${k * bw}" y="0" width="${bw}" height="200" fill="transparent"/><rect x="${X - w / 2}" y="${150 - y}" width="${w}" height="${Math.max(y, 1)}" rx="4" fill="var(--${net >= 0 ? 'gain' : 'loss'})"/><text class="s" text-anchor="middle" x="${X}" y="${142 - y}">${pc(p)}</text><text class="s" text-anchor="middle" x="${X}" y="172">${k}</text><text text-anchor="middle" x="${X}" y="191">${Math.abs(net) >= 1000 ? (net < 0 ? '−' : '+') + '$' + (Math.abs(net) / 1000).toFixed(1) + 'k' : sg(net)}</text></g>`;
  })}</svg>`;
}

// ---------------------------------------------------------------- hover
const hover = e => {
  const t = $('#tip'), el = e.target.closest?.('[data-t]');
  let s = el && el.dataset.t;
  const move = (line, on, X) => {
    if (!line) return;
    if (on) { line.setAttribute('x1', X); line.setAttribute('x2', X); }
    line.setAttribute('visibility', on ? 'visible' : 'hidden');
  };
  const cash = CASH && e.target.closest?.('#cash');
  if (cash) {
    const b = cash.getBoundingClientRect(), c = CASH, i = Math.max(0, Math.min(c.L.length - 1, Math.round((e.clientX - b.left) / b.width * c.W / (c.W - c.R) * c.n)));
    s = `${nice(c.L[i].date)}\nPaid out ${usd(c.rc[i])}\nSpent ${usd(c.sp[i])}\nAhead ${sg(c.rc[i] - c.sp[i])}`;
    move($('#cross'), true, i / c.n * (c.W - c.R));
  } else move($('#cross'), false);
  const grow = GROW && e.target.closest?.('#grow'), gd = $('#gdot');
  if (grow) {
    const g = GROW, i = growAt(e), d = g.L[i - 1], year = d.date.slice(0, 4);
    s = `${niceW(d.date)}${year === today().slice(0, 4) ? '' : ` ${year}`}\nDay ${sg(g.v[i] - g.v[i - 1])}\nTotal ${sg(g.v[i])}`;
    move($('#gcross'), true, g.x(i));
    for (const [a, z] of [['cx', g.x(i)], ['cy', g.y(g.v[i])], ['fill', g.ink(g.v[i])], ['visibility', 'visible']]) gd.setAttribute(a, z);
  } else { move($('#gcross'), false); gd?.setAttribute('visibility', 'hidden'); }
  const paid = PAID && e.target.closest?.('#paid');
  if (paid && PAID.n && !el) {
    const { t: d, W, x, n } = PAID, b = paid.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * W;
    let i = 0;
    while (i < n - 1 && Math.abs(x(i + 1) - px) <= Math.abs(x(i) - px)) i++;
    s = `By ${niceW(d.dates[i])}\nExpected ${usd(near(d.total[i]))}`;
    move($('#pcross'), true, x(i));
  } else move($('#pcross'), false);
  t.style.display = s ? 'block' : 'none';
  if (s) {
    t.textContent = s;
    t.style.left = Math.min(e.clientX + 14, innerWidth - t.offsetWidth - 8) + 'px';
    t.style.top = Math.min(e.clientY + 16, innerHeight - t.offsetHeight - 8) + 'px';
  }
};
addEventListener('pointermove', hover);
addEventListener('pointerdown', hover);        // a tap reads a chart too

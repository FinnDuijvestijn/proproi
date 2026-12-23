// The one chart style: a line across the full width, amounts on the right, and a finger that reads it.

import { $, h, put } from './html.js';
import { month, nice, odds, sg, usd } from './format.js';
import { today } from './state.js';
import { wide } from './parts.js';

// How wide a chart may be: as wide as the box it goes in.
export const width = sel => { const el = $(sel), c = getComputedStyle(el); return Math.max(240, el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)); };
const edge = () => (wide() ? 0 : 16);         // on a phone charts touch the screen's edges, their labels don't
const AXIS = 54;
const f1 = v => v.toFixed(1);
export const day = d => (d === today() ? 'Today' : nice(d));
export const short = (q, sign = true) => (q ? (q < 0 ? '−' : sign ? '+' : '') + '$' + (Math.abs(q) < 1000 ? Math.abs(q) : Math.abs(q) / 1000 + 'k') : '$0');

// A smooth line through points that never overshoots them (monotone cubic), so a total that only rises is drawn rising.
function smooth(P) {
  const n = P.length;
  if (n < 3) return P.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join('');
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / ((P[i + 1][0] - P[i][0]) || 1e-9));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  let out = `M${f1(P[0][0])} ${f1(P[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const w = (P[i + 1][0] - P[i][0]) / 3;
    out += `C${f1(P[i][0] + w)} ${f1(P[i][1] + m[i] * w)} ${f1(P[i + 1][0] - w)} ${f1(P[i + 1][1] - m[i + 1] * w)} ${f1(P[i + 1][0])} ${f1(P[i + 1][1])}`;
  }
  return out;
}
const STEPS = [25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000];
function ticks(lo, hi) {
  const st = STEPS.find(s => (hi - lo) / s <= 3.4) ?? 250000, out = [];
  for (let q = Math.ceil(lo / st) * st; q <= hi; q += st) out.push(q || 0);
  return out;
}

// ---------------------------------------------------------------- reading a chart with a finger, mouse or arrow keys
const READ = new Map();                 // chart id -> { xs, ys, on(i), done(i) }; i is null when it is let go
const holder = (id, H, svg) => h`<div class="scrub" data-chart="${id}" style="height:${H}px" tabindex="0">${svg}<i class="cross"></i><i class="spot"></i></div>`;
function point(box, i) {
  const c = READ.get(box.dataset.chart), on = i !== null;
  if (!c || c.i === i) return;
  c.i = i;
  box.classList.toggle('on', on);
  if (on) {
    $('.cross', box).style.transform = `translateX(${c.xs[i]}px)`;
    $('.spot', box).style.transform = `translate(${c.xs[i]}px,${c.ys?.[i] ?? 0}px)`;
  }
  c.on(i);
}
const nearest = (box, e) => {
  const { xs } = READ.get(box.dataset.chart), x = e.clientX - box.getBoundingClientRect().left;
  return xs.reduce((k, v, j) => (Math.abs(v - x) < Math.abs(xs[k] - x) ? j : k), 0);
};
const at = e => e.target.closest?.('.scrub');
for (const k of ['pointerdown', 'pointermove']) document.addEventListener(k, e => { const b = at(e); if (b && READ.has(b.dataset.chart)) point(b, nearest(b, e)); });
document.addEventListener('pointerup', e => {
  const b = at(e), c = b && READ.get(b.dataset.chart);
  if (!c) return;
  const i = nearest(b, e);
  if (e.pointerType !== 'mouse' || c.done) point(b, null);
  c.done?.(i);
});
for (const k of ['pointercancel', 'pointerout']) document.addEventListener(k, e => { const b = at(e); if (b && !b.contains(e.relatedTarget)) point(b, null); });
document.addEventListener('focusout', e => { const b = at(e); if (b) point(b, null); });
document.addEventListener('keydown', e => {
  const b = at(e), k = { ArrowLeft: -1, ArrowRight: 1 }[e.key], c = b && READ.get(b.dataset.chart);
  if (!k || !c) return;
  e.preventDefault();
  if (c.step) return c.step(k);
  point(b, Math.max(0, Math.min(c.xs.length - 1, (c.i ?? c.xs.length) + k)));
});

// ---------------------------------------------------------------- lines over time
// lines: [{ v, colour }], one value per date in dates. on(i) follows the finger; label says it in words.
// between: shade the space between the two lines, green where the first is higher, instead of the space under it.
// dots: null, or [{ date, firm }] marked under the line, which is then drawn to scale in time.
export function lineChart(id, { W, dates, lines, on, label, H = 214, sign = true, between = false, dots = null }) {
  const X = W - AXIS, n = Math.max(1, dates.length - 1), top = 12, base = H - (dots ? 44 : 24), all = lines.flatMap(l => l.v), t0 = Date.parse(dates[0]), t1 = Date.parse(dates.at(-1));
  let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  if (hi - lo < 100) hi = lo + 100;
  hi += (hi - lo) * 0.06; if (lo < 0) lo -= (hi - lo) * 0.04;
  const when = d => (Date.parse(d) - t0) / Math.max(t1 - t0, 1) * X, x = i => (dots ? when(dates[i]) : i / n * X), y = v => base - (v - lo) / (hi - lo) * (base - top), zero = y(0), stack = {};
  const marks = (dots ?? []).map(q => { const k = stack[q.date] = (stack[q.date] ?? -1) + 1; return k > 1 ? '' : h`<circle cx="${f1(Math.max(4, Math.min(X - 4, when(q.date))))}" cy="${base + 9 + k * 9}" r="3.5" fill="var(--${q.firm})"/>`; });
  const pts = lines.map(l => l.v.map((v, i) => [x(i), y(v)]));
  READ.set(id, { xs: dates.map((_, i) => x(i)), ys: pts[0].map(p => p[1]), on, i: null });
  const under = P => `${smooth(P)}L${f1(P.at(-1)[0])} ${base}L0 ${base}Z`;
  const gap = between ? [[0, 1], [1, 0]].map(([a, b]) => h`<clipPath id="${id}-${a}"><path d="${smooth(pts[b])}L${f1(pts[b].at(-1)[0])} 0L0 0Z"/></clipPath><path d="${under(pts[a])}" clip-path="url(#${id}-${a})" fill="var(--${lines[a].colour})" opacity=".14"/>`) : '';
  const drawn = lines.map((l, k) => {
    const d = smooth(pts[k]), end = pts[k].at(-1);
    return h`${!between && !k ? h`<path d="${d}L${f1(end[0])} ${f1(zero)}L0 ${f1(zero)}Z" fill="var(--${l.colour})" opacity=".1"/>` : ''}<path d="${d}" fill="none" stroke="var(--${l.colour})" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${f1(end[0])}" cy="${f1(end[1])}" r="4.5" fill="var(--${l.colour})"/>`;
  });
  return holder(id, H, h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${
    ticks(lo, hi).map(q => h`<line x1="0" x2="${X + 4}" y1="${f1(y(q))}" y2="${f1(y(q))}" stroke="var(--${q ? 'line' : 'faint'})"/><text x="${W - 10}" y="${f1(y(q) + 4)}" text-anchor="end">${short(q, sign)}</text>`)}${gap}${drawn}${marks}<text x="${edge()}" y="${H - 5}">${day(dates[0])}</text>${dates.length > 1 ? h`<text x="${X}" y="${H - 5}" text-anchor="end">${day(dates.at(-1))}</text>` : ''}</svg>`);
}

// ---------------------------------------------------------------- the last days as bars
// days: [{ date, v, has, bought }]. The finger reads a day, letting go picks it.
export function dayBars(id, { W, days, picked, on, done, step, label }) {
  const H = 188, foot = 38, top = 10, slot = (W - 16) / 14, vs = days.map(d => d.v), hi = Math.max(0, ...vs), lo = Math.min(0, ...vs);
  const room = H - foot - top, k = room / Math.max(hi - lo, 1), z = top + (hi || !lo ? hi * k : 0), zero = hi === lo ? top + room * 0.7 : z, w = Math.min(W > 600 ? 28 : 18, slot - 8);
  const xs = days.map((_, i) => 8 + slot * i + slot / 2);
  READ.set(id, { xs, on, done, step, i: null });
  return holder(id, H, h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><line x1="0" x2="${W}" y1="${f1(zero)}" y2="${f1(zero)}" stroke="var(--faint)"/>${days.map((d, i) => {
    const x = xs[i], big = Math.max(4, Math.abs(d.v) * k), sel = d.date === picked;
    return h`<g data-i="${i}" class="${sel ? 'sel' : ''}">${d.v ? h`<rect x="${f1(x - w / 2)}" y="${f1(d.v > 0 ? zero - big : zero)}" width="${f1(w)}" height="${f1(big)}" rx="4" fill="var(--${d.v > 0 ? 'gain' : 'loss'})"/>` : d.has ? h`<rect x="${f1(x - 6)}" y="${f1(zero - 1)}" width="12" height="2" rx="1" fill="var(--mut)"/>` : ''}${
      d.bought ? h`<circle cx="${f1(x)}" cy="${H - 26}" r="2.5" fill="var(--buy)"/>` : ''}<text x="${f1(x)}" y="${H - 6}" text-anchor="middle">${'SMTWTFS'[new Date(d.date).getUTCDay()]}${W > 600 ? ' ' + Number(d.date.slice(8)) : ''}</text></g>`;
  })}</svg>`);
}
export function markBar(id, i) { document.querySelectorAll(`[data-chart=${id}] g`).forEach(g => g.classList.toggle('sel', Number(g.dataset.i) === i)); }

// ---------------------------------------------------------------- one account's balance above the level where it busts
// The bust level only moves at a close: it is exact on every day and drawn straight from one to the next.
// pts: [{ date, balance, floor }]; goal: { at, name } or null.
export function balanceChart(id, { W, pts, goal, busted, on, label }) {
  const H = 196, X = W - 84, top = 14, base = H - 22, n = Math.max(1, pts.length - 1), last = pts.at(-1);
  const all = [...pts.flatMap(p => [p.balance, p.floor]), ...(goal ? [goal.at] : [])], pad = Math.max(200, (Math.max(...all) - Math.min(...all)) * 0.09);
  const lo = Math.min(...all) - pad, hi = Math.max(...all) + pad / 3, x = i => i / n * X, y = v => base - (v - lo) / (hi - lo) * (base - top);
  const step = pts.map((p, i) => `${i ? 'L' : 'M'}${f1(x(i))} ${f1(y(p.floor))}`).join('');
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${f1(x(i))} ${f1(y(p.balance))}`).join(''), yb = y(last.balance), yf = y(last.floor), gap = yf - yb;
  READ.set(id, { xs: pts.map((_, i) => x(i)), ys: pts.map(p => y(p.balance)), on, i: null });
  const side = (yy, name, v, c) => h`<text class="${c}" x="${X + 10}" y="${f1(yy - 2)}">${name}</text><text class="${c}" x="${X + 10}" y="${f1(yy + 12)}">${usd(v)}</text>`;
  const goalY = goal ? y(goal.at) : 0, floorY = Math.min(base - 14, goal && yf - goalY < 30 ? goalY + 30 : yf);
  // in the gap when it fits, else in the red below it
  const low = Math.max(...pts.filter((_, i) => x(i) > X - 150).map(p => y(p.balance)), yb), roomY = yf - low > 26 ? low + (yf - low) / 2 + 6 : Math.min(base - 5, yf + 20);
  return holder(id, H, h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><path d="${step}L${X} ${base}L0 ${base}Z" fill="var(--loss)" opacity=".1"/><path d="${step}" fill="none" stroke="var(--loss)" stroke-width="1.5" stroke-dasharray="4 4"/>${
    goal ? h`<line x1="0" x2="${X}" y1="${f1(goalY)}" y2="${f1(goalY)}" stroke="var(--gain)" stroke-width="1.5" stroke-dasharray="4 4"/>${side(goalY, goal.name, goal.at, 'g')}` : ''}<path d="${line}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>${
    !busted && gap > 22 ? h`<line x1="${X}" x2="${X}" y1="${f1(yb + 9)}" y2="${f1(yf - 3)}" stroke="var(--mut)"/>` : ''}<circle cx="${X}" cy="${f1(yb)}" r="4.5" fill="var(--${busted ? 'loss' : 'ink'})"/>${
    busted ? '' : h`<text class="room" x="${X - 8}" y="${f1(roomY)}" text-anchor="end">${usd(last.balance - last.floor)} to bust</text>`}${side(floorY, 'Busts at', last.floor, 'l')}<text x="16" y="${H - 4}">${day(pts[0].date)}</text>${pts.length > 1 ? h`<text x="${X}" y="${H - 4}" text-anchor="end">${day(last.date)}</text>` : ''}</svg>`);
}

// ---------------------------------------------------------------- months: paid out beside spent
export function monthBars(id, { W, rows, on }) {
  const H = 190, base = H - 24, slot = W / rows.length, b = Math.min(18, slot / 2 - 3), top = Math.max(...rows.flatMap(r => [r.received, r.spent]), 1), y = v => v / top * (base - 24), every = Math.ceil(34 / slot);
  const k = v => (v < 1000 ? usd(v) : `$${(v / 1000).toFixed(1)}k`), xs = rows.map((_, i) => slot * (i + 0.5));
  READ.set(id, { xs, on, i: null });
  return holder(id, H, h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Paid out and spent per month"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--faint)"/>${rows.map((r, i) => {
    const c = xs[i], bar = (v, x, colour) => (v >= 0.5 ? h`<rect x="${f1(x)}" y="${f1(base - Math.max(3, y(v)))}" width="${f1(b)}" height="${f1(Math.max(3, y(v)))}" rx="3" fill="var(--${colour})"/>` : ''), more = Math.max(r.received, r.spent);
    return h`${bar(r.received, c - b - 1, 'gain')}${bar(r.spent, c + 1, 'loss')}${slot >= 40 && more >= 0.5 ? h`<text x="${f1(c + (r.received >= r.spent ? -1 : 1) * b / 2)}" y="${f1(base - y(more) - 7)}" text-anchor="middle">${k(more)}</text>` : ''}${i % every ? '' : h`<text x="${f1(c)}" y="${H - 5}" text-anchor="middle">${month(r.month)}</text>`}`;
  })}</svg>`);
}

// ---------------------------------------------------------------- a bell with where you are on it
export function bell({ W, mu, sd, low, high, you }) {
  const H = 142, base = H - 24, a = Math.min(mu - 3.2 * sd, you - 1), b = Math.max(mu + 3.2 * sd, you + 1), x = v => (v - a) / (b - a) * W, at = x(you);
  const d = Array.from({ length: 61 }, (_, i) => { const v = a + i / 60 * (b - a); return `${i ? 'L' : 'M'}${f1(x(v))} ${f1(base - 88 * Math.exp(-((v - mu) ** 2) / 2 / sd / sd))}`; }).join('');
  return h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="You are at ${you}, normal is ${Math.round(mu)}"><path d="${d}L${W} ${base}L0 ${base}Z" fill="var(--faint)" opacity=".55"/><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--faint)"/><line x1="${f1(at)}" x2="${f1(at)}" y1="20" y2="${base}" stroke="var(--ink)" stroke-width="2.5"/><text class="you" x="${f1(at)}" y="13" text-anchor="${at < 30 ? 'start' : at > W - 30 ? 'end' : 'middle'}">You, ${you}</text><text x="${f1(Math.max(32, x(low)))}" y="${H - 6}" text-anchor="middle">${Math.round(low)}, unlucky</text><text x="${f1(Math.min(W - 26, x(high)))}" y="${H - 6}" text-anchor="middle">${Math.round(high)}, lucky</text></svg>`;
}

// ---------------------------------------------------------------- what each cash-out target is worth
// curve: [{ F, value }]; marks: [{ F, v, name, best }]. done(i) when a target is picked.
export function targetCurve(id, { W, curve, marks, on, done, label }) {
  const H = 184, base = H - 24, a = curve[0].F, z = curve.at(-1).F, vs = [...curve.map(c => c.value), ...marks.map(m => m.v)], lo = Math.min(...vs), hi = Math.max(...vs), gap = Math.max(hi - lo, 1);
  const x = F => 10 + (Math.max(a, Math.min(z, F)) - a) / (z - a) * (W - 20), y = v => 48 + (hi - v) / gap * (base - 60), xs = curve.map(c => x(c.F));
  READ.set(id, { xs, ys: curve.map(c => y(c.value)), on, done, i: null });
  const near_ = marks.length > 1 && Math.abs(x(marks[0].F) - x(marks[1].F)) < 78;
  return holder(id, H, h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--line)"/><path d="${smooth(curve.map(c => [x(c.F), y(c.value)]))}" fill="none" stroke="var(--gain)" stroke-width="2" stroke-linecap="round"/>${
    curve.filter(c => c.F % 2000 === 0).map(c => h`<text x="${f1(x(c.F))}" y="${H - 6}" text-anchor="${c.F === a ? 'start' : c.F === z ? 'end' : 'middle'}">$${c.F / 1000}k</text>`)}${
    marks.map((m, k) => {
      const px = x(m.F), left = m.F <= marks[1 - k]?.F, side = near_ ? (left ? 'end' : 'start') : px < 44 ? 'start' : px > W - 44 ? 'end' : 'middle', tx = near_ ? px + (left ? 4 : -4) : side === 'start' ? 0 : side === 'end' ? W : px, up = near_ ? Math.min(...marks.map(q => y(q.v))) : y(m.v);
      return h`<circle cx="${f1(px)}" cy="${f1(y(m.v))}" r="5" fill="var(--${m.best ? 'card' : 'ink'})" stroke="var(--${m.best ? 'gain' : 'ink'})" stroke-width="2"/><text x="${f1(tx)}" y="${f1(up - 27)}" text-anchor="${side}">${m.name}</text><text class="you" x="${f1(tx)}" y="${f1(up - 13)}" text-anchor="${side}">${usd(m.v)}</text>`;
    })}</svg>`);
}

// ---------------------------------------------------------------- how many accounts pay, and what you would have made
export function outcomeBars(id, { W, successes, on }) {
  let sum = 0;
  const cut = successes.findIndex(s => (sum += s.p) > 0.99), show = successes.slice(0, Math.min(W > 460 ? 9 : 6, Math.max(2, cut + 1))), H = 194, base = H - 42, top = Math.max(...show.map(s => s.p)), slot = W / show.length, w = Math.min(44, slot - 8), xs = show.map((_, i) => slot * (i + 0.5));
  READ.set(id, { xs, on, i: null });
  const k = v => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : '+'}$${(Math.abs(v) / 1000).toFixed(1)}k` : sg(v));
  return holder(id, H, h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Chance of each number of accounts that pay"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--faint)"/>${show.map((s, i) => {
    const big = Math.max(2, s.p / top * (base - 24)), c = f1(xs[i]);
    return h`<rect x="${f1(xs[i] - w / 2)}" y="${f1(base - big)}" width="${f1(w)}" height="${f1(big)}" rx="4" fill="var(--${s.net >= 0 ? 'gain' : 'loss'})"/><text class="you" x="${c}" y="${f1(base - big - 7)}" text-anchor="middle">${odds(s.p)}</text><text class="you" x="${c}" y="${base + 17}" text-anchor="middle">${s.k}</text><text class="${s.net >= 0 ? 'g' : 'l'}" x="${c}" y="${base + 33}" text-anchor="middle">${k(s.net)}</text>`;
  })}</svg>`);
}

// ---------------------------------------------------------------- payouts taken per funded account, yours beside expected
export function spreadBars({ W, mine, expected }) {
  const n = Math.max(mine.length, expected.length), H = 168, base = H - 24, slot = W / n, b = Math.min(24, slot / 2 - 3), top = Math.max(1, ...mine, ...expected), y = v => v / top * (base - 24);
  const one = (v, x, colour, say) => (v >= 0.05 ? h`<rect x="${f1(x)}" y="${f1(base - y(v))}" width="${f1(b)}" height="${f1(y(v))}" rx="3" fill="var(--${colour})"/><text x="${f1(x + b / 2)}" y="${f1(base - y(v) - 6)}" text-anchor="middle">${say}</text>` : '');
  return h`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Payouts per funded account, yours and expected"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--faint)"/>${Array.from({ length: n }, (_, i) => h`${one(mine[i] || 0, slot * (i + 0.5) - b - 1, 'ink', mine[i])}${one(expected[i] || 0, slot * (i + 0.5) + 1, 'faint', (expected[i] || 0).toFixed(1))}<text x="${f1(slot * (i + 0.5))}" y="${H - 6}" text-anchor="middle">${i}</text>`)}</svg>`;
}

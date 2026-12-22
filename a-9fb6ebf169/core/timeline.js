// When the open accounts pay, and how much: every account is played forward day by day, thousands of times.
// One random trade per account per trading day, each account on its own. Same ledger and day: same answer.

import { matches } from './ledger.js';
import { read, stepOf, usualWithdrawn } from './alpha.js';
import { isBuffered, isOpen, payoutLimits, snap, valueState } from './value.js';

export const RUNS = 3000;            // even: runs come in mirrored pairs, which steadies the averages
const LONGEST = 4000, EPS = 1e-6, DAY = 864e5;
const iso = t => new Date(t).toISOString().slice(0, 10);

// ---------------------------------------------------------------- trading days
function goodFriday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30, l = (32 + 2 * e + 2 * (c >> 2) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;     // Easter Sunday
  return iso(Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1) - 2 * DAY);
}
export function isTradingDay(date) {
  const dow = new Date(date).getUTCDay(), md = date.slice(5);
  return dow > 0 && dow < 6 && md !== '12-25' && md !== '01-01' && date !== goodFriday(Number(date.slice(0, 4)));
}
// Trading days from a date on, made as they are needed.
function calendar(from) {
  const list = [];
  let t = Date.parse(from);
  return i => {
    for (; list.length <= i; t += DAY) { const d = iso(t); if (isTradingDay(d)) list.push(d); }
    return list[i];
  };
}

// ---------------------------------------------------------------- one account, played forward
function random(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The tables' next step for a state, remembered per grid state.
function advisor(T, plan, F) {
  const seen = new Map(), u = plan.unit;
  if (plan.kind === 'instant') return s => {
    const x = read(plan, F, s), key = `${x.k}|${x.d}|${x.reached}|${Math.round(x.floor * 100)}|${Math.round(x.profit * 100)}|${Math.round(x.withdrawn * 100)}`;
    if (!seen.has(key)) seen.set(key, stepOf(T, plan, F, x));
    return seen.get(key);
  };
  return s => {
    let g;
    try { g = snap(plan, s.floor, s.balance - plan.start); } catch { return null; }
    const R = s.phase === 'eval' ? Math.ceil(s.best_day / plan.eval_consistency / u - 1e-9) : 0;
    const key = (((s.phase === 'eval' ? 9 : s.payouts_taken) * 100 + g.f + 50) * 2000 + g.p + 500) * 1000 + R;
    if (!seen.has(key)) {
      const v = valueState(T, plan.id, F, s);
      seen.set(key, v.unvalued ? null : { risk: v.risk, tp: v.tp, pay: v.pay, cushion: (g.p - g.f) * u });
    }
    return seen.get(key);
  };
}

// Plays one account `runs` times. Payouts as parallel lists (run, trading day from the start, dollars after the split),
// and how many runs ended in a bust before the next payout.
export function play(T, id, F, from, seed, runs = RUNS) {
  const plan = T.plan(id), advise = advisor(T, plan, F), instant = plan.kind === 'instant';
  const dll = plan.dll_on ? plan.dll : Infinity, first = from.phase === 'funded' ? from.payouts_taken : 0;
  const out = { run: [], day: [], net: [], busted: 0 };
  const start = { phase: from.phase, balance: from.balance, floor: from.floor, high: Math.max(from.high ?? from.balance, from.balance), best_day: from.best_day || 0, payouts_taken: from.payouts_taken || 0, win_days: from.win_days || 0, withdrawn: from.withdrawn ?? (instant ? usualWithdrawn(plan, from.payouts_taken || 0) : 0) };
  // true while an account that reached its target still takes the payouts that gave it
  const cashing = !instant && isBuffered(plan, F, start) && !start.payouts_taken;

  for (let run = 0; run < runs; run++) {
    const s = { ...start }, next = random(Math.imul(seed + 1, 7919) + (run >> 1) * 104729), mirror = run & 1;
    let ladder = cashing, hold = false, alive = true;     // hold: waiting for winning days to take a payout the tables chose

    // What to do now: { pay } or { risk, tp }, or null when there is nothing left.
    const step = () => {
      if (instant) {                             // stops at the live limit: what comes after is unknown and counts as 0
        if (s.payouts_taken >= plan.max_payouts || s.balance - plan.start + s.withdrawn > plan.max_profit - 1) return null;
        const v = advise(s);
        return v.pay ? { pay: v.pay } : v;
      }
      if (s.phase === 'funded') {
        if (s.payouts_taken >= plan.max_payouts) return null;
        if (!s.payouts_taken && s.balance - plan.start >= F - EPS) ladder = true;
        if (ladder) {
          const { amount } = payoutLimits(plan, s);
          if (amount) return { pay: amount };
          ladder = false;
        }
      }
      const v = advise(s);
      if (!v) return null;
      if (v.pay || hold) {
        const { amount } = payoutLimits(plan, s);
        hold = amount > 0;
        if (hold) return { pay: v.pay ? Math.min(v.pay, amount) : amount };
      }
      // the tables round the cushion down: when they risk all of it, risk what is really there
      const profit = s.balance - plan.start, cushion = s.balance - s.floor;
      const risk = v.risk >= v.cushion - EPS && (cushion <= dll || v.risk > dll) ? cushion : v.risk;
      const goal = s.phase === 'eval' ? Math.max(plan.target, s.best_day / plan.eval_consistency)
        : s.payouts_taken ? (v.tp ? profit + v.tp : plan.min_payout / plan.payout_pct) : F;
      return { risk, tp: v.tp ? Math.min(v.tp, goal - profit) : goal - profit };
    };
    const trade = (risk, tp, win) => {
      const pnl = win ? tp : -risk;
      s.balance += pnl;
      s.high = Math.max(s.high, s.balance);
      s.floor = Math.min(Math.max(s.floor, s.high - plan.mll), plan.lock);
      if (s.balance <= s.floor + EPS || (instant && pnl <= -plan.hard_daily_loss)) alive = false;
      else if (s.phase === 'eval') {
        s.best_day = Math.max(s.best_day, pnl);
        const profit = s.balance - plan.start;
        if (profit >= plan.target - EPS && s.best_day <= plan.eval_consistency * profit + EPS)
          Object.assign(s, { phase: 'funded', balance: plan.start, floor: plan.start - plan.mll, high: plan.start, best_day: 0, payouts_taken: 0, win_days: 0, withdrawn: 0 });
      } else if (pnl >= plan.win_day_min) s.win_days += 1;
    };
    const cash = (gross, day) => {
      out.run.push(run); out.day.push(day); out.net.push(gross * plan.split);
      s.balance -= gross;
      s.payouts_taken += 1;
      s.withdrawn += gross;
      s.win_days = 0;
      hold = false;
      if (!instant) s.floor = plan.lock;
      if (s.balance <= s.floor + EPS || s.payouts_taken >= plan.max_payouts) alive = false;
    };

    let todo = step();
    if (todo?.pay && s.win_days >= plan.win_days) { cash(todo.pay, 0); todo = alive ? step() : null; }
    for (let day = 0; todo && alive && day < LONGEST; day++) {
      const u = mirror ? 1 - next() : next();
      if (todo.pay) {                            // Lucid collecting winning days: a coin flip a day
        const risk = Math.min(plan.grind, s.balance - s.floor);
        trade(risk, plan.grind, u < risk / (risk + plan.grind));
      } else trade(todo.risk, todo.tp, u < todo.risk / (todo.risk + todo.tp));
      if (!alive) { if (s.payouts_taken === first) out.busted += 1; break; }
      todo = step();
      if (todo?.pay && s.win_days >= plan.win_days) { cash(todo.pay, day); todo = alive ? step() : null; }
    }
  }
  return out;
}

// ---------------------------------------------------------------- all open accounts
const kept = new WeakMap();         // a changed ledger is a new object, so it is played again
function plays(ledger, today) {
  const old = kept.get(ledger);
  if (old?.today === today) return old;
  const open = isTradingDay(today), at = calendar(today), list = [];
  for (const a of ledger.accounts) {
    const s = a.error ? null : a.states.at(-1), v = s && isOpen(s) ? a.value(s) : null;
    if (!v) continue;
    const row = { id: a.id, a, s, ev: v.ev, unvalued: v.unvalued, live: !!v.live, buffered: isBuffered(a.plan, a.F, s) };
    // today still counts when it is a trading day without a result yet
    if (!v.unvalued) Object.assign(row, { wait: open && a.events.some(e => e.kind === 'pnl' && e.date === today) ? 1 : 0, sim: play(ledger.T, a.plan.id, a.F, s, a.id) });
    list.push(row);
  }
  const all = { today, at, list };
  kept.set(ledger, all);
  return all;
}

const share = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];

function nextPayout({ id, a, s, ev, live, buffered, sim, wait }, at) {
  const day = [], net = [];
  let last = -1;
  sim.run.forEach((r, i) => { if (r !== last) { last = r; day.push(sim.day[i]); net.push(sim.net[i]); } });
  const order = Int32Array.from(day).sort(), on = q => (order.length ? at(share(order, q) + wait) : null);
  return {
    id, label: a.label, firm: a.firm, phase: s.phase, buffered, live, ev, win_days: s.win_days, win_days_needed: a.plan.win_days,
    chance: day.length / RUNS, busted: sim.busted / RUNS, amount: net.length ? net.reduce((x, y) => x + y, 0) / net.length : 0,
    date: on(0.5), from: on(0.1), to: on(0.9), long_run: sim.net.reduce((x, y) => x + y, 0) / RUNS,
  };
}

// Expected payouts up to and including `to`, added up per trading day. filters: { firm, type }.
// low to high is where 8 in 10 runs land; left is the value still in the accounts on the last day.
export function payoutTimeline(ledger, { today, to, ...filters }) {
  const { at, list } = plays(ledger, today), mine = list.filter(x => matches(filters, x.a)), known = mine.filter(x => x.sim);
  const dates = isTradingDay(today) ? [] : [today], skip = dates.length;
  for (let i = 0; at(i) <= to; i++) dates.push(at(i));
  const events = dates.map(() => []);
  for (const { sim, wait, buffered } of known) sim.net.forEach((net, i) => events[sim.day[i] + wait + skip]?.push([sim.run[i], net, buffered]));
  const run = new Float64Array(RUNS), total = [], safe = [], low = [], high = [];
  let sum = 0, sure = 0;
  for (const day of events) {
    for (const [r, net, buffered] of day) { run[r] += net; sum += net; if (buffered) sure += net; }
    const sorted = day.length || !low.length ? run.slice().sort() : null;
    total.push(sum / RUNS);
    safe.push(sure / RUNS);
    low.push(sorted ? share(sorted, 0.1) : low.at(-1));
    high.push(sorted ? share(sorted, 0.9) : high.at(-1));
  }
  const ev = known.reduce((x, r) => x + r.ev, 0), expected = total.at(-1) ?? 0;
  return {
    accounts: known.length, unvalued: mine.length - known.length, dates, total, buffered: safe, low, high,
    expected, from_buffered: safe.at(-1) ?? 0, p10: low.at(-1) ?? 0, p90: high.at(-1) ?? 0, open_ev: ev, left: Math.max(0, ev - expected),
    next: known.map(x => (x.next ??= nextPayout(x, at))).sort((x, y) => ((x.date ?? '9') < (y.date ?? '9') ? -1 : x.date === y.date ? y.chance - x.chance : 1)),
  };
}

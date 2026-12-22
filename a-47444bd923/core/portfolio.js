// Totals, open accounts, results tables, eval-to-payout counts and luck.

import { inRange, matches } from './ledger.js';
import { indexOn } from './replay.js';
import { nextStep } from './steps.js';
import { isBuffered, isOpen, payoutChance, payoutLimits, startOf } from './value.js';

const sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const ratio = (gain, spent) => (spent > 0 ? gain / spent : null);
const zero = { ev: 0, p: 0, risk: 0, tp: 0, pay: 0, days: 0 };

function accountRow(T, a, to) {
  const base = {
    id: a.id, label: a.label, plan: a.plan.id, firm: a.firm, type: a.type, bought_on: a.bought_on,
    price: a.price, entered: a.entered, received: sum(a.payouts.filter(p => !to || p.date <= to), p => p.net),
  };
  if (a.error) return { ...base, phase: null, error: a.error, ...zero, unvalued: true, ev_lost: 0 };
  const i = to ? indexOn(a.states, to) : a.states.length - 1, s = a.states[i], v = a.value(s);
  const open = isOpen(s), start = open ? startOf(T, a.plan.id, a.F, s.phase) : { ev: 0, chance: 0 };
  const evalTarget = a.plan.kind === 'eval' && Math.max(a.plan.target, s.best_day / a.plan.eval_consistency);
  const limits = open ? payoutLimits(a.plan, s) : undefined, step = open ? nextStep(a.plan, a.F, s, v, limits) : null;
  const done = a.plan.kind === 'instant' && ['wait', 'withdraw', 'live'].includes(step?.kind);     // nothing left to reach
  return {
    ...base, error: null, date: s.date, phase: s.phase, balance: s.balance, floor: s.floor, high: s.high,
    best_day: s.best_day, payouts_taken: s.payouts_taken, max_payouts: a.plan.max_payouts,
    plan_start: a.plan.start, win_days: s.win_days, win_days_needed: a.plan.win_days, passed_on: s.passed_on,
    ...v,
    // balance that passes / cashes out; after a payout the next step of the best policy
    goal: done ? s.balance : s.payouts_taken > 0 && !v.unvalued ? s.balance + v.tp : a.plan.start + (s.phase === 'eval' ? evalTarget : a.F),
    ...(open ? { limits, step } : {}), buffered: open && isBuffered(a.plan, a.F, s),
    ev_start: start.ev,                                               // fresh account in this stage
    chance: open ? payoutChance(T, a.plan.id, a.F, s, v) : 0, chance_start: start.chance,
    ev_lost: s.phase === 'busted' ? a.value(i > 0 ? a.states[i - 1] : a.opening).ev : 0,
  };
}

export const hasPassed = a => a.states.some(s => s.phase === 'funded' || s.passed_on)
  || (!a.error && a.events.some(e => e.kind === 'correction' && e.data?.phase === 'funded'));

function table(buys, pays, key) {
  const rows = new Map();
  const at = x => {
    const k = key(x);
    if (!rows.has(k)) rows.set(k, { key: k, firm: x.firm, type: x.type, bought: 0, expenses: 0, spent: 0, received: 0, payouts: 0, guessed_payouts: 0 });
    return rows.get(k);
  };
  for (const b of buys) { const r = at(b); r[b.account ? 'bought' : 'expenses'] += 1; r.spent += b.amount; }
  for (const p of pays) { const r = at(p); r.payouts += 1; r.received += p.net; r.guessed_payouts += p.guessed ? 1 : 0; }
  return [...rows.values()].map(r => ({
    ...r, profit: r.received - r.spent, roi: ratio(r.received - r.spent, r.spent),
    cost_per_payout: r.payouts ? r.spent / r.payouts : null,
  }));
}

// Same-day purchases of one type are one line. Amounts are signed: money in is positive.
function latest(buys, pays) {
  const packs = new Map();
  for (const b of buys) {
    const k = b.account ? `${b.date}|${b.firm}|${b.type}` : `e${b.id}`;
    if (!packs.has(k)) packs.set(k, { kind: b.account ? 'purchase' : 'expense', date: b.date, firm: b.firm, type: b.type, n: 0, amount: 0, note: b.note ?? null });
    const g = packs.get(k);
    g.n += 1;
    g.amount -= b.amount;
  }
  const paid = pays.map(p => ({ kind: 'payout', date: p.date, firm: p.firm, type: p.type, n: 1, amount: p.net, label: p.label }));
  return [...paid, ...packs.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// Chances of k successes in n tries at chance p.
export function binomial(n, p) {
  let d = [1];
  for (let i = 0; i < n; i++) {
    const e = new Array(d.length + 1).fill(0);
    d.forEach((x, k) => { e[k] += x * (1 - p); e[k + 1] += x * p; });
    d = e;
  }
  return d;
}

// All time. Open evals written down mid-life stand for some of the tickets bought, so finished = bought - open.
function funnel(accs, now) {
  const part = kind => accs.filter(a => a.plan.kind === kind && !a.error);
  const count = (list, phase) => list.filter(a => now(a) === phase).length;
  const paid = list => ({ paid: list.filter(a => a.payouts.length).length, payouts: sum(list, a => a.payouts.length) });
  const ev = part('eval'), al = part('instant');
  const bought = ev.filter(a => !a.entered).length, open = count(ev, 'eval');
  const passed = ev.filter(hasPassed).length, funded = count(ev, 'funded');
  return {
    eval: { bought, open, finished: Math.max(0, bought - open), passed, funded_open: funded, funded_finished: passed - funded, ...paid(ev) },
    instant: { bought: al.filter(a => !a.entered).length, open: count(al, 'funded'), busted: count(al, 'busted'), ...paid(al) },
  };
}

// eval: passes among finished evals against random trading, with the 2-sd range and exact tail chances.
// instant: chance of a first payout summed over all accounts, at purchase and now (paid = 1, closed = 0).
// Counting open accounts too keeps it fair, since busts finish sooner than payouts.
function luck(T, accs, f, now) {
  const tickets = accs.filter(a => a.plan.kind === 'eval' && !a.entered && !a.error);
  let ev = null;
  if (tickets.length && f.eval.finished) {
    const n = f.eval.finished, p = sum(tickets, a => T.calc(a.plan.id, a.F).p_pass) / tickets.length;
    const sd = Math.sqrt(n * p * (1 - p)), d = binomial(n, p), add = xs => sum(xs, x => x);
    ev = {
      finished: n, actual: f.eval.passed, expected: n * p, sd, low: Math.max(0, n * p - 2 * sd), high: Math.min(n, n * p + 2 * sd),
      chance_this_or_fewer: add(d.slice(0, f.eval.passed + 1)), chance_this_or_more: add(d.slice(f.eval.passed)),
    };
  }
  const al = accs.filter(a => a.plan.kind === 'instant' && !a.error && !a.entered);
  const chance = a => (a.payouts.length ? 1 : isOpen({ phase: now(a) }) ? payoutChance(T, a.plan.id, a.F, a.states.at(-1), a.value(a.states.at(-1))) : 0);
  return {
    eval: ev,
    instant: al.length ? { accounts: al.length, paid: al.filter(a => a.payouts.length).length, expected: sum(al, a => T.calc(a.plan.id, a.F).p_pay), now: sum(al, chance) } : null,
  };
}

// Money already built in accounts past their buffer, next to the open value that still needs a good run.
function built(open) {
  const safe = open.filter(r => r.buffered), profit = sum(safe, r => r.balance - r.plan_start), ev = sum(safe, r => r.ev);
  return { accounts: safe.length, profit, yours: sum(safe, r => (r.balance - r.plan_start) * r.limits.split), ev, rest: open.length - safe.length, rest_ev: sum(open, r => r.ev) - ev };
}

// Everything the Overview, Accounts and Results pages show.
// A date range limits money and the tables; accounts are valued at its end (default: now). Figures that mix
// money with open value (expected, total_ev, roi) are null when a start date cuts off earlier spending.
export function portfolio(ledger, filters = {}) {
  const { T } = ledger, f = filters, phaseNow = a => (a.states.length ? a.states.at(-1).phase : null);
  const phaseThen = a => {
    const i = f.to ? indexOn(a.states, f.to) : a.states.length - 1;
    return i < 0 ? null : a.states[i].phase;
  };
  const accs = ledger.accounts.filter(a => matches(f, a) && (!f.stage || phaseThen(a) === f.stage));
  const rows = accs.filter(a => !f.to || a.bought_on <= f.to).map(a => accountRow(T, a, f.to));

  const tag = a => ({ firm: a.firm, type: a.type, label: a.label });
  const buys = [
    ...accs.filter(a => !a.entered).map(a => ({ ...tag(a), account: a.id, date: a.bought_on, amount: a.price })),
    ...(f.stage ? [] : ledger.expenses.filter(e => matches(f, e))),
  ].filter(x => inRange(f, x.date));
  const pays = [
    ...accs.flatMap(a => a.payouts.map(p => ({ ...p, ...tag(a), guessed: a.guessed }))),
    ...(f.firm || f.type || f.stage ? [] : ledger.loose.map(p => ({ ...p, firm: null, type: null, label: null }))),
  ].filter(x => inRange(f, x.date));

  const spent = sum(buys, b => b.amount), received = sum(pays, p => p.net), open = rows.filter(isOpen);
  const open_ev = sum(open, r => r.ev), whole = !f.from;
  const totals = {
    spent, received, cash: received - spent, realised_roi: ratio(received - spent, spent), open_ev,
    expected: whole ? received + open_ev : null, total_ev: whole ? received + open_ev - spent : null,
    roi: whole ? ratio(received + open_ev - spent, spent) : null,
    ev_lost: sum(rows.filter(r => r.phase === 'busted' && inRange(f, r.date)), r => r.ev_lost),
  };
  const counts = funnel(accs, phaseNow);
  const best = (a, b) => b.profit - a.profit;
  return {
    totals, accounts: rows, buffered: built(open),
    open: open.sort((a, b) => b.ev - a.ev), unvalued: rows.filter(r => r.unvalued).length,
    latest: latest(buys, pays),
    by_firm: table(buys, pays, x => x.firm).sort(best),
    by_type: table(buys, pays, x => `${x.firm} ${x.type}`).sort(best),
    by_month: table(buys, pays, x => x.date.slice(0, 7)).sort((a, b) => (a.key < b.key ? -1 : 1))
      .map(({ firm, type, key, ...r }) => ({ month: key, ...r })),
    funnel: counts, luck: luck(T, accs, counts, phaseNow),
  };
}

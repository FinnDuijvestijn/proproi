// Day-by-day change in total EV (received - spent + open EV), split by cause:
//   trading  = change in open EV from results + net payouts received
//   buying   = EV of new accounts - price
//   adjusted = EV changed by a correction or by closing an account, an account first written down
//              mid-life, and any day the tables can't value (flagged `unvalued`)
//   expenses = other spending
// change = trading + buying + adjusted - expenses, exactly.

import { inRange, matches } from './ledger.js';

const DAY = 864e5;
const iso = t => new Date(t).toISOString().slice(0, 10);
export const localToday = () => {
  const d = new Date();
  return iso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
};

// The phase an account traded in on a date: the one it woke up in, so the day it passes or busts counts as before.
function stageOn(a, date) {
  const day = a.states.find(s => s.date === date);
  return (day?.corrected ?? a.states.findLast(s => s.date < date) ?? a.opening).phase === 'eval' ? 'eval' : 'funded';
}

// The results themselves: date -> { total, rows: [{ id, label, firm, stage, pnl }] }, best account first.
export function dayResults(ledger) {
  const on = new Map();
  for (const a of ledger.accounts) for (const e of a.events) if (e.kind === 'pnl') {
    if (!on.has(e.date)) on.set(e.date, { total: 0, rows: [] });
    const d = on.get(e.date), row = d.rows.find(r => r.id === a.id);
    d.total += e.amount;
    if (row) row.pnl += e.amount; else d.rows.push({ id: a.id, label: a.label, firm: a.firm, stage: stageOn(a, e.date), pnl: e.amount });
  }
  for (const d of on.values()) d.rows.sort((x, y) => y.pnl - x.pnl);
  return on;
}

// Those results added up over time, oldest first, for one stage or all: [{ date, pnl, total, luck }].
// luck: without any edge the total stays between -luck and +luck 8 times in 10. It comes from the size of
// your own days, so accounts copying the same trade count as the one bet they are.
export function runningResults(results, stage = null) {
  const out = [];
  let total = 0, squares = 0;
  for (const date of [...results.keys()].sort()) {
    const rows = results.get(date).rows.filter(r => !stage || r.stage === stage);
    if (!rows.length) continue;
    const pnl = rows.reduce((s, r) => s + r.pnl, 0);
    total += pnl;
    squares += pnl * pnl;
    out.push({ date, pnl, total, luck: 1.2816 * Math.sqrt(squares) });
  }
  return out;
}

const NONE = { ev: 0, unvalued: false };

// One account's moves: date -> row.
function moves(a) {
  const out = new Map(), net = new Map(), stateOn = new Map(a.states.map(s => [s.date, s]));
  for (const p of a.payouts) net.set(p.date, (net.get(p.date) || 0) + p.net);
  const dates = [...new Set([a.bought_on, ...stateOn.keys(), ...net.keys()])].sort();
  let now = NONE;
  for (const date of dates) {
    const row = {
      id: a.id, label: a.label, firm: a.firm, type: a.type, ev_before: now.ev,
      trading: 0, buying: 0, adjusted: 0, payout: net.get(date) || 0, bought: false, unvalued: !!a.error,
    };
    const s = stateOn.get(date);
    if (date === a.bought_on && !a.entered) {
      const v = a.error ? NONE : a.value(a.opening);
      row.bought = true;
      row.buying = v.ev - a.price;
      now = v;
    }
    const step = (to, item, cash = 0) => {
      const known = !now.unvalued && !to.unvalued;
      if (!known) row.unvalued = true;
      row[known ? item : 'adjusted'] += to.ev - now.ev + cash;
      now = to;
    };
    if (s) {
      if (s.corrected) step(a.value(s.corrected), 'adjusted');
      if (s.unretired) {
        step(a.value(s.unretired), 'trading', row.payout);
        step(a.value(s), 'adjusted');
      } else if (s !== a.states[0] || s.event_id !== null) step(a.value(s), 'trading', row.payout);
      row.phase = s.phase;
      row.passed = s.passed_on === date;
    } else row.trading += row.payout;              // a payout on an account whose log has an error
    row.ev = now.ev;
    out.set(date, row);
  }
  return out;
}

// opts: { from, to, firm, type, today }. Returns every calendar day in the range, oldest first.
// first_logged is the first day with a trading result: earlier days only make sense for cash.
export function daily(ledger, opts = {}) {
  const accs = ledger.accounts.filter(a => matches(opts, a)), expenses = ledger.expenses.filter(e => matches(opts, e));
  const loose = opts.firm || opts.type ? [] : ledger.loose;
  const on = new Map();
  const at = date => {
    if (!on.has(date)) on.set(date, { rows: [], expenses: 0, loose: 0, logged: false });
    return on.get(date);
  };
  let first = null;
  for (const a of accs) {
    for (const [date, row] of moves(a)) at(date).rows.push({ ...row, price: row.bought ? a.price : 0 });
    for (const e of a.events) if (e.kind === 'pnl') {
      at(e.date).logged = true;
      if (!first || e.date < first) first = e.date;
    }
  }
  for (const e of expenses) at(e.date).expenses += e.amount;
  for (const p of loose) at(p.date).loose += p.net;

  const known = [...on.keys()].sort(), today = opts.today || localToday(), days = [];
  const totals = { trading: 0, buying: 0, adjusted: 0, expenses: 0, change: 0, bought: 0, paid: 0, added: 0 };
  if (!known.length) return { first_logged: null, days, totals };
  const last = opts.to || (known.at(-1) > today ? known.at(-1) : today);
  let spent = 0, received = 0, open_ev = 0;
  const alive = new Set();
  for (let t = Date.parse(known[0]); t <= Date.parse(last); t += DAY) {
    const date = iso(t), x = on.get(date);
    const d = { date, logged: !!x?.logged, trading: 0, buying: 0, adjusted: 0, expenses: 0, change: 0, bought: 0, paid: 0, added: 0, unvalued: false, rows: [] };
    if (x) {
      d.rows = x.rows;
      d.expenses = x.expenses;
      d.trading += x.loose;
      received += x.loose;
      for (const r of x.rows) {
        for (const k of ['trading', 'buying', 'adjusted']) d[k] += r[k];
        if (r.bought) { d.bought += 1; d.paid += r.price; d.added += r.buying + r.price; }
        if (r.unvalued) d.unvalued = true;
        received += r.payout;
        open_ev += r.ev - r.ev_before;
        if (r.phase === 'eval' || r.phase === 'funded') alive.add(r.id); else alive.delete(r.id);
      }
      spent += d.paid + x.expenses;
      d.change = d.trading + d.buying + d.adjusted - d.expenses;
    }
    const moved = new Set(d.rows.map(r => r.id));
    Object.assign(d, { spent, received, open_ev, total_ev: received - spent + open_ev, open: alive.size, still: [...alive].filter(id => !moved.has(id)).length });
    if (inRange(opts, date)) {
      days.push(d);
      for (const k of Object.keys(totals)) totals[k] += d[k];
    }
  }
  return { first_logged: first, days, totals };
}

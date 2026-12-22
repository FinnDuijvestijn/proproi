// Logged events -> daily account states. Mirrors engine/replay.py for Lucid and Alpha.

import { payoutCap } from './alpha.js';

const EPS = 1e-9;
const ORDER = { correction: 0, payout: 1, pnl: 2, retire: 3 };
const CORRECTABLE = ['phase', 'balance', 'floor', 'best_day', 'payouts_taken', 'win_days', 'withdrawn', 'high'];

export class ReplayError extends Error {
  constructor(eventId, message) { super(message); this.event_id = eventId; }
}

const cap = (plan, k) => (instant(plan) ? payoutCap(plan, k) : k ? plan.payout_cap_next : plan.payout_cap_first);
const caps = (plan, from, to) => { let s = 0; for (let k = from; k < to; k++) s += cap(plan, k); return s; };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const instant = plan => plan.kind === 'instant';

const fresh = (plan, date, phase, passedOn, eventId) => ({
  date, phase, balance: plan.start, floor: plan.start - plan.mll, high: plan.start,
  best_day: 0, payouts_taken: 0, win_days: 0, withdrawn: 0, passed_on: passedOn, event_id: eventId,
});

export const opening = (plan, date) => fresh(plan, date, instant(plan) ? 'funded' : 'eval', null, null);

function closeDay(plan, before, date, events) {
  const s = { ...before, date, event_id: events.at(-1).id, corrected: undefined, unretired: undefined };
  let pnl = 0, traded = false, retire = false;
  for (const e of events) {
    if (e.kind === 'correction') {
      const d = e.data || {}, unknown = Object.keys(d).filter(k => !CORRECTABLE.includes(k));
      if (unknown.length) throw new ReplayError(e.id, `correction has unknown fields ${unknown.sort().join(', ')}`);
      if ('phase' in d) s.phase = d.phase;
      if (instant(plan) && s.phase === 'eval') throw new ReplayError(e.id, 'this plan has no eval phase');
      const had = s.payouts_taken;
      for (const k of ['balance', 'floor', 'best_day']) if (k in d) s[k] = Number(d[k]);
      for (const k of ['payouts_taken', 'win_days']) if (k in d) s[k] = Math.trunc(Number(d[k]));
      // payouts that were never logged count at their cap, so the room before the live limit is never overstated
      s.withdrawn = 'withdrawn' in d ? Number(d.withdrawn) : s.payouts_taken === had ? s.withdrawn : s.payouts_taken > had ? s.withdrawn + caps(plan, had, s.payouts_taken) : Math.min(s.withdrawn, caps(plan, 0, s.payouts_taken));
      s.high = 'high' in d ? Number(d.high) : s.balance;
    } else if (e.kind === 'payout') {
      if (s.phase !== 'funded') throw new ReplayError(e.id, `payout on a ${s.phase} account`);
      s.balance -= e.amount;
      s.payouts_taken += 1;
      s.withdrawn += e.amount;
      s.win_days = 0;
      if (!instant(plan)) s.floor = plan.lock;     // Alpha payouts leave the floor where it is
    } else if (e.kind === 'pnl') {
      s.balance += e.amount;
      pnl += e.amount;
      traded = true;
    } else if (e.kind === 'retire') retire = true;
    else throw new ReplayError(e.id, `unknown event kind ${e.kind}`);
  }

  s.high = Math.max(s.high, s.balance);
  s.floor = Math.min(Math.max(s.floor, s.high - plan.mll), plan.lock);
  if (s.phase === 'funded' && traded && pnl >= plan.win_day_min) s.win_days += 1;
  if (s.phase === 'eval' && traded) s.best_day = Math.max(s.best_day, pnl);
  const breach = instant(plan) && traded && pnl <= -plan.hard_daily_loss;
  if ((s.phase === 'eval' || s.phase === 'funded') && (s.balance <= s.floor || breach)) return { ...s, phase: 'busted' };
  let out = s;
  if (s.phase === 'eval') {
    const profit = s.balance - plan.start;
    if (profit >= plan.target && s.best_day <= plan.eval_consistency * profit + EPS)
      out = fresh(plan, date, 'funded', date, s.event_id);
  }
  return retire ? { ...out, phase: 'retired' } : out;
}

// One state per date with events, plus the opening state. A day with a correction also carries
// `corrected` (the state after only the corrections), a day with a retire `unretired` (without it),
// so daily.js can tell results from bookkeeping.
export function replay(plan, boughtOn, events) {
  let state = opening(plan, boughtOn);
  const states = [state], days = new Map();
  for (const e of events) {
    const date = days.get(e.date);
    if (date) date.push(e); else days.set(e.date, [e]);
  }
  for (const date of [...days.keys()].sort(byText)) {
    const evs = days.get(date).sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9) || a.id - b.id);
    if (date < boughtOn) throw new ReplayError(evs[0].id, `event on ${date} is before purchase on ${boughtOn}`);
    const fixes = evs.filter(e => e.kind === 'correction');
    if (state.phase === 'busted' || state.phase === 'retired') {
      if (!fixes.length) throw new ReplayError(evs[0].id, `event on ${date} after the account was ${state.phase}`);
      if (!fixes.some(e => ['eval', 'funded'].includes(e.data?.phase)))
        throw new ReplayError(evs[0].id, `correction on ${date} must set phase eval or funded to reopen a ${state.phase} account`);
    }
    const next = closeDay(plan, state, date, evs);
    if (fixes.length) next.corrected = closeDay(plan, state, date, fixes);
    if (evs.some(e => e.kind === 'retire')) {
      const rest = evs.filter(e => e.kind !== 'retire');
      next.unretired = rest.length ? closeDay(plan, state, date, rest) : state;
    }
    state = next;
    if (states.at(-1).date === date) states[states.length - 1] = state;
    else states.push(state);
  }
  return states;
}

// Index of the last state on or before a date, -1 before purchase.
export function indexOn(states, date) {
  let i = states.length - 1;
  while (i >= 0 && states[i].date > date) i--;
  return i;
}

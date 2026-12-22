// Since the first purchase: expected EV (what buying at random-trading value was worth) against actual EV
// (received − spent + open EV), one point a day.
//
// Before logging started the ledger only knows purchases, payouts and the accounts open on the first logged day:
// imported evals close on their purchase day and paid funded accounts start at their first payout. Here the gap
// is filled from the pass dates in settings.history (`<firm>_passes`):
//   - every imported eval is worth its fresh ticket value from purchase until it resolves;
//   - each pass goes to the earliest-bought eval still open (same plan where possible); that eval becomes a
//     fresh funded account, matched to the ledger's funded accounts in time order, until the ledger takes over
//     (paid: its first payout; open: the day it was written down);
//   - evals that never passed end after the plan's expected eval length, funded accounts with no payout after
//     the expected funded length (both in trading days, from the tables). Those dates are estimates.
// From the first logged day on, the actual line is Daily's total EV exactly.

import { daily } from './daily.js';
import { matches } from './ledger.js';
import { isTradingDay } from './timeline.js';
import { startOf } from './value.js';

const DAY = 864e5;
const iso = t => new Date(t).toISOString().slice(0, 10);
const byDate = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

// The date n trading days after `date`.
export function tradingDaysAfter(date, n) {
  let t = Date.parse(date);
  for (let k = 0; k < n;) { t += DAY; if (isTradingDay(iso(t))) k++; }
  return iso(t);
}

const firstFix = a => a.events.find(e => e.kind === 'correction' && e.date === a.bought_on);
// Bought, then closed on the purchase day with nothing logged: an imported eval whose outcome isn't known.
const imported = a => a.plan.kind === 'eval' && !a.entered && !a.error && a.price > 0
  && !a.events.some(e => e.kind !== 'retire') && a.states.at(-1).phase === 'retired' && a.states.at(-1).date === a.bought_on;

export function history(ledger, opts = {}) {
  const { T } = ledger, f = { firm: opts.firm, type: opts.type };
  const D = daily(ledger, { ...f, today: opts.today });
  const J = D.first_logged, cut = J ?? '9999-12-31';
  const accs = ledger.accounts.filter(a => matches(f, a) && !a.error);
  const mine = accs.filter(imported).sort((a, b) => byDate(a.bought_on, b.bought_on) || a.id - b.id);
  const entered = phase => accs.filter(a => a.entered && a.bought_on <= cut && firstFix(a)?.data?.phase === phase);
  const evals = entered('eval').sort((a, b) => byDate(a.bought_on, b.bought_on) || a.id - b.id);
  const funded = entered('funded').filter(a => a.plan.kind === 'eval')
    .sort((a, b) => byDate(a.bought_on, b.bought_on) || natural(a.label, b.label) || a.id - b.id);
  const firms = [...new Set(accs.filter(a => a.plan.kind === 'eval').map(a => a.firm))];
  const passesOf = firm => (ledger.settings?.history?.[`${firm.toLowerCase()}_passes`] || []).filter(d => d < cut).sort(byDate);

  const items = [], used = new Set(), end = new Map();
  const fresh = a => a.value(a.opening).ev;
  const fundedValue = a => startOf(T, a.plan.id, a.F, 'funded').ev;
  const estimatedEnd = a => tradingDaysAfter(a.bought_on, Math.max(1, Math.round(T.calc(a.plan.id, a.F).days_eval)));
  const pick = (list, pred, latest) => { const ok = list.filter(t => !used.has(t.id) && pred(t)); return latest ? ok.at(-1) : ok[0]; };

  // Evals written down open on the first day stand for the latest tickets bought before then.
  for (const e of evals) {
    const tickets = mine.filter(t => t.firm === e.firm);
    const t = pick(tickets, t => t.bought_on <= e.bought_on && t.plan.id === e.plan.id, true)
      ?? pick(tickets, t => t.bought_on <= e.bought_on, true);
    if (t) { used.add(t.id); end.set(t.id, e.bought_on); }
  }
  // Passes in date order, against funded accounts in time order, per firm.
  const matched = [];
  for (const firm of firms) passesOf(firm).forEach((date, i) => {
    const acc = funded.filter(a => a.firm === firm)[i] ?? null, plan = acc?.plan.id;
    const tickets = mine.filter(t => t.firm === firm);
    const before = t => t.bought_on < date, open = t => before(t) && estimatedEnd(t) >= date;
    const t = pick(tickets, t => open(t) && (!plan || t.plan.id === plan)) ?? pick(tickets, open)
      ?? pick(tickets, t => before(t) && (!plan || t.plan.id === plan), true) ?? pick(tickets, before, true);
    if (t) { used.add(t.id); end.set(t.id, date); }
    const src = acc ?? t;
    matched.push({ date, ticket: t?.label ?? null, account: acc?.label ?? null });
    if (!src) return;
    const placeholder = !acc || (!acc.payouts.length && acc.states.at(-1).phase === 'retired' && acc.states.at(-1).date === acc.bought_on);
    const until = placeholder ? tradingDaysAfter(date, Math.max(1, Math.round(T.calc(src.plan.id, src.F).days_funded))) : acc.bought_on;
    items.push({ from: date, to: until, ev: fundedValue(src), kind: 'funded' });
  });
  for (const t of mine) items.push({ from: t.bought_on, to: end.get(t.id) ?? estimatedEnd(t), ev: fresh(t), kind: 'eval' });

  // Open value on a day: the items alive at its close, cut at the first logged day.
  const extra = new Map();
  for (const it of items) {
    const to = it.to < cut ? it.to : cut;
    for (let t = Date.parse(it.from); iso(t) < to; t += DAY) extra.set(iso(t), (extra.get(iso(t)) || 0) + it.ev);
  }
  const estimated = mine.length > 0 || funded.length > 0 || matched.length > 0;
  // Expenses for plans the tables can't value: they count at their cost only.
  const untabledOn = new Map();
  for (const e of ledger.expenses) if (matches(f, e) && e.firm !== 'Tools' && e.type !== 'Other') {
    if (!untabledOn.has(e.date)) untabledOn.set(e.date, new Set());
    untabledOn.get(e.date).add(`${e.firm} ${e.type}`);
  }
  let expected = 0;
  const days = D.days.map(d => {
    expected += d.buying - d.expenses;
    const est = estimated && d.date < cut;
    return {
      date: d.date, expected, actual: d.total_ev + (est ? extra.get(d.date) || 0 : 0), estimated: est,
      buying: d.buying, expenses: d.expenses, untabled: [...(untabledOn.get(d.date) || [])].sort(),
    };
  });
  const last = days.at(-1);
  const untabled = [...new Set(days.flatMap(d => d.untabled))].sort();
  return {
    days, logged_from: J, estimated, passes: matched, untabled,
    end: last ? { expected: last.expected, actual: last.actual, gap: last.actual - last.expected } : null,
  };
}

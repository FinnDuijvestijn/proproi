// Funded stage: at what profit accounts are cashed out, and what another size would pay on average.

import { matches } from './ledger.js';
import { payoutCounts } from './outcomes.js';
import { hasPassed } from './portfolio.js';
import { startOfDay } from './changes.js';
import { isOpen } from './value.js';

const mean = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

// What a fresh funded account is worth at every cash-out target, and the target worth most.
export function targetValues(T, id) {
  const curve = T.targets(id).map(F => { const c = T.calc(id, F); return { F, value: c.funded_value, reach: c.p_pay ?? c.p_reach }; });
  return { curve, best: curve.reduce((m, c) => (c.value > m.value + 0.005 ? c : m)) };
}

// All time. Only finished funded accounts count for `you`. The curve is that of the newest funded account's plan.
// Firms have their own curve, so without a firm filter it takes the one with the most paid, finished accounts.
export function sizing(ledger, filters = {}) {
  const { T } = ledger;
  let funded = ledger.accounts.filter(a => matches(filters, a) && !a.error && (a.plan.kind === 'instant' || hasPassed(a)));
  if (!funded.length) return null;
  const weight = firm => funded.filter(a => a.firm === firm).reduce((s, a) => s + (a.payouts.length && !isOpen(a.states.at(-1)) ? 1 : 0.001), 0);
  const firm = [...new Set(funded.map(a => a.firm))].reduce((m, f) => (weight(f) > weight(m) ? f : m));
  funded = funded.filter(a => a.firm === firm);
  const newest = funded.reduce((m, a) => (a.bought_on > m.bought_on || (a.bought_on === m.bought_on && a.id > m.id) ? a : m)), { plan, F } = newest;
  const { curve, best } = targetValues(T, plan.id);
  const at = (x, k) => {
    const i = curve.findIndex(c => c.F >= x);
    if (i <= 0) return (i ? curve.at(-1) : curve[0])[k];
    const a = curve[i - 1], b = curve[i];
    return a[k] + (b[k] - a[k]) * (x - a.F) / (b.F - a.F);
  };
  const policy = x => {
    const counts = payoutCounts(T, plan.id, x), n = counts.reduce((s, p, k) => s + p * k, 0), c = T.calc(plan.id, x), paid = 1 - counts[0];
    return { F: x, value: c.funded_value, paid, each: n / paid, payout: c.funded_value / n, counts };
  };

  const done = funded.filter(a => !isOpen(a.states.at(-1))), payers = done.filter(a => a.payouts.length);
  const payouts = payers.flatMap(a => a.payouts), received = payouts.reduce((s, p) => s + p.net, 0);
  const cashed = payers.map(a => startOfDay(a, a.payouts.reduce((d, p) => (p.date < d ? p.date : d), '9')).balance - a.plan.start);
  const size = mean(cashed), counts = [];
  for (const a of done) counts[a.payouts.length] = (counts[a.payouts.length] || 0) + 1;
  const real = done.length ? received / done.length : null;
  return {
    plan: plan.id, curve, target: policy(F), best: policy(best.F),
    you: {
      finished: done.length, open: funded.length - done.length, paid: payers.length, payouts: payouts.length, received, size,
      each: payers.length ? payouts.length / payers.length : null, payout: payouts.length ? received / payouts.length : null,
      value: real, counts: Array.from(counts, x => x || 0), guessed: payers.some(a => a.guessed),
      ...(size === null ? {} : { fair: at(size, 'value'), reach: at(size, 'reach'), luck: real - at(size, 'value') }),
    },
  };
}

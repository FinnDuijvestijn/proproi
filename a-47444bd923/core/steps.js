// How to trade: the plan for each stage, and today's step for one account. Same rule in both.

import { isBuffered, snap } from './value.js';

const EPS = 1e-6, CLOSE = 200;       // a step closer than this isn't worth a day of its own
const evalSteps = (plan, need) => {
  const out = [];
  for (let x = 0; x < need - EPS; x += plan.first.tp) out.push(x);
  return [...out, need];
};
const dayLimit = plan => (plan.dll_on ? plan.dll : null);

// The stages of a plan as numbers. stop: profit to stop at; limit: most to lose a day (null: no daily
// limit); lose: per day until the max loss is gone; wins: winning days still needed after the target.
export function stages(plan, F) {
  const limit = plan.kind === 'instant' ? plan.day_risk : dayLimit(plan), lose = [];
  for (let left = plan.mll; left > EPS; left -= lose.at(-1)) lose.push(Math.min(limit ?? left, left));
  const funded = { stage: 'funded', stop: F, limit, lose, wins: plan.win_days - 1, flip: plan.grind, live: plan.max_profit ?? null };
  return plan.kind === 'instant' ? [funded]
    : [{ stage: 'eval', stop: plan.first.tp, limit, lose, steps: evalSteps(plan, plan.target) }, funded];
}

// Today's step for an open account with value v and limits l:
// { kind: 'withdraw', amount } | { kind: 'wait' | 'trade', stop, lose, amount } | { kind: 'spent' | 'live' | 'none' }.
// wait: only winning days are missing, for a payout of `amount`.
export function nextStep(plan, F, s, v, l) {
  if (v.unvalued) return { kind: 'none' };
  if (s.phase === 'funded' && !l.payouts_left) return { kind: 'spent' };
  if (v.live) return { kind: 'live' };
  const profit = s.balance - plan.start, cushion = s.balance - s.floor, alpha = plan.kind === 'instant';
  if (s.phase === 'eval') {
    const need = Math.max(plan.target, s.best_day / plan.eval_consistency);
    const goal = evalSteps(plan, need).find(x => x > profit + CLOSE || x === need);
    return { kind: 'trade', stop: Math.min(goal - profit, plan.eval_consistency * need), lose: Math.min(cushion, dayLimit(plan) ?? cushion) };
  }
  if (alpha) {
    if (v.pay) return { kind: 'withdraw', amount: v.pay };
    return { kind: l.amount && l.days_left && isBuffered(plan, F, s) && v.tp >= plan.win_day_min ? 'wait' : 'trade', stop: v.tp, lose: v.risk, amount: l.amount };
  }
  if (l.amount && (v.pay || (isBuffered(plan, F, s) && !s.payouts_taken))) {
    const amount = Math.min(v.pay || l.amount, l.amount);
    return l.days_left ? { kind: 'wait', stop: plan.grind, lose: Math.min(plan.grind, cushion), amount } : { kind: 'withdraw', amount };
  }
  const { f, p } = snap(plan, s.floor, profit), all = v.risk >= (p - f) * plan.unit - EPS && (cushion <= plan.dll || v.risk > plan.dll);
  return { kind: 'trade', stop: s.payouts_taken ? v.tp : F - profit, lose: all ? cushion : v.risk };
}

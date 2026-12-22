// Value of any account state by table lookup. Lucid mirrors engine/value.py (Alpha: core/alpha.js):
// floor snaps up, profit down, the needed total up, on the $100 grid. A state the solver
// doesn't have comes back `unvalued` with a reason, never as a neighbour's value.

import { payoutCap, read, stepOf, usualWithdrawn, valueOf } from './alpha.js';

export { payoutCap };
const EPS = 1e-9;
export const OPEN = ['eval', 'funded'];
export const isOpen = state => OPEN.includes(state.phase);

class OffGrid extends Error {}
const usd = x => '$' + Math.round(x).toLocaleString('en-US');
const cell = (o = {}) => ({ ev: 0, p: 0, risk: 0, tp: 0, pay: 0, days: 0, unvalued: false, ...o });

export function snap(plan, floor, profit) {
  const u = plan.unit, D = Math.round(plan.mll / u), LOCK = Math.round((plan.lock - plan.start) / u);
  const f = Math.ceil((floor - plan.start) / u - EPS), p = Math.floor(profit / u + EPS);
  if (!(f >= -D && f <= LOCK)) throw new OffGrid(`floor ${usd(floor)} is outside this plan's range`);
  if (f < LOCK && p > f + D) throw new OffGrid(`profit ${usd(profit)} doesn't fit a floor of ${usd(floor)}`);
  return { f, p, D, LOCK };
}

// ---------------------------------------------------------------- payouts at the target
// Lucid: half the profit each time, then one last trade with what is left (engine/reward.py).
function lucidReward(plan, profit) {
  const payouts = [], cap = plan.payout_cap_first, off = plan.lock - plan.start;
  let left = profit;
  while (payouts.length < plan.max_payouts) {
    const a = Math.min(left * plan.payout_pct, cap);
    if (a < plan.min_payout - EPS) break;
    payouts.push(a);
    left -= a;
  }
  const ladder_net = payouts.reduce((s, a) => s + a, 0) * plan.split, room = left - off;
  let flip = null;
  if (payouts.length < plan.max_payouts && room > 0) {
    const lo = Math.max(left, plan.min_payout / plan.payout_pct), hi = Math.max(lo, cap / plan.payout_pct);
    for (let P = lo; P <= hi + EPS; P += 50) {
      const p = Math.min(1, room / (P - off)), payout = Math.min(plan.payout_pct * P, cap);
      const net = p * payout * plan.split;
      if (payout >= plan.min_payout - EPS && (!flip || net > flip.net + EPS)) flip = { p, payout, net };
    }
  }
  return { payouts, ladder_net, flip, net: ladder_net + (flip ? flip.net : 0) };
}

// What a funded account may withdraw: `amount` by its balance, `available` once its winning days are in.
export function payoutLimits(plan, state) {
  const k = state.payouts_taken, profit = state.balance - plan.start, alpha = plan.kind === 'instant';
  const cap = alpha ? payoutCap(plan, k) : k ? plan.payout_cap_next : plan.payout_cap_first;
  // Alpha: trading profit it can still add before it can be moved live, over its whole life
  const made = profit + (k > 0 ? state.withdrawn ?? (alpha ? usualWithdrawn(plan, k) : 0) : 0), room = alpha ? Math.max(0, plan.max_profit - made) : null;
  const most = Math.floor(Math.min(cap, alpha ? profit - plan.keep : profit * plan.payout_pct) * 100 + EPS) / 100;
  const days_left = Math.max(0, plan.win_days - state.win_days), payouts_left = Math.max(0, plan.max_payouts - k);
  const amount = state.phase === 'funded' && payouts_left && most >= plan.min_payout && room !== 0 ? most : 0;
  return { cap, min: plan.min_payout, split: plan.split, days_left, payouts_left, made, room, amount, available: days_left ? 0 : amount };
}

// Past its target (or already paying), with a payout in the account: only winning days and patience are missing.
// It stays so after a small setback, and can still be lost.
export const isBuffered = (plan, F, s) => s.phase === 'funded' && payoutLimits(plan, s).amount > 0
  && (s.payouts_taken > 0 || Math.max(s.high ?? 0, s.balance) - plan.start >= F - 1e-6);

// What reaching profit p (units) is worth, and how it is paid.
export const rewardAt = (plan, p) => lucidReward(plan, p * plan.unit);


// ---------------------------------------------------------------- lookups
function fromStage(sol, i, mult, u) {
  const p = sol.V[i] / 1e8;
  return cell({ ev: p * mult, p, risk: sol.r[i] * u, tp: sol.g[i] * u, days: sol.E[i] / 1e3 });
}

function after(T, plan, f, p, k) {
  if (k >= plan.max_payouts || p <= f) return cell();
  const t = T.after(plan.id), i = t.at(f, p), b = t.blocks[k], u = plan.unit;
  if (i < 0) throw new OffGrid('this state after a payout is not in the tables');
  return cell({ ev: b.EV[i] / 1e4, p: b.P[i] / 1e8, risk: b.r[i] * u, tp: b.g[i] * u, pay: b.a[i] * u, days: b.E[i] / 1e3 });
}

function valueEval(T, plan, F, s) {
  const { f, p } = snap(plan, s.floor, s.balance - plan.start), sol = T.evalStage(plan.id);
  const R = Math.max(sol.T, Math.ceil(Math.max(s.best_day || 0, 0) / plan.eval_consistency / plan.unit - EPS));
  const fresh = T.calc(plan.id, F).funded_value;
  if (p >= R) return cell({ ev: fresh, p: 1 });
  if (p <= f) return cell();
  const i = sol.at(f, p, R);
  if (i < 0) throw new OffGrid(`a best day of ${usd(s.best_day)} is outside the tables`);
  return fromStage(sol, i, fresh, plan.unit);
}

function valueFunded(T, plan, F, s) {
  const k = s.payouts_taken;
  if (!(k >= 0)) throw new OffGrid(`payouts taken can't be ${k}`);
  if (k >= plan.max_payouts) return cell();
  const { f, p, LOCK } = snap(plan, s.floor, s.balance - plan.start);
  if (p <= f) return cell();
  if (k > 0) {
    if (f !== LOCK) throw new OffGrid(`after a payout the floor should be ${usd(plan.lock)}`);
    return after(T, plan, f, Math.min(p, T.after(plan.id).top), k);
  }
  const sol = T.reach(plan.id, F);
  if (p >= sol.T) {
    const w = rewardAt(plan, p);
    return cell({ ev: w.net, p: 1, pay: w.payouts[0] });
  }
  const i = sol.at(f, p);
  if (i < 0) throw new OffGrid('this funded state is not in the tables');
  return fromStage(sol, i, rewardAt(plan, sol.T).net, plan.unit);
}

function valueAlpha(T, plan, F, s) {
  const none = { paid: 0, live: false }, k = s.payouts_taken, x = read(plan, F, s), { profit, floor } = x, lock = plan.lock - plan.start;
  if (!(k >= 0)) throw new OffGrid(`payouts taken can't be ${k}`);
  if (!(floor >= -plan.mll - EPS && floor <= lock + EPS)) throw new OffGrid(`floor ${usd(s.floor)} is outside this plan's range`);
  if (floor < lock - EPS && profit > floor + plan.mll + 0.01) throw new OffGrid(`profit ${usd(profit)} doesn't fit a floor of ${usd(s.floor)}`);
  if (k >= plan.max_payouts) return cell(none);
  if (profit + x.withdrawn >= plan.max_profit - EPS) return cell({ ...none, live: true });
  if (profit <= floor + EPS) return cell(none);
  const low = plan.keep + plan.min_payout - plan.mll;
  if (x.reached && floor < low - EPS) throw new OffGrid(`with money for a payout the floor is at least ${usd(plan.start + low)}`);
  return cell({ ...none, ...valueOf(T, plan, F, x), ...stepOf(T, plan, F, x) });
}

// Lucid tables have a $100 grid. A state between grid points takes a weighted blend of the up to
// four nearest points (floor and profit), so a value follows the balance to the dollar. Advice
// (risk, tp, pay) comes from the safe corner: floor rounded up, profit down. Mirrors engine/value.py.
// The grid states around a Lucid state, with blend weights (some may be off the grid).
export function gridCorners(plan, state) {
  const u = plan.unit, fx = (state.floor - plan.start) / u, px = (state.balance - plan.start) / u, out = [];
  const split = x => { const lo = Math.floor(x + EPS), w = x - lo; return w > EPS ? [[lo, 1 - w], [lo + 1, w]] : [[lo, 1]]; };
  const whole = x => Math.abs(x - Math.round(x)) < EPS, put = (f, q, w) => out.push([{ ...state, floor: plan.start + f * u, balance: plan.start + q * u }, w]);
  // floor on the grid (locked, or not moved): only profit varies. Cushion on the grid (a trailing
  // floor right behind the balance): the floor moves with the profit. Otherwise both, four corners.
  if (whole(fx)) for (const [q, w] of split(px)) put(Math.round(fx), q, w);
  else if (whole(px - fx)) for (const [q, w] of split(px)) put(q - Math.round(px - fx), q, w);
  else for (const [f, wf] of split(fx)) for (const [q, wp] of split(px)) put(f, q, wf * wp);
  return out;
}

function blend(state, at, plan) {
  const u = plan.unit, fx = (state.floor - plan.start) / u, px = (state.balance - plan.start) / u;
  const safe = at({ ...state, floor: plan.start + Math.ceil(fx - EPS) * u, balance: plan.start + Math.floor(px + EPS) * u });
  let ev = 0, p = 0, days = 0, w = 0;
  for (const [corner, cw] of gridCorners(plan, state)) {
    let c;
    try { c = at(corner); } catch (e) { if (e instanceof OffGrid) continue; throw e; }
    ev += c.ev * cw; p += c.p * cw; days += c.days * cw; w += cw;
  }
  return w > EPS ? { ...safe, ev: ev / w, p: p / w, days: days / w } : safe;
}

// { ev, p, risk, tp, pay, days, unvalued, reason? } for { phase, balance, floor, best_day, payouts_taken },
// for Alpha also { high, win_days, withdrawn }.
// p: chance to pass (eval), to reach the target (funded) or of one more payout (after a payout).
// Best next move: trade risk for tp, or request pay when it is above 0. Alpha adds paid (chance of a payout)
// and live: total profit is at the limit where Alpha can move it live, so it counts as $0.
export function valueState(T, id, F, state) {
  const plan = T.plan(id);
  T.calc(id, F);                                   // rejects a target that isn't in the tables
  if (!isOpen(state)) return cell();
  try {
    return plan.kind === 'instant' ? valueAlpha(T, plan, F, state) : blend(state, s => (s.phase === 'eval' ? valueEval : valueFunded)(T, plan, F, s), plan);
  } catch (e) {
    if (!(e instanceof OffGrid)) throw e;
    return cell({ unvalued: true, reason: e.message });
  }
}

// Chance that an account in this state pays out (again), given its value v.
export const payoutChance = (T, id, F, state, v) => (state.phase === 'eval' ? v.p * T.calc(id, F).p_reach : v.paid ?? v.p);

// The same two numbers for a fresh account in the state's stage.
export function startOf(T, id, F, phase) {
  const c = T.calc(id, F);
  return phase === 'eval' ? { ev: c.ticket_ev, chance: c.p_pass * c.p_reach } : { ev: c.funded_value, chance: c.p_pay ?? c.p_reach };
}

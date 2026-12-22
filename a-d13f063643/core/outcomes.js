// What open or new accounts could still pay: the whole spread, not only the average.
// Follows the same policy as the tables, so the average of a spread is the account's EV.

import { matches } from './ledger.js';
import { binomial } from './portfolio.js';
import { arrivals, read, spreadOf } from './alpha.js';
import { gridCorners, isOpen, rewardAt, snap, startOf, valueState } from './value.js';

const BIN = 10;          // dollars; amounts between bins are split so averages stay exact
const TINY = 1e-13;

const add = (m, net, p) => { if (p > 0) m.set(net, (m.get(net) || 0) + p); };
const sorted = m => [...m].sort((a, b) => a[0] - b[0]);

// Lucid after a payout: walk the policy (trade, or take a payout) until every path has ended.
function afterSpread(T, plan, f0, p0, k0) {
  const t = T.after(plan.id), u = plan.unit, { D, LOCK, top } = t, done = new Map();
  let live = new Map();
  const put = (m, f, p, k, cash, w) => {
    if (k >= plan.max_payouts || p <= f) return add(done, cash, w);
    const q = Math.min(p, top), key = `${k}|${f}|${q}|${cash}`, x = m.get(key);
    if (x) x.w += w; else m.set(key, { f, p: q, k, cash, w });
  };
  put(live, f0, p0, k0, 0, 1);
  for (let turn = 0; live.size && turn < 5000; turn++) {
    const next = new Map();
    for (const { f, p, k, cash, w } of live.values()) {
      const b = t.blocks[k], i = t.at(f, p), r = b.r[i], g = b.g[i], a = b.a[i];
      if (w < TINY) add(done, cash, w);
      else if (a) put(next, f, p - a, k + 1, cash + a * u * plan.split, w);
      else if (!r) add(done, cash, w);
      else {
        const q = r / (r + g);
        put(next, Math.max(f, Math.min(p + g - D, LOCK)), p + g, k, cash, w * q);
        put(next, f, p - r, k, cash, w * (1 - q));
      }
    }
    live = next;
  }
  for (const x of live.values()) add(done, x.cash, x.w);
  return sorted(done);
}

function rewardSpread(plan, p) {
  const w = rewardAt(plan, p), out = new Map(), q = w.flip ? w.flip.p : 0;
  add(out, w.ladder_net, 1 - q);
  if (q) add(out, w.ladder_net + w.flip.payout * plan.split, q);
  return sorted(out);
}

// Alpha: arrive at the target or bust, then the solved policy. worth: what a gross payout counts for.
function alphaSpread(T, plan, F, x, worth = gross => gross * plan.split) {
  if (x.reached) return sorted(spreadOf(T, plan, x, worth, add));
  const { list } = arrivals(plan, F, x), out = new Map();
  add(out, 0, 1 - list.reduce((s, [q]) => s + q, 0));
  for (const [q, y] of list) for (const [net, p] of spreadOf(T, plan, y, worth, add)) add(out, net, q * p);
  return sorted(out);
}
const fresh = plan => ({ k: 0, floor: -plan.mll, profit: 0, withdrawn: 0, d: 0, reached: false });

const withChance = (spread, p) => {
  const m = new Map();
  add(m, 0, 1 - p);
  for (const [net, q] of spread) add(m, net, q * p);
  return sorted(m);
};

function freshSpread(T, plan, F, chance) {
  return plan.kind === 'instant' ? alphaSpread(T, plan, F, fresh(plan)) : withChance(rewardSpread(plan, F / plan.unit), chance);
}

// Future net payouts of one account: [[dollars, chance], ...], or null when it can't be valued.
export function futureSpread(T, id, F, state) {
  const plan = T.plan(id), v = valueState(T, id, F, state);
  if (v.unvalued) return null;
  if (!isOpen(state) || v.ev === 0) return [[0, 1]];
  if (plan.kind === 'instant') return alphaSpread(T, plan, F, read(plan, F, state));
  if (state.phase === 'eval') return freshSpread(T, plan, F, v.p * T.calc(id, F).p_reach);
  // between grid points: the same blend of the nearest grid states as valueState
  const near = gridCorners(plan, state).filter(([c]) => !valueState(T, id, F, c).unvalued);
  if (near.length > 1 || (near.length === 1 && near[0][1] < 1 - 1e-9)) {
    const w = near.reduce((t, [, x]) => t + x, 0), m = new Map();
    for (const [c, x] of near) for (const [net, q] of futureSpread(T, id, F, c)) add(m, net, q * x / w);
    return sorted(m);
  }
  const { f, p } = snap(plan, state.floor, state.balance - plan.start);
  if (state.payouts_taken > 0) return afterSpread(T, plan, f, p, state.payouts_taken);
  const top = F / plan.unit;
  return p >= top ? rewardSpread(plan, p) : withChance(rewardSpread(plan, top), v.p);
}

// Chance of 0, 1, 2, ... payouts from a fresh funded account that cashes out at F.
export function payoutCounts(T, id, F) {
  const plan = T.plan(id), { p_reach } = T.calc(id, F);
  if (plan.kind === 'instant') return Array.from(alphaSpread(T, plan, F, fresh(plan), () => 1).reduce((a, [n, p]) => { a[n] = p; return a; }, []), x => x || 0);
  const w = rewardAt(plan, F / plan.unit), n = w.payouts.length, q = w.flip ? w.flip.p : 0, out = [1 - p_reach];
  for (const [extra, p] of [[0, 1 - q], [1, q]]) if (p > 0) out[n + extra] = (out[n + extra] || 0) + p * p_reach;
  return Array.from(out, x => x || 0);
}

// ---------------------------------------------------------------- several accounts together
function independent(spreads) {
  let d = Float64Array.of(1);
  for (const s of spreads) {
    const bins = new Map();
    for (const [net, p] of s) {
      const i = Math.floor(net / BIN + 1e-9), up = Math.max(0, net / BIN - i);
      add(bins, i, p * (1 - up));
      if (up > 1e-9) add(bins, i + 1, p * up);
    }
    const e = new Float64Array(d.length + Math.max(...bins.keys()));
    for (const [i, p] of bins) for (let j = 0; j < d.length; j++) e[i + j] += d[j] * p;
    d = e;
  }
  const out = [];
  d.forEach((p, i) => { if (p > TINY) out.push([i * BIN, p]); });
  return out;
}

// Every account gets the same luck: they all do well or all do badly on the same trades.
function copied(spreads) {
  if (!spreads.length) return [[0, 1]];
  const curves = spreads.map(s => { let c = 0; return s.map(([net, p], i) => [net, i === s.length - 1 ? 1 : (c = Math.min(1, c + p))]); });
  const cuts = [...new Set(curves.flatMap(c => c.map(x => x[1])))].sort((a, b) => a - b);
  const at = curves.map(() => 0), out = new Map();
  let from = 0;
  for (const cut of cuts) {
    let total = 0;
    curves.forEach((c, i) => {
      while (c[at[i]][1] <= from) at[i]++;
      total += c[at[i]][0];
    });
    add(out, Math.round(total * 100) / 100, cut - from);
    from = cut;
  }
  return sorted(out);
}

// dist: [[dollars, chance], ...]. p10 to p90 is where 8 in 10 outcomes land; zero: nothing pays.
function summary(dist, zero) {
  const quantile = x => {
    let c = 0;
    for (const [net, p] of dist) if ((c += p) >= x - 1e-9) return net;
    return dist.at(-1)[0];
  };
  return { mean: dist.reduce((s, [net, p]) => s + net * p, 0), p10: quantile(0.1), p50: quantile(0.5), p90: quantile(0.9), zero, any: 1 - zero, dist };
}

export function combine(spreads) {
  const none = spreads.map(s => (s[0][0] === 0 ? s[0][1] : 0));
  return {
    independent: summary(independent(spreads), none.reduce((a, b) => a * b, 1)),
    copied: summary(copied(spreads), spreads.length ? Math.min(...none) : 1),
  };
}

// Future payouts of the open accounts. filters: { firm, type, stage }.
export function openOutcomes(ledger, filters = {}) {
  const spreads = ledger.accounts.filter(a => matches(filters, a) && !a.error)
    .map(a => [a, a.states.at(-1)]).filter(([, s]) => isOpen(s) && (!filters.stage || s.phase === filters.stage))
    .map(([a, s]) => futureSpread(ledger.T, a.plan.id, a.F, s));
  const known = spreads.filter(Boolean);
  return { accounts: known.length, unvalued: spreads.length - known.length, ...combine(known) };
}

// Buying n new accounts of a plan at a price each. Needs that plan's funded tables: T.load([{ plan }]).
// win: chance the payouts exceed the cost. successes[k]: chance that k accounts get to the target, and the average result then.
export function buyOutcomes(T, { plan: id, F, n, price }) {
  const plan = T.plan(id), c = T.calc(id, F), cost = n * price;
  const chance = plan.kind === 'eval' ? startOf(T, id, F, 'eval').chance : c.p_reach;       // to get to the cash-out target
  const both = combine(Array(n).fill(freshSpread(T, plan, F, chance)));
  const each = (x, odds) => ({
    ...x, net: x.mean - cost, win: x.dist.reduce((s, [net, p]) => s + (net > cost + 1e-9 ? p : 0), 0),
    successes: odds.map((p, k) => ({ k, p, net: k * c.reward_net - cost })),
  });
  const together = Array(n + 1).fill(0);
  together[0] += 1 - chance;
  together[n] += chance;
  return { cost, chance, reward: c.reward_net, independent: each(both.independent, binomial(n, chance)), copied: each(both.copied, together) };
}

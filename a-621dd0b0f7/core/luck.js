// Is a bad day or week normal? Every logged result against its chance to win without any edge:
// risk / (risk + target), both read from the step the account stood before that morning.
// An account's day is one trade. Flat days and days without a known step count nowhere.

import { startOfDay } from './changes.js';
import { dayResults } from './daily.js';
import { inRange } from './ledger.js';
import { nextStep } from './steps.js';
import { isOpen, payoutLimits } from './value.js';

const FLAT = 50;                     // a result smaller than this, up or down, is a flat trade: neither won nor lost
const ENOUGH = 3, ALIKE = 500;       // losses needed to trust their size; targets this close are the same kind of trade

// The planned { target, risk } of an account on a date, or null: nothing to trade, or not known.
function planned(a, date) {
  const s = a.error ? null : startOfDay(a, date);
  if (!s || !isOpen(s)) return null;
  const { stop, lose } = nextStep(a.plan, a.F, s, a.value(s), payoutLimits(a.plan, s));
  return stop > 0 && lose > 0 ? { target: stop, risk: lose } : null;
}

// What is really risked at most, seen from the losses: the size x for which losing min(plan, x) each time
// adds up to what was lost. With one planned risk that is the average loss. A plain average would also
// count an account's smaller last try against its full-size first one.
function usualRisk(losses) {
  if (losses.length < ENOUGH) return Infinity;
  const plans = losses.map(t => t.risk).sort((x, y) => x - y);
  let left = losses.reduce((s, t) => s - t.pnl, 0);
  for (let i = 0; i < plans.length; i++) {
    const x = left / (plans.length - i);
    if (x < plans[i]) return x;
    left -= plans[i];
  }
  return Infinity;                   // lost as much as planned, or more: the plan stands
}

// Every trade that counts, oldest first: [{ date, id, firm, stage, pnl, won, target, risk, chance }].
// stage: eval or funded, as the day started. risk: the planned one, or the usual one when that is smaller.
export function trades(ledger) {
  const accounts = new Map(ledger.accounts.map(a => [a.id, a])), out = [], groups = new Map();
  for (const [date, day] of dayResults(ledger)) for (const { id, firm, stage, pnl } of day.rows) {
    const a = accounts.get(id), step = Math.abs(pnl) >= FLAT ? planned(a, date) : null;
    if (!step) continue;
    const t = { date, id, firm, stage, pnl, won: pnl > 0, ...step }, key = [a.plan.id, stage, Math.round(step.target / ALIKE)].join();
    out.push(t);
    if (groups.has(key)) groups.get(key).push(t); else groups.set(key, [t]);
  }
  for (const group of groups.values()) {
    const usual = usualRisk(group.filter(t => !t.won));
    for (const t of group) {
      t.risk = Math.min(t.risk, usual);
      t.chance = t.risk / (t.risk + t.target);
    }
  }
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.id - y.id));
}

// Exact chances, when trade i wins with chances[i], of winning `won` or fewer of them (fewer) and `won` or
// more (more). Both include `won` itself, so together they are more than 1.
export function winOdds(chances, won) {
  let wins = [1];                    // wins[k]: chance of exactly k wins so far
  for (const p of chances) wins = [...wins, 0].map((x, k) => x * (1 - p) + (k ? wins[k - 1] * p : 0));
  const sum = xs => Math.min(1, xs.reduce((s, x) => s + x, 0));
  return { fewer: sum(wins.slice(0, won + 1)), more: sum(wins.slice(won)) };
}

// How a period went against no edge at all: { n, won, lost, normal, chance, chance_more }.
// list: from trades(). from, to: dates, both included; stage: 'eval' or 'funded'; all optional.
// normal: wins to expect, not rounded. chance: of winning this few or fewer; chance_more: this many or
// more. Both null without trades.
export function luck(list, { from, to, stage } = {}) {
  const xs = list.filter(t => inRange({ from, to }, t.date) && (!stage || t.stage === stage));
  const n = xs.length, won = xs.filter(t => t.won).length, chances = xs.map(t => t.chance);
  const { fewer, more } = n ? winOdds(chances, won) : { fewer: null, more: null };
  return { n, won, lost: n - won, normal: chances.reduce((s, p) => s + p, 0), chance: fewer, chance_more: more };
}

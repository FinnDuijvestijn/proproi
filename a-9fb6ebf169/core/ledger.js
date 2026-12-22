// The raw rows (accounts, events, settings), replayed once and valued on demand.
// Every page reads its numbers from the same ledger, so two screens can't disagree.
//
// accounts: { id, label, variant, bought_on, price }
// events:   { id, account_id, date, kind, amount, net, data, note }
//           kind: pnl | payout | correction | retire | expense (expense: account_id null)
// settings: { targets: { [plan id or firm]: cash-out target } }

import { opening, replay, ReplayError } from './replay.js';
import { valueState } from './value.js';

export const targetOf = (T, settings, id) =>
  Number(settings?.targets?.[id] ?? settings?.targets?.[T.plan(id).firm] ?? T.defaultF);

// Table files a set of accounts needs: `await T.load(neededTables(T, accounts))`.
export const neededTables = (T, accounts) =>
  [...new Set(accounts.map(a => a.variant))].map(plan => ({ plan, eval: T.plan(plan).kind === 'eval' }));

// Expenses name their firm and type in `data`; older ones only in the note.
function expenseKind(e) {
  if (e.data?.firm) return { firm: e.data.firm, type: e.data.type || 'Other' };
  const note = e.note || '';
  if (/^lucid/i.test(note)) return { firm: 'Lucid', type: /25k/i.test(note) ? 'Flex 25K' : /daily/i.test(note) ? 'Daily 50K' : 'Other' };
  return { firm: 'Tools', type: note.split(':')[0].trim() || 'Other' };
}

export function createLedger(T, { accounts, events, settings = {} }) {
  const mine = new Map(accounts.map(a => [a.id, []])), expenses = [], loose = [];
  for (const e of events) {
    const row = { ...e, amount: Number(e.amount) || 0 };
    if (e.kind === 'expense') expenses.push({ ...row, ...expenseKind(e) });
    else if (mine.has(e.account_id)) mine.get(e.account_id).push(row);
    else if (e.kind === 'payout') loose.push({ ...row, net: row.net ?? row.amount * 0.9 });
  }

  const list = accounts.map(row => {
    const plan = T.plan(row.variant), F = targetOf(T, settings, row.variant);
    const evs = mine.get(row.id), price = Number(row.price) || 0;
    const cache = new Map();
    const acc = {
      id: row.id, label: row.label, plan, F, firm: plan.firm, type: plan.type,
      bought_on: row.bought_on, price, events: evs, states: [], error: null,
      opening: opening(plan, row.bought_on),
      // Already running when it was first written down: free, and set by a correction that same day.
      entered: price === 0 && evs.some(e => e.kind === 'correction' && e.date === row.bought_on),
      guessed: evs.some(e => /^imported (funded account|pass without payout)/.test(e.note || '')),
      payouts: evs.filter(e => e.kind === 'payout').map(e => ({ ...e, net: e.net ?? e.amount * plan.split })),
      value(state) {
        if (!cache.has(state)) cache.set(state, valueState(T, plan.id, F, state));
        return cache.get(state);
      },
    };
    try {
      acc.states = replay(plan, row.bought_on, evs);
    } catch (e) {
      if (!(e instanceof ReplayError)) throw e;
      acc.error = { message: e.message, event_id: e.event_id };
    }
    return acc;
  });
  return { T, settings, accounts: list, expenses, loose };
}

// filters: { firm, type, stage, from, to }, all optional. stage is the phase of an account now.
export const matches = (f, x) => (!f.firm || x.firm === f.firm) && (!f.type || x.type === f.type);
export const inRange = (f, date) => (!f.from || date >= f.from) && (!f.to || date <= f.to);

// What was last paid for a plan: the average over its newest purchase day, so a pack with a
// free account counts at its real price. Never bought: the config price.
export function defaultPrice(ledger, id) {
  const bought = ledger.accounts.filter(a => a.plan.id === id && !a.entered);
  const last = bought.reduce((d, a) => (a.bought_on > d ? a.bought_on : d), '');
  const pack = bought.filter(a => a.bought_on === last), paid = pack.reduce((s, a) => s + a.price, 0);
  return paid > 0 ? paid / pack.length : ledger.T.plan(id).price;
}

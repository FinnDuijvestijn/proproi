// Trying a change before it is saved, and saying what it did.
// Ops are the storage server's: insert, update, delete (accounts, events) and settings.

import { portfolio } from './portfolio.js';

const nextId = rows => rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;

// The rows as they will be after saving. The input is left alone.
export function applyOps(rows, ops) {
  const out = { accounts: [...rows.accounts], events: [...rows.events], settings: rows.settings }, refs = {};
  for (const o of ops) {
    if (o.op === 'settings') { out.settings = o.value; continue; }
    const list = out[o.table], { account_ref: ref, ...row } = o.row || {};
    if (ref) row.account_id = refs[ref];
    if (o.op === 'insert') {
      const id = row.id ?? nextId(list);
      if (o.ref) refs[o.ref] = id;
      list.push(o.table === 'events' ? { account_id: null, amount: 0, net: null, data: {}, note: null, ...row, id } : { ...row, id });
    } else {
      const i = list.findIndex(r => r.id === o.id);
      if (i < 0) throw new Error(`${o.table} ${o.id} no longer exists`);
      if (o.op === 'update') list[i] = { ...list[i], ...row, id: o.id };
      else list.splice(i, 1);
    }
  }
  return out;
}

const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
// `now` with only the parts that went from `old` to `saved` put back as they were.
function putBack(now, old, saved) {
  const out = { ...now };
  for (const k of new Set([...Object.keys(old), ...Object.keys(saved)])) {
    if (JSON.stringify(old[k]) === JSON.stringify(saved[k])) continue;
    if (plain(old[k]) && plain(saved[k]) && plain(now[k])) out[k] = putBack(now[k], old[k], saved[k]);
    else if (k in old) out[k] = old[k];
    else delete out[k];
  }
  return out;
}
// The ops that undo a batch. A settings op holds all settings, and others may have changed since on another device:
// saved are the settings as the batch left them, now as they are today.
export function undoOps(undo, saved, now) {
  const old = undo.filter(o => o.op === 'settings').at(-1);      // undo runs backwards, so the last one is the oldest
  return old ? [...undo.filter(o => o.op !== 'settings'), { op: 'settings', value: putBack(now, old.value, saved) }] : undo;
}

// Accounts whose history no longer adds up because of the change.
export function newErrors(before, after) {
  const had = new Set(before.accounts.filter(a => a.error).map(a => a.id));
  return after.accounts.filter(a => a.error && !had.has(a.id)).map(a => ({
    id: a.id, label: a.label, bought_on: a.bought_on, message: a.error.message, event: a.events.find(e => e.id === a.error.event_id) ?? null,
  }));
}

// What a change did to the ledger: labels per outcome, and the change in total EV.
export function summary(before, after) {
  const old = new Map(before.accounts.map(a => [a.id, a.states.at(-1)]));
  const out = { passed: [], busted: [], closed: [], reopened: [] };
  const open = s => s?.phase === 'eval' || s?.phase === 'funded';
  for (const a of after.accounts) {
    const s = a.states.at(-1), was = old.get(a.id);
    if (!s || !was) continue;
    if (s.passed_on && s.passed_on !== was.passed_on) out.passed.push(a.label);
    if (s.phase === 'busted' && was.phase !== 'busted') out.busted.push(a.label);
    if (s.phase === 'retired' && was.phase !== 'retired') out.closed.push(a.label);
    if (open(s) && !open(was)) out.reopened.push(a.label);
  }
  const ev = portfolio(after).totals.total_ev;
  return { ...out, ev, ev_change: ev - portfolio(before).totals.total_ev };
}

// The state an account starts a day from: before that day's results, after a correction made that day.
export function startOfDay(a, date) {
  let i = a.states.length - 1;
  while (i >= 0 && a.states[i].date > date) i--;
  if (i < 0) return null;
  const s = a.states[i];
  if (s.date < date || !a.events.some(e => e.date === date && e.kind !== 'correction')) return s;
  return s.corrected ?? (i ? a.states[i - 1] : a.opening);
}

// Correction data that makes an account close `date` at the balance, winning days and stage asked for.
// A new stage starts with its own floor, unless one is given: the old one belonged to the other stage.
// A correction is read before that day's results and payouts, so those are taken off first.
export function correctionFor(a, date, { balance, win_days, floor, phase }) {
  const day = a.events.filter(e => e.date === date), sum = kind => day.filter(e => e.kind === kind).reduce((s, e) => s + e.amount, 0);
  const data = { balance: Math.round((balance - sum('pnl') + sum('payout')) * 100) / 100 };
  const { start, mll, lock } = a.plan, before = startOfDay(a, date) ?? a.opening;
  const other = phase === 'eval' ? 'funded' : 'eval';
  if (floor != null) data.floor = floor;
  else if (phase && before.phase === other) data.floor = Math.min(lock, Math.max(start - mll, balance - mll));
  if (win_days != null) {
    const pnl = sum('pnl'), won = day.some(e => e.kind === 'pnl') && pnl >= a.plan.win_day_min;
    data.win_days = Math.max(0, win_days - (won ? 1 : 0));
  }
  return data;
}

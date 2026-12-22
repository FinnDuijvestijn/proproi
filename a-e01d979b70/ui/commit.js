// Saving: read the newest ledger, try the change in the browser, save it, say what it did, offer Undo.

import { newErrors, applyOps, summary, undoOps } from '../core/changes.js';
import { newNames } from '../core/numbering.js';
import * as store from '../store.js';
import { $, actions, h, put } from './html.js';
import { nice, usd } from './format.js';
import { app, ledgerFrom, show } from './state.js';

let undo = null, busy = false;

// Thrown by a build function that sees the change makes no sense on the newest ledger.
export class Stop extends Error {}

export function toast(message, canUndo = false) {
  put($('#toast'), h`<span>${message}</span>${canUndo ? h`<button data-act="undo">Undo</button>` : ''}<button data-act="hideToast" aria-label="Close this message">Close</button>`);
  $('#toast').classList.add('show');
}
const hide = () => $('#toast').classList.remove('show');

const WHAT = { pnl: 'a result', payout: 'a payout', correction: 'a balance correction', retire: 'a closing date' };
// Why an account's history doesn't add up, in plain words.
export function reason({ message, event, bought_on }) {
  const on = event ? `${WHAT[event.kind] || 'an entry'} on ${nice(event.date)}` : 'an entry', ended = /account was (\w+)|reopen a (\w+)/.exec(message);
  if (/^payout on a eval/.test(message)) return `it has ${on}, but it hadn’t passed its eval by then`;
  if (/must set phase/.test(message)) return `it has ${on}, after it was closed`;
  if (ended) return `it has ${on}, after it ${ended[1] === 'busted' ? 'busted' : 'was closed'}`;
  if (/^payout on a/.test(message)) return `it has ${on}, after it was closed`;
  if (/before purchase/.test(message)) return `it has ${on}, before you bought it on ${nice(bought_on)}`;
  return `it can’t follow ${on} (${message})`;
}

function outcome(s, renamed = { passed: [], back: [] }) {
  const names = (l, w) => (l.length ? ` ${l.length > 4 ? `${l.length} accounts` : l.map(app.name).join(', ')} ${w}.` : '');
  const { back } = renamed, now = renamed.passed.map(r => r.to), passed = s.passed.filter(l => !now.includes(l));
  const numbered = names(renamed.passed.map(r => r.from), `passed, now ${now.length > 4 ? `${now[0]} to ${now.at(-1)}` : now.join(', ')}`);
  const again = names(back.map(r => r.from), `${back.length > 1 ? 'are evals' : 'is an eval'} again${back.length > 4 ? '' : `, now ${back.map(r => app.name(r.to)).join(', ')}`}`);
  const d = Math.round(s.ev_change);
  return `${again}${numbered}${names(passed, 'passed')}${names(s.busted, 'busted')}${names(s.closed, 'closed')}${names(s.reopened, s.reopened.length > 1 ? 'are open again' : 'is open again')} Expected profit ${d ? `${d > 0 ? 'up' : 'down'} ${usd(Math.abs(d))} to` : 'stays at'} ${usd(s.ev)}.`;
}

// build(ledger) returns the ops for the newest ledger, so a second screen can't cause double entries.
// done(summary) starts the message; problem(text) shows why nothing was saved. Returns true when saved.
// message: said as it is, instead of done(summary) and what changed.
export async function commit(build, { done, message, problem = toast }) {
  if (busy) return false;
  busy = true;
  document.body.classList.add('busy');
  try {
    const rows = await store.load(), before = await ledgerFrom(rows), ops = build(before);
    if (!ops.length) { problem('Nothing has changed, so there is nothing to save.'); return false; }
    const after = await ledgerFrom(applyOps(rows, ops)), wrong = newErrors(before, after);
    if (wrong.length) {
      problem(`Nothing was saved. ${wrong.map(w => `${app.name(w.label)}: ${reason(w)}.`).join(' ')}`);
      return false;
    }
    const named = newNames(before, after);         // in the same batch, so one Undo takes both back
    const saved = await store.save([...ops, ...named.ops]);
    undo = { ops: saved.undo, settings: saved.ledger.settings };
    await show(saved.ledger);
    const s = summary(before, app.L);
    if ($('#dlg').open) $('#dlg').close();
    app.redraw();
    toast(message ?? (done(s) + outcome(s, named)).trim(), true);
    return true;
  } catch (e) {
    problem(e instanceof Stop ? e.message : explain(e));
    if (e.kind === 'login') app.askLogin();
    return false;
  } finally {
    busy = false;
    document.body.classList.remove('busy');
  }
}

function explain(e) {
  if (e.kind === 'login') return $('#dlg').open ? 'You’re signed out, so nothing was saved. Close this panel to sign in again.' : 'You’re signed out, so nothing was saved. Sign in again.';
  if (e instanceof store.StoreError) return e.kind === 'offline' ? `${e.message} Your entry is still here, so try again in a moment.` : `Nothing was saved. ${e.message}.`;
  console.error(e);
  return 'Something went wrong, so check the account before trying again.';
}

actions({
  hideToast: hide,
  async undo() {
    if (!undo || busy) return;
    busy = true;
    try {
      const rows = await store.load(), before = await ledgerFrom(rows), saved = await store.save(undoOps(undo.ops, undo.settings, rows.settings));
      undo = null;
      await show(saved.ledger);
      app.redraw();
      toast(`Undone.${outcome(summary(before, app.L))}`);
    } catch (e) {
      toast(`Couldn’t undo. ${explain(e)}`, !!undo);
      if (e.kind === 'login') app.askLogin();
    } finally { busy = false; }
  },
});

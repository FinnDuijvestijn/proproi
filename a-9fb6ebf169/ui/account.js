// One account: odds, best next step, what it can withdraw, and its history with edit and delete.

import { $, actions, dot, fact, h, put } from './html.js';
import { col, exact, nice, odds, pl, usd } from './format.js';
import { app, planName, plansForSale, today, totals } from './state.js';
import { applyOps, correctionFor, startOfDay } from '../core/changes.js';
import { createLedger } from '../core/ledger.js';
import { indexOn } from '../core/replay.js';
import { isOpen } from '../core/value.js';
import { runway } from './charts.js';
import { stage } from './accounts.js';
import { Stop, commit, reason } from './commit.js';
import { bad, errorLine, field, number, open, problem, read, select, signed, signedNumber } from './dialog.js';

let id = null, view = null;       // view: null for the panel itself, or { kind, event }
const row = () => totals({}).accounts.find(a => a.id === id);
const acc = (L = app.L) => {
  const a = L.accounts.find(x => x.id === id);
  if (!a) throw new Stop('This account is no longer there. Close this panel and look again.');
  return a;
};
const cents = x => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- the panel
function stepText(a, plan) {
  const t = a.step, l = a.limits, stop = h`Today: stop at <b>+${usd(t.stop)}</b> or <b>−${usd(t.lose)}</b>.`;
  if (a.unvalued) return h`<p>There’s no value for this state: ${a.reason}. Check the balance against the firm’s dashboard.</p>`;
  if (t.kind === 'spent') return h`<p>It has had all ${a.max_payouts} payouts, so it counts as $0 from here.</p>`;
  if (t.kind === 'live') return h`<p>It has made <b>${usd(l.made)}</b> in total, past the ${usd(plan.max_profit)} limit, so ${a.firm} can move it to live. What it pays there isn’t known, so it counts as $0.</p>`;
  if (t.kind === 'withdraw') return h`<p>Withdraw <b>${usd(t.amount)}</b> now.</p>`;
  if (t.kind === 'wait') return h`<p>${stop} After ${pl(l.days_left, 'more winning day')} of ${usd(plan.win_day_min)} or more, withdraw <b>${usd(t.amount)}</b>.</p>`;
  return h`<p>${stop}${a.phase === 'funded' && !a.payouts_taken ? h` <span class="mut">Up to your ${usd(a.goal - plan.start)} target.</span>` : ''}</p>`;
}

function withdraw(a) {
  const l = a.limits;
  if (l.room === 0) return fact('Can withdraw now', 'Unknown', 'at the live limit');
  if (l.available) return fact('Can withdraw now', usd(l.available), `${usd(l.available * l.split)} for you`, 'g');
  return fact('Can withdraw now', '$0', l.amount ? `${usd(l.amount)} after ${pl(l.days_left, 'more winning day')}` : l.payouts_left ? 'not enough profit yet' : 'no payouts left');
}

const KIND = { pnl: 'Result', payout: 'Payout', correction: 'Balance corrected', retire: 'Account closed' };
const ORDER = { correction: 0, payout: 1, pnl: 2, retire: 3 };
function history(L) {
  const after = new Map(L.states.map(s => [s.date, s.passed_on === s.date ? 'passed' : s.phase === 'busted' ? 'busted' : `balance ${exact(s.balance)}`]));
  const list = [...L.events].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : ORDER[b.kind] - ORDER[a.kind] || b.id - a.id)), seen = new Set();
  const line = e => {
    const what = KIND[e.kind] || e.kind, end = seen.has(e.date) || e.kind === 'retire' ? '' : after.get(e.date);
    if (e.kind !== 'retire') seen.add(e.date);
    const value = e.kind === 'pnl' ? h`<b class="${col(e.amount)}">${e.amount > 0 ? '+' : ''}${exact(e.amount)}</b>`
      : e.kind === 'payout' ? h`<b class="g">+${exact(L.payouts.find(p => p.id === e.id).net)}</b>` : '';
    const small = [nice(e.date), e.kind === 'payout' ? `${exact(e.amount)} before the split` : '', end].filter(Boolean).join(', ');
    return h`<li class="${L.error?.event_id === e.id ? 'wrong' : ''}"><span><b>${what}</b><small>${small}</small>${e.note ? h`<small>${e.note}</small>` : ''}</span>${value}<span class="do"><button data-act="editEvent" data-arg="${e.id}" aria-label="Edit ${what} on ${nice(e.date)}">Edit</button></span></li>`;
  };
  return h`<ul class="history">${list.map(line)}<li><span><b>${L.entered ? 'First written down' : 'Bought'}</b><small>${nice(L.bought_on)}, ${L.entered ? 'already running' : exact(L.price)}</small></span><span class="do"><button data-act="accountView" data-arg="purchase" aria-label="Edit the purchase">Edit</button></span></li></ul>`;
}

function figures(a, plan) {
  const value = a.unvalued ? '' : h`${fact('Worth now', usd(a.ev), `${usd(a.ev_start)} at the start`)}${fact('Payout chance', odds(a.chance), a.payouts_taken ? 'of one more payout' : `${odds(a.chance_start)} at the start`)}`;
  const own = a.phase === 'eval'
    ? h`${a.unvalued ? '' : fact('Chance to pass', odds(a.p))}${fact('Best day', usd(a.best_day), `at most ${Math.round(plan.eval_consistency * 100)}% of the profit to pass`)}`
    : h`${a.step?.kind === 'wait' ? '' : withdraw(a)}${fact('Winning days', `${a.win_days} of ${a.win_days_needed}`, 'for the next payout')}${fact('Payouts taken', `${a.payouts_taken} of ${a.max_payouts}`)}${a.limits.room === null ? '' : fact('Room before live', usd(a.limits.room), `${usd(a.limits.made)} made in total`)}`;
  return h`<div style="margin:26px 0 22px">${runway(a, plan.start)}</div><div class="tier nextstep ${a.buffered ? 'ready' : 'end'}"><span>Best next step</span>${stepText(a, plan)}<div class="go">${a.step?.kind === 'withdraw' ? h`<button class="add" data-act="payoutFor" data-arg="${a.id}">Add payout</button>` : ''}<button class="add" data-act="logFor" data-arg="${a.id}">${acc().events.some(e => e.kind === 'pnl' && e.date === today()) ? 'Change today’s result' : 'Log today’s result'}</button></div></div><dl class="facts" style="margin-top:24px">${value}${own}${fact('Balance', exact(a.balance), `busts at ${usd(a.floor)}`)}</dl>`;
}
const ended = a => h`<dl class="facts">${fact('Spent', exact(a.price))}${fact('Paid out', usd(a.received), '', a.received ? 'g' : '')}${a.phase === 'busted' ? fact('EV lost', usd(a.ev_lost), 'worth before the bust') : ''}${fact('Last balance', exact(a.balance))}</dl>`;

function main() {
  const a = row(), L = acc(), plan = L.plan, live = isOpen(a), name = app.name(a.label);
  const state = a.error ? 'needs fixing' : live ? stage(a) : `${a.phase === 'busted' ? 'busted' : 'closed'} ${nice(a.date)}`;
  const body = a.error ? h`<p class="err">This history doesn’t add up: ${reason({ ...L.error, bought_on: L.bought_on, event: L.events.find(e => e.id === L.error.event_id) })}. Edit or delete that entry below.</p>`
    : live ? figures(a, plan) : ended(a);
  return h`<h2>${dot(a.firm)}${name}</h2><p class="mut">${planName(plan)}, ${state}${name !== a.label ? h`<br><small>${a.label}</small>` : ''}</p>${body}
  <h3>History</h3>${errorLine}${history(L)}
  <div class="adds two-up">${a.error ? '' : h`<button class="add" data-act="accountView" data-arg="correct">${live ? 'Correct balance' : 'Correct and reopen'}</button>`}${live ? h`<button class="add" data-act="accountView" data-arg="close">Close account</button>` : ''}</div>
  <button class="link" data-act="accountView" data-arg="remove">Added by mistake? Delete this account</button>`;
}

// ---------------------------------------------------------------- forms
const REMOVE = { pnl: 'Delete this result', payout: 'Delete this payout', correction: 'Delete this correction', retire: 'Reopen this account' };
const form = (title, kind, button, body, danger) => h`<h2>${title}</h2><p class="mut">${app.name(acc().label)}</p><form data-submit="accountForm" data-arg="${kind}" data-on="accountInput">${body}${errorLine}<button class="log wide ${danger ? 'danger' : ''}">${button}</button><div class="below"><button type="button" class="link" data-act="accountView" data-arg="main">Back to the account</button>${view?.event ? h`<button type="button" class="link l" data-act="deleteEvent" data-arg="${view.event.id}">${REMOVE[view.event.kind]}</button>` : ''}</div></form>`;
const dateField = d => field('aDate', 'Date', d, { type: 'date', max: today() });
const batch = p => (plansForSale().includes(p) ? planName(p) : `${planName(p)}, ${p.label.split('·').at(-1).trim()}`);
const stateOn = (a, date) => a.states[indexOn(a.states, date)] ?? a.opening;

const VIEWS = {
  main,
  correct() {
    const date = view.event?.date ?? today(), a = acc(), s = stateOn(a, date);
    const phase = isOpen(s) ? s.phase : s.passed_on || s.payouts_taken || view.event?.data?.phase === 'funded' ? 'funded' : 'eval';
    return form(view.event ? 'Edit balance correction' : isOpen(s) ? 'Correct balance' : 'Correct and reopen', 'correct', 'Save correction', h`${dateField(date)}${
      field('aBalance', 'Balance at the end of that day, $', s.balance, { mode: 'decimal', hint: 'Results and payouts logged that day are taken into account.' })}${
      a.plan.kind === 'eval' ? select('aPhase', 'Stage', [['eval', 'Eval'], ['funded', 'Funded']], phase) : ''}<div class="pair">${
      field('aFloor', 'Busts at, $', '', { mode: 'decimal', required: false, hint: 'Leave empty to work it out' })}${field('aWins', 'Winning days', '', { mode: 'numeric', required: false, hint: `Leave empty to keep ${s.win_days}` })}</div><dl class="facts res" id="preview" aria-live="polite"></dl>`);
  },
  close() {
    const a = row();
    return form('Close account', 'close', 'Close account', h`<p>Use this when you stop with an account that hasn’t busted. ${a.unvalued ? 'It' : h`Its value of <b>${usd(a.ev)}</b>`} leaves your open EV as an adjustment, not as a trading loss.</p>${dateField(today())}`);
  },
  remove() {
    const n = acc().events.length;
    return form('Delete account', 'remove', 'Delete account', h`<p>This removes the purchase of ${exact(acc().price)}${n ? ` and ${n === 1 ? 'its 1 entry' : `all ${n} entries`}` : ''}, as if it never happened. If you only stopped using it, close it instead.</p>`, true);
  },
  purchase() {
    const a = acc();
    return form('Edit purchase', 'purchase', 'Save purchase', h`${field('aLabel', 'Account number or name', a.label, { max: 80 })}${
      select('aPlan', 'Plan', Object.values(app.T.plans).map(p => [p.id, batch(p)]), a.plan.id)}<div class="pair">${field('aPrice', 'Price, $', a.price, { mode: 'decimal' })}${field('aDate', 'Bought on', a.bought_on, { type: 'date', max: today() })}</div>`);
  },
  pnl: () => form('Edit result', 'pnl', 'Save result', h`${dateField(view.event.date)}${signed('aAmount', 'Result, $', view.event.amount)}`),
  payout: () => form('Edit payout', 'payout', 'Save payout', h`${dateField(view.event.date)}${field('aAmount', 'Payout before the split, $', view.event.amount, { mode: 'decimal', hint: `You keep ${Math.round(acc().plan.split * 100)}%.` })}`),
  retire: () => form('Edit closing date', 'retire', 'Save date', dateField(view.event.date)),
};
function draw() {
  const kind = view?.kind ?? 'main';
  open(app.name(acc().label), VIEWS[kind]());
  if (kind !== 'main') { check(kind); $('#dlg form input, #dlg form button').focus(); }
}

// ---------------------------------------------------------------- a form into ops
const update = (table, i, r) => [{ op: 'update', table, id: i, row: r }];
const insert = r => [{ op: 'insert', table: 'events', row: { account_id: id, ...r } }];

function correction(L) {
  const a = acc(L), date = read('aDate'), old = view.event && a.events.find(e => e.id === view.event.id);
  if (view.event && !old) throw new Stop('This entry was deleted on another screen.');
  const phase = a.plan.kind === 'eval' ? read('aPhase') : 'funded', before = startOfDay(a, date) ?? a.opening;
  const data = correctionFor(a, date, { phase, balance: number('aBalance'), floor: read('aFloor') ? number('aFloor') : null, win_days: read('aWins') ? number('aWins') : null });
  if (stateOn(a, date).phase !== phase || before.phase !== phase || old?.data?.phase) data.phase = phase;
  const there = old ?? a.events.filter(e => e.kind === 'correction' && e.date === date).at(-1);
  return there ? update('events', there.id, { date, data: { ...there.data, ...data } }) : insert({ date, kind: 'correction', data });
}

const BUILD = {
  correct: correction,
  close: () => insert({ date: read('aDate'), kind: 'retire' }),
  remove: L => [...acc(L).events.map(e => ({ op: 'delete', table: 'events', id: e.id })), { op: 'delete', table: 'accounts', id }],
  purchase(L) {
    const label = read('aLabel');
    if (L.accounts.some(a => a.id !== id && a.label === label)) throw new Stop(`Another account is already called ${label}.`);
    return update('accounts', id, { label, variant: read('aPlan'), price: number('aPrice'), bought_on: read('aDate') });
  },
  pnl(L) {
    if (acc(L).events.some(e => e.kind === 'pnl' && e.id !== view.event.id && e.date === read('aDate')))
      throw new Stop(`There’s already a result on ${nice(read('aDate'))}. Edit that one instead.`);
    return update('events', view.event.id, { date: read('aDate'), amount: cents(signedNumber('aAmount')) });
  },
  payout(L) {
    const amount = cents(number('aAmount')), same = amount === view.event.amount;
    return update('events', view.event.id, { date: read('aDate'), ...(same ? {} : { amount, net: cents(amount * acc(L).plan.split) }) });
  },
  retire: () => update('events', view.event.id, { date: read('aDate') }),
};
const DONE = { correct: 'Balance corrected.', close: '', remove: 'Account deleted.', purchase: 'Purchase updated.', pnl: 'Result updated.', payout: 'Payout updated.', retire: 'Closing date updated.' };

function check(kind) {
  bad('aDate', read('aDate') <= today(), 'Pick today or an earlier date');
  if (kind === 'pnl') bad('aAmount', Math.abs(number('aAmount')) < 10000, 'Enter the profit or loss of that day');
  if (kind === 'payout') bad('aAmount', number('aAmount') > 0, 'Enter an amount above 0');
  if (kind === 'purchase') bad('aPrice', number('aPrice') >= 0, 'Enter a price, or 0 for a free account');
  if (kind === 'correct') preview();
}
function preview() {
  const wins = read('aWins') ? number('aWins') : 0;
  const then = stateOn(acc(), read('aDate'));
  if (read('aDate') <= today()) bad('aDate', then.passed_on !== then.date, 'It passed its eval that day. Edit that day’s result, or pick a later date');
  bad('aBalance', number('aBalance') > 0, 'Enter the balance on the firm’s dashboard');
  bad('aFloor', !read('aFloor') || number('aFloor') > 0, 'Enter an amount, or leave it empty');
  bad('aWins', Number.isInteger(wins) && wins >= 0, 'Enter a whole number, or leave it empty');
  const box = $('#preview');
  if (!$('#dlg form').checkValidity()) return put(box, '');
  const rows = applyOps(app.rows, correction(app.L)), mine = { ...rows, accounts: rows.accounts.filter(a => a.id === id), events: rows.events.filter(e => e.account_id === id) };
  const a = createLedger(app.T, mine).accounts[0], s = a.states.at(-1);
  if (a.error) return put(box, '');
  const v = a.value(s);
  put(box, h`${fact('Balance now', exact(s.balance))}${fact('Busts at', usd(s.floor))}${fact('Worth', s.phase === 'busted' ? 'Busted' : v.unvalued ? 'Not valued' : usd(v.ev))}`);
}

actions({
  account(i) { id = Number(i); view = null; draw(); },
  accountView(kind) { view = kind === 'main' ? null : { kind }; draw(); },
  editEvent(i) {
    const event = acc().events.find(e => e.id === Number(i));
    view = { kind: event.kind === 'correction' ? 'correct' : event.kind, event };
    draw();
  },
  deleteEvent(i) {
    const e = acc().events.find(x => x.id === Number(i));
    commit(() => [{ op: 'delete', table: 'events', id: e.id }], { problem, done: () => `${KIND[e.kind]} on ${nice(e.date)} deleted.` });
  },
  accountInput(kind) { problem(''); check(kind); },
  accountForm(kind) { check(kind); commit(BUILD[kind], { problem, done: () => DONE[kind] }); },
});

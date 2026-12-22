// One account: its balance above the bust level, today's two amounts, what it is worth, and its history.

import { $, actions, h, help, put } from './html.js';
import { col, exact, nice, odds, pl, sg, usd } from './format.js';
import { S, app, planName, plansForSale, today, totals } from './state.js';
import { applyOps, correctionFor, startOfDay } from '../core/changes.js';
import { createLedger } from '../core/ledger.js';
import { indexOn } from '../core/replay.js';
import { isOpen } from '../core/value.js';
import { Stop, commit, reason } from './commit.js';
import { bad, field, formHead, number, open, problem, read, saveBar, select, signed, signedNumber } from './dialog.js';
import { ic } from './icons.js';
import { amount, iconButton, item, list, pushHead, seg, title, wide, winBar, winsHave } from './parts.js';
import { balanceChart, width } from './charts.js';
import { stage } from './accounts.js';
import { dayOps, plannedOn, resultOn } from './log.js';

let event = null, kind = null;          // the entry and the form that are open
const id = () => Number(S.acc);
const row = () => totals({}).accounts.find(a => a.id === id());
const acc = (L = app.L) => {
  const a = L.accounts.find(x => x.id === id());
  if (!a) throw new Stop('This account is no longer there. Go back and look again.');
  return a;
};
const cents = x => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- the chart: every close of the stage it is in now
function closes(L) {
  const from = Math.max(0, L.states.findLastIndex(s => s.passed_on === s.date)), l = L.states.slice(from);
  return from || l[0]?.passed_on ? l : [{ ...L.opening, date: L.bought_on }, ...l.filter(s => s.event_id !== null)];
}
export function accountOut() {
  const a = row(), L = a && acc();
  if (!a || a.error) return;
  const pts = closes(L), live = isOpen(a), eval_ = a.phase === 'eval';
  const goal = live && a.step.kind === 'trade' && a.goal - a.balance > 0.5 ? { at: a.goal, name: eval_ ? 'Passes at' : a.payouts_taken ? 'Next step' : 'Cash out at' } : null;
  const say = i => {
    const p = pts[i ?? pts.length - 1], was = pts[(i ?? pts.length - 1) - 1], from = p.corrected ?? was;
    // the result alone: a payout or a balance set by hand is no loss or gain
    const d = was ? p.balance - from.balance + p.withdrawn - from.withdrawn : 0, share = was ? (Math.abs(d) / from.balance * 100).toFixed(1) : '0.0', paid = was ? p.withdrawn - from.withdrawn : 0;
    $('#abal').textContent = usd(p.balance);
    put($('#amove'), was && Math.round(d) ? h`${amount(d)}${share === '0.0' ? '' : h` <span class="${col(d)}">(${d < 0 ? '−' : '+'}${share}%)</span>`} ${p.date === today() ? 'today' : `on ${nice(p.date)}`}` : paid >= 1 ? `${usd(paid)} payout on ${nice(p.date)}` : p.date === L.bought_on ? 'at the start' : nice(p.date));
  };
  put($('#achart'), balanceChart('account', { W: width('#achart'), pts, goal, busted: a.phase === 'busted', on: say, label: `Balance ${usd(a.balance)}, busts at ${usd(a.floor)}` }));
  say(null);
}

// ---------------------------------------------------------------- today
function todayPart(a, L) {
  const t = a.step, now = resultOn(L, today()), plan = plannedOn(L, today()), hit = plan?.find(x => now !== null && Math.abs(x - now) < 1), tile = x => h`<span class="${x < 0 ? 'l' : 'g'}">${sg(x)}</span>`;
  const pick = x => h`<button type="button" class="${x < 0 ? 'l' : 'g'}" aria-label="Log ${sg(x)} for today" aria-pressed="${x === hit}" data-act="logToday" data-arg="${x}">${sg(x)}${ic('check', 24, { w: 2.6 })}</button>`;
  const head = (name, link) => h`<div class="hd"><span>${name}</span><button type="button" class="lnk" data-act="logFor" data-arg="${a.id}">${link}</button></div>`;
  if (a.unvalued) return h`<div class="warnbox">${ic('warn', 22)}<div><p>There’s no value for this state: ${a.reason}. Check the balance against the firm’s dashboard.</p></div></div>`;
  if (t.kind === 'spent') return h`<p class="note">It has had all ${a.max_payouts} payouts, so it counts as $0 from here.</p>`;
  if (t.kind === 'live') return h`<p class="note">It has made ${usd(a.limits.made)} in total, past the ${usd(L.plan.max_profit)} limit, so ${a.firm} can move it to live. What it pays there isn’t known, so it counts as $0.</p>`;
  const pay = t.kind === 'withdraw' ? h`<div class="card act" style="margin-top:16px"><span><b class="w22">${usd(t.amount)} ready</b><span class="sub">${usd(t.amount * a.limits.split)} for you</span></span><button type="button" class="pill" data-act="payoutFor" data-arg="${a.id}">Add payout</button></div>` : '';
  if (now === null && plan) return h`${pay}<div class="pick">${head('Today’s result', 'Other amount')}<div class="duo">${plan.map(pick)}</div></div>`;
  if (hit !== undefined && isOpen(a)) return h`${pay}<div class="pick">${head('Today’s result', 'Other amount')}<div class="duo">${plan.map(pick)}</div></div>`;
  return h`${pay}<div class="pick">${head(now === null ? 'Today’s result' : t.stop ? 'Next trading day, stop at' : 'Today is logged', now === null ? 'Log today' : 'Change today')}${t.stop ? h`<div class="duo">${tile(t.stop)}${tile(-t.lose)}</div>` : ''}</div>`;
}
function wins(a, plan) {
  if (a.phase !== 'funded' || ['spent', 'live'].includes(a.step.kind)) return '';
  const have = winsHave(a), left = a.win_days_needed - have, t = a.step, least = usd(plan.win_day_min);
  const says = t.kind === 'withdraw' ? `${a.win_days} collected, enough for this payout` : t.kind === 'wait' ? `${left} more of ${least} or more, then withdraw ${usd(t.amount)}` : `a day counts from ${least}`;
  return h`<div class="card" style="margin-top:16px"><div class="ends"><b>Winning days</b><b>${have} of ${a.win_days_needed}</b></div>${winBar(have, a.win_days_needed)}<small>${says}</small></div>`;
}
const fact = (name, value, small = '', q = '') => item({ name: q ? h`${name}${help(q)}` : name, value, small });
function facts(a, plan) {
  const l = a.limits, left = a.goal - a.balance, out = [];
  if (left > 0.5 && a.step.kind === 'trade') out.push(fact(a.phase === 'eval' ? 'To pass' : a.payouts_taken ? 'To next step' : 'To cash out', usd(left)));
  if (a.phase === 'eval' && !a.unvalued) out.push(fact('Pass chance', odds(a.p)));
  if (!a.unvalued) out.push(fact('Worth now', usd(a.ev), `${usd(a.ev_start)} at the start`, 'What this account should still pay you on average from here, after the split.'), fact('Payout chance', odds(a.chance), a.payouts_taken ? 'of one more payout' : `${odds(a.chance_start)} at the start`));
  if (a.phase === 'eval') out.push(fact('Best day', usd(a.best_day), `at most ${Math.round(plan.eval_consistency * 100)}% of the profit when you pass`));
  else {
    if (!['withdraw', 'wait'].includes(a.step.kind)) out.push(l.room === 0 ? fact('Can withdraw now', 'Unknown', 'at the live limit') : fact('Can withdraw now', usd(l.available), l.available ? `${usd(l.available * l.split)} for you` : l.amount ? `${usd(l.amount)} after ${pl(l.days_left, 'more winning day')}` : l.payouts_left ? 'not enough profit yet' : 'no payouts left'));
    out.push(fact('Payouts taken', `${a.payouts_taken} of ${a.max_payouts}`, a.received ? `${usd(a.received)} received` : ''));
    if (l.room !== null) out.push(fact('Room before live', usd(l.room), `${usd(l.made)} made in total`, 'The total profit at which the firm can move this account to live.'));
  }
  return h`<div style="height:4px"></div>${list(out)}`;
}

// ---------------------------------------------------------------- history
const KIND = { pnl: 'Result', payout: 'Payout', correction: 'Balance corrected', retire: 'Account closed' };
const ORDER = { correction: 0, payout: 1, pnl: 2, retire: 3 };
function history(L) {
  const after = new Map(L.states.map(s => [s.date, s.passed_on === s.date ? 'passed' : s.phase === 'busted' ? 'busted' : `balance ${usd(s.balance)}`])), seen = new Set();
  const l = [...L.events].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : ORDER[b.kind] - ORDER[a.kind] || b.id - a.id)).map(e => {
    const end = seen.has(e.date) || e.kind === 'retire' ? '' : after.get(e.date);
    if (e.kind !== 'retire') seen.add(e.date);
    const value = e.kind === 'pnl' ? h`<span class="${col(e.amount)}">${e.amount > 0 ? '+' : ''}${exact(e.amount)}</span>` : e.kind === 'payout' ? h`<span class="g">+${exact(L.payouts.find(p => p.id === e.id).net)}</span>` : '';
    const wrong = L.error?.event_id === e.id, small = [nice(e.date), e.kind === 'payout' ? `${exact(e.amount)} before the split` : '', end, e.note].filter(Boolean).join(', ');
    return item({ name: KIND[e.kind] || e.kind, small: wrong ? h`<span class="l">${small}, doesn’t fit</span>` : small, value, act: 'editEvent', arg: e.id });
  });
  return h`${title('History')}${list([...l, item({ name: L.entered ? 'First written down' : 'Bought', small: nice(L.bought_on), value: L.entered ? '' : exact(L.price), act: 'accountForm1', arg: 'purchase' })])}`;
}

const sideHead = (name, sub, right) => h`<header class="push">${iconButton('x', 'Close this account', 'closeSide')}<div><h2>${name}</h2><p>${sub}</p></div>${right}</header>`;
export function accountPage() {
  const a = row(), L = acc(), plan = L.plan, live = !a.error && isOpen(a), name = app.name(a.label);
  const state = a.error ? 'needs fixing' : live ? stage(a) : `${a.phase === 'busted' ? 'busted' : 'closed'} ${nice(a.date)}`;
  const head = (wide() ? sideHead : pushHead)(h`<i class="dot" style="background:var(--${a.firm})"></i>${name}`, `${planName(plan)}, ${state}`, iconButton('more', 'Correct balance, close or delete', 'accountMenu'));
  if (a.error) return h`${head}<div class="warnbox">${ic('warn', 22)}<div><p>This history doesn’t add up: ${reason({ ...L.error, bought_on: L.bought_on, event: L.events.find(e => e.id === L.error.event_id) })}. Edit or delete that entry below.</p></div></div>${history(L)}`;
  const top = h`${head}<div class="hero" style="padding-top:12px"><p class="lab">${live ? 'Balance' : 'Last balance'}${name !== a.label ? help(`Account ${a.label}`) : ''}</p><p class="big" id="abal"></p><p class="sub" id="amove"></p></div><div id="achart" style="margin-top:6px"></div>`;
  if (live) return h`${top}${todayPart(a, L)}${wins(a, plan)}${facts(a, plan)}${history(L)}`;
  return h`${top}<div style="height:4px"></div>${list([fact('Spent', exact(a.price)), fact('Paid out', h`<span class="${a.received ? 'g' : ''}">${usd(a.received)}</span>`), a.phase === 'busted' ? fact('EV lost', usd(a.ev_lost), 'its worth before the bust') : ''])}${history(L)}<div class="pad16"><button type="button" class="second" data-act="accountForm1" data-arg="correct">Correct and reopen</button></div>`;
}

// ---------------------------------------------------------------- the menu and the forms
function menu() {
  const a = row(), live = !a.error && isOpen(a), one = (icon, name, small, k, cls = 'strong') => item({ icon, name, small, act: 'accountForm1', arg: k, chevron: false, cls });
  open(app.name(a.label), h`<h2>${app.name(a.label)}</h2><p style="padding-bottom:12px">${planName(acc().plan)}</p>${list([a.error ? '' : one('pen', live ? 'Correct balance' : 'Correct and reopen', 'when the firm shows something else', 'correct'), live ? one('x', 'Close account', 'you stop with it, it hasn’t busted', 'close') : '', one('trash', 'Delete account', 'added by mistake', 'remove', 'del')])}`, 'sheet');
}
const REMOVE = { pnl: 'Delete result', payout: 'Delete payout', correction: 'Delete correction', retire: 'Reopen account' };
const dateField = (d, name = 'Date') => field('aDate', name, d, { type: 'date', max: today() });
const batch = p => (plansForSale().includes(p) ? planName(p) : `${planName(p)}, ${p.label.split('·').at(-1).trim()}`);
const stateOn = (a, date) => a.states[indexOn(a.states, date)] ?? a.opening;
const page = (name, save, body) => open(name, h`${formHead(name, app.name(acc().label))}<form data-submit="accountSave" data-on="accountInput" data-change="accountInput">${body}${event ? h`<div class="pad16"><button type="button" class="second ${event.kind === 'retire' ? '' : 'l'}" data-act="deleteEvent" data-arg="${event.id}">${event.kind === 'retire' ? '' : ic('trash', 20)}${REMOVE[event.kind]}</button></div>` : ''}${saveBar(save)}</form>`);
const ask = (name, text, body, save, danger, other) => open(name, h`<h2>${name}</h2><p style="padding-bottom:16px">${text}</p><form data-submit="accountSave" data-on="accountInput">${body}<div class="btns"><p class="err" id="problem" role="alert"></p><button class="main ${danger ? 'danger' : ''}">${save}</button>${other}</div></form>`, 'sheet');

const FORMS = {
  correct() {
    const date = event?.date ?? today(), a = acc(), s = stateOn(a, date);
    const phase = isOpen(s) ? s.phase : s.passed_on || s.payouts_taken || event?.data?.phase === 'funded' ? 'funded' : 'eval';
    page(event ? 'Edit correction' : isOpen(s) ? 'Correct balance' : 'Correct and reopen', 'Save balance', h`${list([field('aBalance', 'Balance', s.balance, { mode: 'decimal', hint: 'at the end of that day' }), dateField(date)])}${
      a.plan.kind === 'eval' ? h`<div class="sheet" style="padding-top:8px"><div class="set"><span>Stage</span>${seg([['eval', 'Eval'], ['funded', 'Funded']], phase, 'aPhase', 'Stage', 'aPhase')}</div></div>` : ''}${
      list([field('aFloor', 'Busts at', '', { mode: 'decimal', required: false, hint: 'leave empty to work it out', place: usd(s.floor) }), field('aWins', 'Winning days', '', { mode: 'numeric', required: false, hint: 'leave empty to keep', place: String(s.win_days) })])}<div id="preview" aria-live="polite"></div>`);
  },
  close() {
    const a = row();
    ask(`Close ${app.name(a.label)}?`, 'For an account you stop using that hasn’t busted. Its value leaves your expected profit as an adjustment, not as a trading loss.', list([item({ name: 'Leaves expected profit', value: a.unvalued ? '–' : usd(a.ev) }), dateField(today())]), 'Close account', false, h`<button type="button" class="second" data-act="closeDialog">Keep it</button>`);
  },
  remove() {
    const n = acc().events.length, live = !row().error && isOpen(row());
    ask(`Delete ${app.name(acc().label)}?`, h`This removes the purchase of ${exact(acc().price)}${n ? ` and ${n === 1 ? 'its 1 entry' : `all ${n} entries`}` : ''}, as if it never happened.${live ? ' If you only stopped using it, close it instead.' : ''}`, '', 'Delete account', true, live ? h`<button type="button" class="second" data-act="accountForm1" data-arg="close">Close it instead</button>` : h`<button type="button" class="second" data-act="closeDialog">Keep it</button>`);
  },
  purchase() {
    const a = acc();
    page('Edit purchase', 'Save purchase', list([field('aLabel', 'Name', a.label, { max: 80 }), select('aPlan', 'Plan', Object.values(app.T.plans).map(p => [p.id, batch(p)]), a.plan.id), field('aPrice', 'Price', a.price, { mode: 'decimal' }), dateField(a.bought_on, 'Bought on')]));
  },
  pnl: () => page('Edit result', 'Save result', list([signed('aAmount', 'P&L', event.amount), dateField(event.date)])),
  payout: () => page('Edit payout', 'Save payout', list([field('aAmount', 'Payout', event.amount, { mode: 'decimal', hint: `before the split, you keep ${Math.round(acc().plan.split * 100)}%` }), dateField(event.date)])),
  retire: () => page('Edit closing', 'Save date', list([dateField(event.date, 'Closed on')])),
};
function show(k) { kind = k; FORMS[k](); check(); }

// ---------------------------------------------------------------- a form into ops
const update = (table, i, r) => [{ op: 'update', table, id: i, row: r }];
const insert = r => [{ op: 'insert', table: 'events', row: { account_id: id(), ...r } }];
const phaseIn = () => $('#aPhase [aria-pressed=true]')?.dataset.arg ?? 'funded';
function correction(L) {
  const a = acc(L), date = read('aDate'), old = event && a.events.find(e => e.id === event.id);
  if (event && !old) throw new Stop('This entry was deleted on another screen.');
  const phase = phaseIn(), before = startOfDay(a, date) ?? a.opening;
  const data = correctionFor(a, date, { phase, balance: number('aBalance'), floor: read('aFloor') ? number('aFloor') : null, win_days: read('aWins') ? number('aWins') : null });
  if (stateOn(a, date).phase !== phase || before.phase !== phase || old?.data?.phase) data.phase = phase;
  const there = old ?? a.events.filter(e => e.kind === 'correction' && e.date === date).at(-1);
  return there ? update('events', there.id, { date, data: { ...there.data, ...data } }) : insert({ date, kind: 'correction', data });
}
const BUILD = {
  correct: correction,
  close: () => insert({ date: read('aDate'), kind: 'retire' }),
  remove: L => [...acc(L).events.map(e => ({ op: 'delete', table: 'events', id: e.id })), { op: 'delete', table: 'accounts', id: id() }],
  purchase(L) {
    const label = read('aLabel');
    if (L.accounts.some(a => a.id !== id() && a.label === label)) throw new Stop(`Another account is already called ${label}.`);
    return update('accounts', id(), { label, variant: read('aPlan'), price: number('aPrice'), bought_on: read('aDate') });
  },
  pnl(L) {
    if (acc(L).events.some(e => e.kind === 'pnl' && e.id !== event.id && e.date === read('aDate'))) throw new Stop(`There’s already a result on ${nice(read('aDate'))}. Edit that one instead.`);
    return update('events', event.id, { date: read('aDate'), amount: cents(signedNumber('aAmount')) });
  },
  payout(L) {
    const v = cents(number('aAmount')), same = v === event.amount;
    return update('events', event.id, { date: read('aDate'), ...(same ? {} : { amount: v, net: cents(v * acc(L).plan.split) }) });
  },
  retire: () => update('events', event.id, { date: read('aDate') }),
};
const DONE = { correct: 'Balance corrected.', close: '', remove: 'Account deleted.', purchase: 'Purchase updated.', pnl: 'Result updated.', payout: 'Payout updated.', retire: 'Closing date updated.' };
function check() {
  bad('aDate', read('aDate') && read('aDate') <= today(), 'Pick today or an earlier date');
  if (kind === 'pnl') bad('aAmount', Math.abs(number('aAmount')) < 10000, 'Enter the profit or loss of that day');
  if (kind === 'payout') bad('aAmount', number('aAmount') > 0, 'Enter an amount above 0');
  if (kind === 'purchase') bad('aPrice', number('aPrice') >= 0, 'Enter a price, or 0 for a free account');
  if (kind === 'correct') preview();
}
function preview() {
  const w = read('aWins') ? number('aWins') : 0, then = stateOn(acc(), read('aDate')), box = $('#preview');
  if (read('aDate') && read('aDate') <= today()) bad('aDate', then.passed_on !== then.date, 'It passed its eval that day. Edit that day’s result, or pick a later date');
  bad('aBalance', number('aBalance') > 0, 'Enter the balance on the firm’s dashboard');
  bad('aFloor', !read('aFloor') || number('aFloor') > 0, 'Enter an amount, or leave it empty');
  bad('aWins', Number.isInteger(w) && w >= 0, 'Enter a whole number, or leave it empty');
  if (!$('#dlg form').checkValidity()) return put(box, '');
  const rows = applyOps(app.rows, correction(app.L)), mine = { ...rows, accounts: rows.accounts.filter(a => a.id === id()), events: rows.events.filter(e => e.account_id === id()) };
  const a = createLedger(app.T, mine).accounts[0], s = a.states.at(-1);
  if (a.error) return put(box, '');
  const v = a.value(s);
  put(box, h`${title('After this')}${list([item({ name: 'Busts at', value: usd(s.floor) }), item({ name: 'Worth', value: s.phase === 'busted' ? 'Busted' : v.unvalued ? 'Not valued' : usd(v.ev) })])}`);
}

actions({
  accountMenu() { event = null; menu(); },
  accountForm1(k) { event = null; show(k); },
  editEvent(i) { event = acc().events.find(e => e.id === Number(i)); show(event.kind === 'correction' ? 'correct' : event.kind); },
  deleteEvent(i) { const e = acc().events.find(x => x.id === Number(i)); commit(() => [{ op: 'delete', table: 'events', id: e.id }], { problem, done: () => `${KIND[e.kind]} on ${nice(e.date)} deleted.` }); },
  accountInput() { problem(''); check(); },
  accountSave() { check(); const k = kind; commit(BUILD[k], { problem, done: () => DONE[k] }); },
  aPhase(_, el) { for (const b of el.parentElement.children) b.setAttribute('aria-pressed', b === el); check(); },
  // one tap logs today's planned amount; Undo is in the message
  logToday(x) { const v = Number(x), i = id(); commit(L => dayOps(L, [[i, v]], today()), { done: () => `${app.name(acc().label)}: ${sg(v)} logged for today.` }); },
});

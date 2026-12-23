// The Log: every account of the day in one list, a keypad for the one you fill in, and the forms for money in and out.

import { $, actions, dot, h, put } from './html.js';
import { addDays, exact, nice, num, pl, sg, usd } from './format.js';
import { app, firms, freshValue, latestPlan, planName, plansForSale, today } from './state.js';
import { startOfDay } from '../core/changes.js';
import { defaultPrice, targetOf } from '../core/ledger.js';
import { nextEvals, numbered } from '../core/numbering.js';
import { indexOn } from '../core/replay.js';
import { nextStep } from '../core/steps.js';
import { isOpen, payoutLimits } from '../core/value.js';
import { Stop, commit } from './commit.js';
import { bad, errorLine, field, formHead, number, open, problem, read, saveBar, select } from './dialog.js';
import { ic } from './icons.js';
import { iconButton, item, list, seg, title, wide } from './parts.js';

const cents = x => Math.round(x * 100) / 100;
const drafts = new Map();                  // date -> account id -> { s: 1 or -1, v: typed text, from }, kept until it is saved
let date = null, form = null, editing = null, cur = null, fresh = false;       // cur: the account being filled in; fresh: its first key replaces what is there
const draftsOn = d => { if (!drafts.has(d)) drafts.set(d, new Map()); return drafts.get(d); };

// ---------------------------------------------------------------- results
const resultsOn = (a, d) => a.events.filter(e => e.kind === 'pnl' && e.date === d);
const total = events => cents(events.reduce((t, e) => t + e.amount, 0));
const stateOn = (a, d) => a.states[indexOn(a.states, d)];
const loggable = (L, d) => L.accounts.filter(a => !a.error && a.bought_on <= d && (resultsOn(a, d).length || isOpen(stateOn(a, d))));
const typed = x => String(Math.abs(cents(x)));
const account = i => app.L.accounts.find(a => a.id === Number(i));
// How many accounts have their result on a day.
export const logged = d => { const l = loggable(app.L, d); return { of: l.length, done: l.filter(a => resultsOn(a, d).length).length }; };
// The two amounts planned for an account on a day, as it stood that morning, or null.
export function plannedOn(a, d) {
  const s = startOfDay(a, d);
  if (!s || !isOpen(s)) return null;
  const t = nextStep(a.plan, a.F, s, a.value(s), payoutLimits(a.plan, s));
  return t.stop > 0 && t.lose > 0 ? [cents(t.stop), -cents(t.lose)] : null;
}
export const resultOn = (a, d) => { const l = resultsOn(a, d); return l.length ? total(l) : null; };

const draftOf = a => {
  const t = resultOn(a, date);
  return draftsOn(date).get(a.id) ?? { s: t < 0 ? -1 : 1, v: t === null ? '' : typed(t) };
};
// By firm, evals first, as they stood at the start of the day.
function ordered() {
  const rows = loggable(app.L, date).map(a => ({ a, s: startOfDay(a, date) })), at = r => firms().indexOf(r.a.firm) * 2 + (r.s.phase === 'eval' ? 0 : 1);
  return rows.sort((x, y) => at(x) - at(y) || x.a.label.localeCompare(y.a.label)).map(r => r.a);
}
const BALANCE = 10000;       // no day's result is this big, so it must be the account's balance
// What was typed as the day's result: null when empty, NaN when it can't be read.
function amount(a, d) {
  if (!d.v.trim()) return null;
  const x = num(d.v);
  if (!(Math.abs(x) >= BALANCE)) return cents(d.s * Math.abs(x));
  const paid = a.events.filter(e => e.kind === 'payout' && e.date === date).reduce((t, e) => t + e.amount, 0);
  return cents(x - startOfDay(a, date).balance + paid);
}
// The accounts with something to save: a new amount, or a result taken away.
const changed = () => [...draftsOn(date)].filter(([i, d]) => { const a = account(i); return a && amount(a, d) !== resultOn(a, date); });

// ---------------------------------------------------------------- the list
const group = v => { const [a, b] = v.split('.'); return (Number(a || 0)).toLocaleString('en-US') + (b === undefined ? '' : '.' + b); };
function shows(a) {                      // [text, colour] on the right of a row
  const d = draftOf(a), on = cur === a.id;
  if (!d.v) return on ? [d.s < 0 ? '−$' : '$', 'mut'] : ['Add', 'none'];
  const n = Math.abs(num(d.v));
  if (on) return n >= BALANCE ? ['$' + group(d.v), ''] : [(d.s < 0 ? '−$' : '+$') + group(d.v), d.s < 0 ? 'l' : 'g'];
  const x = amount(a, d);
  return Number.isNaN(x) ? ['Check', 'l'] : [(x > 0 ? '+' : '') + exact(x), x < 0 ? 'l' : x > 0 ? 'g' : ''];
}
function rowIn(a) {
  const d = draftOf(a), end = stateOn(a, date), s = startOfDay(a, date), [text, c] = shows(a);
  const set = a.events.filter(e => e.kind === 'correction' && 'balance' in (e.data || {}) && e.date > date).map(e => e.date).sort().at(-1);
  const over = resultsOn(a, date).length && end.phase !== s.phase ? { funded: h`<span class="g">Passed, now funded</span>`, busted: h`<span class="l">Busted</span>`, retired: 'Closed' }[end.phase] : '';
  const note = set ? `Balance set by hand on ${nice(set)}, so this won’t change it` : d.from ? `Worked out from ${d.from}` : Math.abs(num(d.v)) >= BALANCE ? 'Read as the balance' : over || `${s.phase === 'eval' ? 'eval' : 'funded'}, ${usd(end.balance)}`;
  return h`<span class="a"><b>${dot(a.firm)}${app.name(a.label)}</b><small>${note}</small></span><span class="x ${c}">${text}</span>`;
}
// On a PC every row has its planned amounts and a field to type in.
const typedNow = a => { const d = draftOf(a); return d.v ? (d.s < 0 ? '−' : '+') + d.v : ''; };
const toneOf = a => { const d = draftOf(a); return d.v && Math.abs(num(d.v)) < BALANCE ? (d.s < 0 ? 'l' : 'g') : ''; };
function rowWide(a) {
  const p = plannedOn(a, date), d = draftOf(a);
  return h`<div class="lw" id="i${a.id}">${rowIn(a)}${(p ?? [null, null]).map(x => (x === null ? h`<span></span>` : h`<button type="button" class="plan ${x < 0 ? 'l' : 'g'}" data-act="fill" data-arg="${a.id}:${x}" aria-pressed="${!!d.v && Math.abs(d.s * num(d.v) - x) < 0.01}">${sg(x)}</button>`))}<input class="${toneOf(a)}" aria-label="P&L of ${app.name(a.label)}" inputmode="decimal" autocomplete="off" placeholder="P&L" value="${typedNow(a)}" data-on="typeRow" data-change="leaveRow" data-arg="${a.id}"></div>`;
}
function groups() {
  const all = ordered();
  return firms().filter(f => all.some(a => a.firm === f)).map(f => {
    const l = all.filter(a => a.firm === f);
    return h`<div class="group"><b>${f}</b><span>${l.filter(a => draftOf(a).v).length} of ${l.length} filled in</span></div><div class="lst">${l.map(a => (wide() ? rowWide(a) : h`<button type="button" class="lr" id="i${a.id}" data-act="openRow" data-arg="${a.id}" aria-expanded="${cur === a.id}">${rowIn(a)}</button>`))}</div>`;
  });
}
function footOut() {
  if (!$('#logsave')) return;
  const n = changed().length, all = ordered(), t = all.reduce((s, a) => s + (amount(a, draftOf(a)) || 0), 0), b = $('#logsave'), empty = all.some(a => !draftOf(a).v);
  $('#logtotal').textContent = sg(t);
  $('#logtotal').className = Math.round(t) > 0 ? 'g' : Math.round(t) < 0 ? 'l' : 'mut';
  b.textContent = n ? `Save ${pl(n, 'result')}` : empty ? 'Log next' : 'All logged';
  b.disabled = !n && !empty;
}
function padOut() {
  const a = cur && account(cur), p = a && plannedOn(a, date);
  $('#dlg').classList.toggle('typing', !!a);
  if (!a) return;
  $('#padfor').textContent = p ? `Planned for ${app.name(a.label)}` : `${app.name(a.label)} has no planned amounts`;
  put($('#padplan'), p ? p.map(x => h`<button type="button" class="${x < 0 ? 'l' : 'g'}" data-act="planned" data-arg="${x}">${sg(x)}</button>`) : '');
}
function paint() { put($('#loglist'), groups()); padOut(); footOut(); }
function paintRow() { put($('#i' + cur), rowIn(account(cur))); problem(''); footOut(); }

// a typed balance turns into the day's result as soon as the account is left
function settle() {
  const a = cur && account(cur), d = a && draftsOn(date).get(cur);
  if (!d) return;
  const x = amount(a, d);
  if (Math.abs(num(d.v)) >= BALANCE && Math.abs(x) < BALANCE) draftsOn(date).set(cur, { s: x < 0 ? -1 : 1, v: typed(x), from: exact(num(d.v)) });
}
function openRow(i) {
  settle();
  if (wide()) { cur = null; if (i) { const el = $(`#i${i} input`); el.focus(); el.select(); } return; }
  cur = i; fresh = true;
  problem(''); paint();
  if (!i) return;
  const box = $('#loglist'), r = $('#i' + i).getBoundingClientRect(), b = box.getBoundingClientRect();
  if (r.top < b.top + 40 || r.bottom > b.bottom - 60) box.scrollBy({ top: r.top - b.top - Math.min(120, b.height / 3) });
}
function nextWide(after = null) {        // the next empty field, from the one just left
  const ids = ordered().map(a => a.id), k = ids.indexOf(after), to = [...ids.slice(k + 1), ...ids.slice(0, k + 1)].find(i => !draftOf(account(i)).v);
  if (to) openRow(to); else $('#logsave').focus();
}
function next() {                         // the next account without an amount, round to the top; none left: the keypad goes away
  if (wide()) return nextWide();
  settle();
  const ids = ordered().map(a => a.id), k = ids.indexOf(cur), order = [...ids.slice(k + 1), ...ids.slice(0, k + 1)];
  openRow(order.find(i => i !== cur && !draftOf(account(i)).v) ?? null);
}
const setDraft = d => { draftsOn(date).set(cur, d); fresh = false; paintRow(); };
function key(k) {
  if (!cur) return;
  const d = draftOf(account(cur));
  if (k === 'back') return setDraft({ s: d.s, v: fresh ? '' : d.v.slice(0, -1) });
  if (k === 'sign') { const keep = fresh; setDraft({ s: -d.s, v: d.v }); fresh = keep && !!d.v; return; }
  const was = fresh ? '' : d.v;
  if (k === '.' && was.includes('.')) return;
  if (/\.\d\d$/.test(was) || (k === '00' && !was) || was.replace('.', '').length + k.length > 8) return;
  setDraft({ s: fresh && d.v && !draftsOn(date).has(cur) ? 1 : d.s, v: (was === '0' && k !== '.' ? '' : was) + k });
}

// What was typed, as [account id, amount or null for emptied], or null when something can't be read.
function readDay() {
  settle();
  const out = [];
  for (const [i, d] of changed()) {
    const x = amount(account(i), d), wrong = x === null ? '' : Number.isNaN(x) ? 'isn’t a number yet' : Math.abs(x) >= BALANCE ? 'is too far from its last balance' : '';
    if (wrong) { openRow(i); problem(`${app.name(account(i).label)} ${wrong}. Check the amount.`); return null; }
    out.push([i, x]);
  }
  return out;
}
const removeAll = events => events.map(e => ({ op: 'delete', table: 'events', id: e.id }));
export function dayOps(L, rows, d) {
  return rows.flatMap(([i, x]) => {
    const a = L.accounts.find(y => y.id === i);
    if (!a) throw new Stop('One of these accounts was deleted on another screen. Close this and look again.');
    const old = resultsOn(a, d);
    if (x === null) return removeAll(old);
    if (!old.length) return [{ op: 'insert', table: 'events', row: { account_id: i, date: d, kind: 'pnl', amount: cents(x) } }];
    return total(old) === cents(x) ? [] : [{ op: 'update', table: 'events', id: old[0].id, row: { amount: cents(x) } }, ...removeAll(old.slice(1))];
  });
}

const dayName = d => (d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : new Date(d + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long' }));
const KEYS = [...'123'].concat('back', ...'456', 'sign', ...'789', 'next', '.', '0', '00');
const FACE = { back: [ic('back', 26), 'k', 'Delete'], sign: ['+/−', 'k pm', 'Switch plus and minus'], next: ['Next', 'k nx', 'Next account'] };
const tabs = on => (wide() ? h`<div class="logtabs">${seg([['results', 'Results'], ['purchase', 'Purchase'], ['payout', 'Payout'], ['expense', 'Expense']], on, 'logTab', 'What to add')}</div>` : '');
function openLog(d, i = null) {
  date = d || today(); form = null; editing = null; cur = null;
  const any = loggable(app.L, date).length;
  open('Log results', h`<div class="logtop">${iconButton('x', 'Close', 'closeDialog', '', 'fill')}<label class="datepick">Log results<small>${dayName(date)}, ${nice(date)}${ic('down', 14, { w: 2 })}</small><input type="date" max="${today()}" value="${date}" aria-label="Date" data-change="logDate"></label>${wide() ? h`<span class="round"></span>` : iconButton('more', 'Add a purchase, payout or expense', 'logMenu', '', 'fill')}</div>
  ${tabs('results')}<div class="loglist" id="loglist">${any ? '' : h`<p class="empty">You had no open accounts on ${nice(date)}.</p>`}</div>
  <div class="pad"><div class="padhead"><span id="padfor"></span><button type="button" class="lnk" data-act="hidePad">Show full list${ic('down', 16, { w: 2 })}</button></div><div class="duo" id="padplan"></div><div class="keys">${KEYS.map(k => { const [face, cls, say] = FACE[k] ?? [k, '', k]; return h`<button type="button" class="${cls}" aria-label="${say}" data-act="key" data-arg="${k}">${face}</button>`; })}</div></div>
  <div class="logfade" aria-hidden="true"></div>${any ? h`<div class="logfoot">${errorLine}<div class="logbar glass"><span><small>Day total</small><b id="logtotal"></b></span><button type="button" class="main" id="logsave" data-act="saveDay"></button></div></div>` : ''}`, 'log');
  if (any) { paint(); if (i) openRow(Number(i)); }
}
// a keyboard works too: digits, minus, Backspace, Enter for the next account
addEventListener('keydown', e => {
  if (!$('#dlg').open || !$('#dlg').classList.contains('log')) return;
  if (e.key === 'Enter' && e.target.matches?.('.lw input')) { e.preventDefault(); const i = Number(e.target.dataset.arg); e.target.blur(); return nextWide(i); }
  if (e.key === 'Escape' && cur) { e.preventDefault(); return openRow(null); }
  if (!cur || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = /^\d$/.test(e.key) ? e.key : { '.': '.', ',': '.', Backspace: 'back', '-': 'sign', '+': 'sign' }[e.key];
  if (e.key === 'Enter') { if (e.target.closest?.('.logfoot,.logtop,.padhead,.duo')) return; e.preventDefault(); return next(); }
  if (k) { e.preventDefault(); key(k); }
});
$('#dlg').addEventListener('cancel', e => { if ($('#dlg').classList.contains('log') && cur) e.preventDefault(); });

// ---------------------------------------------------------------- purchase, payout, expense
const names = () => read('fNames').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
const paidOut = () => app.L.accounts.filter(a => !a.error && a.bought_on <= date && stateOn(a, date).phase === 'funded');
const dateRow = () => field('fDate', 'Date', date, { type: 'date', max: today() });
const result = (name, v, cls = '', small = '') => h`<div class="hero" style="padding-bottom:20px"><p class="lab">${name}</p><p class="big ${cls}">${v}</p><p class="sub">${small || ' '}</p></div>`;
const facts = rows => list(rows.map(([name, v, cls = '']) => item({ name, value: h`<span class="${cls}">${v}</span>` })));

const FORMS = {
  purchase: {
    title: 'Add purchase', noun: 'purchase', sub: 'one account or a pack', icon: 'bag',
    body() {
      const p = latestPlan();
      return h`<div id="fTop"></div>${list([select('fPlan', 'Plan', plansForSale().map(q => [q.id, planName(q)]), p.id), h`<div class="it fld"><label class="a" for="fN"><span class="n">How many</span></label><input id="fN" inputmode="numeric" autocomplete="off" value="1" required style="width:56px"><span class="stepper"><button type="button" aria-label="One less" data-act="fewer" data-arg="-1">${ic('minus', 18, { w: 2.2 })}</button><button type="button" aria-label="One more" data-act="fewer" data-arg="1">${ic('plus', 18, { w: 2.2 })}</button></span></div>`, field('fPrice', 'Price each', defaultPrice(app.L, p.id).toFixed(2), { mode: 'decimal', hint: 'for a pack, the average' }), dateRow()])}${list([field('fNames', 'Names', '', { hint: '', place: 'optional', required: false })])}<div id="fOut"></div>`;
    },
    check() {
      const n = number('fN'), price = number('fPrice'), id = read('fPlan'), F = targetOf(app.T, app.L.settings, id), l = names();
      const a = bad('fN', Number.isInteger(n) && n > 0 && n <= 50, 'Enter a whole number from 1 to 50'), b = bad('fPrice', price >= 0, 'Enter a price');
      bad('fNames', !l.length || l.length === n, `Enter ${n} names with a comma between them, or leave this empty`);
      const auto = a && numbered(app.T.plan(id)) ? nextEvals(app.L, n) : [];
      $('[for=fNames] small').textContent = auto.length ? `else ${auto[0]}${n > 1 ? ` to ${auto.at(-1)}` : ''}` : 'you can add them later';
      const cost = n * price, back = n * freshValue(id, F), ok = a && b;
      put($('#fTop'), result('You pay', ok ? exact(cents(cost)) : '–', '', ok ? `for ${pl(n, 'account')}` : ''));
      put($('#fOut'), h`${title('On average', h`<span>cashing out at ${usd(F)} profit</span>`)}${facts([['Comes back', ok ? usd(back) : '–'], ['Expected gain', ok ? sg(back - cost) : '–', !ok ? '' : back >= cost ? 'g' : 'l']])}`);
    },
    ops(L) {
      const plan = app.T.plan(read('fPlan')), l = names(), taken = new Set(L.accounts.map(a => a.label)), twice = l.find((x, i) => taken.has(x) || l.indexOf(x) !== i);
      if (twice) throw new Stop(`There’s already an account called ${twice}.`);
      const n = number('fN'), given = l.length ? l : numbered(plan) ? nextEvals(L, n) : [];
      let k = L.accounts.reduce((m, a) => Math.max(m, a.id), 0);
      const auto = () => { let s; do s = `${plan.firm} #${++k}`; while (taken.has(s)); return s; };
      return Array.from({ length: n }, (_, i) => ({ op: 'insert', table: 'accounts', row: { label: given[i] ?? auto(), variant: plan.id, bought_on: date, price: cents(number('fPrice')) } }));
    },
    done: () => `Added ${pl(number('fN'), `${app.T.plan(read('fPlan')).firm} account`)}.`,
  },
  payout: {
    title: 'Add payout', noun: 'payout', sub: 'money the firm paid you', icon: 'payouts',
    body(o) {
      const l = paidOut();
      if (!l.length) return h`<p class="empty">You had no funded accounts on ${nice(date)}.</p>${list([dateRow()])}`;
      const a = l.find(x => x.id === o.id) ?? l.find(x => payoutLimits(x.plan, stateOn(x, date)).available) ?? l[0], can = payoutLimits(a.plan, stateOn(a, date)).available;
      return h`<div id="fTop"></div>${list([select('fAcc', 'Account', l.map(x => [x.id, `${x.firm} ${app.name(x.label)}`]), a.id), field('fAmt', 'Payout', can || '', { mode: 'decimal', hint: 'before the split', place: '0' }), dateRow()])}<div id="fOut"></div>`;
    },
    check() {
      if (!$('#fAcc')) return;
      const a = paidOut().find(x => x.id === Number(read('fAcc')));
      if (!a) return;
      const v = number('fAmt'), l = payoutLimits(a.plan, stateOn(a, date)), keep = Math.round(l.split * 100), again = a.payouts.find(p => p.date === date), warn = [];
      bad('fAmt', v > 0, 'Enter an amount above 0');
      if (!l.payouts_left) warn.push(`This account has had the ${a.plan.max_payouts} payouts.`);
      if (l.days_left) warn.push(`It still needs ${pl(l.days_left, 'more winning day')}.`);
      if (v > 0 && v < l.min) warn.push(`The minimum is ${usd(l.min)}.`);
      if (v > l.cap) warn.push(`The cap for this payout is ${usd(l.cap)}.`);
      else if (v > l.amount && v >= l.min && l.payouts_left) warn.push(l.room === 0 ? `Its total profit is past the ${usd(a.plan.max_profit)} live limit.` : !l.amount ? 'Its profit is too low for a payout.' : `Its balance allows ${exact(l.amount)} at most${a.plan.kind === 'instant' ? `, since ${usd(a.plan.keep)} must stay in` : ', half of its profit'}.`);
      if (again) warn.push(`There’s already a payout of ${exact(again.amount)} on ${nice(date)}.`);
      put($('#fTop'), result('You keep', v > 0 ? exact(cents(v * l.split)) : '–', warn.length || !(v > 0) ? '' : 'g', v > 0 ? `the firm takes ${exact(cents(v * (1 - l.split)))}, ${100 - keep}%` : `${keep}% of the payout`));
      put($('#fOut'), h`${facts([['Allowed now', exact(l.available), l.available ? '' : 'l']])}${warn.length ? h`<div class="warnbox" role="status">${ic('warn', 22)}<div>${warn.map(w => h`<p>${w}</p>`)}</div></div>` : h`<p class="note">The firm pays ${usd(l.min)} to ${usd(l.cap)} for this payout.</p>`}`);
      $('.savebar .main').textContent = warn.length ? 'Save anyway' : 'Save payout';
    },
    ops(L) {
      const a = L.accounts.find(x => x.id === Number(read('fAcc'))), v = cents(number('fAmt'));
      if (!a) throw new Stop('This account was deleted on another screen.');
      return [{ op: 'insert', table: 'events', row: { account_id: a.id, date, kind: 'payout', amount: v, net: cents(v * a.plan.split) } }];
    },
    done: () => `Payout of ${exact(number('fAmt'))} saved.`,
  },
  expense: {
    title: 'Add expense', noun: 'expense', sub: 'software, data, anything else', icon: 'card',
    body() {
      const e = editing, past = [...app.L.expenses].sort((a, b) => (a.date < b.date ? 1 : -1)), known = [...new Set(past.map(x => x.type))];
      const l = past.map(x => item({ name: x.type, small: `${nice(x.date)}, ${x.firm}`, value: exact(x.amount), act: 'editExpense', arg: x.id }));
      return h`${list([field('fAmt', 'Amount', e ? e.amount : '', { mode: 'decimal', place: '0' }), field('fNote', 'What for', e ? e.type : '', { max: 60, list: 'known', place: 'data feed' }), dateRow()])}<datalist id="known">${known.map(t => h`<option value="${t}"></option>`)}</datalist><div class="sheet" style="padding-top:8px"><div class="set"><span>Belongs to</span>${seg(['Tools', ...firms()].map(f => [f, f]), e?.firm ?? 'Tools', 'expenseFor', 'Belongs to', 'fFirm')}</div></div>${
        e ? h`<div class="pad16"><button type="button" class="second l" data-act="deleteExpense" data-arg="${e.id}">${ic('trash', 20)}Delete expense</button></div>` : past.length ? h`${title('Past expenses', h`<b style="font-size:17px">${usd(past.reduce((s, x) => s + x.amount, 0))}</b>`)}${list([...l.slice(0, 3), l.length > 3 ? h`<button type="button" class="all" data-act="allExpenses">Show all ${l.length}</button>` : ''], 'fPast')}` : ''}`;
    },
    check() { bad('fAmt', number('fAmt') > 0, 'Enter an amount above 0'); bad('fNote', read('fNote'), 'Say what it was for'); },
    ops() {
      const row = { date, amount: cents(number('fAmt')), data: { firm: $('#fFirm [aria-pressed=true]').dataset.arg, type: read('fNote') } };
      return [editing ? { op: 'update', table: 'events', id: editing.id, row } : { op: 'insert', table: 'events', row: { ...row, kind: 'expense', note: read('fNote') } }];
    },
    done: () => 'Expense saved.',
  },
};
function openForm(k, o = {}) {
  form = k; editing = o.editing ?? null; date = editing?.date ?? o.date ?? today();
  const f = FORMS[k], name = editing ? `Edit ${f.noun}` : f.title, none = k === 'payout' && !paidOut().length;
  open(name, h`${formHead(name)}${editing ? '' : tabs(k)}<form data-submit="saveForm" data-on="formInput" data-change="formInput">${f.body(o)}${none ? '' : saveBar(`Save ${f.noun}`)}</form>`);
  f.check();
}

actions({
  log(d) { if (app.L) openLog(d); },
  logFor(i) { openLog(null, i); },
  payoutFor(i) { openForm('payout', { id: Number(i) }); },
  logDate(_, el) { if (el.value && el.value <= today()) openLog(el.value); else el.value = date; },
  logMenu() {
    settle();
    open('Add', h`<h2>Add</h2>${list([item({ icon: 'plus', name: 'Results', small: 'for all open accounts', act: 'log', arg: date, chevron: false, cls: 'strong' }), ...Object.entries(FORMS).map(([k, f]) => item({ icon: f.icon, name: f.title.slice(4).replace(/^./, c => c.toUpperCase()), small: f.sub, act: 'form', arg: k, chevron: false, cls: 'strong' }))])}`, 'sheet');
  },
  form(k) { openForm(k); },
  openRow(i) { i = Number(i); openRow(cur === i ? null : i); },
  logTab(k) { if (k === 'results') openLog(date); else openForm(k, { date }); },
  fill(arg) {
    const [i, x] = arg.split(':').map(Number), a = account(i);
    draftsOn(date).set(i, { s: x < 0 ? -1 : 1, v: typed(x) });
    put($('#i' + i), ''); $('#i' + i).outerHTML = String(rowWide(a)); problem(''); footOut();
    nextWide(i);
  },
  typeRow(i, el) {
    draftsOn(date).set(Number(i), { s: /^\s*[-−–]/.test(el.value) ? -1 : 1, v: el.value.replace(/^[\s+\-−–]+/, '').trim() });
    el.className = toneOf(account(i)); problem(''); footOut();
  },
  leaveRow(i) { cur = Number(i); settle(); cur = null; const a = account(i); setTimeout(() => { const el = $('#i' + i); if (el && !el.contains(document.activeElement)) el.outerHTML = String(rowWide(a)); footOut(); }); },
  hidePad() { openRow(null); },
  key(k) { if (k === 'next') next(); else key(k); },
  planned(x) { setDraft({ s: Number(x) < 0 ? -1 : 1, v: typed(Number(x)) }); next(); },
  async saveDay() {
    if (!changed().length) return next();
    const rows = readDay(), d = date;
    if (rows?.length && await commit(L => dayOps(L, rows, d), { problem, done: () => `Saved ${pl(rows.length, 'result')} for ${d === today() ? 'today' : nice(d)}.` })) { drafts.delete(d); cur = null; }
  },
  fewer(k) { $('#fN').value = Math.max(1, Math.min(50, (number('fN') || 1) + Number(k))); FORMS.purchase.check(); },
  expenseFor(f, el) { for (const b of el.parentElement.children) b.setAttribute('aria-pressed', b === el); },
  allExpenses() { const past = [...app.L.expenses].sort((a, b) => (a.date < b.date ? 1 : -1)); put($('#fPast'), past.map(x => item({ name: x.type, small: `${nice(x.date)}, ${x.firm}`, value: exact(x.amount), act: 'editExpense', arg: x.id }))); },
  formInput(_, el, e) {
    if (e.target.id === 'fDate') {
      if (!e.target.value || e.target.value > today()) return void bad('fDate', false, 'Pick today or an earlier date');
      bad('fDate', true); date = e.target.value;
      if (form === 'payout' && e.type === 'change') return openForm('payout', { id: Number(read('fAcc')), date });
    }
    if (e.target.id === 'fPlan' && e.type === 'change') $('#fPrice').value = defaultPrice(app.L, e.target.value).toFixed(2);
    if (e.target.id === 'fAcc' && e.type === 'change') { const a = account(e.target.value); $('#fAmt').value = payoutLimits(a.plan, stateOn(a, date)).available || ''; }
    problem(''); FORMS[form].check();
  },
  saveForm() { const f = FORMS[form], message = f.done(); f.check(); commit(f.ops, { problem, done: () => message }); },
  editExpense(i) { openForm('expense', { editing: app.L.expenses.find(e => e.id === Number(i)) }); },
  deleteExpense(i) { commit(() => [{ op: 'delete', table: 'events', id: Number(i) }], { problem, done: () => 'Expense deleted.' }); },
});

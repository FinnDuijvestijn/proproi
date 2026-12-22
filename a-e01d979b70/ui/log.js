// The Log drawer: results per account, purchases, payouts and expenses, for today or an earlier date.

import { $, actions, dot, fact, h, put } from './html.js';
import { addDays, exact, nice, num, pl, sg, usd } from './format.js';
import { app, firms, freshValue, latestPlan, planName, plansForSale, today } from './state.js';
import { startOfDay } from '../core/changes.js';
import { defaultPrice, targetOf } from '../core/ledger.js';
import { nextEvals, numbered } from '../core/numbering.js';
import { indexOn } from '../core/replay.js';
import { nextStep } from '../core/steps.js';
import { isOpen, payoutLimits } from '../core/value.js';
import { phone } from './charts.js';
import { Stop, commit } from './commit.js';
import { bad, errorLine, field, number, open, problem, read, select, showSign, signSwitch, splitSign } from './dialog.js';

const cents = x => Math.round(x * 100) / 100;
const drafts = new Map();                  // date -> account id -> { s: 1 or -1, v: typed text, from }, kept until it is saved
let date = null, form = null, editing = null;
const draftsOn = d => { if (!drafts.has(d)) drafts.set(d, new Map()); return drafts.get(d); };

// ---------------------------------------------------------------- results
const resultsOn = (a, d) => a.events.filter(e => e.kind === 'pnl' && e.date === d);
const total = events => cents(events.reduce((t, e) => t + e.amount, 0));
const stateOn = (a, d) => a.states[indexOn(a.states, d)];
const loggable = (L, d) => L.accounts.filter(a => !a.error && a.bought_on <= d && (resultsOn(a, d).length || isOpen(stateOn(a, d))));
const typed = x => String(Math.abs(cents(x)));
const account = i => app.L.accounts.find(a => a.id === Number(i));
const draftOf = a => {
  const old = resultsOn(a, date), t = total(old);
  return draftsOn(date).get(a.id) ?? { s: t < 0 ? -1 : 1, v: old.length ? typed(t) : '' };
};

// By firm, evals first, as they stood at the start of the day.
function ordered(list) {
  const rows = list.map(a => ({ a, s: startOfDay(a, date) })), at = r => firms().indexOf(r.a.firm) * 2 + (r.s.phase === 'eval' ? 0 : 1);
  return rows.sort((x, y) => at(x) - at(y) || x.a.label.localeCompare(y.a.label));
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

function resultRow({ a, s }) {
  const d = draftOf(a), name = app.name(a.label), end = stateOn(a, date), v = a.value(s), step = nextStep(a.plan, a.F, s, v, payoutLimits(a.plan, s));
  const set = a.events.filter(e => e.kind === 'correction' && 'balance' in (e.data || {}) && e.date > date).map(e => e.date).sort().at(-1);
  const moved = resultsOn(a, date).length && end.phase !== s.phase ? { funded: 'Passed, now funded', busted: 'Busted', retired: 'Closed' }[end.phase] : '';
  const note = set ? `Balance set by hand on ${nice(set)}, so this won’t change it` : d.from ? `Worked out from ${d.from}` : moved;
  // Tab goes from amount to amount, so the sign and planned buttons are skipped
  const chip = x => h`<button type="button" tabindex="-1" class="add ${x < 0 ? 'l' : 'g'}" data-act="planned" data-arg="${a.id}:${cents(x)}">${sg(x)}</button>`;
  return h`<div class="logitem" id="i${a.id}"><div class="logrow"><label for="r${a.id}">${dot(a.firm)}${name}<small>${note}</small></label>${signSwitch(d.s, 'sign', a.id, name)}<input id="r${a.id}" autocomplete="off" inputmode="decimal" placeholder="0" value="${d.v}" data-on="draft" data-change="draftDone" data-arg="${a.id}" aria-label="${name} result"></div>${
    step.stop > 0 && step.lose > 0 ? h`<div class="planned"><span class="mut">Planned</span>${chip(step.stop)}${chip(-step.lose)}</div>` : ''}</div>`;
}

function results() {
  const list = loggable(app.L, date);
  const more = h`<details class="other" ${list.length ? '' : h`open`}><summary>Purchase, payout or expense</summary><div class="adds">${Object.entries(FORMS).map(([k, f]) => h`<button type="button" class="add" data-act="form" data-arg="${k}">${f.title}</button>`)}</div></details>`;
  return h`${list.length ? h`<form data-submit="saveDay" novalidate>${ordered(list).map(resultRow)}<div class="saveday">${errorLine}<button class="log wide" id="saveday"></button></div></form>` : h`<p class="mut">You had no open accounts on ${nice(date)}.</p>`}${more}`;
}

// Puts a draft back on screen without redrawing the list, so typing and focus stay put.
function showDraft(i) {
  const a = account(i), d = draftOf(a), el = $('#r' + i);
  if (el.value !== d.v) el.value = d.v;
  el.setCustomValidity('');
  showSign($('#i' + i), d.s);
  const note = $(`#i${i} small`);
  if (d.from) note.textContent = `Worked out from ${d.from}`;
  else if (note.textContent.startsWith('Worked out')) note.textContent = '';
  problem(''); countLabel();
}
const setDraft = (i, d) => { draftsOn(date).set(Number(i), d); showDraft(i); };
// drafts that would change something: an amount, or an emptied result
const filled = () => [...draftsOn(date)].filter(([i, d]) => account(i) && (d.v.trim() || resultsOn(account(i), date).length));
function countLabel() {
  const n = filled().length;
  if ($('#saveday')) $('#saveday').textContent = n ? `Save ${pl(n, 'result')}` : 'Save results';
}

// What was typed, as [account id, amount or null for emptied], or null when something can't be read.
function readDay() {
  const out = [];
  for (const [i, d] of filled()) {
    const x = amount(account(i), d), el = $('#r' + i);
    const wrong = x === null ? '' : Number.isNaN(x) ? 'Enter a number, like 250' : Math.abs(x) >= BALANCE ? 'That’s too far from the last balance. Check the number' : '';
    el?.setCustomValidity(wrong);
    if (wrong) { el?.reportValidity(); return null; }
    out.push([i, x]);
  }
  if (!out.length) { problem('Enter an amount for at least one account.'); return null; }
  return out;
}

const removeAll = events => events.map(e => ({ op: 'delete', table: 'events', id: e.id }));
function dayOps(L, rows, d) {
  return rows.flatMap(([i, x]) => {
    const a = L.accounts.find(y => y.id === i);
    if (!a) throw new Stop('One of these accounts was deleted on another screen. Close this panel and look again.');
    const old = resultsOn(a, d);
    if (x === null) return removeAll(old);
    if (!old.length) return [{ op: 'insert', table: 'events', row: { account_id: i, date: d, kind: 'pnl', amount: cents(x) } }];
    return total(old) === cents(x) ? [] : [{ op: 'update', table: 'events', id: old[0].id, row: { amount: cents(x) } }, ...removeAll(old.slice(1))];
  });
}

// ---------------------------------------------------------------- purchase, payout, expense
const names = () => read('fNames').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
const paidOut = () => app.L.accounts.filter(a => !a.error && a.bought_on <= date && stateOn(a, date).phase === 'funded');

const FORMS = {
  purchase: {
    title: 'Add purchase', noun: 'purchase',
    body() {
      const p = latestPlan();
      return h`${select('fPlan', 'Plan', plansForSale().map(q => [q.id, planName(q)]), p.id)}<div class="pair">${field('fN', 'Accounts', '1', { mode: 'numeric' })}${field('fPrice', 'Price each, $', defaultPrice(app.L, p.id).toFixed(2), { mode: 'decimal', hint: 'For a pack, the average' })}</div><label class="field" for="fNames">Account numbers, if you have them<textarea id="fNames" rows="2"></textarea><small id="fNamesHint"></small></label>`;
    },
    check() {
      const n = number('fN'), price = number('fPrice'), id = read('fPlan'), F = targetOf(app.T, app.L.settings, id), l = names();
      const a = bad('fN', Number.isInteger(n) && n > 0 && n <= 50, 'Enter a whole number from 1 to 50'), b = bad('fPrice', price >= 0, 'Enter a price');
      bad('fNames', !l.length || l.length === n, `Enter ${n} account numbers, or leave this empty`);
      const auto = a && numbered(app.T.plan(id)) ? nextEvals(app.L, n) : [];
      $('#fNamesHint').textContent = auto.length ? `One per line, or leave empty for ${auto[0]}${n > 1 ? ` to ${auto.at(-1)}` : ''}` : 'One per line. You can add them later.';
      const cost = n * price, back = n * freshValue(id, F), show = (x, f = usd) => (a && b ? f(x) : '–');
      return { facts: [['Cost', show(cost, exact)], ['Expected back', show(back)], ['Expected net', show(back - cost, sg), back >= cost ? 'g' : 'l']], note: `Average result, cashing out at ${usd(F)} profit.` };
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
    title: 'Add payout', noun: 'payout',
    body() {
      const l = paidOut();
      if (!l.length) return h`<p class="mut">You had no funded accounts on ${nice(date)}.</p>`;
      const first = l.find(a => payoutLimits(a.plan, stateOn(a, date)).available) ?? l[0];
      return h`${select('fAcc', 'Account', l.map(a => [a.id, `${a.firm} ${app.name(a.label)}`]), first.id)}${field('fAmt', 'Payout before the split, $', '', { mode: 'decimal' })}`;
    },
    check() {
      const a = paidOut().find(x => x.id === Number(read('fAcc'))), v = number('fAmt'), l = payoutLimits(a.plan, stateOn(a, date)), keep = Math.round(l.split * 100);
      bad('fAmt', v > 0, 'Enter an amount above 0');
      const again = a.payouts.find(p => p.date === date), warn = [];
      if (!l.payouts_left) warn.push(`This account has had the ${a.plan.max_payouts} payouts.`);
      if (l.days_left) warn.push(`It still needs ${pl(l.days_left, 'more winning day')}.`);
      if (v > 0 && v < l.min) warn.push(`The minimum is ${usd(l.min)}.`);
      if (v > l.cap) warn.push(`The cap for this payout is ${usd(l.cap)}.`);
      else if (v > l.amount && v >= l.min && l.payouts_left) warn.push(l.room === 0 ? `Its total profit is past the ${usd(a.plan.max_profit)} live limit.` : !l.amount ? 'Its profit is too low for a payout.' : `Its balance allows ${exact(l.amount)} at most${a.plan.kind === 'instant' ? `, since ${usd(a.plan.keep)} must stay in` : ', half of its profit'}.`);
      if (again) warn.push(`There’s already a payout of ${exact(again.amount)} on ${nice(date)}.`);
      const part = x => (v > 0 ? exact(cents(v * x)) : '–');
      return { facts: [[`You keep ${keep}%`, part(l.split), 'g'], [`Firm keeps ${100 - keep}%`, part(1 - l.split)], ['Allowed now', exact(l.available)]], note: `The firm pays ${usd(l.min)} to ${usd(l.cap)} for this payout.`, warn };
    },
    ops(L) {
      const a = L.accounts.find(x => x.id === Number(read('fAcc'))), amount = cents(number('fAmt'));
      if (!a) throw new Stop('This account was deleted on another screen.');
      return [{ op: 'insert', table: 'events', row: { account_id: a.id, date, kind: 'payout', amount, net: cents(amount * a.plan.split) } }];
    },
    done: () => `Payout of ${exact(number('fAmt'))} saved.`,
  },
  expense: {
    title: 'Add expense', noun: 'expense',
    body() {
      const e = editing, past = [...app.L.expenses].sort((a, b) => (a.date < b.date ? 1 : -1)), known = [...new Set(past.map(x => x.type))];
      const line = x => h`<li><span><b>${x.type}</b><small>${nice(x.date)}, ${x.firm}</small></span><b>${exact(x.amount)}</b><span class="do"><button type="button" data-act="editExpense" data-arg="${x.id}" aria-label="Edit ${x.type} on ${nice(x.date)}">Edit</button><button type="button" data-act="deleteExpense" data-arg="${x.id}" aria-label="Delete ${x.type} on ${nice(x.date)}">Delete</button></span></li>`;
      return h`${field('fAmt', 'Amount, $', e ? e.amount : '', { mode: 'decimal' })}${field('fNote', 'What was it for?', e ? e.type : '', { max: 60, list: 'known' })}<datalist id="known">${known.map(t => h`<option value="${t}"></option>`)}</datalist>${
        select('fFirm', 'Belongs to', [['Tools', 'Tools and software'], ...firms().map(f => [f, f])], e?.firm ?? 'Tools')}${!e && past.length ? h`<details><summary>Past expenses</summary><ul class="history">${past.map(line)}</ul></details>` : ''}`;
    },
    check() { bad('fAmt', number('fAmt') > 0, 'Enter an amount above 0'); bad('fNote', read('fNote'), 'Say what it was for'); return { facts: [] }; },
    ops() {
      const row = { date, amount: cents(number('fAmt')), data: { firm: read('fFirm'), type: read('fNote') } };
      return [editing ? { op: 'update', table: 'events', id: editing.id, row } : { op: 'insert', table: 'events', row: { ...row, kind: 'expense', note: read('fNote') } }];
    },
    done: () => 'Expense saved.',
  },
};

// ---------------------------------------------------------------- the drawer
function body() {
  if (!date || date > today()) return put($('#logbody'), h`<p class="err" role="alert">${date ? 'That date is in the future. Pick today or earlier.' : 'Pick a date first.'}</p>`);
  if (!form) { put($('#logbody'), results()); return countLabel(); }
  const f = FORMS[form];
  put($('#logbody'), h`<h3>${editing ? `Edit ${f.noun}` : f.title}</h3><form data-submit="saveForm" data-on="formInput" data-change="formInput">${f.body()}<dl class="facts res" aria-live="polite"></dl><div id="warn" role="status"></div><p class="mut small" id="fnote"></p>${errorLine}<button class="log wide">Save ${f.noun}</button><button type="button" class="link" data-act="form">Back to results</button></form>`);
  check();
}
function check() {
  if (form === 'payout' && !$('#fAcc')) { $('#logbody .wide').hidden = true; return; }
  const { facts, note, warn = [] } = FORMS[form].check(), r = $('#logbody .res');
  r.hidden = !facts.length;
  put(r, facts.map(([n, v, c]) => fact(n, v, '', v === '–' ? '' : c)));
  $('#fnote').textContent = note || '';
  put($('#warn'), warn.map(w => h`<p class="warn">${w}</p>`));
}

// The heading names the day; the date beside it is a date field in disguise.
function dayName() {
  const d = date && new Date(date + 'T00:00');
  $('#logday').textContent = !d ? 'Which day?' : date === today() ? 'Today' : date === addDays(today(), -1) ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long' });
  $('#lognice').textContent = d ? nice(date) : 'Pick a date';
}

function openLog(d) {
  date = d || today(); form = null; editing = null;
  open('Log', h`<h2 id="logday"></h2><label class="daypick"><span id="lognice"></span><input type="date" id="logdate" max="${today()}" value="${date}" aria-label="Date" data-act="pickDate" data-change="logDate"></label><div id="logbody"></div>`);
  dayName(); body();
  if (!phone()) $('#logbody form input')?.focus();       // on a phone the keyboard would cover the list
}
// the planned amounts show under the account being filled in
document.addEventListener('focusin', e => {
  const item = e.target.matches?.('.logrow input') && e.target.closest('.logitem');
  if (item) for (const x of document.querySelectorAll('.logitem')) x.classList.toggle('on', x === item);
});

actions({
  log(d) { if (app.L) openLog(d); },
  // straight from an account's own panel: its amount for today, or its payout
  logFor(i) {
    openLog();
    const el = $('#r' + i);
    el?.scrollIntoView({ block: 'center' });
    el?.focus();
  },
  payoutFor(i) {
    openLog(); form = 'payout'; body();
    if ($('#fAcc')) { $('#fAcc').value = i;
      const a = account(i), l = payoutLimits(a.plan, stateOn(a, date));
      if (l.available) $('#fAmt').value = l.available;         // the most it can pay now, ready to be changed
      check(); $('#fAmt').select();
    }
  },
  pickDate(_, el) { if (!phone()) try { el.showPicker(); } catch { /* typing the date still works */ } },
  logDate(_, el) {
    // an entry being filled in keeps its values when only the date changes
    const kept = form ? [...document.querySelectorAll('#logbody form input, #logbody form select, #logbody form textarea')].map(x => [x.id, x.value]) : [];
    date = el.value;
    dayName(); body();
    for (const [i, v] of kept) { const x = $('#' + i); if (x && (x.tagName !== 'SELECT' || [...x.options].some(o => o.value === v))) x.value = v; }
    if (form && $('#logbody form')) check();
  },
  form(k) {
    form = k || null; editing = null;
    body();
    if (form || !phone()) $('#logbody select, #logbody input')?.focus();
  },
  formInput(_, el, e) {
    if (e.target.id === 'fPlan' && e.type === 'change') $('#fPrice').value = defaultPrice(app.L, e.target.value).toFixed(2);
    problem(''); check();
  },
  draft(i, el) {
    const { s, v } = splitSign(el.value);      // a typed minus flips the switch
    setDraft(i, { s: s ?? draftOf(account(i)).s, v });
  },
  // a balance turns into the day's result as soon as the field is left
  draftDone(i, el) {
    const a = account(i), d = draftOf(a), x = amount(a, d);
    if (Math.abs(num(d.v)) >= BALANCE && Math.abs(x) < BALANCE) setDraft(i, { s: x < 0 ? -1 : 1, v: typed(x), from: exact(num(d.v)) });
  },
  sign(arg) { const [i, s] = arg.split(':'); setDraft(i, { ...draftOf(account(i)), s: Number(s) }); },
  planned(arg) { const [i, x] = arg.split(':'); setDraft(i, { s: Number(x) < 0 ? -1 : 1, v: typed(Number(x)) }); },
  async saveDay() {
    const rows = readDay(), d = date;
    if (rows && await commit(L => dayOps(L, rows, d), { problem, done: () => `Saved ${pl(rows.length, 'result')} for ${nice(d)}.` })) drafts.delete(d);
  },
  saveForm() {
    check();
    const f = FORMS[form], message = f.done();
    commit(f.ops, { problem, done: () => message });
  },
  editExpense(i) {
    editing = app.L.expenses.find(e => e.id === Number(i));
    date = editing.date;
    $('#logdate').value = date;
    dayName(); body();
    $('#fAmt').focus();
  },
  deleteExpense(i) { commit(() => [{ op: 'delete', table: 'events', id: Number(i) }], { problem, done: () => 'Expense deleted.' }); },
});

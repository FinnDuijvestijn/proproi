// When do I get paid, and how much? Then what was paid.

import { $, actions, h, help, put } from './html.js';
import { addDays, addMonths, monthName, near, nice, odds, pl, sg, soon, usd } from './format.js';
import { S, SPANS, app, keepUrl, payouts as timeline, scope, today, totals } from './state.js';
import { box, chips, foot, grid, item, list, readyText, tabHead, title, who, wide } from './parts.js';
import { lineChart, width } from './charts.js';
import { open } from './dialog.js';

const last = () => addDays(today(), 3 * 365);
function until() {        // the last day of the chosen span
  if (S.span !== 'Custom') return addMonths(today(), parseInt(S.span, 10) * (/year/.test(S.span) ? 12 : 1));
  return S.ce > today() && S.ce <= last() ? S.ce : addMonths(today(), 2);
}
const atLimit = n => `${pl(n, 'account')} at the live limit ${n === 1 ? 'isn’t' : 'aren’t'} shown.`;

// ---------------------------------------------------------------- what was paid
let all = false;
function paid() {
  const ids = new Set(totals(scope()).accounts.map(a => a.id));
  return app.L.accounts.filter(a => ids.has(a.id)).flatMap(a => a.payouts.map((p, i) => ({ ...p, a, nth: i + 1 }))).sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : y.id - x.id));
}
function paidPart() {
  const l = paid(), shown = all ? l : l.slice(0, wide() ? 8 : 4);
  return l.length ? h`${title('Paid out', h`<b>${usd(l.reduce((s, p) => s + p.net, 0))}</b>`)}${list([...shown.map(p => item({ name: who(p.a.firm, p.a.label), small: `${nice(p.date)}, payout ${p.nth}`, value: h`<span class="g">${sg(p.net)}</span>`, act: 'account', arg: p.a.id })), shown.length < l.length ? h`<button type="button" class="all" data-act="allPaid">Show all ${l.length}</button>` : ''])}` : '';
}

const none = (name, text, more = '') => h`<div class="hero" style="padding-top:28px"><h2 class="big22">${name}</h2><p class="sub">${text}</p></div>${more}`;
export function payouts() {
  const p = totals(scope()), live = p.open.filter(a => a.step?.kind === 'live').length, head = h`${tabHead('Payouts')}${chips(['firm', 'type'])}`, tail = h`<div id="ppaid">${box(paidPart())}</div>${foot}`;
  if (!p.open.length) return h`${head}${none('No payouts to expect', 'You have no open accounts of this kind. Buy one, or change the filter.')}${tail}`;
  if (!p.buffered.accounts) {
    const near_ = p.open.filter(a => a.step?.kind === 'trade' && !a.unvalued).sort((a, b) => b.chance - a.chance)[0];
    return h`${head}${none(live === p.open.length ? 'No payouts to expect' : 'No payouts to expect yet', live === p.open.length ? atLimit(live) : `${live ? `${atLimit(live)} The others have no buffer yet.` : 'None of your open accounts has a buffer.'} An account shows up here once it does.`,
      near_ ? list([item({ name: 'Closest to a payout', small: who(near_.firm, near_.label), value: `${usd(near_.goal - near_.balance)} to ${near_.phase === 'eval' ? 'pass' : 'cash out'}`, act: 'account', arg: near_.id })]) : '')}${tail}`;
  }
  return h`${head}<div class="heads"><div class="hero" aria-live="off"><p class="lab" id="yl">Expected by ${soon(until())}</p><p class="big" id="yv">…</p><p class="sub" id="ys">Working it out</p></div>${wide() ? h`<div id="ykey"></div>` : ''}</div><div id="ychart" style="min-height:228px"></div>
  <div class="ctl"><div class="rng" role="group" aria-label="How far ahead">${SPANS.map(x => h`<button type="button" aria-pressed="${S.span === x}" data-act="span" data-arg="${x}"><span>${x === 'Custom' && S.span === x ? `To ${soon(until())}` : x}</span></button>`)}</div></div>
  ${wide() ? '' : h`<div id="ykey"></div>`}<div class="g21"><div id="ynext"></div><div id="ppaid">${box(paidPart())}</div></div>${foot}`;
}

let turn = 0;
export function payoutsOut() {
  if (!$('#ychart')) return;
  const mine = ++turn;           // the dates are simulated, which takes a moment, so the page is shown first
  setTimeout(() => { if (mine === turn && S.page === 'Payouts' && $('#ychart')) draw(); }, 30);
}
function draw() {
  const f = scope(), to = until(), t = timeline(f, to);
  if (!t.accounts) {
    $('#yv').textContent = '–'; $('#ys').textContent = 'Your open accounts can’t be valued, so there’s no date to show.';
    return put($('#ychart'), '');
  }
  // $0 today, through each simulated date, to the last day of the span
  const pts = [{ date: today(), v: 0 }];
  t.dates.forEach((d, i) => { if (d <= to) { if (d === pts.at(-1).date) pts.at(-1).v = t.total[i]; else pts.push({ date: d, v: t.total[i] }); } });
  if (pts.at(-1).date < to) pts.push({ date: to, v: pts.at(-1).v });
  const likely = t.next.filter(q => q.date && q.date <= to && q.date >= today());
  const say = i => {
    const p = i === null ? null : pts[i];
    $('#yl').textContent = `Expected by ${p ? (p.date === today() ? 'today' : soon(p.date)) : soon(to)}`;
    $('#yv').textContent = usd(near(p ? p.v : t.expected));
    $('#ys').textContent = p ? 'about, on average' : `about, across ${pl(likely.length, 'likely payout')}`;
  };
  put($('#ychart'), lineChart('pay', { W: width('#ychart'), H: wide() ? 280 : 228, dates: pts.map(p => p.date), lines: [{ v: pts.map(p => p.v), colour: 'gain' }], sign: false, dots: likely, on: say, label: `Expected payouts add up to ${usd(near(t.expected))} by ${soon(to)}` }));
  say(null);

  const month = today().slice(0, 7), end = addDays(addMonths(month + '-01', 1), -1), m = totals({ ...f, from: month + '-01' }).totals, more = near(timeline(f, end).expected), b = totals(f).buffered, result = m.received + more - m.spent;
  put($('#ykey'), list([
    item({ name: h`Ready to pay${help(readyText(b))}`, small: `all payouts, from ${pl(b.accounts, 'account')}`, value: usd(b.ev) }),
    item({ name: h`${monthName(month)} should end${help(`${usd(m.received)} paid out so far this month, ${usd(more)} more expected from accounts with a buffer, ${usd(m.spent)} spent.`)}`, small: 'received, expected and spent', value: h`<span class="${result >= 0 ? 'g' : 'l'}">${sg(result)}</span>` })]));

  // chance: for an account's first coming payout the exact one, as on Accounts; for later ones the simulated one
  const exact = new Map(totals(f).open.map(a => [a.id, a.chance])), chance = q => odds((q.later ? null : exact.get(q.id)) ?? q.chance), nth = q => (q.last ? 'last payout' : `payout ${q.nth}`);
  const why = help('Assumes random trades, one a day per account, on weekdays, with each account trading on its own. Winning days are collected with coin flips. Lucid takes the payouts its buffer covers, then stops. Alpha’s third payout is the last before live: only flips, then everything above $1,500. Shows each payout that is more likely than not, and what you get if it pays.');
  const months = new Map();
  for (const q of t.next) { const k = q.date ? q.date.slice(0, 7) : ''; months.set(k, [...(months.get(k) ?? []), q]); }
  const rows = wide()
    ? grid('Next payouts', ['Account', 'Date', 'Payout', 'Winning days', 'Chance', 'You get'], t.next.map(q => ({ act: 'account', arg: q.id, cells: [who(q.firm, q.label), soon(q.date), q.last ? 'last' : q.nth, q.later ? { v: '–', cls: 'mut' } : `${q.win_days} of ${q.win_days_needed}`, chance(q), h`<b>${usd(near(q.amount, 10))}</b>`] })))
    : [...months].map(([k, l], i) => h`${i && k ? h`<div class="group"><b>${monthName(k)}</b></div>` : ''}${list(l.map(q => item({ name: who(q.firm, q.label), small: `${soon(q.date)}, ${nth(q)}`, value: usd(near(q.amount, 10)), under: chance(q), act: 'account', arg: q.id })))}`);
  const missing = [t.building && `${pl(t.building, 'account')} without a buffer ${t.building === 1 ? 'isn’t' : 'aren’t'} shown.`, t.live && atLimit(t.live), t.unvalued && `${pl(t.unvalued, 'account')} can’t be valued, so ${t.unvalued === 1 ? 'it isn’t' : 'they aren’t'} counted.`].filter(Boolean).join(' ');
  put($('#ynext'), box(h`${title('Next payouts', h`<span>chance${why}</span>`)}${t.next.length ? rows : h`<p class="note">No payout is likely yet.</p>`}${missing ? h`<p class="note">${missing}</p>` : ''}`));
}

actions({
  allPaid() { all = true; put($('#ppaid'), box(paidPart())); },
  span(x) {
    if (x !== 'Custom') { S.span = x; keepUrl(); return app.redraw(); }
    open('Until', h`<h2>Look ahead until</h2>${list([h`<label class="it fld" for="ce"><span class="a"><span class="n">Date</span></span><input type="date" id="ce" min="${addDays(today(), 1)}" max="${last()}" value="${until()}" data-change="clearProblem"></label>`])}<div class="btns"><p class="err" id="problem" role="alert"></p><button type="button" class="main" data-act="spanEnd">Show payouts</button></div>`, 'sheet');
  },
  spanEnd() {
    const d = $('#ce').value;
    if (!d || d <= today() || d > last()) { $('#problem').textContent = d > last() ? `Pick a date up to ${nice(last())}.` : 'Pick a date after today.'; return; }
    Object.assign(S, { span: 'Custom', ce: d });
    $('#dlg').close(); keepUrl(); app.redraw();
  },
});

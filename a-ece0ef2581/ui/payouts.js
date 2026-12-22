// When do I get paid, and how much?

import { $, actions, dot, h, help, put } from './html.js';
import { addDays, addMonths, monthName, near, nice, odds, pl, sg, soon, usd } from './format.js';
import { S, SPANS, app, keepUrl, payouts as timeline, scope, today, totals } from './state.js';
import { payoutCurve } from './charts.js';

const last = () => addDays(today(), 3 * 365);
function until() {        // the last day of the chosen span, or why it can't be used
  if (S.span !== 'Custom') return { to: addMonths(today(), parseInt(S.span, 10) * (/year/.test(S.span) ? 12 : 1)) };
  return !S.ce || S.ce <= today() ? { err: 'Pick an end date after today.' } : S.ce > last() ? { err: `Pick a date up to ${nice(last())}.` } : { to: S.ce };
}

export function payouts() {
  if (!S.ce) S.ce = addMonths(today(), 2);
  if (!totals(scope()).open.length) return h`<h1>No payouts to expect right now</h1><p class="lead">You have no open accounts of this kind. Buy one, or widen a filter, and its likely payout date appears here.</p>`;
  return h`<div id="yhead" aria-live="polite"></div>
  <section style="margin-top:0"><div class="head"><h2>Paid out over time</h2><div class="seg rng" id="yspan" role="group" aria-label="How far ahead">${SPANS.map(x => h`<button aria-pressed="${S.span === x}" data-act="span" data-arg="${x}">${x}</button>`)}</div></div>
  <div class="dates" id="ydates"><label>Until <input type="date" min="${addDays(today(), 1)}" max="${last()}" value="${S.ce}" aria-describedby="yerr" data-change="spanEnd"></label></div>
  <div class="panel"><p id="yerr" class="l" role="alert" style="margin:0"></p><div id="ychart"></div></div></section>
  <div id="ynext"></div>`;
}

// chance: the exact one, as on Accounts; the timeline's own is a simulated estimate of it
function row(x, exact) {
  const how = x.phase === 'eval' ? 'has to pass its eval first' : x.live ? 'at the live limit' : x.buffered ? 'ready to pay' : 'still building';
  const days = x.phase === 'eval' ? '–' : `${x.win_days} of ${x.win_days_needed}`;
  return h`<button class="acc pay" data-act="account" data-arg="${x.id}"><span><strong>${dot(x.firm)}${app.name(x.label)}</strong><small>${x.firm}, ${how}</small></span>${
    x.date ? h`<span><strong>${soon(x.date)}</strong><small>${x.from === x.to ? 'most likely' : `${soon(x.from)} to ${soon(x.to)}`}</small></span><span class="r"><strong>${usd(near(x.amount, 10))}</strong><small class="mob">if it pays</small></span>`
      : h`<span class="mut">Not expected to pay</span><span class="r">–</span>`}<span class="r"><strong>${odds(exact.get(x.id) ?? x.chance)}</strong><small class="mob">chance</small></span><span class="r"><strong>${days}</strong><small class="mob">winning days</small></span></button>`;
}

export function payoutsOut() {
  if (!$('#yhead')) return;
  $('#ydates').hidden = S.span !== 'Custom';
  const { to, err = '' } = until();
  $('#yerr').textContent = err;
  if (err) { put($('#yhead'), h`<h1>When you get paid</h1><p class="lead">Pick how far ahead to look.</p>`); return put($('#ychart'), ''); }
  const f = scope(), t = timeline(f, to), sure = t.next.filter(x => x.buffered).length, part = Math.min(near(t.from_buffered), near(t.expected));
  if (!t.accounts) {
    put($('#yhead'), h`<h1>Your open accounts can’t be valued</h1><p class="lead">So there’s no payout date to show. Open one on Accounts to see why.</p>`);
    put($('#ychart'), h`<p class="mut" style="margin:0">Nothing to show.</p>`);
    return put($('#ynext'), '');
  }
  const total = near(t.expected), building = total - part, rest = t.accounts - sure, by = soon(to);
  const month = today().slice(0, 7), end = addDays(addMonths(month + '-01', 1), -1), m = totals({ ...f, from: month + '-01' }).totals, more = near(timeline(f, end).expected);
  const result = m.received + more - m.spent;
  // each step: what it adds by the end of the span (big), and where it comes from (small); edges match the chart
  const step = (cls, name, q, big, small) => h`<div class="tier ${cls}"><span>${name} ${q}</span><b>${big}</b><small>${small}</small></div>`;
  put($('#yhead'), h`<div class="top"><h1>${total ? h`About <span class="g">${usd(total)}</span> paid out by ${by}` : `Hardly anything paid out by ${by}`}</h1><div class="tiers">${
    sure ? step('ready', 'From ready accounts', help(`Expected by ${by} from ${pl(sure, 'account')} already past ${sure === 1 ? 'its' : 'their'} buffer. The hard part is done.`), usd(part), `by ${by}, from ${pl(sure, 'account')}`) : ''}${
    rest ? step('exp', 'From building accounts', help(`Expected by ${by} from ${pl(rest, 'account')} not past the buffer yet. Each pays only if it gets there, so this is an average.`), usd(building), `by ${by}, from ${pl(rest, 'account')}`) : ''}${
    step('end', `${monthName(month)} should end`, help(`${usd(m.received)} paid out so far this month, ${usd(more)} more expected, ${usd(m.spent)} spent.`), h`<span class="${result >= 0 ? 'g' : 'l'}">${sg(result)}</span>`, 'profit this month, as expected')}</div>${
    t.unvalued ? h`<p class="mut small">${pl(t.unvalued, 'account')} can’t be valued, so ${t.unvalued === 1 ? 'it isn’t' : 'they aren’t'} counted.</p>` : ''}</div>`);
  put($('#ychart'), h`${payoutCurve(t, to)}${t.left >= 1 ? h`<p class="mut small"><b class="ink">${usd(near(t.left))}</b> still in accounts after ${by} ${help('The value your open accounts still hold after this date: payouts that come later.')}</p>` : ''}`);
  const exact = new Map(totals(f).open.map(a => [a.id, a.chance]));
  put($('#ynext'), h`<section><div class="head"><h2>Next payouts ${help('Assumes random trades, one a day per account, on weekdays, with each account trading on its own. Amounts are after the split. New purchases aren’t counted.')}</h2><span class="mut">Date and amount if it pays</span></div><div class="panel"><div class="accs-h pay"><span>Account</span><span>About when</span><span>Amount</span><span>Chance</span><span>Winning days</span></div>${t.next.map(x => row(x, exact))}</div></section>`);
}

actions({
  span(x) {
    S.span = x;
    document.querySelectorAll('#yspan button').forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === x));
    keepUrl(); payoutsOut();
  },
  spanEnd(_, el) { S.ce = el.value; keepUrl(); payoutsOut(); },
});

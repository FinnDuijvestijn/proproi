// When do I get paid, and how much?

import { $, actions, dot, h, help, put } from './html.js';
import { addDays, addMonths, monthName, near, nice, odds, pl, sg, soon, usd } from './format.js';
import { S, SPANS, app, keepUrl, payouts as timeline, scope, today, totals } from './state.js';
import { payoutCurve, readyHelp } from './charts.js';

const last = () => addDays(today(), 3 * 365);
function until() {        // the last day of the chosen span, or why it can't be used
  if (S.span !== 'Custom') return { to: addMonths(today(), parseInt(S.span, 10) * (/year/.test(S.span) ? 12 : 1)) };
  return !S.ce || S.ce <= today() ? { err: 'Pick an end date after today.' } : S.ce > last() ? { err: `Pick a date up to ${nice(last())}.` } : { to: S.ce };
}

const atLimit = n => `${pl(n, 'account')} at the live limit ${n === 1 ? 'isn’t' : 'aren’t'} shown.`;

export function payouts() {
  if (!S.ce) S.ce = addMonths(today(), 2);
  if (!totals(scope()).open.length) return h`<h1>No payouts to expect right now</h1><p class="lead">You have no open accounts of this kind. Buy one, or widen a filter.</p>`;
  const p = totals(scope()), live = p.open.filter(a => a.step?.kind === 'live').length;
  if (!p.buffered.accounts) return live === p.open.length ? h`<h1>No payouts to expect</h1><p class="lead">${atLimit(live)}</p>`
    : h`<h1>No payouts to expect yet</h1><p class="lead">${live ? `${atLimit(live)} The others have no buffer yet.` : 'None of your open accounts has a buffer. An account shows up here once it does.'}</p>`;
  return h`<div id="yhead" aria-live="polite"></div>
  <section style="margin-top:0"><div class="head"><h2>Paid out over time</h2><div class="seg rng" id="yspan" role="group" aria-label="How far ahead">${SPANS.map(x => h`<button aria-pressed="${S.span === x}" data-act="span" data-arg="${x}">${x}</button>`)}</div></div>
  <div class="dates" id="ydates"><label>Until <input type="date" min="${addDays(today(), 1)}" max="${last()}" value="${S.ce}" aria-describedby="yerr" data-change="spanEnd"></label></div>
  <div class="panel"><p id="yerr" class="l" role="alert" style="margin:0"></p><div id="ychart"></div></div></section>
  <div id="ynext"></div>`;
}

// chance: for an account's first coming payout the exact one, as on Accounts; for later ones the simulated one
function row(x, exact) {
  return h`<button class="acc pay" data-act="account" data-arg="${x.id}"><span><strong>${dot(x.firm)}${app.name(x.label)}</strong><small>${x.firm}, ${x.last ? 'last payout' : `payout ${x.nth}`}</small></span><span><strong>${soon(x.date)}</strong></span><span class="r"><strong>${usd(near(x.amount, 10))}</strong><small class="mob">if it pays</small></span><span class="r"><strong>${odds((x.later ? null : exact.get(x.id)) ?? x.chance)}</strong><small class="mob">chance</small></span><span class="r"><strong>${x.later ? '–' : `${x.win_days} of ${x.win_days_needed}`}</strong><small class="mob">winning days</small></span></button>`;
}

export function payoutsOut() {
  if (!$('#yhead')) return;
  $('#ydates').hidden = S.span !== 'Custom';
  const { to, err = '' } = until();
  $('#yerr').textContent = err;
  if (err) { put($('#yhead'), h`<h1>When you get paid</h1><p class="lead">Pick how far ahead to look.</p>`); return put($('#ychart'), ''); }
  const f = scope(), t = timeline(f, to);
  if (!t.accounts) {
    put($('#yhead'), h`<h1>Your open accounts can’t be valued</h1><p class="lead">So there’s no payout date to show. Open one on Accounts to see why.</p>`);
    put($('#ychart'), h`<p class="mut" style="margin:0">Nothing to show.</p>`);
    return put($('#ynext'), '');
  }
  const total = near(t.expected), by = soon(to);
  const month = today().slice(0, 7), end = addDays(addMonths(month + '-01', 1), -1), m = totals({ ...f, from: month + '-01' }).totals, more = near(timeline(f, end).expected);
  const b = totals(f).buffered, result = m.received + more - m.spent;
  const step = (cls, name, q, big, small) => h`<div class="tier ${cls}"><span>${name} ${q}</span><b>${big}</b><small>${small}</small></div>`;
  put($('#yhead'), h`<div class="top"><h1>${total ? h`About <span class="g">${usd(total)}</span> paid out by ${by}` : `Hardly anything paid out by ${by}`}</h1><div class="tiers">${
    step('ready', 'Ready to pay', readyHelp(b), usd(b.ev), `all payouts, from ${pl(b.accounts, 'account')}`)}${
    step('end', `${monthName(month)} should end`, help(`${usd(m.received)} paid out so far this month, ${usd(more)} more expected from accounts with a buffer, ${usd(m.spent)} spent.`), h`<span class="${result >= 0 ? 'g' : 'l'}">${sg(result)}</span>`, 'profit this month, as expected')}</div>${
    t.unvalued ? h`<p class="mut small">${pl(t.unvalued, 'account')} can’t be valued, so ${t.unvalued === 1 ? 'it isn’t' : 'they aren’t'} counted.</p>` : ''}</div>`);
  put($('#ychart'), payoutCurve(t, to));
  const exact = new Map(totals(f).open.map(a => [a.id, a.chance]));
  put($('#ynext'), h`<section><div class="head"><h2>Next payouts ${help('Assumes random trades, one a day per account, on weekdays, with each account trading on its own. Winning days are collected with coin flips. Lucid takes the payouts its buffer covers, then stops. Alpha’s third payout is the last before live: only flips, then everything above $1,500. That is likelier but smaller than aiming high, so in the long run this adds up to less than “Ready to pay”. Shows each payout that is more likely than not. Amounts are after the split.')}</h2><span class="mut">Date and amount if it pays</span></div><div class="panel"><div class="accs-h pay"><span>Account</span><span>About when</span><span>Amount</span><span>Chance</span><span>Winning days</span></div>${t.next.map(x => row(x, exact))}</div>${
    t.building || t.live ? h`<p class="note">${[t.building && `${pl(t.building, 'account')} without a buffer ${t.building === 1 ? 'isn’t' : 'aren’t'} shown.`, t.live && atLimit(t.live)].filter(Boolean).join(' ')}</p>` : ''}</section>`);
}

actions({
  span(x) {
    S.span = x;
    document.querySelectorAll('#yspan button').forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === x));
    keepUrl(); payoutsOut();
  },
  spanEnd(_, el) { S.ce = el.value; keepUrl(); payoutsOut(); },
});

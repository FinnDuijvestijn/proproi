// What is each account worth, and how close is it to busting and to a payout?

import { $, actions, dot, fold, h, put } from './html.js';
import { buildingHelp, readyHelp, runway } from './charts.js';
import { exact, nice, odds, pl, sg, usd } from './format.js';
import { S, app, scope, today, totals } from './state.js';

export const stage = a => (a.phase === 'eval' ? 'eval' : 'funded');

const USUAL = 'then stop for the day';      // left out on a phone, where it would repeat on most rows
// Today's step in short; the account's own panel says it in full.
function nextStep(a) {
  const t = a.step, two = (big, small) => h`<strong>${big}</strong><small class="${small === USUAL ? 'usual' : ''}">${small}</small>`;
  if (a.unvalued || t.kind === 'none') return h`<strong>–</strong>`;
  if (t.kind === 'spent') return two('Nothing left', 'all payouts taken');
  if (t.kind === 'live') return two('Nothing left', 'at the live limit');
  if (t.kind === 'withdraw') return two(h`<span class="g">Withdraw ${usd(t.amount)}</span>`, 'now');
  const done = app.L.accounts.find(x => x.id === a.id).events.some(e => e.kind === 'pnl' && e.date === today());
  const more = t.kind === 'wait' ? (done ? `${pl(a.limits.days_left, 'day')} to go` : pl(a.limits.days_left, 'more winning day')) : done ? 'next trading day' : USUAL;
  return two(h`+${usd(t.stop)} or −${usd(t.lose)}`, done ? h`<span class="g">Logged</span>, ${more}` : more);
}

function row(a) {
  const d = a.ev - a.ev_start, start = app.T.plan(a.plan).start;
  return h`<button class="acc" data-act="account" data-arg="${a.id}"><span><strong>${dot(a.firm)}${app.name(a.label)}</strong><small>${a.firm} ${stage(a)}, ${usd(a.balance)}</small></span>${runway(a, start)}<span class="next ${a.step.kind === 'withdraw' ? 'act' : ''}"><small class="lab">Next step</small>${nextStep(a)}</span><span class="r"><strong>${a.unvalued ? '–' : odds(a.chance)}</strong><small class="mob">chance</small></span><span class="r">${
    a.unvalued ? h`<strong>–</strong><small>not valued</small>` : h`<strong>${usd(a.ev)}</strong><small class="since ${Math.abs(d) < 1 ? '' : d > 0 ? 'g' : 'l'}">${Math.abs(d) < 1 ? 'same as at start' : sg(d) + ' since start'}</small><small class="mob">worth now</small>`}</span></button>`;
}
const head = h`<div class="accs-h"><span>Account</span><span>Bust floor to target<span class="key"><i class="k-st"></i>start<i class="k-m"></i>now</span></span><span class="next">Best next step</span><span>Payout chance</span><span>Worth now</span></div>`;
export const accountList = l => h`<div class="panel">${head}${l.map(row)}</div>`;

const sum = (l, k) => l.reduce((s, a) => s + a[k], 0);
const SHOWN = 8;
let more = false;
const closedRow = a => h`<button class="acc done" data-act="account" data-arg="${a.id}"><span><strong>${dot(a.firm)}${app.name(a.label)}</strong><small>${a.firm}, ${a.phase === 'busted' ? 'busted' : 'closed'} ${nice(a.date)}</small></span><span class="r">${exact(a.price)}<small>spent</small></span><span class="r ${a.received ? 'g' : ''}">${usd(a.received)}<small>paid out</small></span></button>`;
const closedList = l => h`${l.slice(0, more ? l.length : SHOWN).map(closedRow)}${l.length > SHOWN && !more ? h`<button class="link" data-act="allClosed">Show all ${l.length}</button>` : ''}`;
const closed = () => totals(scope()).accounts.filter(a => a.phase === 'busted' || a.phase === 'retired').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
actions({ allClosed() { more = true; put($('#closed'), closedList(closed())); $(`#closed .acc:nth-child(${SHOWN + 1})`)?.focus(); } });

export function accounts() {
  more = false;
  const f = { ...scope(), ...(S.stage === 'All' ? {} : { stage: S.stage.toLowerCase() }) }, p = totals(f), O = p.open;
  const valued = O.filter(a => !a.unvalued), d = valued.reduce((s, a) => s + a.ev - a.ev_start, 0), broken = p.accounts.filter(a => a.error);
  const done = S.stage === 'All' ? closed() : [];
  const b = p.buffered, sw = (bg, name, v, q) => h`<span><i style="background:${bg}"></i><b>${usd(v)}</b>${name} ${q}</span>`;
  return h`<div class="top"><h1>${valued.length ? h`<span class="g">${usd(p.totals.open_ev)}</span> in ${valued.length < O.length ? `${valued.length} of ` : ''}${pl(O.length, 'open account')}` : pl(O.length, 'open account')}</h1>${
    valued.length ? h`<p class="roi"><b class="${Math.abs(d) < 1 ? '' : d > 0 ? 'g' : 'l'}">${Math.abs(d) < 1 ? 'Same' : sg(d)}</b><small>${Math.abs(d) < 1 ? 'as at the start' : 'since the start'}</small></p>${
      b.accounts && b.rest ? h`<p class="key3" style="margin-top:12px">${sw('var(--ready)', 'ready to pay', b.ev, readyHelp(b))}${sw('var(--gainbg)', 'still building', b.rest_ev, buildingHelp(b))}</p>` : ''}`
    : h`<p class="mut" style="margin:6px 0 0">${O.length ? 'These accounts can’t be valued right now. Pick one to see why.' : 'Widen a filter to see the rest.'}</p>`}</div>
  ${broken.length ? h`<section style="margin:0 0 28px"><div class="head"><h2>Needs fixing</h2></div><div class="panel">${broken.map(a => h`<button class="acc done" data-act="account" data-arg="${a.id}"><span><strong>${dot(a.firm)}${app.name(a.label)}</strong><small class="l">Its history doesn’t add up, so it isn’t counted.</small></span></button>`)}</div></section>` : ''}
  ${O.length ? accountList(O) : h`<div class="panel mut">No open accounts match these filters.</div>`}
  ${done.length ? fold('closed', 'Closed', `${pl(done.length, 'account')}, ${usd(sum(done, 'price'))} spent, ${usd(sum(done, 'received'))} paid out`, h`<div class="panel" id="closed">${closedList(done)}</div>`) : ''}`;
}

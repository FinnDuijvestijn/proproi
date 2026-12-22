// Am I up? Cash, ROI, open value, likely range, latest money in and out.

import { h, fact, help } from './html.js';
import { col, nice, odds, pc, pl, sg, usd } from './format.js';
import { S, app, days, outcomes, scope, since, today, totals } from './state.js';
import { buildingHelp, cashChart, moneyLine, readyHelp } from './charts.js';
import { accountList } from './accounts.js';
import { backupNudge } from './login.js';

const KIND = { Lucid: 'eval' };

function latest(list) {
  if (!list.length) return h`<p class="mut" style="margin:0">No purchases or payouts match these filters.</p>`;
  const title = x => (x.kind === 'payout' ? (x.label ? `Payout from ${app.name(x.label)}` : 'Payout')
    : x.kind === 'expense' ? `Paid for ${x.firm === 'Tools' ? '' : x.firm + ' '}${x.type}` : `Bought ${pl(x.n, `${x.firm} ${KIND[x.firm] || 'account'}`)}`);
  return h`<ul class="latest">${list.slice(0, 6).map(x => h`<li><span><b>${title(x)}</b><small>${nice(x.date)}${x.kind === 'expense' || !x.type ? '' : ', ' + x.type}</small></span><b class="${x.amount > 0 ? 'g' : 'l'}">${sg(x.amount)}</b></li>`)}</ul>`;
}

function todayLine() {
  const d = days(scope()).days.find(x => x.date === today()), traded = d && (d.logged || Math.abs(d.trading) >= 0.5);
  const who = S.type !== 'All' ? ` (${S.type})` : S.firm !== 'All' ? ` (${S.firm})` : '';
  return h`<span><span class="mut">Trading today${who}</span> <b class="${traded ? col(d.trading) : ''}">${traded ? sg(d.trading) : 'Not logged'}</b> ${
    traded ? h`<button class="link in" data-act="today">see this day</button>` : h`<button class="link in" data-act="log">log results</button>`}</span>`;
}

// Money to ask for now, whatever the filters say.
function due() {
  const l = totals({}).open.filter(a => a.step.kind === 'withdraw');
  return h`${l.slice(0, 3).map(a => h`<button class="due" data-act="payoutFor" data-arg="${a.id}"><span><b>${usd(a.step.amount)} payout ready</b><small>${a.firm} ${app.name(a.label)}</small></span><span class="add">Add payout</span></button>`)}${
    l.length > 3 ? h`<button class="link" data-act="go" data-arg="Accounts">${pl(l.length - 3, 'more account')} with a payout ready</button>` : ''}`;
}

export function overview() {
  const f = scope(), p = totals({ ...f, ...since() }), t = p.totals, all = S.per === 'All', O = p.open;
  const when = all ? '' : ` over the last ${S.per}`, any = t.spent > 0 || t.received > 0;
  const valued = O.filter(a => !a.unvalued), missing = O.length - valued.length;
  const out = all && valued.length ? outcomes(f) : null, r = out?.independent, c = out?.copied;
  const one = O.length === 1, b = p.buffered, open = b.accounts || b.rest_ev >= 1;
  // all time: open value continues the money bar; over a shorter span it would mix periods, so it gets its own line
  const onBar = all && valued.length && open, profit = t.cash;
  const head = any ? h`<h1><span class="${col(profit)}">${profit < -0.5 ? usd(profit) : sg(profit)}</span> ${profit < -0.5 ? 'loss' : 'profit'}${when}</h1>${
    t.realised_roi === null ? h`<p class="roi"><small>${usd(t.received)} paid out, nothing spent</small></p>` : h`<p class="roi"><b class="${col(profit)}">${pc(t.realised_roi)} ROI</b><small>${usd(t.received)} paid out, ${usd(t.spent)} spent</small></p>`}`
    : h`<h1>No money in or out${when}</h1>`;
  // from sure to hoped-for: profit now (h1), once the ready money is paid, and if everything pays as expected
  const roiAt = add => (t.spent > 0 ? pc((t.received + add) / t.spent - 1) + ' ROI' : '');
  // each step: what it adds (big), and where your profit stands after it (small)
  const step = (cls, name, q, big, small) => h`<div class="tier ${cls}"><span>${name} ${q}</span><b>${big}</b><small>${small}</small></div>`;
  const likely = r ? h`Likely <span class="nw">${sg(profit + r.p10)} to ${sg(profit + r.p90)}</span> ${help(`Your profit once every open account is finished and you buy nothing more. 8 times in 10 it lands in this range: 1 in 10 lower, 1 in 10 higher. If you copy the same trades on every account, the range is ${sg(profit + c.p10)} to ${sg(profit + c.p90)}.`)}` : '';
  const tiers = onBar && any ? h`<div class="tiers">${
    b.accounts ? step('ready', 'Ready to pay', readyHelp(b), `+${usd(b.ev)}`, h`Then <b class="nw">${sg(profit + b.ev)}</b> profit, ${roiAt(b.ev)}`) : ''}${
    b.rest_ev >= 1 ? step('exp', 'Still building', buildingHelp(b), `+${usd(b.rest_ev)}`, `average of ${pl(b.rest, 'account')}`) : ''}${
    step('end', 'Expected profit', help('Your profit if every open account pays what it’s expected to and you buy nothing more: profit now, plus ready to pay, plus still building.'), h`<span class="${col(profit + t.open_ev)}">${sg(profit + t.open_ev)}</span>`, h`${roiAt(t.open_ev)} once all is paid out${likely ? h`<br>${likely}` : ''}`)}</div>` : '';
  const sw = (bg, name, v, q = '') => h`<span><i style="background:${bg}"></i><b>${usd(v)}</b>${name}${q ? h` ${q}` : ''}</span>`;
  const bar = any ? moneyLine(t.spent, t.received, onBar ? { ready: b.ev, building: b.rest_ev } : null) : null;
  const builtLine = open && valued.length && !onBar ? h`<p class="key3 built2"><span class="mut">Open now:</span>${b.accounts ? sw('var(--ready)', 'ready to pay', b.ev, readyHelp(b)) : ''}${b.rest ? sw('var(--gainbg)', 'still building', b.rest_ev, buildingHelp(b)) : ''}</p>` : '';
  const facts = [
    !onBar && all && valued.length && t.roi !== null ? fact('ROI with open accounts', pc(t.roi), 'if they pay as expected') : '',
    missing ? fact('Open accounts worth', valued.length ? usd(t.open_ev) : 'Not valued', `${valued.length} of ${O.length} valued`) : '',
    r && r.any <= 0.995 ? fact('Chance any of them pays', odds(r.any), `${odds(c.any)} if they all copy the same trades`) : '',
  ].filter(Boolean);
  return h`<div class="top">${head}${due()}${tiers}</div>
  ${tiers ? '' : h`<p class="lead">${valued.length ? `Your ${one ? 'open account' : `${valued.length} open accounts`} should pay about ${usd(t.open_ev)} more on average.` : O.length ? 'Your open accounts can’t be valued right now.' : 'You have no open accounts of this kind.'}${missing && valued.length ? ` ${pl(missing, 'open account')} can’t be valued, so ${missing === 1 ? 'it isn’t' : 'they aren’t'} counted.` : ''}</p>`}
  ${any || O.length ? h`<div class="panel">${bar ?? ''}${builtLine}${likely && !tiers ? h`<p class="mut" style="font-size:13px;margin:10px 0 0">${likely}</p>` : ''}
  ${facts.length ? h`<dl class="facts" style="margin-top:22px">${facts}</dl>` : ''}<div class="foot">${todayLine()}${open && valued.length ? h`<button class="link" data-act="go" data-arg="Payouts">See when it pays out</button>` : ''}</div></div>` : ''}
  <section class="two"><div><div class="head"><h2>Money in and out</h2></div><div class="panel">${cashChart(days(f).days, since().from)}</div></div><div><div class="head"><h2>Latest</h2></div><div class="panel">${latest(p.latest)}</div></div></section>
  ${O.length ? h`<section class="wide-only"><div class="head"><h2>${valued.length ? 'Most valuable accounts' : 'Open accounts'}</h2><button class="link" data-act="go" data-arg="Accounts">See all open accounts</button></div>${accountList(O.slice(0, 4))}</section>` : ''}${backupNudge()}`;
}

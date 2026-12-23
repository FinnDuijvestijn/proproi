// Home: what you made, what you should end at, one chart for both, then what is waiting.

import { $, actions, dot, h, help, put } from './html.js';
import { addMonths, col, near, nice, odds, pc, pl, sg, soon, usd } from './format.js';
import { PAGES, S, app, days, keepUrl, outcomes, payouts, results, scope, since, today, totals } from './state.js';
import { ic } from './icons.js';
import { amount, box, buildingText, chips, covers, foot, iconButton, item, list, rangeBar, readyText, span, tabHead, title, who, wide } from './parts.js';
import { lineChart, width } from './charts.js';
import { datesSheet, evMode, growth, trading, trim } from './growth.js';
import { backupNudge } from './login.js';
import { logged } from './log.js';

let what = 'exp';                            // the number the chart follows

// ---------------------------------------------------------------- the two numbers
function top() {
  const p = totals({ ...scope(), ...since() }), t = p.totals, all = S.per === 'All';
  const back = v => (t.spent > 0 ? `${pc(v / t.spent)} return` : 'nothing spent');
  const one = (k, name, v, cls, small) => h`<button type="button" aria-pressed="${what === k}" data-act="homeLine" data-arg="${k}"><span class="lab">${name}</span><span class="n2 ${cls}" id="n-${k}">${sg(v)}</span><small>${small}</small></button>`;
  return h`<div class="two">${one('pro', 'Profit', t.cash, col(t.cash), back(t.cash))}${one('exp', 'Expected profit', t.cash + t.open_ev, '', all ? back(t.cash + t.open_ev) : `in ${S.per}, plus open`)}</div>`;
}

// ---------------------------------------------------------------- the chart
function series() {
  if (what === 'exp') return growth(scope());
  const D = days(scope()).days, s = span(D[0]?.date);
  if (s.err) return { none: s.err };
  const cash = d => d.received - d.spent, from = D.filter(d => d.date < s.a).at(-1), start = from ? cash(from) : 0;
  const all = D.filter(d => d.date >= s.a && d.date <= s.b).map(d => ({ date: d.date, v: cash(d), level: cash(d) }));
  return all.length ? { pts: trim(all, start, start), base: start } : { none: 'Nothing in this period.' };
}
function move(c, i) {
  const p = c.pts[i ?? c.pts.length - 1], v = p.v - c.base, t = days(scope()).days.at(-1);
  const text = i !== null ? `by ${nice(p.date)}` : `${what === 'pro' ? '' : c.trading ? 'trading, ' : 'with buying, '}${covers(c)}`;
  put($('#hmove'), h`<span>${amount(v)} ${text}</span>${i === null && what === 'exp' && t?.date === today() && Math.round(t.trading) ? h`<span>${amount(t.trading)} today</span>` : ''}`);
  const el = $(`#n-${what}`);
  if (!el || S.per !== 'All') return;
  const now = totals(scope()).totals, value = i !== null ? p.level : what === 'pro' ? now.cash : now.cash + now.open_ev;
  el.textContent = sg(value);
  if (what === 'pro') el.className = `n2 ${col(value)}`;
}
function chartOut() {
  const c = series(), more = $('#hmore');
  put(more, h`${what === 'pro' ? 'Dates' : trading() ? 'Trading' : 'With buying'}${ic('down', 16, { w: 2 })}`);
  if (c.none) { put($('#hmove'), ''); return put($('#hchart'), h`<p class="empty">${c.none}</p>`); }
  put($('#hchart'), lineChart('home', { W: width('#hchart'), H: wide() ? 280 : 214, dates: c.pts.map(p => p.date), lines: [{ v: c.pts.map(p => p.v), colour: c.pts.at(-1).v < 0 ? 'loss' : 'gain' }], on: i => move(c, i), label: `${what === 'pro' ? 'Profit' : 'Expected profit'}, ${covers(c)}: ${sg(c.pts.at(-1).v - c.base)}` }));
  move(c, null);
}

// ---------------------------------------------------------------- below the chart
function due() {        // money to ask for now, whatever the filters say
  const l = totals({}).open.filter(a => a.step.kind === 'withdraw');
  return h`${l.slice(0, 3).map(a => h`<div class="card act"><button type="button" data-act="account" data-arg="${a.id}"><b>${usd(a.step.amount)} payout ready</b><small>${who(a.firm, a.label)}</small></button><button type="button" class="pill" data-act="payoutFor" data-arg="${a.id}">Add payout</button></div>`)}${
    l.length > 3 ? list([item({ name: `${pl(l.length - 3, 'more account')} with a payout ready`, act: 'go', arg: 'Accounts' })]) : ''}`;
}
function endInProfit() {     // only while you are down: then it is the question
  const profit = totals(scope()).totals.cash;
  if (profit >= 0 || !totals(scope()).open.some(a => !a.unvalued)) return '';
  const up = outcomes(scope()).independent.dist.reduce((s, [net, q]) => s + (net + profit > 0 ? q : 0), 0);
  return list([item({ name: 'Chance you end in profit', small: 'counting your open accounts', value: odds(up) })]);
}
function missingNote(p) {
  const n = p.open.filter(a => a.unvalued).length;
  return n ? h`<p class="note">${pl(n, 'open account')} can’t be valued, so ${n === 1 ? 'it isn’t' : 'they aren’t'} counted.</p>` : '';
}
function toCome(p) {
  const b = p.buffered, O = p.open, valued = O.filter(a => !a.unvalued), missing = O.length - valued.length;
  const lost = missingNote(p);
  if (!valued.length) return h`${O.length ? lost : h`<p class="note">You have no open accounts of this kind.</p>`}`;
  const a = Math.max(0, b.ev), z = Math.max(0, b.rest_ev);
  return h`<div class="card"><div class="ends"><b>Still to come${help(`What your open accounts should still pay you on average. Ready to pay: ${b.accounts ? readyText(b) : 'none yet.'} Still building: ${b.rest ? buildingText(b) : 'none.'}`)}</b><b>${usd(a + z)}</b></div>${
    a + z >= 1 ? h`<div class="parts" aria-hidden="true">${a >= 1 ? h`<i style="flex:${a.toFixed(0)}"></i>` : ''}${z >= 1 ? h`<i class="soft" style="flex:${z.toFixed(0)}"></i>` : ''}</div>` : ''}<div class="ends"><span><span>Ready to pay</span><b>${sg(a)}</b></span><span><span>Still building</span><b>${sg(z)}</b></span></div></div>${
    S.per === 'All' ? endInProfit() : ''}${lost}`;
}
function todayRows() {
  const r = results().get(today()), d = days({}).days.at(-1), n = logged(today());
  const on = d?.date === today() && (d.logged || Math.abs(d.trading) >= 0.5);
  return h`${title('Today')}${list([
    item({ name: 'P&L', small: `${n.done} of ${pl(n.of, 'account')} logged`, value: r ? amount(r.total) : h`<span class="mut">Not logged</span>`, act: 'today', arg: 'P&L' }),
    item({ name: 'Expected profit', small: 'from trading', value: on ? amount(d.trading) : h`<span class="mut">–</span>`, act: 'today', arg: 'EV' })])}`;
}
const KIND = { Lucid: 'eval' };
function latest(l) {
  const name = x => (x.kind === 'payout' ? (x.label ? `Payout from ${app.name(x.label)}` : 'Payout') : x.kind === 'expense' ? x.type : `Bought ${pl(x.n, `${x.firm} ${KIND[x.firm] || 'account'}`)}`);
  return l.length ? h`${title('Latest')}${list(l.slice(0, 6).map(x => item({ name: name(x), small: nice(x.date), value: h`<span class="${x.amount > 0 ? 'g' : ''}">${sg(x.amount)}</span>` })))}` : '';
}

const legend = h`<div class="key sums"><span><i class="dot" style="background:var(--gain)"></i>Paid out <b id="c-in"></b></span><span><i class="dot" style="background:var(--loss)"></i>Spent <b id="c-out"></b></span><span>Profit <b id="c-net"></b></span></div>`;
const chart = () => h`<div class="move" id="hmove" aria-live="off"></div><div id="hchart"></div><div class="ctl">${rangeBar('homeRange')}<button type="button" class="lnk" id="hmore" data-act="homeMore"></button></div>`;
const period = t => (S.per === 'All' ? '' : list([item({ name: 'Paid out', value: usd(t.received) }), item({ name: 'Spent', value: usd(t.spent) })]));

export function home() {
  const p = totals({ ...scope(), ...since() }), t = p.totals;
  if (wide()) return homeWide(p, t);
  return h`<h1 class="sr">Home</h1>${backupNudge()}<header class="top">${iconButton('person', 'Appearance, backup and sign out', 'settingsSheet')}${iconButton('filter', 'Filter by firm, type or period', 'filterSheet')}</header>${chips(['firm', 'type', 'per'])}
  ${top()}${chart()}
  ${due()}${period(t)}${toCome(p)}${todayRows()}<div id="hnext"></div>
  ${title('Money in and out')}<div id="hcash"></div>${legend}${latest(p.latest)}${foot}`;
}

// A PC: everything on one screen, in columns.
function sumCard(p, t) {          // spent + profit now + what is still to come, as one bar
  const b = p.buffered, a = Math.max(0, b.ev), z = Math.max(0, b.rest_ev), part = (v, c) => (v >= 1 ? h`<i class="${c}" style="flex:${v.toFixed(0)}"></i>` : '');
  const row = (c, name, small, v, q = '') => h`<div class="it"><span class="a"><span class="n"><i class="dot" style="background:var(--${c})"></i>${name}${q ? help(q) : ''} <em>${small}</em></span></span><span class="v">${v}</span></div>`;
  return h`${title('Money')}<div class="parts" aria-hidden="true">${part(Math.min(t.spent, t.received), 'spent')}${part(t.cash, '')}${part(a, 'mid')}${part(z, 'faint')}</div>${list([row('loss', 'Spent', '', usd(t.spent)), row('gain', 'Profit now', `${usd(t.received)} paid out`, amount(t.cash)), row('gain', 'Ready to pay', pl(b.accounts, 'account'), sg(a), b.accounts ? readyText(b) : 'None yet.'), row('faint', 'Still building', pl(b.rest, 'account'), sg(z), b.rest ? buildingText(b) : 'None.')])}`;
}
function homeWide(p, t) {
  const best = p.open.filter(a => !a.unvalued).sort((a, b) => b.ev - a.ev).slice(0, 5), all = act => h`<button type="button" class="lnk" data-act="go" data-arg="${act}">See all</button>`;
  return h`${tabHead('Home', ['firm', 'type', 'per'])}${backupNudge()}<div class="heads">${top()}<div class="dues">${due()}</div></div>${chart()}
  <div class="g3">${box(S.per === 'All' ? sumCard(p, t) : h`${title(`Last ${S.per}`)}${period(t)}`)}${box(h`${title('Next payouts', all('Payouts'))}<div id="hnext"></div>`)}${box(h`${title('Most valuable accounts', all('Accounts'))}${best.length ? list(best.map(a => item({ name: who(a.firm, a.label), value: usd(a.ev), under: `${odds(a.chance)} chance`, act: 'account', arg: a.id, chevron: false }))) : h`<p class="note">No open accounts.</p>`}`)}</div>
  ${S.per === 'All' ? endInProfit() : ''}${missingNote(p)}
  <div class="g21">${box(h`${title('Paid out and spent over time')}<div id="hcash"></div>${legend}`)}${box(latest(p.latest))}</div>${foot}`;
}

let turn = 0;
export function homeOut() {
  chartOut();
  const D = days(scope()).days, from = since().from, L = from ? D.filter(d => d.date >= from) : D, before = from ? D.filter(d => d.date < from).at(-1) : null;
  const r = L.map(d => d.received - (before?.received ?? 0)), s = L.map(d => d.spent - (before?.spent ?? 0));
  const say = i => {
    const k = i ?? r.length - 1, a = r[k] ?? 0, z = s[k] ?? 0, net = $('#c-net');
    $('#c-in').textContent = usd(a); $('#c-out').textContent = usd(z);
    net.textContent = sg(a - z); net.className = col(a - z);
  };
  put($('#hcash'), L.length ? lineChart('cash', { W: width('#hcash'), dates: L.map(d => d.date), lines: [{ v: r, colour: 'gain' }, { v: s, colour: 'loss' }], H: 180, sign: false, between: true, on: say, label: `Paid out ${usd(r.at(-1))}, spent ${usd(s.at(-1))}` }) : h`<p class="empty">Nothing in this period.</p>`);
  say(null);
  // the payout dates take a moment to simulate, so the page is shown first
  const mine = ++turn;
  setTimeout(() => {
    if (mine !== turn || S.page !== PAGES[0] || !$('#hnext')) return;
    const next = payouts(scope(), addMonths(today(), 1)).next.filter(q => q.date).slice(0, wide() ? 5 : 4), exact = new Map(totals({}).open.map(a => [a.id, a.chance]));
    const rows = () => list(next.map(q => item({ name: who(q.firm, q.label), small: `${soon(q.date)}, ${q.last ? 'last payout' : `payout ${q.nth}`}`, value: usd(near(q.amount, 10)), under: odds((q.later ? null : exact.get(q.id)) ?? q.chance), act: 'account', arg: q.id, chevron: !wide() })));
    if (wide()) return put($('#hnext'), next.length ? rows() : h`<p class="note">None likely in the coming month.</p>`);
    put($('#hnext'), next.length ? h`${title('Next payouts', h`<button type="button" class="lnk" data-act="go" data-arg="Payouts">See all</button>`)}${rows()}` : '');
  }, 60);
}

actions({
  homeLine(k) { what = k; document.querySelectorAll('.two button').forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === k)); chartOut(); },
  homeRange(r) { S.range = r; document.querySelectorAll('.rng button').forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === r)); keepUrl(); chartOut(); },
  homeMore() { datesSheet(what === 'exp'); },
});
actions({ evMode(m) { evMode(m); if (S.page === 'Overview') chartOut(); else app.redraw(); } });

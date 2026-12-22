// Two looks at one day. P&L: what each account made or lost. EV: what everything is expected to end at, and what moved it.

import { $, actions, dot, h, help, put, tip } from './html.js';
import { addDays, col, nice, niceW, odds, pl, sg, usd, word } from './format.js';
import { RANGES, S, app, days, firms, keepUrl, pastEv, results, today } from './state.js';
import { startOfDay } from '../core/changes.js';
import { runningResults } from '../core/daily.js';
import { luck, trades } from '../core/luck.js';
import { dayAt, evChart, evLine, evParts, runningChart } from './charts.js';

const SHOWN = 14;
const TOP = 5;              // accounts listed under What moved it before Show all
let allMoved = false;
let D, DL, first, win, hf = 'All';     // DL: weekdays and any day with entries, from the first logged day; hf: firm on the EV chart

const VIEWS = ['P&L', 'EV'];
let view = 'EV';          // the last one used, remembered on this device
try { if (localStorage.getItem('proproi-daily') === 'P&L') view = 'P&L'; } catch { /* private window */ }
export function dayView(v) {
  view = v;
  try { localStorage.setItem('proproi-daily', v); } catch { /* private window: lasts until reload */ }
}
const money = () => view === 'P&L';

// The EV chart: what it counts, and how each range is written on its button.
const MODES = { trading: 'Trading only', all: 'With buying' };
let mode = 'trading';
try { if (localStorage.getItem('proproi-ev') === 'all') mode = 'all'; } catch { /* private window */ }
const SHORT = { '7 days': '1W', '30 days': '1M', '90 days': '3M', 'This year': 'YTD', 'All time': 'All', Custom: h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>` };

const active = d => d.logged || d.rows.length || d.expenses || Math.abs(d.change) >= 0.5;
const weekday = d => ![0, 6].includes(new Date(d.date).getUTCDay());
const last = () => DL.length - 1;
const index = () => { const i = S.day ? DL.findIndex(d => d.date === S.day) : -1; return i < 0 ? last() : i; };
const logged = d => d.logged || Math.abs(d.trading) >= 0.5;
const trade = d => Math.round(d.trading);
// the day's own move: what the change and the day bars show
const shown = d => (money() ? Math.round(results().get(d.date)?.total ?? 0) : trade(d));
const has = d => (money() ? results().has(d.date) : logged(d));
const arrow = k => h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${k < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function daily() {
  D = days(); first = D.first_logged;
  DL = first ? D.days.filter(d => d.date >= first && (weekday(d) || active(d) || d.date === today())) : [];
  win = Math.max(0, Math.min(index() - SHOWN + 1, last()));
  const start = D.days[0]?.date;
  if (!S.ca) { S.ca = addDays(today(), -29); S.cb = today(); }
  const date = (k, label) => h`<label>${label} <input type="date" id="${k}" min="${start}" max="${today()}" value="${S[k]}" aria-describedby="derr" data-change="customDate" data-arg="${k}"></label>`;
  if (!first) return h`<h1 class="sr">Daily</h1><div class="panel quote"><p class="qname">Expected profit (EV)</p><p class="qbig">${usd(D.days.at(-1)?.total_ev ?? 0)}</p><p class="qsub">Log today’s results to see what your trading does to it.</p><button class="log" data-act="log" style="margin-top:14px">Log results</button></div>${growthSection(date)}`;
  const quote = h`<div class="qtop"><div class="seg" role="group" aria-label="Show">${VIEWS.map(v => h`<button aria-pressed="${view === v}" data-act="dayView" data-arg="${v}">${v}</button>`)}</div><div class="qday"><button class="step" id="prev" aria-label="Previous day" data-act="step" data-arg="-1">${arrow(-1)}</button><b id="qdate"></b><button class="step" id="next" aria-label="Next day" data-act="step" data-arg="1">${arrow(1)}</button></div></div>
  <div class="panel quote"><div id="quote" aria-live="polite" aria-atomic="true"></div><div class="days" id="ddots" role="group" aria-label="Pick a day"></div><div class="dayends" id="dends"></div></div>`;
  if (first && money()) return h`<h1 class="sr">Daily P&amp;L</h1>${quote}<div class="pnls" id="pnls"></div><section class="pnls" id="prun"></section>`;
  return h`<h1 class="sr">Daily EV</h1>${quote}${growthSection(date)}`;
}

function growthSection(date) {
  return h`<section><div class="head evhead"><h2>EV over time</h2><div class="evbar"><div class="seg" id="gmode" role="group" aria-label="Show">${Object.entries(MODES).map(([k, name]) => h`<button aria-pressed="${mode === k}" data-act="evMode" data-arg="${k}">${name}</button>`)}</div><select aria-label="Firm" data-change="growFirm">${['All', ...firms()].map(x => h`<option value="${x}" ${hf === x ? h`selected` : ''}>${x === 'All' ? 'All firms' : x}</option>`)}</select></div></div>
  <div class="panel"><div id="dsay" class="evsum" aria-live="polite"></div><div class="plot"><p id="derr" class="l" role="alert"></p><div id="dchart"></div></div><div class="seg rng" id="drange" role="group" aria-label="Date range">${Object.keys(SHORT).filter(x => RANGES.includes(x)).map(x => h`<button aria-label="${x === 'Custom' ? 'Custom dates' : x}" aria-pressed="${S.range === x}" data-act="range" data-arg="${x}">${SHORT[x]}</button>`)}</div><div class="dates" id="ddates">${date('ca', 'From')}${date('cb', 'To')}</div><p class="note" id="dnote" hidden></p></div></section>
  <section><div class="head"><h2>What moved your EV</h2><span class="mut" id="dmhead"></span></div><div class="panel" id="dmoved"></div></section>`;
}

export function dailyOut() { if (first) dayOut(); else quiet(); if (first && money()) runOut(); else growthOut(); }

function quiet() { put($('#dmoved'), h`<p class="mut" style="margin:0">Nothing logged yet.</p>`); }

function pickDay(i) {
  i = Math.max(0, Math.min(last(), i));
  allMoved = false;
  S.day = i === last() ? null : DL[i].date;
  if (i < win) win = i;
  if (i > win + SHOWN - 1) win = i - SHOWN + 1;
  keepUrl(); dayOut();
  if (!money()) growthOut();
}

function moved(d) {
  const li = (a, b, v, c, id) => {
    const line = h`<span><b>${a}</b><small>${b}</small></span><b class="${c}">${sg(v)}</b>`;
    return h`<li>${id ? h`<button class="open" data-act="account" data-arg="${id}">${line}</button>` : line}</li>`;
  };
  const now = r => (r.phase === 'busted' ? 'Busted' : r.phase === 'retired' ? 'Closed' : `${r.passed ? 'Passed, now' : 'Now'} worth ${usd(r.ev)}`);
  const by = k => (a, b) => Math.abs(b[k]) - Math.abs(a[k]), big = k => r => Math.abs(r[k]) >= 0.5;
  const traded = d.rows.filter(big('trading')).sort(by('trading')), fixed = d.rows.filter(big('adjusted')).sort(by('adjusted')), n = d.bought;
  return h`${traded.length ? h`<ul class="latest" id="dtr">${(allMoved ? traded : traded.slice(0, TOP)).map(r => li(app.name(r.label), `${r.payout ? `Paid you ${usd(r.payout)}. ` : ''}${now(r)}`, r.trading, col(r.trading), r.id))}</ul>${traded.length > TOP && !allMoved ? h`<button class="link" data-act="allMoved">Show all ${traded.length}</button>` : ''}` : h`<p class="mut" style="margin:0">${d.logged ? 'No account changed value.' : 'No results logged.'}</p>`}${
    traded.length && d.still && (allMoved || traded.length <= TOP) ? h`<p class="note">${pl(d.still, 'other account')} didn’t move.</p>` : ''}${
    n ? h`<ul class="latest bought">${li(`Bought ${pl(n, 'account')}`, `${usd(d.added)} EV added, ${usd(d.paid)} paid`, d.buying, 'b')}</ul>` : ''}${
    fixed.length || d.expenses ? h`<ul class="latest bought">${fixed.map(r => li(app.name(r.label), `Adjustment, not trading. ${r.unvalued ? 'Can’t be valued' : now(r)}`, r.adjusted, 'adj', r.id))}${d.expenses ? li('Expenses', 'Paid for other things', -d.expenses, 'adj') : ''}</ul>` : ''}${
    d.unvalued ? h`<p class="note">An account couldn’t be valued on this day, so its change isn’t counted as trading.</p>` : ''}`;
}

// Every account that traded: its bar grows right for a gain, left for a loss.
function pnls(d, before) {
  const { rows, total } = results().get(d.date), top = Math.max(...rows.map(r => Math.abs(r.pnl)), 1);
  return h`${before ? h`<div class="head"><h2>${niceW(d.date)}</h2><b class="${col(Math.round(total))}">${sg(total)}</b></div>` : ''}<div class="panel">${rows.map(r => h`<button class="pnl" data-act="account" data-arg="${r.id}"><span>${dot(r.firm)}${app.name(r.label)}</span><span class="pbar" aria-hidden="true"><i class="${r.pnl < 0 ? 'neg' : 'pos'}" style="width:${(Math.abs(r.pnl) / top * 50).toFixed(1)}%"></i></span><b class="${col(Math.round(r.pnl))}">${sg(r.pnl)}</b></button>`)}</div>${luckLine({ from: d.date, to: d.date }, 'a day like this')}`;
}

function dayOut() {
  const at = index(), x = DL[at], now = x.date === today();
  $('#qdate').textContent = now ? 'Today' : niceW(x.date);
  put($('#quote'), money() ? pnlQuote(x, at, now) : evQuote(x, now));
  for (const [id, off] of [['#prev', !at], ['#next', at === last()]]) $(id).setAttribute('aria-disabled', off);
  dots(x);
  if (!money()) return valueOut(at, x, now);
  const d = has(x) ? x : now && DL.slice(0, at).findLast(has);       // before today is logged, the last logged day stays up
  put($('#pnls'), d ? pnls(d, d !== x) : '');
}

// Trades won against what no edge at all would win. How rare it is only when it was less, and only from 5 trades on.
let judged, of;             // every trade with its win chance, worked out once per ledger
const tradeList = () => { if (of !== app.L) { judged = trades(app.L); of = app.L; } return judged; };
function luckLine(filter, like, more = '') {
  const x = luck(tradeList(), filter);
  if (!x.n) return more && h`<p class="luck"><span>No trades ${more}</span></p>`;
  const normal = x.normal < 1 ? Math.max(0.1, Math.round(x.normal * 10) / 10) : Math.round(x.normal);       // less than half a win away is normal
  return h`<p class="luck"><span><b>${x.won} of ${x.n}</b> won, normal is ${normal} ${more}</span>${x.won < normal && x.n >= 5 ? h`<span>${odds(x.chance)} chance of ${like} or worse</span>` : ''}</p>`;
}

// Is the trading itself up or down? Every result so far, added up.
const STAGES = ['All', 'Eval', 'Funded'], ENOUGH = 20;      // days before it says anything about luck
let stage = 'All', week = true;      // week: the trades won are of the last 7 days
function runOut() {
  const L = runningResults(results(), stage === 'All' ? null : stage.toLowerCase()), end = L.at(-1);
  const says = !end ? '' : L.length < ENOUGH ? `Too early to tell luck from skill: ${L.length} of ${ENOUGH} days.` : Math.abs(end.total) <= end.luck ? 'Luck alone could do this.' : end.total > 0 ? 'Better than luck usually does.' : 'Worse than luck usually does.';
  put($('#prun'), h`<div class="head"><h2>All time</h2><div class="seg" role="group" aria-label="Stage">${STAGES.map(s => h`<button aria-pressed="${stage === s}" data-act="pnlStage" data-arg="${s}">${s}</button>`)}</div></div><div class="panel">${
    end ? h`<p class="total ${col(end.total)}">${sg(end.total)}</p><p class="mut" style="margin:0 0 14px">${says}</p>${runningChart(L)}${wonOut()}` : h`<p class="mut" style="margin:0">No ${stage.toLowerCase()} results logged yet.</p>`}</div>`);
}

function wonOut() {
  const line = luckLine({ ...(week ? { from: addDays(today(), -6) } : {}), ...(stage === 'All' ? {} : { stage: stage.toLowerCase() }) }, week ? 'a week like this' : 'this', help('Normal is what random trading would win with your trade sizes. Under about 5% is rare but happens now and then: only look for a cause if it stays there for weeks.'));
  return h`<div class="tally"><div class="seg" role="group" aria-label="Trades won in">${[['7 days', true], ['All', false]].map(([name, w]) => h`<button aria-pressed="${week === w}" data-act="wonIn" data-arg="${w ? 1 : ''}">${name}</button>`)}</div>${line}</div>`;
}

// ---------------------------------------------------------------- the number on top, as a trading platform quotes it
const share = (v, base, d) => {
  if (!(base > 0)) return '';
  const p = (Math.abs(v) / base * 100).toFixed(d);
  return `${Number(p) ? (v < 0 ? '−' : '+') : ''}${p}%`;
};
const WAY = { up: '▲', down: '▼' };
const way = v => (WAY[word(v)] ? h`<i aria-hidden="true">${WAY[word(v)]}</i>` : '');      // nothing on a flat day
const chip = (v, pct, cls = '') => h`<span class="chip ${cls || word(v)}">${way(v)}${sg(v)}${pct ? h`<em>${pct}</em>` : ''}</span>`;
const unlogged = (x, now) => h`<span class="mut">${now ? 'Not logged yet' : 'Nothing logged'}</span> <button class="link" data-act="log" data-arg="${x.date}">Log results</button>`;

// The day's result is the big number. The percentage is of the balance those accounts opened the day with.
function pnlQuote(x, at, now) {
  const name = h`<p class="qname">P&amp;L ${help('What your accounts made or lost by trading, evals included. This isn’t money in your pocket yet.')}</p>`;
  const prev = DL.slice(0, at).findLast(has), before = prev ? h`<span class="mut">${niceW(prev.date)} <b class="${col(shown(prev))}">${sg(shown(prev))}</b></span>` : '';
  if (!has(x)) return h`${name}<p class="qbig mut">–</p><p class="qsub"><span>${unlogged(x, now)}</span>${now ? '' : before}</p>`;
  // an account whose log has an error has no opening balance: then the share would be of too little
  const t = shown(x), starts = results().get(x.date).rows.map(r => startOfDay(app.L.accounts.find(a => a.id === r.id), x.date)?.balance);
  const base = starts.every(b => b != null) ? starts.reduce((v, b) => v + b, 0) : 0;
  return h`${name}<p class="qbig ${col(t)}">${way(t)}${sg(t)}</p><p class="qsub">${base > 0 ? h`<span class="chip ${word(t)}">${share(t, base, 2)}</span><span class="mut">of ${usd(base)} balance</span>` : ''}${before}</p>`;
}

// The level is the big number, what the day did to it goes below. Trading has its own chip: buying always adds EV and would hide it.
function evQuote(x, now) {
  const base = x.total_ev - x.change, t = trade(x), buy = Math.round(x.buying), rest = Math.round(x.adjusted - x.expenses);
  return h`<p class="qname">Expected profit (EV) ${help('Expected value: what you have made so far, plus what your open accounts should still pay on average. It’s an estimate, not your balance. The % is of the level the day before.')}</p><p class="qbig">${usd(x.total_ev)}</p><p class="qsub">${
    logged(x) ? h`<span>${chip(t, Math.abs(t) > base ? '' : share(t, base, 1))} <span class="mut">EV from trading</span></span>` : h`<span>${unlogged(x, now)}</span>`}${
    buy ? h`<span>${chip(buy, '', 'buy')} <span class="mut">EV from buying ${pl(x.bought, 'account')}</span></span>` : ''}${
    rest ? h`<span class="mut">${sg(rest)} ${!Math.round(x.expenses) ? 'adjusted' : Math.round(x.adjusted) ? 'other' : 'other costs'}</span>` : ''}</p>`;
}

function valueOut(at, x, now) {
  const name = now ? 'Today' : niceW(x.date);
  // before today is logged there is nothing to tell yet, so the last logged day stays up
  const idle = now && !logged(x) && !x.bought && !x.expenses && !Math.round(x.adjusted), prev = idle && DL.slice(0, at).findLast(logged), m = prev || x;
  $('#dmhead').textContent = `${prev ? `Last logged, ${niceW(m.date)}` : name}, ${logged(m) ? `${sg(trade(m))} EV from trading` : 'not logged'}`;
  put($('#dmoved'), moved(m));
}

function dots(x) {
  const box = $('#ddots'), had = box.contains(document.activeElement);
  const some = DL.slice(win, win + SHOWN), top = Math.max(1, ...some.map(d => Math.abs(shown(d))));
  put(box, some.map(d => {
    const v = shown(d), z = v ? Math.round(5 + 17 * Math.min(1, Math.abs(v) / top)) : 3;
    const s = `${niceW(d.date)}: ${has(d) ? `${money() ? 'P&L' : 'EV from trading'} ${v ? `${word(v)} ${usd(Math.abs(v))}` : 'flat'}` : 'nothing logged'}${d.bought ? `, bought ${pl(d.bought, 'account')}` : ''}`;
    return h`<button class="${has(d) ? word(v) : 'empty'}" aria-label="${s}" ${tip(s)} aria-pressed="${d === x}" tabindex="${d === x ? 0 : -1}" data-act="day" data-arg="${d.date}"><i style="height:${z}px"></i>${d.bought && !money() ? h`<u></u>` : ''}</button>`;
  }));
  if (had) $('[aria-pressed=true]', box).focus({ preventScroll: true });
  const seen = win + SHOWN - 1 >= last();
  const ends = $('#dends');
  ends.style.width = `min(100%,${some.length * 56}px)`;      // as wide as the bars above it
  put(ends, DL.length === 1 ? '' : h`<span>${nice(DL[win].date)}</span>${seen ? h`<span>Today</span>` : h`<button class="link" data-act="day" data-arg="${today()}">Back to today</button>`}`);
}

const past = () => pastEv(hf === 'All' ? {} : { firm: hf });

function span() {      // the chosen dates, or why they can't be used
  let a, b = today();
  if (S.range === 'Custom') {
    a = S.ca; b = S.cb;
    if (!a || !b) return { err: 'Pick both dates.' };
    if (a > b) return { err: 'The first date is after the second. Swap them to see the chart.' };
  } else a = S.range === 'All time' ? '' : S.range === 'This year' ? today().slice(0, 4) + '-01-01' : addDays(today(), 1 - parseInt(S.range, 10));
  const start = past().days[0]?.date ?? D.days[0]?.date ?? a;
  if (a < start) a = start;
  if (b > today()) b = today();
  if (a > b) return { err: 'You had no accounts between these dates.' };
  return { a, b };
}

function growthOut() {
  $('#ddates').hidden = S.range !== 'Custom';
  const s = span(), P = past(), note = $('#dnote'), trading = mode === 'trading', own = days(hf === 'All' ? {} : { firm: hf }).days;
  const H = P.days.map((d, i) => ({ ...d, trading: own[i].trading }));       // the same days, one to one
  const a = trading && first > s.a ? first : s.a;       // trading is only known from the first logged day on
  const i0 = s.err || (trading && !first) ? -1 : H.findIndex(d => d.date >= a), all = i0 < 0 ? [] : H.slice(i0).filter(d => d.date <= s.b), from = i0 > 0 ? H[i0 - 1] : null;
  const head = (cls, amount, parts = '') => put($('#dsay'), h`<p class="qname">${trading ? 'EV from trading' : 'EV with buying'} ${help(trading ? 'What your results did to your expected profit, from your first logged day on. Buying is left out, because it always adds EV.' : 'How much your expected profit changed in this period, buying and expenses included.')}</p><p class="total ${cls}">${amount}</p>${parts}`);
  $('#derr').textContent = s.err || '';
  note.hidden = true;
  if (!all.length) {
    head('mut', '–');
    const bought = H.some(d => d.date <= s.b);
    return put($('#dchart'), s.err ? '' : h`<p class="mut">${trading && bought ? 'No results logged in this period.' : `Nothing bought${hf === 'All' ? '' : ` at ${hf}`} by then.`}</p>`);
  }
  const v = evLine(all, from, trading);
  if (trading) head(col(v.at(-1)), sg(v.at(-1)));
  else {
    const p = evParts(all, from, first);
    head('', sg(p.total), h`<p class="evparts">${first && s.b >= first ? h`<span>Trading <b class="${col(p.trading)}">${sg(p.trading)}</b></span>` : ''}<span>Buying <b class="b">${sg(p.buying)}</b></span>${p.expenses ? h`<span>Expenses <b>${sg(-p.expenses)}</b></span>` : ''}${p.rest ? h`<span>${p.name} <b>${sg(p.rest)}</b></span>` : ''}</p>`);
  }
  // weekends in which nothing happened are left out, like in the strip above
  const strip = new Set(DL.map(d => d.date)), kept = all.map((d, i) => i).filter(i => weekday(all[i]) || strip.has(all[i].date) || i === all.length - 1 || Math.abs(v[i + 1] - v[i]) >= 0.5);
  put($('#dchart'), evChart(kept.map(i => all[i]), [0, ...kept.map(i => v[i + 1])], trading, first ? DL[index()].date : null));
  if (trading) return;
  const notes = [], untabled = [...new Set(all.flatMap(d => d.untabled))].sort();
  if (all.some(d => d.estimated) && P.logged_from) notes.push(`Before ${nice(P.logged_from)} the path is assumed from your purchase, pass and payout dates.`);
  if (untabled.length) notes.push(`${untabled.join(' and ')} count at their cost, with no EV.`);
  note.textContent = notes.join(' ');
  note.hidden = !notes.length;
}

const press = (box, on) => document.querySelectorAll(`${box} button`).forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === on));
actions({
  dayView(v) { dayView(v); app.redraw(); },
  pnlStage(s) { stage = s; runOut(); $('#prun .head [aria-pressed=true]').focus({ preventScroll: true }); },
  wonIn(w) { week = !!w; runOut(); $('.won [aria-pressed=true]').focus({ preventScroll: true }); },
  allMoved() { allMoved = true; dayOut(); $(`#dtr li:nth-child(${TOP + 1}) .open`)?.focus(); },
  step(k) { pickDay(index() + Number(k)); },
  day(d) { pickDay(DL.findIndex(x => x.date === d)); },
  range(r) { S.range = r; press('#drange', r); keepUrl(); growthOut(); },
  evMode(m) {
    mode = m;
    try { localStorage.setItem('proproi-ev', m); } catch { /* private window: lasts until reload */ }
    press('#gmode', m); growthOut();
  },
  customDate(k, el) { S[k] = el.value; keepUrl(); growthOut(); },
  growFirm(_, el) { hf = el.value; growthOut(); },
});
document.addEventListener('click', e => {
  const d = S.page === 'Daily' && dayAt(e);
  const i = d ? DL.findIndex(x => x.date === d) : -1;
  if (i >= 0) pickDay(i);
});
addEventListener('keydown', e => {
  const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!k || S.page !== 'Daily' || !first || $('#dlg').open || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.target.matches?.('input,select')) return;
  e.preventDefault();
  pickDay(index() + k);
});

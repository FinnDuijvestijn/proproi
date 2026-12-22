// Did trading add or lose EV today, and what did buying add?

import { $, actions, fact, h, help, put, tip } from './html.js';
import { addDays, col, daysBetween, nice, niceW, pl, sg, usd, word } from './format.js';
import { RANGES, S, app, days, firms, freshValue, keepUrl, latestPlan, pastEv, planName, today, totals } from './state.js';
import { defaultPrice, targetOf } from '../core/ledger.js';
import { dayAt, growth } from './charts.js';

const SHOWN = 14;
const TOP = 5;              // accounts listed under What moved it before Show all
let allMoved = false;
let D, DL, first, win, pace = null, hf = 'All';     // DL: weekdays and any day with entries, from the first logged day; hf: firm on Growth

const active = d => d.logged || d.rows.length || d.expenses || Math.abs(d.change) >= 0.5;
const weekday = d => ![0, 6].includes(new Date(d.date).getUTCDay());
const last = () => DL.length - 1;
const index = () => { const i = S.day ? DL.findIndex(d => d.date === S.day) : -1; return i < 0 ? last() : i; };
const logged = d => d.logged || Math.abs(d.trading) >= 0.5;
const trade = d => Math.round(d.trading);
const arrow = k => h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${k < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function daily() {
  D = days(); first = D.first_logged;
  DL = first ? D.days.filter(d => d.date >= first && (weekday(d) || active(d) || d.date === today())) : [];
  win = Math.max(0, Math.min(index() - SHOWN + 1, last()));
  const start = D.days[0]?.date;
  if (!S.ca) { S.ca = addDays(today(), -29); S.cb = today(); }
  if (pace === null) pace = Math.min(40, Math.round(D.days.filter(d => d.date > addDays(today(), -90)).reduce((s, d) => s + d.bought, 0) / 3));
  const date = (k, label) => h`<label>${label} <input type="date" id="${k}" min="${start}" max="${today()}" value="${S[k]}" aria-describedby="derr" data-change="customDate" data-arg="${k}"></label>`;
  const hero = first ? h`<div class="hero"><button class="step" id="prev" aria-label="Previous day" data-act="step" data-arg="-1">${arrow(-1)}</button><div class="disc" id="disc"><div aria-live="polite" aria-atomic="true" id="dtext"></div><div class="mini" id="mini"></div></div><button class="step" id="next" aria-label="Next day" data-act="step" data-arg="1">${arrow(1)}</button></div>
  <div class="sumline" id="dsum"></div><div class="days" id="ddots" role="group" aria-label="Pick a day"></div><div class="dayends" id="dends"></div>`
    : h`<div class="hero"><div class="disc quiet"><div id="dtext"><p>Log today’s results to start your daily line</p></div></div></div>
  <div class="sumline"><p>Expected profit is <b>${usd(D.days.at(-1)?.total_ev ?? 0)}</b> today</p><button class="log" data-act="log" style="margin-top:14px">Log results</button></div>`;
  const id = latestPlan().id;
  return h`<h1 class="sr">Daily EV</h1>${hero}
  <section><div class="head"><h2>Growth</h2><div class="segs"><div class="seg" id="gfirm" role="group" aria-label="Firm">${['All', ...firms()].map(x => h`<button aria-pressed="${hf === x}" data-act="growFirm" data-arg="${x}">${x === 'All' ? 'All firms' : x}</button>`)}</div><div class="seg rng" id="drange" role="group" aria-label="Date range">${RANGES.map(x => h`<button aria-pressed="${S.range === x}" data-act="range" data-arg="${x}">${x}</button>`)}</div></div></div>
  <div class="dates" id="ddates">${date('ca', 'From')}${date('cb', 'To')}</div>
  <div class="panel"><p id="dsay" class="say" aria-live="polite"></p><p id="derr" class="l" role="alert" style="margin:0"></p><div id="dchart"></div><p class="note" id="dnote" hidden></p></div></section>
  <section class="two"><div><div class="head"><h2>What moved it</h2><span class="mut" id="dmhead"></span></div><div class="panel" id="dmoved"></div></div>
  <div><div class="head"><h2>Buying pace</h2><span class="mut" id="dphead"></span></div><div class="panel"><div id="dpace"></div><div class="ctrl one"><label>If I bought <span id="pn"></span> a month<input type="range" min="0" max="40" value="${pace}" data-on="pace"></label></div><p class="say" style="margin:10px 0 0"><span id="pout"></span> ${help(`Starts at your pace over the last 90 days. An average, not a promise. After the price, with random trading, on ${planName(app.T.plan(id))} cashing out at ${usd(targetOf(app.T, app.L.settings, id))}.`)}</p></div></div></section>`;
}

export function dailyOut() { if (first) dayOut(); else quiet(); growthOut(); }

function quiet() { put($('#dmoved'), h`<p class="mut" style="margin:0">Nothing logged yet.</p>`); }

function pickDay(i) {
  i = Math.max(0, Math.min(last(), i));
  allMoved = false;
  S.day = i === last() ? null : DL[i].date;
  if (i < win) win = i;
  if (i > win + SHOWN - 1) win = i - SHOWN + 1;
  keepUrl(); dayOut(); growthOut();
}

// "+$120 from trading, +$300 from buying, −$50 from adjustments", leaving out what didn't happen
function parts(d) {
  const all = [[d.trading, 'from trading', col(d.trading)], [d.buying, 'from buying', 'b'], [d.adjusted, 'from adjustments', 'adj'], [-d.expenses, 'in expenses', 'adj']];
  const some = all.filter(([v]) => Math.round(v));
  return some.length > 1 || (some.length === 1 && some[0][1] !== 'from trading') ? some.map(([v, t, c], i) => h`${i ? ', ' : ''}<span class="${c}">${sg(v)}</span> ${t}`) : h`&nbsp;`;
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

function dayOut() {
  const at = index(), x = DL[at], t = trade(x), all = Math.round(x.change), now = x.date === today(), disc = $('#disc'), mini = $('#mini'), has = logged(x);
  disc.className = 'disc ' + (has ? word(t) : now && !x.bought ? 'quiet compact' : 'quiet');
  disc.style.setProperty('--glow', t ? (0.22 + 0.5 * Math.min(1, Math.abs(t) / 700)).toFixed(2) : 0.1);
  const name = now ? 'Today' : niceW(x.date);
  put($('#dtext'), has ? h`<strong class="${sg(t).length > 7 ? 'long' : ''}">${sg(t)}</strong><span>Trading ${word(t)}</span><small>${name}</small>`
    : h`<span>${now ? 'Not logged yet' : 'Nothing logged'}</span><small>${name}</small><button class="link" data-act="log" data-arg="${x.date}">Log results</button>`);
  mini.classList.toggle('show', !!x.bought);
  mini.setAttribute('aria-hidden', !x.bought);
  put(mini, x.bought ? h`<strong>${sg(x.buying)}</strong><span>bought ${pl(x.bought, 'account')}</span>` : '');
  put($('#dsum'), h`<p>Expected profit <b class="${Math.round(x.adjusted) ? '' : col(all)}">${all ? `${word(all)} ${usd(Math.abs(all))}` : 'unchanged'}</b> ${all ? 'to' : 'at'} <b>${usd(x.total_ev)}</b></p><p class="mut">${parts(x)}</p>`);
  for (const [id, off] of [['#prev', !at], ['#next', at === last()]]) $(id).setAttribute('aria-disabled', off);
  const built = totals({ to: x.date }).buffered.ev;
  if (Math.round(built)) $('#dsum').append(Object.assign(document.createElement('p'), { className: 'mut', textContent: `${usd(built)} of it sits in accounts ready to pay` }));
  const box = $('#ddots'), had = box.contains(document.activeElement);
  put(box, DL.slice(win, win + SHOWN).map(d => {
    const v = trade(d), z = v ? Math.round(9 + 9 * Math.min(1, Math.abs(v) / 600)) : 7;
    const s = `${niceW(d.date)}: ${logged(d) ? `trading ${v ? `${word(v)} ${usd(Math.abs(v))}` : 'flat'}` : 'nothing logged'}${d.bought ? `, bought ${pl(d.bought, 'account')}` : ''}`;
    return h`<button class="${logged(d) ? word(v) : 'empty'}" aria-label="${s}" ${tip(s)} aria-pressed="${d === x}" tabindex="${d === x ? 0 : -1}" data-act="day" data-arg="${d.date}"><i style="width:${z}px;height:${z}px"></i>${d.bought ? h`<u></u>` : ''}</button>`;
  }));
  if (had) $('[aria-pressed=true]', box).focus({ preventScroll: true });
  const seen = win + SHOWN - 1 >= last();
  put($('#dends'), DL.length === 1 ? '' : h`<span>${nice(DL[win].date)}</span>${seen ? h`<span>Today</span>` : h`<button class="link" data-act="day" data-arg="${today()}">Back to today</button>`}`);
  // before today is logged there is nothing to tell yet, so the last logged day stays up
  const idle = now && !has && !x.bought && !x.expenses && !Math.round(x.adjusted), prev = idle && DL.slice(0, at).findLast(logged), m = prev || x;
  $('#dmhead').textContent = `${prev ? `Last logged, ${niceW(m.date)}` : name}, ${logged(m) ? `${sg(trade(m))} from trading` : 'not logged'}`;
  put($('#dmoved'), moved(m));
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
  const when = (from, clipped) => (from === b ? (b === today() ? 'Today' : `On ${nice(from)}`) : b < today() ? `From ${nice(from)} to ${nice(b)}` : clipped || S.range === 'Custom' ? `Since ${nice(from)}` : S.range === 'This year' ? 'This year' : S.range === 'All time' ? 'Since you started' : `In the last ${S.range}`);
  return { a, b, when, len: daysBetween(a, b) + 1 };
}

function growthOut() {
  $('#ddates').hidden = S.range !== 'Custom';
  const s = span(), e = s.err || '', say = $('#dsay');
  $('#derr').textContent = e;
  say.hidden = !!e;
  put($('#dchart'), '');
  if (e) {
    $('#dphead').textContent = '';
    put($('#dpace'), h`<p class="mut" style="margin:0 0 20px">Pick a valid date range to see what you bought.</p>`);
    return paceOut();
  }
  const { a, b, when, len } = s, P = past(), total = (l, k) => l.reduce((v, d) => v + d[k], 0);
  const i0 = P.days.findIndex(d => d.date >= a), L = i0 < 0 ? [] : P.days.slice(i0).filter(d => d.date <= b), from = i0 > 0 ? P.days[i0 - 1] : null;
  const note = $('#dnote');
  note.hidden = true;
  if (!L.length) put(say, h`<span class="mut">Nothing bought${hf === 'All' ? '' : ` at ${hf}`} by then.</span>`);
  else {
    const buy = Math.round(total(L, 'buying')), cost = Math.round(total(L, 'expenses'));
    const t = Math.round(L.at(-1).actual - (from?.actual ?? 0) - (L.at(-1).expected - (from?.expected ?? 0)));
    put(say, h`${when(a, false)}, buying added <b class="b">${buy ? usd(buy) : 'nothing'}</b> and trading ${t ? h`${t > 0 ? 'added' : 'lost'} <b class="${col(t)}">${usd(Math.abs(t))}</b>` : 'broke even'}.${
      cost ? h` <span class="mut">Expenses cost ${usd(cost)}.</span>` : ''}`);
    put($('#dchart'), growth(L, first ? DL[index()].date : null, from, P.logged_from));
    const notes = [], untabled = [...new Set(L.flatMap(d => d.untabled))].sort();
    if (L.some(d => d.estimated) && P.logged_from) notes.push(`Before ${nice(P.logged_from)} the path is assumed from your purchase, pass and payout dates.`);
    if (untabled.length) notes.push(`${untabled.join(' and ')} count at their cost, with no EV.`);
    note.textContent = notes.join(' ');
    note.hidden = !notes.length;
  }
  const all = D.days.filter(d => d.date >= a && d.date <= b), c = total(all, 'bought');
  $('#dphead').textContent = when(a, a === D.days[0]?.date);
  put($('#dpace'), h`<dl class="facts">${fact('Bought', c, len < 28 || !c ? 'in this range' : `about ${+(c / len * 30).toFixed(1)} a month`)}${fact('Spent', usd(total(all, 'paid')))}${fact('EV added', usd(total(all, 'added')))}</dl>`);
  paceOut();
}
function paceOut() {
  const id = latestPlan().id, price = defaultPrice(app.L, id), ev = freshValue(id, targetOf(app.T, app.L.settings, id));
  put($('#pn'), h`<b>${pl(pace, 'account')}</b>`);
  put($('#pout'), pace ? h`About <b class="b">${sg(pace * (ev - price))}</b> expected per month, for <b>${usd(pace * price)}</b> spent.` : 'Nothing bought, so nothing added.');
}

actions({
  allMoved() { allMoved = true; dayOut(); $(`#dtr li:nth-child(${TOP + 1}) .open`)?.focus(); },
  step(k) { pickDay(index() + Number(k)); },
  day(d) { pickDay(DL.findIndex(x => x.date === d)); },
  range(r) {
    S.range = r;
    document.querySelectorAll('#drange button').forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === r));
    keepUrl(); growthOut();
  },
  customDate(k, el) { S[k] = el.value; keepUrl(); growthOut(); },
  pace(_, el) { pace = Number(el.value); paceOut(); },
  growFirm(f) {
    hf = f;
    document.querySelectorAll('#gfirm button').forEach(b => b.setAttribute('aria-pressed', b.dataset.arg === f));
    growthOut();
  },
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

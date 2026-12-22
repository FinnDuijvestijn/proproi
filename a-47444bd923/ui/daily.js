// Two looks at one day. P&L: what each account made or lost. EV: what everything should end at, and what moved it.

import { $, actions, h, help, put } from './html.js';
import { addDays, col, niceW, odds, pl, sg, usd } from './format.js';
import { S, app, days, firms, keepUrl, results, today } from './state.js';
import { startOfDay } from '../core/changes.js';
import { runningResults } from '../core/daily.js';
import { luck, trades } from '../core/luck.js';
import { ic } from './icons.js';
import { PAST, amount, box, foot, iconButton, item, list, rangeBar, seg, title, who, wide } from './parts.js';
import { dayBars, lineChart, markBar, width } from './charts.js';
import { allParts, datesSheet, growth, modeSeg, trading } from './growth.js';
import { strip } from './bars.js';

const SHOWN = 14, TOP = 5;
let view = 'P&L', D, DL, first, allMoved = false;         // DL: weekdays and any day with entries, from the first logged day
try { if (localStorage.getItem('proproi-daily') === 'EV') view = 'EV'; } catch { /* private window */ }
export function dayView(v) {
  view = v;
  try { localStorage.setItem('proproi-daily', v); } catch { /* private window: lasts until reload */ }
}
const money = () => view === 'P&L';
const active = d => d.logged || d.rows.length || d.expenses || Math.abs(d.change) >= 0.5;
const weekday = d => ![0, 6].includes(new Date(d.date).getUTCDay());
const last = () => DL.length - 1;
const index = () => { const i = S.day ? DL.findIndex(d => d.date === S.day) : -1; return i < 0 ? last() : i; };
const traded = d => d.logged || Math.abs(d.trading) >= 0.5;
const shown = d => (money() ? Math.round(results().get(d.date)?.total ?? 0) : Math.round(d.trading));
const has = d => (money() ? results().has(d.date) : traded(d));

export function daily() {
  D = days(); first = D.first_logged;
  DL = first ? D.days.filter(d => d.date >= first && (weekday(d) || active(d) || d.date === today())) : [];
  const views = seg([['P&L', 'P&L'], ['EV', 'EV']], view, 'dayView', 'Show'), cal = first ? h`<label class="round calpick">${ic('cal', 22)}<input type="date" aria-label="Pick a day" min="${first}" max="${today()}" value="${S.day ?? today()}" data-change="pickDay"></label>` : h`<span class="round"></span>`;
  const head = wide() ? h`<header class="tab"><h1>Daily</h1><div style="width:200px">${views}</div></header>` : h`<h1 class="sr">Daily</h1><header class="top">${iconButton('left', 'Back', 'back')}<div style="width:168px">${views}</div>${cal}</header>`;
  if (!first) return h`${head}<div class="say" style="padding-top:18vh"><h1>No results yet</h1><p>Log today’s results to see what your trading does.</p><button type="button" class="main" data-act="log">Log results</button></div>`;
  const nav = h`<div class="daynav">${iconButton('left', 'Previous day', 'dayStep', -1)}<span id="dname"></span>${iconButton('right', 'Next day', 'dayStep', 1)}${wide() ? cal : ''}</div>`, left = h`<div class="hero mid" id="dhero" aria-live="polite" aria-atomic="true"></div><div id="dbars"></div>`;
  if (wide()) return h`${head}<div class="g21"><div>${nav}${left}<div id="dall"></div></div><div><div class="box" id="dbody"></div><div class="box" id="dfrom"></div></div></div>${foot}`;
  return h`${head}${nav}${left}<div id="dbody"></div><div id="dall"></div><div id="dfrom"></div>${foot}`;
}
export function dailyOut() { if (first) { dayOut(); if (money()) runOut(); else { growOut(); madeOf(); } } }

// ---------------------------------------------------------------- the number of the day
const share = (v, base, d) => (base > 0 ? `${v < 0 ? '−' : '+'}${(Math.abs(v) / base * 100).toFixed(d)}%` : '');
function hero(x) {
  const now = x.date === today();
  $('#dname').textContent = now ? 'Today' : niceW(x.date);
  if (money()) {
    if (!has(x)) return put($('#dhero'), h`<p class="big">${now ? 'Not logged' : 'No results'}</p><p class="sub">${now ? 'Add today’s results when you’re done' : 'A result added later counts from this day'}</p>`);
    // an account whose log has an error has no opening balance: then the share would be of too little
    const t = shown(x), starts = results().get(x.date).rows.map(r => startOfDay(app.L.accounts.find(a => a.id === r.id), x.date)?.balance);
    const base = starts.every(b => b != null) ? starts.reduce((s, b) => s + b, 0) : 0;
    return put($('#dhero'), h`<p class="big ${col(t)}">${sg(t)}</p><p class="sub">${base > 0 ? `${share(t, base, 2)} of ${usd(base)}` : 'for the day'}</p>`);
  }
  const base = x.total_ev - x.change, t = Math.round(x.trading), buy = Math.round(x.buying), rest = Math.round(x.adjusted - x.expenses);
  put($('#dhero'), h`<p class="lab">Expected profit ${help('What you have made so far, plus what your open accounts should still pay on average. It’s an estimate, not your balance. The % is of the level the day before.')}</p><p class="big">${usd(x.total_ev)}</p><p class="sub">${
    traded(x) ? h`${amount(t)} ${t && Math.abs(t) <= base ? share(t, base, 1) : ''} from trading` : now ? 'Not logged yet' : 'Nothing logged'}</p>${
    buy ? h`<p class="sub"><b class="b">${sg(buy)}</b> from buying ${pl(x.bought, 'account')}</p>` : ''}${rest ? h`<p class="sub">${sg(rest)} ${!Math.round(x.expenses) ? 'adjusted' : Math.round(x.adjusted) ? 'other' : 'other costs'}</p>` : ''}`);
}

function dayOut() {
  const at = index(), x = DL[at], win = Math.max(0, at - SHOWN + 1), some = DL.slice(win, win + SHOWN);
  for (const [k, off] of [[-1, !at], [1, at === last()]]) $(`[data-act=dayStep][data-arg="${k}"]`).setAttribute('aria-disabled', off);
  hero(x);
  strip(x.date);
  put($('#dbars'), dayBars('bars', {
    W: width('#dbars'),     days: some.map(d => ({ date: d.date, v: shown(d), has: has(d), bought: !money() && d.bought })), picked: x.date,
    on: i => { hero(some[i ?? at - win]); markBar('bars', i ?? at - win); }, done: i => pickDay(win + i), step: k => { pickDay(index() + k); $('[data-chart=bars]').focus({ preventScroll: true }); },
    label: `${money() ? 'P&L' : 'EV from trading'} of the last ${some.length} trading days`,
  }));
  // before today is logged there is nothing to tell yet, so the last logged day stays up
  const d = has(x) || active(x) ? x : x.date === today() && DL.slice(0, at).findLast(has);
  put($('#dbody'), money() ? pnls(x, d && has(d) ? d : null) : moved(d || x, d && d !== x));
}
function pickDay(i) {
  i = Math.max(0, Math.min(last(), i));
  allMoved = false;
  S.day = i === last() ? null : DL[i].date;
  keepUrl(); dayOut();
}

// ---------------------------------------------------------------- trades won against what no edge at all would win
let judged, of;             // every trade with its win chance, worked out once per ledger
const tradeList = () => { if (of !== app.L) { judged = trades(app.L); of = app.L; } return judged; };
function won(filter) {
  const x = luck(tradeList(), filter);
  if (!x.n) return null;
  const normal = x.normal < 1 ? Math.max(0.1, Math.round(x.normal * 10) / 10) : Math.round(x.normal);
  return { text: h`<b>${x.won} of ${x.n} won</b> normal is ${normal}`, rare: x.won < normal && x.n >= 5 ? odds(x.chance) : '' };
}

function pnls(x, d) {
  if (!d) return h`<div class="pad16"><button type="button" class="second" data-act="log" data-arg="${x.date}">Add results for ${x.date === today() ? 'today' : niceW(x.date)}</button></div>`;
  const { rows, total } = results().get(d.date), top = Math.max(...rows.map(r => Math.abs(r.pnl)), 1), w = won({ from: d.date, to: d.date });
  return h`${title(d === x ? 'By account' : niceW(d.date), d === x ? (w ? h`<span>${w.text}</span>` : '') : amount(total))}${list(rows.map(r => h`<button type="button" class="pnl" data-act="account" data-arg="${r.id}"><span>${who(r.firm, r.label)}</span><span class="bar" aria-hidden="true"><i style="width:${(Math.abs(r.pnl) / top * 100).toFixed(1)}%;background:var(--${r.pnl < 0 ? 'loss' : 'gain'})"></i></span>${amount(r.pnl)}</button>`))}${
    w?.rare ? h`<p class="note">${w.rare} chance of a day like this or worse.</p>` : ''}`;
}

function moved(d, before) {
  const now = r => (r.phase === 'busted' ? 'Busted' : r.phase === 'retired' ? 'Closed' : r.unvalued ? 'Can’t be valued' : `${r.passed ? 'Passed, now' : 'Now'} worth ${usd(r.ev)}`);
  const by = k => d.rows.filter(r => Math.abs(r[k]) >= 0.5).sort((a, b) => Math.abs(b[k]) - Math.abs(a[k])), rows = by('trading'), fixed = by('adjusted');
  const row = (r, k, say) => item({ name: who(r.firm, r.label), small: say, value: k === 'trading' ? amount(r[k]) : sg(r[k]), act: 'account', arg: r.id });
  const out = [
    ...(allMoved ? rows : rows.slice(0, TOP)).map(r => row(r, 'trading', `${r.payout ? `Paid you ${usd(r.payout)}. ` : ''}${now(r)}`)),
    rows.length > TOP && !allMoved ? h`<button type="button" class="all" data-act="allMoved">Show all ${rows.length}</button>` : '',
    d.bought ? item({ name: `Bought ${pl(d.bought, 'account')}`, small: `${usd(d.added)} EV for ${usd(d.paid)}`, value: h`<span class="b">${sg(d.buying)}</span>` }) : '',
    ...fixed.map(r => row(r, 'adjusted', 'Adjustment, not trading')),
    d.expenses ? item({ name: 'Expenses', value: sg(-d.expenses) }) : '',
  ].filter(Boolean);
  return h`${title('What moved it', before ? h`<span>last logged, ${niceW(d.date)}</span>` : '')}${out.length ? list(out) : h`<p class="note" style="padding-top:0">${d.logged ? 'No account changed value.' : 'No results logged.'}</p>`}${
    rows.length && d.still && (allMoved || rows.length <= TOP) ? h`<p class="note">${pl(d.still, 'other account')} didn’t move.</p>` : ''}${d.unvalued ? h`<p class="note">An account couldn’t be valued on this day, so its change isn’t counted as trading.</p>` : ''}`;
}

// ---------------------------------------------------------------- all time
const STAGES = ['All', 'Eval', 'Funded'], ENOUGH = 20;      // days before it says anything about luck
let stage = 'All', week = true;
function runOut() {
  const L = runningResults(results(), stage === 'All' ? null : stage.toLowerCase()), end = L.at(-1);
  const says = !end ? '' : L.length < ENOUGH ? `Too early to tell luck from skill: ${L.length} of ${ENOUGH} days` : Math.abs(end.total) <= end.luck ? 'Luck alone could do this' : end.total > 0 ? 'Better than luck usually does' : 'Worse than luck usually does';
  const pts = end ? [{ date: L[0].date, total: 0 }, ...L] : [];
  const w = won({ ...(week ? { from: addDays(today(), -6) } : {}), ...(stage === 'All' ? {} : { stage: stage.toLowerCase() }) });
  put($('#dall'), h`${title('All time', h`<div style="width:216px">${seg(STAGES.map(s => [s, s]), stage, 'pnlStage', 'Stage')}</div>`)}${end ? h`<div class="hero"><p class="big n34" id="dtot"></p><p class="sub" id="dsay"></p></div><div id="dline"></div><div class="won"><span>${w ? h`${w.text}` : 'No trades'}${help('Normal is what random trading would win with your trade sizes. Under about 5% is rare but happens now and then: only look for a cause if it stays there for weeks.')}${w?.rare ? h`<br>${w.rare} chance of this or worse` : ''}</span>${seg([['1', '7 days'], ['', 'All']], week ? '1' : '', 'wonIn', 'Trades won in')}</div>` : h`<p class="note" style="padding-top:0">No ${stage.toLowerCase()} results logged yet.</p>`}`);
  if (!end) return;
  const say = i => { const p = i === null ? end : pts[i]; const el = $('#dtot'); el.textContent = sg(p.total); el.className = `big n34 ${col(p.total)}`; $('#dsay').textContent = i === null ? says : `by ${niceW(p.date)}`; };
  put($('#dline'), lineChart('all', { W: width('#dline'), dates: pts.map(p => p.date), lines: [{ v: pts.map(p => p.total), colour: end.total < 0 ? 'loss' : 'gain' }], H: 206, on: say, label: `All results added up, ${sg(end.total)}` }));
  say(null);
}
let firm = 'All';            // the firm in this chart only
function growOut() {
  const g = growth(firm === 'All' ? {} : { firm }), pick = h`<label class="lnk pickfirm">${firm === 'All' ? 'All firms' : firm}${ic('down', 16, { w: 2 })}<select aria-label="Firm in this chart" data-change="growFirm">${['All', ...firms()].map(f => h`<option value="${f}" ${f === firm ? h`selected` : ''}>${f === 'All' ? 'All firms' : f}</option>`)}</select></label>`;
  put($('#dall'), h`${title('EV over time', pick)}<div class="pad16" style="padding:0 16px"><div class="gmode">${modeSeg()}</div></div>${g.none ? h`<p class="empty">${g.none}</p>` : h`<div class="hero" style="padding-top:14px"><p class="big n34" id="gtot"></p><p class="sub" id="gsay"></p></div>${trading() ? '' : partsRow(g.parts())}<div id="gline"></div>`}<div class="ctl">${rangeBar('growRange')}${iconButton('cal', 'Custom dates', 'growDates')}</div>${g.notes ? h`<p class="note" style="padding-top:4px">${g.notes}</p>` : ''}`);
  if (g.none) return;
  const end = g.pts.at(-1), say = i => {
    const p = i === null ? end : g.pts[i], el = $('#gtot');
    el.textContent = sg(p.v); el.className = `big n34 ${trading() ? col(p.v) : ''}`;
    $('#gsay').textContent = `${trading() ? 'from trading' : 'with buying'}, ${i === null ? PAST[S.range] : `by ${niceW(p.date)}`}`;
  };
  put($('#gline'), lineChart('grow', { W: width('#gline'), H: 210, dates: g.pts.map(p => p.date), lines: [{ v: g.pts.map(p => p.v), colour: !trading() ? 'ink' : end.v < 0 ? 'loss' : 'gain' }], on: say, label: `Expected profit ${trading() ? 'from trading' : 'with buying'}, ${sg(end.v)}` }));
  say(null);
}
const partRows = p => [['Trading', p.trading, col(p.trading)], ['Buying', p.buying, 'b'], ['Expenses', -p.expenses, ''], [p.name, p.rest, '']].filter(r => Math.round(r[1]));
const partsRow = p => h`<div class="made">${partRows(p).map(([name, v, cls]) => h`<span><small>${name}</small><b class="${cls}">${sg(v)}</b></span>`)}</div>`;
function madeOf() {
  const p = allParts();
  put($('#dfrom'), h`${title('Where it came from', h`<span>all time</span>`)}${list(partRows(p).map(([name, v, cls]) => item({ name, value: h`<span class="${cls}">${sg(v)}</span>` })))}`);
}

actions({
  dayView(v) { dayView(v); app.redraw(); },
  dayStep(k) { pickDay(index() + Number(k)); },
  pickDay(_, el) { const i = el.value ? DL.findLastIndex(d => d.date <= el.value) : -1; if (i >= 0) pickDay(i); },
  growFirm(_, el) { firm = el.value; growOut(); },
  growRange(r) { S.range = r; keepUrl(); growOut(); $('#dall .rng [aria-pressed=true]').focus({ preventScroll: true }); },
  growDates() { datesSheet(true); },
  allMoved() { allMoved = true; dayOut(); },
  pnlStage(s) { stage = s; runOut(); $('#dall .title [aria-pressed=true]').focus({ preventScroll: true }); },
  wonIn(w) { week = !!w; runOut(); $('#dall .won [aria-pressed=true]').focus({ preventScroll: true }); },
});

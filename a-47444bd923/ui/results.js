// Insights, Results: which firms and account types pay, how evals turn into payouts, and how lucky it has been.

import { $, actions, dot, h, help, put } from './html.js';
import { month, near, pc, pl, sg, usd } from './format.js';
import { S, app, planName, scope, since, sizes, totals } from './state.js';
import { box, chips, foot, grid, item, list, pushHead, seg, tabHead, title, wide } from './parts.js';
import { bell, monthBars, spreadBars, targetCurve, width } from './charts.js';

const tools = r => r.firm === 'Tools', typeName = r => (!r.firm ? 'Not named' : tools(r) ? r.type : `${r.firm} ${r.type}`), firmName = r => r.firm || 'Not named';
const sorted = l => [...l.filter(r => !tools(r)), ...l.filter(tools)];
const signed = v => h`<span class="${v >= 0 ? 'g' : 'l'}">${sg(v)}</span>`;
export const insightTabs = on => (wide() ? '' : h`<div class="pad16" style="padding:4px 16px 0">${seg([['Results', 'Results'], ['Plan', 'Plan']], on, 'swap', 'Insights')}</div>`);

function data() {
  const f = scope(), p = totals({ ...f, ...since() });
  // what a row's open accounts are worth now; not for a shorter period, where it would mix time spans
  const open = same => (S.per === 'All' ? r => p.open.filter(a => same(a, r)).reduce((s, a) => s + a.ev, 0) : () => 0);
  return { p, byFirm: open((a, r) => a.firm === r.firm), byType: open((a, r) => a.firm === r.firm && a.type === r.type), guessed: p.by_type.reduce((s, r) => s + r.guessed_payouts, 0) };
}
const back = r => (tools(r) ? '' : r.roi === null ? 'nothing spent' : `${pc(r.roi)} return`);

// ---------------------------------------------------------------- tables
const COLS = ['Bought', 'Spent', 'Paid out', 'Profit', 'Return', 'Still open', 'Payouts', 'Cost each'];
const dash = { v: '–', cls: 'mut' };
const bigTable = (label, first, l, name, open, star) => grid(label, [first, ...COLS], sorted(l).map(r => ({ cells: [h`<b>${dot(r.firm || 'Tools')}${name(r)}</b>`, r.bought + r.expenses, usd(r.spent), usd(r.received), h`<b>${signed(r.profit)}</b>`, tools(r) || r.roi === null ? dash : pc(r.roi), open(r) >= 1 ? usd(open(r)) : dash, tools(r) ? dash : `${r.payouts}${star && r.guessed_payouts ? '*' : ''}`, tools(r) || !r.payouts ? dash : usd(r.cost_per_payout)] })));
const firmCard = (l, open) => h`<div class="card firms"><div class="fr hd"><span>Firm</span><span>Spent</span><span>Paid out</span><span>Profit</span></div>${sorted(l).map(r => h`<div class="fr"><b>${dot(r.firm || 'Tools')}${firmName(r)}</b><span>${usd(r.spent)}</span><span>${usd(r.received)}</span><b>${signed(r.profit)}</b>${tools(r) ? '' : h`<small>${open(r) >= 1 ? `${usd(open(r))} still open` : ''}</small><small>${back(r)}</small>`}</div>`)}</div>`;
const guessNote = n => (n ? h`<p class="note">* The plan of the older Lucid funded accounts was guessed when they were imported, so ${pl(n, 'payout')} may belong to another Lucid type.</p>` : '');

// ---------------------------------------------------------------- from eval to payout
function funnel(f) {
  const { eval: e, instant: a } = f, evals = e.bought || e.passed, alpha = a.bought || a.open;
  const bars = (top, rows) => rows.map(([v, name, note]) => h`<div class="fun"><div class="ends"><b>${v} ${name}</b><small>${note}</small></div><span class="run"><i style="width:${(v / Math.max(top, 1) * 100).toFixed(1)}%"></i></span></div>`);
  if (!evals && !alpha) return h`<p class="mut">Nothing bought of this kind.</p>`;
  if (!evals) return h`${bars(a.bought, [[a.bought, 'bought', `${a.open} still open`], [a.paid, 'got paid', pl(a.payouts, 'payout')], [a.busted, 'busted', `of ${a.bought} bought`]])}`;
  return h`${bars(Math.max(e.bought, e.passed), [[e.bought, 'bought', `${e.open} still open`], [e.passed, 'passed', `of ${e.finished} finished`], [e.paid, 'got paid', `of ${e.funded_finished} finished, ${pl(e.payouts, 'payout')}`]])}${alpha && S.firm === 'All' ? h`<p class="under">Alpha has no eval: ${a.bought} bought, ${a.paid} got paid, ${a.busted} busted, ${a.open} open</p>` : ''}`;
}

// ---------------------------------------------------------------- luck
function luckCard(l) {
  const e = l.eval, a = l.instant, mid = app.L.accounts.some(x => x.entered && x.states.at(-1)?.phase === 'eval');
  if (!e && !a) return h`<p class="mut">Luck shows up once accounts have finished.</p>`;
  const say = !e ? '' : e.chance_this_or_more < 0.1 ? 'Luckier than random' : e.chance_this_or_fewer < 0.1 ? 'Unluckier than random' : Math.abs(e.actual - e.expected) <= e.sd / 2 ? 'Right on average' : e.actual > e.expected ? 'A little lucky' : 'A little unlucky';
  return h`${e ? h`<div class="ends"><b style="white-space:nowrap">${say}</b><small>${e.actual} of ${e.finished} passed, normal is ${Math.round(e.expected)}</small></div><div id="rbell" style="margin-top:12px"></div>` : ''}${a ? h`<div class="ends ${e ? 'under' : ''}"><b style="white-space:nowrap">Alpha${help(`${a.paid} of ${a.accounts} accounts got paid so far. Random trading would get about ${a.expected.toFixed(1)} paid in the end. From where they stand now, yours should reach about ${a.now.toFixed(1)}.`)}</b><small>${a.paid} of ${a.accounts} paid, normal is ${a.expected.toFixed(1)}</small></div>` : ''}${mid && e ? h`<p class="under">Your open evals are counted as part of the ones you bought.</p>` : ''}`;
}

export function results() {
  const { p, byFirm, byType, guessed } = data(), any = p.by_firm.length, z = sizes(scope());
  const best = p.by_firm.filter(r => r.spent > 0 && r.received > 0).sort((a, b) => b.roi - a.roi)[0], top = p.by_type.filter(r => !tools(r)).sort((a, b) => b.profit - a.profit)[0];
  const kind = S.type !== 'All' ? S.type : S.firm === 'Alpha' ? 'Alpha' : 'Lucid Flex 50K';
  const hero = h`<div class="hero" style="padding-top:${wide() ? 4 : 20}px">${best ? h`<p class="lab">${best.firm} returned</p><p class="big ${best.received >= best.spent ? 'g' : 'l'}">${usd(best.received / best.spent * 100)}</p><p class="sub">for every $100 you spent</p>` : h`<h2 class="big22">${any ? 'No payouts here yet' : 'Nothing bought in this period'}</h2>`}${S.per === 'All' ? '' : h`<p class="sub">Payouts can come months after the purchase, so short periods can mislead.</p>`}</div>`;
  const sizeRow = z ? item({ name: 'Payout sizing', small: sizeLine(z), act: 'go', arg: 'Sizing' }) : '';
  const months = box(h`${title('Month by month', h`<span id="rm"></span>`)}<div class="in" id="rmonths"></div><div class="key"><span><i class="dot" style="background:var(--gain)"></i>Paid out</span><span><i class="dot" style="background:var(--loss)"></i>Spent</span></div>`);
  const ev = box(h`${title('From eval to payout', h`<span>${kind}${wide() ? '' : ', all time'}</span>`)}<div class="card">${funnel(p.funnel)}</div>`), lk = box(h`${title('Luck so far', h`<span>all time</span>`)}<div class="card">${luckCard(p.luck)}</div>`);
  const head = h`${tabHead(wide() ? 'Results' : 'Insights', ['firm', 'type', 'per'])}${insightTabs('Results')}${chips(['firm', 'type', 'per'])}${hero}`;
  if (wide()) return h`${head}<div class="g21 r"><div>${any ? h`${title('By firm')}${bigTable('Results by firm', 'Firm', p.by_firm, firmName, byFirm)}${title('By account type')}${bigTable('Results by account type', 'Type', p.by_type, typeName, byType, true)}${guessNote(guessed)}` : ''}${sizeRow ? list([sizeRow]) : ''}</div><div>${ev}${lk}${months}</div></div>${foot}`;
  return h`${head}<div style="height:8px"></div>${any ? firmCard(p.by_firm, byFirm) : ''}${any || z ? list([any ? item({ name: 'By account type', small: top?.profit > 0 ? `Best: ${typeName(top)}, ${sg(top.profit)}` : pl(p.by_type.length, 'type'), act: 'go', arg: 'Types' }) : '', sizeRow]) : ''}${months}${ev}${lk}${foot}`;
}
export function resultsOut() {
  const { p } = data(), rows = p.by_month, e = p.luck.eval;
  const say = i => { const r = i === null ? null : rows[i]; put($('#rm'), r ? h`${month(r.month)} ${r.month.slice(0, 4)} <b class="${r.profit >= 0 ? 'g' : 'l'}">${sg(r.profit)}</b>` : ''); };
  put($('#rmonths'), rows.length ? monthBars('months', { W: width('#rmonths'), rows, on: say }) : h`<p class="mut">Nothing in this period.</p>`);
  if ($('#rbell')) put($('#rbell'), e.sd > 0.5 ? bell({ W: width('#rbell'), mu: e.expected, sd: e.sd, low: e.low, high: e.high, you: e.actual }) : '');
}

// ---------------------------------------------------------------- by account type (its own page on a phone)
export function typesPage() {
  const { p, byType, guessed } = data();
  return h`${pushHead('By account type', S.per === 'All' ? '' : `last ${S.per}`)}<div style="height:4px"></div>${wide() ? bigTable('Results by account type', 'Type', p.by_type, typeName, byType, true) : list(sorted(p.by_type).map(r => h`<div class="ty"><div class="ends"><b>${dot(r.firm || 'Tools')}${typeName(r)}</b><b>${signed(r.profit)}</b></div><div class="ends"><small>${r.bought + r.expenses} bought, ${usd(r.spent)} spent, ${usd(r.received)} back</small><small>${tools(r) || r.roi === null ? '' : pc(r.roi)}</small></div>${r.payouts || byType(r) >= 1 ? h`<div class="ends"><small>${r.payouts ? `${r.payouts}${r.guessed_payouts ? '*' : ''} payout${r.payouts === 1 ? '' : 's'}, ${usd(r.cost_per_payout)} each` : 'no payouts yet'}</small><small>${byType(r) >= 1 ? `${usd(byType(r))} open` : ''}</small></div>` : ''}</div>`))}${guessNote(guessed)}`;
}

// ---------------------------------------------------------------- payout sizing: do I cash out at the right size?
const ENOUGH = 3;         // paid and finished accounts before a size means anything
const judged = z => z.you.paid >= ENOUGH;
function sizeLine(z) {
  const { you, target: t } = z;
  if (!judged(z)) return `Too early to judge: ${you.paid} of ${you.finished} got paid`;
  return `You cash out at ${usd(near(you.size))}, ${Math.abs(you.size - t.F) < 250 ? 'close to' : you.size < t.F ? 'below' : 'above'} your target`;
}
function advice({ you, target: t, best }) {
  const gap = Math.round(t.value - you.fair);
  if (Math.abs(you.size - t.F) < 250) return h`close to your target of ${usd(t.F)}`;
  if (gap >= 5) return h`${you.size < t.F ? 'Waiting for' : 'Stopping at'} ${usd(t.F)} pays about <b class="g">${usd(gap)} more</b> per account on average`;
  if (gap <= -5) return h`that pays about <b class="g">${usd(-gap)} more</b> per account than your target of ${usd(t.F)}`;
  return h`on average the same as your target of ${usd(t.F)}${best.F !== t.F ? `. ${usd(best.F)} pays more` : ''}`;
}
export function sizingPage() {
  const z = sizes(scope());
  if (!z) return h`${pushHead('Payout sizing')}<p class="empty">No funded accounts of this kind yet.</p>`;
  const { you, target: t, best } = z, p = app.T.plan(z.plan), ok = judged(z), same = best.F === t.F, luck = Math.round(you.luck ?? 0);
  const other = S.firm === 'All' ? [...new Set(app.L.accounts.map(a => a.firm))].find(f => f !== p.firm) : null;
  const notes = [ok && you.finished < 30 ? `Only ${pl(you.finished, 'finished account')}, so luck still weighs heavily.` : '', `${pl(you.open, 'open funded account')} ${you.open === 1 ? 'isn’t' : 'aren’t'} counted for you.`, ok && you.guessed ? 'Balances before older payouts were worked out from the 50% payout rule at import.' : '', best.F <= t.F ? '' : `Cashing out at ${usd(best.F)} pays most on average, but fewer accounts get paid and it takes longer.`, other ? `${other} has its own curve: filter on ${other} to see it.` : ''].filter(Boolean).join(' ');
  const row = (name, mine, of, cls = '') => h`<div class="cr ${cls}"><span>${name}</span>${ok ? h`<b>${mine}</b>` : ''}<span>${of(t)}</span>${same ? '' : h`<span>${of(best)}</span>`}</div>`;
  const hero = ok ? h`<p class="lab">You cash out at</p><p class="big">${usd(near(you.size))}</p><p class="sub">${advice(z)}</p>` : h`<h2 class="big22">Too early to judge your size</h2><p class="sub">${you.finished ? `${you.paid} of ${pl(you.finished, 'finished account')} got paid.` : 'None of these accounts has finished yet.'}</p>`;
  return h`${pushHead('Payout sizing', `${planName(p)}, all time`)}<div class="hero" style="padding-top:12px">${hero}</div><div class="g11"><div><div class="card"><div class="ends"><b>Take-home per account${help(`What a funded account pays you in total on average, by the profit you cash out at. ${notes}`)}</b><small id="szsay"></small></div><div id="szcurve"></div></div>${
    ok ? list([item({ name: 'Your size should give', value: usd(you.fair) }), item({ name: luck >= 0 ? 'Good luck' : 'Bad luck', value: h`<span class="${luck >= 0 ? 'g' : 'l'}">${sg(luck)}</span>` }), item({ name: 'You took home', value: usd(you.value), cls: 'strong' })]) : ''}</div>
  <div>${title('Compared')}<div class="card firms"><div class="cr hd"><span></span>${ok ? h`<span>You</span>` : ''}<span>${same ? 'Target, best' : 'Target'}</span>${same ? '' : h`<span>Best</span>`}</div>${row('Cash out at', usd(near(you.size ?? 0)), x => usd(x.F))}${row('Get paid', pc(you.paid / Math.max(1, you.finished)), x => pc(x.paid))}${row('Payouts each', (you.each ?? 0).toFixed(1), x => x.each.toFixed(1))}${row('Average payout', usd(you.payout ?? 0), x => usd(x.payout))}${row('Take-home', usd(you.value ?? 0), x => usd(x.value), 'sum')}</div>${ok ? h`<p class="note">${you.paid} of ${you.finished} finished accounts got paid, ${pc(you.reach ?? 0)} expected.</p>` : ''}</div></div>${
    ok ? h`${title('Payouts per account')}<div class="card"><div id="szspread"></div><div class="key" style="padding:10px 0 0"><span><i class="dot" style="background:var(--ink)"></i>You</span><span><i class="dot" style="background:var(--faint)"></i>Expected at ${usd(t.F)}</span></div></div>` : ''}`;
}
export function sizingOut() {
  const z = sizes(scope());
  if (!z) return;
  const { you, target: t, best, curve } = z, ok = judged(z), me = ok ? { F: you.size, v: you.fair, name: 'You' } : { F: t.F, v: t.value, name: 'Your target' };
  const say = i => { $('#szsay').textContent = i === null ? '' : `${usd(curve[i].F)}: ${usd(curve[i].value)}, ${pc(curve[i].reach)} paid`; };
  put($('#szcurve'), targetCurve('size', { W: width('#szcurve'), curve, marks: [me, ...(Math.abs(best.F - me.F) < 1 ? [] : [{ F: best.F, v: best.value, name: 'Best', best: true }])], on: say, label: `Cashing out at ${usd(best.F)} takes home the most, ${usd(best.value)} per account` }));
  if (ok) put($('#szspread'), spreadBars({ W: width('#szspread'), mine: you.counts, expected: t.counts.map(c => c * you.finished) }));
}

// What if I buy N more, and which plan?

import { $, actions, dot, fact, fold, h, help, put, table } from './html.js';
import { odds, pc, sg, usd } from './format.js';
import { app, freshValue, latestPlan, planName, plansForSale, sameType } from './state.js';
import { defaultPrice, targetOf } from '../core/ledger.js';
import { buyOutcomes } from '../core/outcomes.js';
import { stages } from '../core/steps.js';
import { targetValues } from '../core/sizing.js';
import { planBars, targetCurve } from './charts.js';
import { commit } from './commit.js';

const P = { id: null, n: 10, F: null, price: null };
const saved = id => targetOf(app.T, app.L.settings, id);
function choose(id) { Object.assign(P, { id, F: saved(id), price: defaultPrice(app.L, id) }); }
const unit = p => (p.kind === 'eval' ? 'eval' : 'account');

export function plan() {
  if (!P.id) choose(latestPlan().id);
  const p = app.T.plan(P.id), T = app.T.targets(P.id), top = Math.max(200, Math.ceil(P.price * 1.5 / 50) * 50);
  const c = (k, label, a, b, s) => h`<div><div class="dial"><label for="s_${k}">${label}</label><span class="stepper"><button type="button" aria-label="Less: ${label}" data-act="nudge" data-arg="${k}:-1">−</button><output id="o_${k}" for="s_${k}"></output><button type="button" aria-label="More: ${label}" data-act="nudge" data-arg="${k}:1">+</button></span></div><input type="range" id="s_${k}" min="${a}" max="${b}" step="${s}" value="${P[k]}" data-on="plan" data-arg="${k}"></div>`;
  return h`<div id="ph"></div><div class="panel"><select class="which" aria-label="Plan" data-change="pick">${plansForSale().map(q => h`<option value="${q.id}" ${q.id === P.id ? h`selected` : ''}>${planName(q)}</option>`)}</select><div class="ctrl">${c('n', p.kind === 'eval' ? 'Evals to buy' : 'Accounts to buy', 1, 40, 1)}${c('F', 'Cash out at profit of', T[0], T.at(-1), T[1] - T[0])}${c('price', `Price per ${unit(p)}`, Math.min(50, Math.floor(P.price)), top, 1)}</div><div id="ptarget"></div></div><div id="po"></div>${howTo(p)}`;
}

// ---------------------------------------------------------------- how to trade each stage
const times = n => (n === 1 ? '' : n === 2 ? ', twice' : `, ${n} times`);
function howRow(p, s) {
  const [first, ...rest] = s.lose, even = rest.every(x => x === first);
  const lose = s.limit === null ? h`${usd(first)}<small>all of it</small>`
    : s.stage === 'eval' ? h`${usd(first)}<small>or what is left</small>` : even ? h`${usd(first)} a day${times(s.lose.length)}` : h`${usd(first)} a day<small>so ${s.lose.map(x => usd(x)).join(', then ')}</small>`;
  const then = s.stage === 'eval' ? `If a day ends in between, aim only for the next step: ${s.steps.slice(0, -1).map(x => usd(x)).join(', ')} or ${usd(s.steps.at(-1))}`
    : `${s.wins} more winning days with ${usd(s.flip)} flips${s.live ? `. Keep total profit under ${usd(s.live)}` : ''}`;
  return { cells: [h`${dot(p.firm)}${p.firm}${p.kind === 'eval' ? ` ${s.stage}` : ''}`, h`+${usd(s.stop)}${s.stage === 'funded' ? ' profit' : ''}`, lose, then] };
}
// the plan picked above, and the newest one of the other firm
function howTo(p) {
  const sale = plansForSale(), bought = kind => app.L.accounts.filter(a => a.plan.kind === kind && !a.entered).reduce((m, a) => (!m || a.bought_on >= m.bought_on ? a : m), null);
  const list = ['eval', 'instant'].map(kind => (p.kind === kind ? p : sale.find(q => q.type === bought(kind)?.type && q.kind === kind) ?? sale.find(q => q.kind === kind)));
  return fold('how', 'How to trade each stage', 'Where to stop, and what to risk', h`<div class="how">${
    table('How to trade each stage', ['Stage', 'Stop for the day at', 'Lose at most', 'Then'], list.flatMap(q => stages(q, saved(q.id)).map(s => howRow(q, s))))}</div><p class="note">For ${planName(list[0])}, at your saved targets. Trade size doesn’t change the odds. Stopping early in profit does: below the target, a green close pulls your loss floor up.</p>`);
}

// What the chosen target costs against the one worth most.
function targetSection(p, F, mine) {
  const v = targetValues(app.T, p.id), at = v.curve.find(c => c.F === F), gap = Math.round(v.best.value - at.value);
  const why = p.max_profit ? `Above that, more accounts reach the ${usd(p.max_profit)} live limit, which counts as $0 here.` : 'Being moved to live early isn’t in this number, because Lucid’s rule for it isn’t confirmed.';
  const says = gap < 1 ? h`<b>${usd(F)}</b> is worth the most.` : h`<b>${usd(F)}</b> leaves <b class="l">${usd(gap)}</b> on the table per funded account. At <b>${usd(v.best.F)}</b>, ${pc(v.best.reach)} get paid instead of ${pc(at.reach)}.`;
  return h`<section><div class="head"><h2>Cash-out target ${help(`The average a new funded account pays you in total, with random trading. ${why}`)}</h2></div><div class="panel"><p class="say">${says}</p>${targetCurve(v, F, F === mine ? 'Your target' : usd(F))}</div></section>`;
}

export function planOut() {
  const p = app.T.plan(P.id), { n, F, price } = P, r = buyOutcomes(app.T, { plan: P.id, F, n, price }), a = r.independent, b = r.copied;
  $('#o_n').textContent = n; $('#o_F').textContent = usd(F); $('#o_price').textContent = usd(price);
  put($('#ph'), h`<div class="top"><h1>${n} more ${unit(p)}${n > 1 ? 's' : ''}: ${odds(a.win)} chance you make money</h1><p class="roi"><b class="${a.net >= 0 ? 'g' : 'l'}">${sg(a.net)}</b><small>average result, for ${usd(r.cost)} spent</small></p></div>`);
  const mine = saved(P.id), twins = sameType(p).length > 1;
  put($('#ptarget'), F === mine ? h`<p class="note">${usd(F)} is your target for this plan.</p>`
    : h`<div class="use"><button class="add" data-act="target">Use ${usd(F)} as my target</button><p class="note">Your target is ${usd(mine)} now. Changing it revalues your open ${planName(p)} accounts${twins ? ', older batches too,' : ''} and every past day.</p></div>`);
  // other plans of this firm follow the slider; the other firm keeps its own target
  const list = plansForSale().map(q => ({ q, f: q.firm === p.firm && app.T.targets(q.id).includes(F) ? F : saved(q.id) }));
  put($('#po'), h`<section><div class="head"><h2>What could happen</h2><span class="mut">${p.kind === 'eval' ? 'Evals' : 'Accounts'} that reach the cash-out target, and your result</span></div><div class="panel">${planBars(a.successes, n)}
  <dl class="facts odds">${fact('None pay', odds(a.zero), `${odds(b.zero)} if copied`)}${fact(h`If copied ${help('The bars are for accounts that each trade on their own. Copied means every account takes the same trades, so they all succeed or all fail.')}`, odds(b.win), 'chance you make money')}${fact('8 in 10 end between', h`<span class="nw">${sg(a.p10 - r.cost)}</span> and <span class="nw">${sg(a.p90 - r.cost)}</span>`, `${sg(b.p10 - r.cost)} and ${sg(b.p90 - r.cost)} if copied`)}</dl></div></section>${targetSection(p, F, mine)}
  ${fold('plans', 'Compare plans', `All ${list.length} plans side by side`, h`${table('Plans', ['Plan', 'Price', 'Cash out at', 'Pass eval', 'Reach cash-out', 'Paid if reached', 'Average back', 'Return'], list.map(({ q, f }) => {
    const z = app.T.calc(q.id, f), cost = defaultPrice(app.L, q.id), back = freshValue(q.id, f), on = q.id === P.id;
    return { on, cells: [h`<button class="link" data-act="pick" data-arg="${q.id}" aria-pressed="${on}">${planName(q)}</button>`, usd(cost), usd(f), z.p_pass === undefined ? { v: 'No eval', cls: 'mut' } : pct(z.p_pass), pct(z.p_reach), usd(z.reward_net), usd(back), (back / cost).toFixed(1) + '×'] };
  }))}<p class="note">At the price you last paid, or the list price. “Paid if reached” is the average of everything an account still pays once it gets there.</p>`)}`);
}
const pct = x => (x * 100).toFixed(1) + '%';

actions({
  plan(k, el) { P[k] = Number(el.value); planOut(); },
  nudge(arg) {
    const [k, d] = arg.split(':'), el = $('#s_' + k);
    if (d > 0) el.stepUp(); else el.stepDown();
    P[k] = Number(el.value); planOut();
  },
  aim(F) { P.F = Number(F); $('#s_F').value = F; planOut(); },
  pick(id, el) { choose(id ?? el.value); app.redraw(); },
  target() {
    const p = app.T.plan(P.id), F = P.F;
    commit(L => [{ op: 'settings', value: { ...L.settings, targets: { ...L.settings.targets, ...Object.fromEntries(sameType(p).map(id => [id, F])) } } }],
      { done: () => `${planName(p)} now cashes out at ${usd(F)}. Your history was revalued too.` });
  },
});

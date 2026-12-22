// Insights, Plan: what if I buy N more, and which plan? With how to trade each stage.

import { $, actions, dot, h, help, put } from './html.js';
import { odds, pc, sg, usd } from './format.js';
import { S, app, freshValue, latestPlan, planName, plansForSale, sameType } from './state.js';
import { defaultPrice, targetOf } from '../core/ledger.js';
import { buyOutcomes } from '../core/outcomes.js';
import { stages } from '../core/steps.js';
import { targetValues } from '../core/sizing.js';
import { ic } from './icons.js';
import { box, foot, grid, item, list, pushHead, tabHead, title, wide } from './parts.js';
import { outcomeBars, targetCurve, width } from './charts.js';
import { insightTabs } from './results.js';
import { commit } from './commit.js';

const P = { id: null, n: 10, F: null, price: null };
const saved = id => targetOf(app.T, app.L.settings, id);
function choose(id) { Object.assign(P, { id, F: saved(id), price: defaultPrice(app.L, id) }); }
const ready = () => { if (!P.id) choose(latestPlan().id); return app.T.plan(P.id); };

export function plan() {
  const p = ready(), T = app.T.targets(P.id), top = Math.max(200, Math.ceil(P.price * 1.5 / 50) * 50), list_ = plansForSale();
  const dial = (k, name, a, b, step, sub = '') => h`<div class="dial"><div class="ends"><label for="s_${k}">${name}${sub ? h`<small id="u_${k}">${sub}</small>` : ''}</label><span class="set2"><output id="o_${k}" for="s_${k}"></output><span class="stepper"><button type="button" aria-label="Less: ${name}" data-act="nudge" data-arg="${k}:-1">${ic('minus', 18, { w: 2.2 })}</button><button type="button" aria-label="More: ${name}" data-act="nudge" data-arg="${k}:1">${ic('plus', 18, { w: 2.2 })}</button></span></span></div><input type="range" id="s_${k}" min="${a}" max="${b}" step="${step}" value="${P[k]}" data-on="plan" data-arg="${k}"></div>`;
  const controls = h`<div class="card dials"><label class="which"><small>Plan</small><span>${dot(p.firm)}<b>${planName(p)}</b></span>${ic('down', 20, { w: 2 })}<select aria-label="Plan" data-change="pick">${list_.map(q => h`<option value="${q.id}" ${q.id === P.id ? h`selected` : ''}>${planName(q)}</option>`)}</select></label>${dial('n', p.kind === 'eval' ? 'Evals to buy' : 'Accounts to buy', 1, 40, 1)}${dial('F', 'Cash out at', T[0], T.at(-1), T[1] - T[0], ' ')}${dial('price', 'Price each', Math.min(50, Math.floor(P.price)), top, 1)}<div id="ptarget"></div></div>`;
  const head = h`${tabHead(wide() ? 'Plan' : 'Insights', [])}${insightTabs('Plan')}<div class="hero" style="padding:${wide() ? 4 : 20}px 16px 4px" aria-live="polite"><p class="lab">Chance you make money</p><p class="big" id="pwin"></p><p class="sub" id="pavg"></p></div>`;
  const could = box(h`${title('What could happen', h`<span>accounts paid</span>`)}<div class="card"><div id="pbars"></div><div id="podds"></div></div>`), target = box(h`${title('Cash-out target', h`<span id="pwhy"></span>`)}<div class="card"><div id="psay"></div><div id="pcurve"></div></div>`);
  if (wide()) return h`${head}<div class="g3">${controls}${could}${target}</div>${title('Compare plans')}<div id="pcompare"></div><p class="note">At the price you last paid, or the list price. Return is what $1 gives back on average.</p>${title('How to trade')}${howTo()}${foot}`;
  return h`${head}${controls}${could}${target}<div style="height:16px"></div>${list([item({ name: 'Compare plans', small: `All ${list_.length} side by side`, act: 'go', arg: 'Compare' }), item({ name: 'How to trade', small: 'Where to stop, what to risk', act: 'go', arg: 'Trade' })])}${foot}`;
}

export function planOut() {
  const p = app.T.plan(P.id), { n, F, price } = P, r = buyOutcomes(app.T, { plan: P.id, F, n, price }), a = r.independent, b = r.copied, mine = saved(P.id);
  $('#o_n').textContent = n; $('#o_F').textContent = usd(F); $('#o_price').textContent = usd(price);
  document.querySelectorAll('.dial input').forEach(el => el.style.setProperty('--at', `${(el.value - el.min) / Math.max(el.max - el.min, 1) * 100}%`));
  $('#u_F').textContent = F === mine ? 'your target' : `your target is ${usd(mine)}`;
  $('#pwin').textContent = odds(a.win);
  put($('#pavg'), h`<b class="${a.net >= 0 ? 'g' : 'l'}">${sg(a.net)}</b> on average, for ${usd(r.cost)} spent`);
  put($('#ptarget'), F === mine ? '' : h`<div class="use"><button type="button" class="pill" data-act="target">Use ${usd(F)} as my target</button><small>Changing it revalues your open ${planName(p)} accounts${sameType(p).length > 1 ? ', older batches too,' : ''} and every past day.</small></div>`);

  const odd = () => put($('#podds'), h`<div class="ends odds"><span><span>None pay</span><b class="w22">${odds(a.zero)}</b><small>${odds(b.zero)} if copied</small></span><span><span>Make money, if copied${help('The bars are for accounts that each trade on their own. Copied means every account takes the same trades, so they all succeed or all fail.')}</span><b class="w22">${odds(b.win)}</b><small>all take the same trades</small></span></div>`);
  odd();
  put($('#pbars'), outcomeBars('outcomes', { W: width('#pbars'), successes: a.successes, on() {} }));

  const v = targetValues(app.T, p.id), at = v.curve.find(c => c.F === F), gap = Math.round(v.best.value - at.value);
  put($('#pwhy'), help(`The average a new funded account pays you in total, with random trading. ${p.max_profit ? `Above the best one, more accounts reach the ${usd(p.max_profit)} live limit, which counts as $0 here.` : 'Being moved to live early isn’t in this number, because Lucid’s rule for it isn’t confirmed.'}`));
  const say = i => {
    const c = i === null ? null : v.curve[i];
    put($('#psay'), c ? h`<p><b class="w22">${usd(c.value)}</b> <span class="mut">per account at ${usd(c.F)}</span></p><small>${pc(c.reach)} get paid</small>` : gap < 1 ? h`<p><b class="w22">${usd(F)}</b> <span class="mut">is worth the most</span></p><small>${pc(at.reach)} get paid</small>` : h`<p><b class="w22 l">${usd(gap)}</b> <span class="mut">less per account than the best</span></p><small>At ${usd(v.best.F)}, ${pc(v.best.reach)} get paid instead of ${pc(at.reach)}</small>`);
  };
  put($('#pcurve'), targetCurve('target', { W: width('#pcurve'), curve: v.curve, marks: [{ F, v: at.value, name: F === mine ? 'Your target' : usd(F) }, ...(gap < 1 ? [] : [{ F: v.best.F, v: v.best.value, name: 'Best', best: true }])], on: say, done: i => aim(v.curve[i].F), label: `Cashing out at ${usd(F)} is worth ${usd(at.value)} per funded account, ${usd(v.best.F)} is worth ${usd(v.best.value)}` }));
  say(null);
  if ($('#pcompare')) put($('#pcompare'), grid('Plans', ['Plan', 'Price', 'Cash out at', 'Pass eval', 'Reach target', 'Paid if reached', 'Back on average', 'Return'], plans().map(({ q, f, z, cost, back }) => ({ act: 'pick', arg: q.id, on: q.id === P.id, cells: [h`<b>${dot(q.firm)}${planName(q)}</b>`, usd(cost), usd(f), z.p_pass === undefined ? { v: 'No eval', cls: 'mut' } : pct(z.p_pass), pct(z.p_reach), usd(z.reward_net), usd(back), h`<b>${(back / cost).toFixed(1)}×</b>`] }))));
}
function aim(F) { P.F = Number(F); $('#s_F').value = F; planOut(); }

// ---------------------------------------------------------------- compare plans
const pct = x => (x * 100).toFixed(1) + '%';
// other plans of this firm follow the chosen target; the other firm keeps its own
const plans = () => plansForSale().map(q => {
  const f = q.firm === app.T.plan(P.id).firm && app.T.targets(q.id).includes(P.F) ? P.F : saved(q.id);
  return { q, f, z: app.T.calc(q.id, f), cost: defaultPrice(app.L, q.id), back: freshValue(q.id, f) };
});
export function comparePage() {
  ready();
  const one = (name, v) => h`<span><small>${name}</small><b>${v}</b></span>`;
  return h`${pushHead('Compare plans')}<div style="height:4px"></div>${list(plans().map(({ q, f, z, cost, back }) => { const on = q.id === P.id; return h`<button type="button" class="ty" data-act="pick" data-arg="${q.id}" aria-pressed="${on}"><span class="ends"><b>${dot(q.firm)}${planName(q)}</b><b class="tick">${(back / cost).toFixed(1)}×${on ? ic('check', 20, { w: 2.4 }) : ''}</b></span><small>${usd(cost)} each, ${usd(back)} back on average</small>${on ? h`<span class="ends more">${one('Cash out at', usd(f))}${z.p_pass === undefined ? '' : one('Pass eval', pct(z.p_pass))}${one('Reach target', pct(z.p_reach))}${one('If reached', usd(z.reward_net))}</span>` : ''}</button>`; }))}<p class="note">Price you last paid, or the list price. The number on the right is what $1 returns on average.</p>`;
}

// ---------------------------------------------------------------- how to trade each stage
// the plan picked above, and the newest one of the other firm
function howTo() {
  const p = ready(), sale = plansForSale(), bought = kind => app.L.accounts.filter(a => a.plan.kind === kind && !a.entered).reduce((m, a) => (!m || a.bought_on >= m.bought_on ? a : m), null);
  const l = ['eval', 'instant'].map(kind => (p.kind === kind ? p : sale.find(q => q.type === bought(kind)?.type && q.kind === kind) ?? sale.find(q => q.kind === kind)));
  const times = n => (n === 1 ? '' : n === 2 ? 'twice' : `${n} times`);
  const one = (q, s) => {
    const [first, ...rest] = s.lose, small = s.limit === null ? 'all of it' : s.stage === 'eval' ? 'or what is left' : rest.every(x => x === first) ? times(s.lose.length) : `so ${s.lose.map(x => usd(x)).join(', then ')}`;
    const then = s.stage === 'eval' ? `If a day ends in between, aim only for the next step: ${s.steps.slice(0, -1).map(x => usd(x)).join(', ')} or ${usd(s.steps.at(-1))}` : `Then ${s.wins} more winning days with ${usd(s.flip)} flips${s.live ? `. Keep total profit under ${usd(s.live)}` : ''}`;
    return box(h`${title(h`${dot(q.firm)}${q.firm}${q.kind === 'eval' ? ` ${s.stage}` : ''}`)}<div class="card"><div class="ends"><span><span>Stop for the day at</span><b class="w22 g">+${usd(s.stop)}${s.stage === 'funded' ? ' profit' : ''}</b></span><span><span>Lose at most</span><b class="w22 l">${usd(first)}${s.stage === 'eval' || s.limit === null ? '' : ' a day'}</b><small>${small}</small></span></div><p class="under ink">${then}</p></div>`);
  };
  return h`<div class="g3">${l.flatMap(q => stages(q, saved(q.id)).map(s => one(q, s)))}</div><p class="note">For ${planName(l[0])}, at your saved targets. Trade size doesn’t change the odds. Stopping early in profit does: below the target, a green close pulls your bust level up.</p>`;
}
export const tradePage = () => h`${pushHead('How to trade', 'at your saved targets')}${howTo()}`;

actions({
  plan(k, el) { P[k] = Number(el.value); planOut(); },
  nudge(arg) {
    const [k, d] = arg.split(':'), el = $('#s_' + k);
    if (d > 0) el.stepUp(); else el.stepDown();
    P[k] = Number(el.value); planOut();
  },
  pick(id, el) { choose(id ?? el.value); app.redraw(); },
  target() {
    const p = app.T.plan(P.id), F = P.F;
    commit(L => [{ op: 'settings', value: { ...L.settings, targets: { ...L.settings.targets, ...Object.fromEntries(sameType(p).map(id => [id, F])) } } }],
      { done: () => `${planName(p)} now cashes out at ${usd(F)}. Your history was revalued too.` });
  },
});

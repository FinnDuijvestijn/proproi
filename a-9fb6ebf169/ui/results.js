// Which firms and account types pay, how evals turn into payouts, and how lucky it has been.

import { dot, fold, h, table } from './html.js';
import { pc, pl, sg, usd } from './format.js';
import { S, app, scope, since, totals } from './state.js';
import { funnel, luck, months } from './charts.js';
import { sizingSection } from './sizing.js';

const cols = open => ['Bought', 'Spent', 'Paid out', 'Profit', 'Cash ROI', ...(open ? ['Still open'] : []), 'Payouts', 'Cost per payout'];
const tools = r => r.firm === 'Tools';
// open: what a row's open accounts are worth now, or null for a shorter period, where it would mix time spans
function rows(list, name, open) {
  return [...list.filter(r => !tools(r)), ...list.filter(tools)].map(r => ({ cells: [
    h`${dot(r.firm || 'Tools')}${name(r)}`, r.bought + r.expenses, usd(r.spent), usd(r.received), { v: sg(r.profit), cls: r.profit >= 0 ? 'g' : 'l' },
    tools(r) ? { v: '–', cls: 'mut' } : r.roi === null ? 'n/a' : pc(r.roi), ...(open ? [open(r) >= 1 ? h`<b>${usd(open(r))}</b>` : { v: '–', cls: 'mut' }] : []), h`${r.payouts}${r.guessed_payouts && name === typeName ? h`<sup aria-label=", see the note below">*</sup>` : ''}`,
    tools(r) ? { v: '–', cls: 'mut' } : r.payouts ? usd(r.cost_per_payout) : 'None yet',
  ] }));
}
const firmName = r => (tools(r) ? 'Tools and software' : r.firm || 'Not named');
const typeName = r => (!r.firm ? 'Not named' : tools(r) ? r.type : `${r.firm} ${r.type}`);

export function results() {
  const f = scope(), p = totals({ ...f, ...since() }), any = p.by_firm.length;
  const best = p.by_firm.filter(r => r.spent > 0 && r.received > 0).sort((a, b) => b.roi - a.roi)[0];
  const top = p.by_type.filter(r => !tools(r)).sort((a, b) => b.profit - a.profit)[0];
  const worth = same => (S.per === 'All' && p.totals.open_ev >= 1 ? r => p.open.filter(a => same(a, r)).reduce((s, a) => s + a.ev, 0) : null);
  const byFirm = worth((a, r) => a.firm === r.firm), byType = worth((a, r) => a.firm === r.firm && a.type === r.type);
  const guessed = p.by_type.reduce((s, r) => s + r.guessed_payouts, 0);
  const midLife = app.L.accounts.some(a => a.entered && a.states.at(-1)?.phase === 'eval');
  return h`<h1 style="margin-bottom:${S.per === 'All' ? 22 : 6}px">${best ? h`${best.firm} returned <span class="${best.received >= best.spent ? 'g' : 'l'}">${usd(best.received / best.spent * 100)}</span> for every $100 you spent` : any ? 'No payouts here yet' : 'Nothing bought in this period'}</h1>${S.per === 'All' ? '' : h`<p class="lead">Payouts can come months after the purchase, so short periods can mislead.</p>`}
  ${any ? table('Results by firm', ['Firm', ...cols(byFirm)], rows(p.by_firm, firmName, byFirm)) : ''}
  <section class="two"><div><div class="head"><h2>From eval to payout</h2><span class="mut">${S.type !== 'All' ? S.type : S.firm === 'Alpha' ? 'Alpha' : 'Lucid Flex 50K'}, all time</span></div><div class="panel">${funnel(p.funnel, S.firm)}</div></div><div><div class="head"><h2>Luck so far</h2></div><div class="panel">${luck(p.luck, midLife)}</div></div></section>
  ${sizingSection()}
  <section><div class="head"><h2>Month by month</h2><span class="mut"><span class="dot" style="background:var(--gain)"></span>Paid out&ensp;<span class="dot" style="background:var(--loss)"></span>Spent</span></div><div class="panel">${months(p.by_month)}</div></section>
  ${any ? fold('types', 'By account type', top?.profit > 0 ? h`Best: <b>${typeName(top)}</b>, <b class="g">${sg(top.profit)}</b>` : pl(p.by_type.length, 'type'), h`${table('Results by account type', ['Type', ...cols(byType)], rows(p.by_type, typeName, byType))}${guessed ? h`<p class="note">* The plan of the older Lucid funded accounts was guessed when they were imported, so ${pl(guessed, 'payout')} may belong to another Lucid type.</p>` : ''}`) : ''}`;
}

// Results: do I cash out at the right size, and how much of my result is luck?

import { fold, h, help, table } from './html.js';
import { near, pc, pl, usd } from './format.js';
import { S, app, planName, scope, sizes } from './state.js';
import { payoutSpread, sizeCurve } from './charts.js';

const ENOUGH = 3;         // paid and finished accounts before a size means anything

function headline(z) {
  const { you, target: t, best } = z, size = usd(near(you.size)), gap = Math.round(t.value - you.fair);
  if (Math.abs(you.size - t.F) < 250) return h`You cash out at about <b>${size}</b>, close to your target of ${usd(t.F)}.`;
  if (gap >= 5) return h`You cash out at about <b>${size}</b>. ${you.size < t.F ? 'Waiting for' : 'Stopping at'} ${usd(t.F)} pays about <b class="g">${usd(gap)} more</b> per funded account on average.`;
  if (gap <= -5) return h`You cash out at about <b>${size}</b>. That pays about <b class="g">${usd(-gap)} more</b> per funded account than your target of ${usd(t.F)}.`;
  return h`You cash out at about <b>${size}</b>. On average that pays the same as your target of ${usd(t.F)}.${best.F !== t.F ? ` ${usd(best.F)} pays more.` : ''}`;
}

export function sizingSection() {
  const z = sizes(scope());
  if (!z) return '';
  const { you, target: t, best } = z, p = app.T.plan(z.plan), judged = you.paid >= ENOUGH, same = best.F === t.F;
  const cols = ['Per funded account', ...(judged ? ['You'] : []), same ? 'Your target, best' : 'Your target', ...(same ? [] : ['Best'])];
  const line = (name, mine, of) => ({ cells: [name, ...(judged ? [mine] : []), of(t), ...(same ? [] : [of(best)])] });
  const rows = [
    line('Cash out at', usd(near(you.size ?? 0)), x => usd(x.F)),
    line('Get paid', h`${pc(you.paid / Math.max(1, you.finished))}<small>${you.paid} of ${you.finished}, ${pc(you.reach ?? 0)} expected</small>`, x => pc(x.paid)),
    line('Payouts each, when paid', (you.each ?? 0).toFixed(1), x => x.each.toFixed(1)),
    line('Average payout', usd(you.payout ?? 0), x => usd(x.payout)),
    { on: true, ...line('Take-home', usd(you.value ?? 0), x => usd(x.value)) },
  ];
  const luck = Math.round(you.luck ?? 0), other = S.firm === 'All' && app.L.accounts.some(a => a.firm !== p.firm) ? [...new Set(app.L.accounts.map(a => a.firm))].find(f => f !== p.firm) : null;
  const notes = [
    judged && you.finished < 30 ? `Only ${pl(you.finished, 'finished account')}, so luck still weighs heavily.` : '',
    `${pl(you.open, 'open funded account')} ${you.open === 1 ? 'isn’t' : 'aren’t'} counted for you.`,
    judged && you.guessed ? 'Balances before older payouts were worked out from the 50% payout rule at import.' : '',
    best.F <= t.F ? '' : `Cashing out at ${usd(best.F)} pays most on average, but fewer accounts get paid and it takes longer.`,
    other ? `${other} has its own curve: pick ${other} at the top.` : '',
  ].filter(Boolean).join(' ');
  const say = h`${judged ? headline(z) : you.finished ? h`It’s too early to judge your size: <b>${you.paid} of ${pl(you.finished, 'finished account')}</b> got paid.` : 'It’s too early to judge your size: none of these accounts has finished yet.'}`;
  return fold('sizing', 'Payout sizing', say, h`<div class="panel"><p class="mut" style="margin:0 0 14px">${planName(p)}, funded stage, all time ${help(notes)}</p>${sizeCurve(z, judged)}${
    judged ? h`<p style="margin:18px 0 0">You took home <b>${usd(you.value)}</b> per funded account: <b>${usd(you.fair)}</b> is what your size should give, <b class="${luck >= 0 ? 'g' : 'l'}">${usd(Math.abs(luck))}</b> is ${luck >= 0 ? 'good' : 'bad'} luck.</p>` : ''}</div>
  <div class="two" style="margin-top:20px"><div class="cmp">${table('Your size, your target and the best size', cols, rows)}</div>${judged ? h`<div><div class="panel">${payoutSpread(z)}</div></div>` : ''}</div>`);
}

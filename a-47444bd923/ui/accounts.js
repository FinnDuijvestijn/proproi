// Open accounts in the order they need you, and the closed ones.

import { $, actions, h, help, put } from './html.js';
import { exact, nice, odds, pl, sg, usd } from './format.js';
import { S, app, scope, totals } from './state.js';
import { amount, buildingText, chips, foot, grid, item, list, pushHead, readyText, tabHead, title, who, wide, winBar, winsHave } from './parts.js';

export const stage = a => (a.phase === 'eval' ? 'eval' : 'funded');
const CLOSE = 1000;              // room to the bust level that counts as close

function look(a) {          // how far it is, in words and as a bar
  const room = a.balance - a.floor, left = a.goal - a.balance, wins = ['wait', 'withdraw'].includes(a.step.kind), start = app.T.plan(a.plan).start;
  const right = wins ? (a.step.kind === 'withdraw' ? 'Payout ready' : `${winsHave(a)} of ${a.win_days_needed} winning days`)
    : a.step.kind === 'spent' ? 'all payouts taken' : a.step.kind === 'live' ? 'at the live limit' : left <= 0.5 ? 'at target' : `${usd(left)} to ${a.phase === 'eval' ? 'pass' : a.payouts_taken ? 'next step' : 'cash out'}`;
  const bar = wins ? winBar(winsHave(a), a.win_days_needed) : h`<span class="run" aria-hidden="true"><i style="width:${Math.max(2, Math.min(100, room / Math.max(room + Math.max(left, 0), 1) * 100)).toFixed(0)}%;background:var(--${a.balance >= start ? 'gain' : 'loss'})"></i></span>`;
  return { room, right, bar };
}
function row(a) {
  const { room, right, bar } = look(a);
  return h`<button type="button" class="acc" data-act="account" data-arg="${a.id}"><span class="r1"><span><b>${who(a.firm, a.label)}</b><small>${stage(a)}, ${usd(a.balance)}</small></span><span class="t"><b>${a.unvalued ? '–' : usd(a.ev)}</b><small class="t">${a.unvalued ? 'not valued' : `${odds(a.chance)} chance`}</small></span></span>${bar}<span class="r2"><span class="${room < CLOSE ? 'l' : ''}">${usd(room)} to bust</span><span>${right}</span></span></button>`;
}
const ready = a => h`<div class="card act"><button type="button" data-act="account" data-arg="${a.id}"><b>${who(a.firm, a.label)}</b><small style="padding-left:16px">${usd(a.step.amount)} ready, worth ${usd(a.ev)}</small></button><button type="button" class="pill" data-act="payoutFor" data-arg="${a.id}">Add payout</button></div>`;

const sum = (l, k) => l.reduce((s, a) => s + a[k], 0);
const closedOnes = () => totals(scope()).accounts.filter(a => a.phase === 'busted' || a.phase === 'retired').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));

export function accounts() {
  const f = { ...scope(), ...(S.stage === 'All' ? {} : { stage: S.stage.toLowerCase() }) }, p = totals(f), O = p.open, b = p.buffered;
  const valued = O.filter(a => !a.unvalued), d = valued.reduce((s, a) => s + a.ev - a.ev_start, 0), broken = p.accounts.filter(a => a.error), done = S.stage === 'All' ? closedOnes() : [];
  const left = new Set(O), take = test => { const l = O.filter(a => left.has(a) && test(a)); l.forEach(a => left.delete(a)); return l; };
  const pay = take(a => a.step.kind === 'withdraw'), odd = take(a => a.unvalued || ['spent', 'live', 'none'].includes(a.step.kind)), close = take(a => a.balance - a.floor < CLOSE), wins = take(a => a.step.kind === 'wait'), evals = take(a => a.phase === 'eval'), rest = [...left];
  const group = (name, l, note = '') => (l.length ? h`${title(name, note ? h`<span>${note}</span>` : '')}${list(l.map(row))}` : '');
  const fix = broken.length ? h`${title('Needs fixing')}${list(broken.map(a => item({ name: who(a.firm, a.label), small: h`<span class="l">History doesn’t add up, not counted</span>`, act: 'account', arg: a.id })))}` : '';
  const shut_ = done.length ? h`<div style="height:16px"></div>${list([item({ name: 'Closed accounts', small: `${exact(sum(done, 'price'))} spent, ${usd(sum(done, 'received'))} paid out`, value: h`<span class="mut">${done.length}</span>`, act: 'go', arg: 'Closed' })])}` : '';
  const table = () => grid('Open accounts', ['Account', 'Balance', 'To bust', 'Next goal', 'Stop at', 'Chance', 'Worth'], [...pay, ...close, ...wins, ...rest, ...evals, ...odd].map(a => {
    const { room, right, bar } = look(a);
    return { act: 'account', arg: a.id, on: S.page === 'Account' && String(a.id) === S.acc, cells: [h`<b>${who(a.firm, a.label)}</b><small>${stage(a)}</small>`, usd(a.balance), { v: usd(room), cls: room < CLOSE ? 'l' : '' }, h`${bar}<small>${right}</small>`, { v: a.step.stop ? `${sg(a.step.stop)} / ${sg(-a.step.lose)}` : '–', cls: 'mut' }, a.unvalued ? '–' : odds(a.chance), h`<b>${a.unvalued ? '–' : usd(a.ev)}</b>`] };
  }));
  return h`${tabHead('Accounts', ['firm', 'type', 'stage'])}${chips(['firm', 'type', 'stage'])}<div class="hero"><p class="lab">${O.length} open, worth</p><p class="big">${valued.length ? usd(p.totals.open_ev) : '–'}</p>${valued.length ? h`<p class="sub">${amount(d)} since the start</p><div class="split"><span><i style="background:var(--gain)"></i><b>${usd(b.ev)}</b> ready${help(b.accounts ? readyText(b) : 'No account is past its buffer yet.')}</span><span><i style="background:var(--faint)"></i><b>${usd(b.rest_ev)}</b> building${help(b.rest ? buildingText(b) : 'Every open account is past its buffer.')}</span></div>` : h`<p class="sub">${O.length ? 'These accounts can’t be valued right now.' : 'No open accounts match these filters.'}</p>`}${valued.length && valued.length < O.length ? h`<p class="sub">${pl(O.length - valued.length, 'account')} not valued</p>` : ''}</div>
  ${fix}${wide() ? h`<div style="height:20px"></div>${O.length ? table() : ''}${shut_}${foot}` : h`${pay.length ? h`${title('Payout ready')}${pay.map(ready)}` : ''}${group('Close to a bust', close, `under ${usd(CLOSE)} left`)}${group('Winning days', wins)}${group('Building', rest)}${group('Evals', evals)}${group('Nothing left to do', odd)}
  ${shut_}${foot}`}`;
}

const SHOWN = 12;
let more = false;
const shut = a => item({ name: who(a.firm, a.label), small: `${a.phase === 'busted' ? 'busted' : 'closed'} ${nice(a.date)}`, value: `${usd(a.received)} back`, under: `${exact(a.price)} spent`, act: 'account', arg: a.id });
const shutList = l => h`${l.slice(0, more ? l.length : SHOWN).map(shut)}${l.length > SHOWN && !more ? h`<button type="button" class="all" data-act="allClosed">Show all ${l.length}</button>` : ''}`;
export function closed() {
  const l = closedOnes(), back = sum(l, 'received'), spent = sum(l, 'price'), one = (name, v, cls = '') => h`<span><span class="mut" style="font-size:13px">${name}</span><b class="${cls}" style="font-size:22px;line-height:28px">${v}</b></span>`;
  return h`${pushHead('Closed', pl(l.length, 'account'))}<div class="pad16 ends">${one('Paid out', usd(back), 'g')}${one('Spent', usd(spent))}${one('Profit', sg(back - spent), back >= spent ? 'g' : 'l')}</div>${list(shutList(l), 'shut')}`;
}
actions({ allClosed() { more = true; put($('#shut'), shutList(closedOnes())); } });

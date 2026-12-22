// The two floating bars: today's P&L with the Log button, and the tabs.

import { $, h, put } from './html.js';
import { niceW } from './format.js';
import { S, results, today } from './state.js';
import { ic } from './icons.js';
import { amount, wide } from './parts.js';
import { logged } from './log.js';

const TABS = [['Overview', 'home', 'Home'], ['Accounts', 'accounts', 'Accounts'], ['Payouts', 'payouts', 'Payouts'], ['Results', 'insights', 'Insights']];
const MENU = [TABS[0], ['Daily', 'cal', 'Daily'], ...TABS.slice(1), ['Plan', 'plan', 'Plan']];           // on a PC
const UNDER = { Daily: 'Overview', Account: 'Accounts', Closed: 'Accounts', Plan: 'Results', Types: 'Results', Sizing: 'Results', Compare: 'Results', Trade: 'Results' };       // the tab a page belongs to

// date: the day the page is about, on Daily. Its results are what Log opens then.
export function strip(date = null) {
  if (wide()) date = null;
  const d = date ?? today(), n = logged(d), r = results().get(today());
  const left = !n.of && !date ? h`<span class="day">No accounts yet</span>`
    : date ? h`<span class="day">${n.of ? `${n.done} of ${n.of} logged` : `No accounts on ${niceW(d)}`}</span>`
      : h`<button type="button" class="day" data-act="today" data-arg="P&L" aria-label="Open today"><span><small>P&amp;L today${wide() ? '' : ic('right', 12, { w: 2.4 })}</small>${r ? amount(r.total) : h`<b>Not logged</b>`}</span><span><small>Logged</small><b>${n.done} of ${n.of}</b></span></button>`;
  put($('#strip'), h`${left}<button type="button" class="pill" data-act="log" data-arg="${date ?? (S.page === 'Daily' && S.day ? S.day : '')}">${ic('plus', 18, { w: 2.4 })}Log</button>`);
}
export function bars() {
  const big = wide(), on = big && ['Daily', 'Plan'].includes(S.page) ? S.page : big && ['Compare', 'Trade'].includes(S.page) ? 'Plan' : UNDER[S.page] ?? S.page;
  $('#bars').hidden = false;
  if (S.page !== 'Daily' || big) strip();
  put($('#nav'), h`${big ? h`<span class="logo">PropROI</span>` : ''}${(big ? MENU : TABS).map(([page, icon, name]) => h`<button type="button" ${on === page ? h`aria-current="page"` : ''} data-act="go" data-arg="${page}">${ic(icon, 24, { on: on === page })}${name}</button>`)}${big ? h`<button type="button" class="foots" data-act="settingsSheet">${ic('person', 24)}Settings</button>` : ''}`);
}

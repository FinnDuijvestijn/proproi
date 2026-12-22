// The two sheets behind the buttons on top of a page: filters, and appearance with backup and sign out.

import { $, actions, h } from './html.js';
import { nice, pl } from './format.js';
import { CHOICES, S, app, firms, keepUrl, scope, totals, types } from './state.js';
import { login } from '../store.js';
import { open } from './dialog.js';
import { item, list, seg } from './parts.js';

const all = (l, name = 'All') => l.map(x => [x, x === 'All' ? name : x]);
function filters() {
  const n = totals({ ...scope(), ...(S.page === 'Accounts' && S.stage !== 'All' ? { stage: S.stage.toLowerCase() } : {}) }).open.length, set = (k, name, options, labels) => h`<div class="set"><span>${name}</span>${seg(all(options, labels), S[k], `pick-${k}`, name)}</div>`;
  open('Filter', h`<div class="ends"><h2>Filter</h2><button type="button" class="lnk" style="margin:0 16px" data-act="clearFilters">Reset</button></div>${set('firm', 'Firm', ['All', ...firms()])}${S.page === 'Accounts' ? set('stage', 'Accounts', CHOICES.stage) : ['Overview', 'Results'].includes(S.page) ? set('per', 'Period', CHOICES.per, 'All time') : ''}<div style="height:16px"></div>${list([h`<label class="it fld" for="ftype"><span class="a"><span class="n">Account type</span></span><select id="ftype" data-change="type"><option value="All">All types</option>${types().map(t => h`<option value="${t}" ${S.type === t ? h`selected` : ''}>${t}</option>`)}</select></label>`])}<div class="btns"><button type="button" class="main" data-act="closeDialog">Show ${pl(n, 'account')}</button></div>`, 'sheet');
}
function settings() {
  const last = app.L?.settings?.backup;
  open('Settings', h`<h2>Settings</h2><div class="set"><span>Appearance</span>${seg([['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']], window.themeNow(), 'look', 'Appearance')}</div><div style="height:16px"></div>${list([item({ icon: 'save', name: 'Download backup', small: last ? `last one ${nice(last)}` : '', act: 'backup', chevron: false }), login ? item({ icon: 'out', name: 'Sign out', act: 'signOut', chevron: false }) : ''])}`, 'sheet');
}
const changed = () => { if (!types().includes(S.type)) S.type = 'All'; keepUrl(); app.redraw(); if ($('#dlg').open) filters(); };
actions({
  filterSheet: filters,
  settingsSheet: settings,
  ...Object.fromEntries(['firm', 'stage', 'per'].map(k => [`pick-${k}`, v => { S[k] = v; changed(); }])),
  filter(arg) { const i = arg.indexOf(':'); S[arg.slice(0, i)] = arg.slice(i + 1); changed(); },
  pickSel(k, el) { S[k] = el.value; if (!types().includes(S.type)) S.type = 'All'; keepUrl(); app.redraw(); },
  type(_, el) { S.type = el.value; changed(); },
  clearFilters() { Object.assign(S, { firm: 'All', type: 'All', per: 'All', stage: 'All' }); changed(); },
  look(v) {
    try { if (v === 'auto') localStorage.removeItem('proproi-theme'); else localStorage.setItem('proproi-theme', v); } catch { /* private window */ }
    window.applyTheme(); settings();
  },
});

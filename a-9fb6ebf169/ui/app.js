// Starts the app, draws the current page and keeps the URL in step.

import { openTables } from '../core/tables.js';
import { load, login, StoreError } from '../store.js';
import { $, actions, h, put } from './html.js';
import { CHOICES, PAGES, S, app, firms, fromHash, keepUrl, plansForSale, show, toHash, today, types } from './state.js';
import { overview } from './overview.js';
import { daily, dailyOut, dayView } from './daily.js';
import { payouts, payoutsOut } from './payouts.js';
import { accounts } from './accounts.js';
import { results } from './results.js';
import { plan, planOut } from './plan.js';
import { askLogin, drawTools } from './login.js';
import { keepUpdated } from './update.js';
import './account.js';
import './log.js';

const VIEW = { Overview: overview, Daily: daily, Payouts: payouts, Accounts: accounts, Results: results, Plan: plan };
const AFTER = { Daily: dailyOut, Payouts: payoutsOut, Plan: planOut };
const LARGE = ['Results', 'Plan'];       // behind More on a phone, where four tabs fit well
const FOCUSABLE = 'button,select,input';
let drawnOn = null, unfolded = false;      // unfolded: the filters, on a phone

const seg = (k, options, all, label) => h`<div class="seg" role="group" aria-label="${label}">${options.map(x => h`<button aria-pressed="${S[k] === x}" data-act="filter" data-arg="${k}:${x}">${x === 'All' ? all : x}</button>`)}</div>`;
function filters() {
  if (S.page === 'Plan' || S.page === 'Daily' || !app.L.accounts.length) return '';
  // on a phone they fold behind one button, which says what is on
  const on = [S.firm, S.type, S.page === 'Accounts' ? S.stage : S.page === 'Payouts' ? 'All' : S.per].filter(x => x !== 'All');
  return h`<div class="fbar"><button class="ftoggle ${on.length ? 'on' : ''}" aria-expanded="${unfolded}" aria-controls="fbox" data-act="filters">${on.length ? on.join(', ') : 'Filter'}</button>${on.length ? h`<button class="link" data-act="clearFilters">Clear</button>` : ''}</div><div id="fbox">${seg('firm', ['All', ...firms()], 'All firms', 'Firm')}<select aria-label="Account type" data-change="type"><option value="All">All types</option>${types().map(t => h`<option value="${t}" ${S.type === t ? h`selected` : ''}>${t}</option>`)}</select>${
    S.page === 'Payouts' ? '' : S.page === 'Accounts' ? seg('stage', CHOICES.stage, 'All stages', 'Stage') : seg('per', CHOICES.per, 'All time', 'Period')}</div>`;
}

const nothing = () => h`<h1>Nothing here yet</h1><p class="lead">Add the first account you bought and your numbers appear here.</p><button class="log" data-act="log">Log a purchase</button><p class="lead" style="margin-top:22px"><label class="link filepick">Load a backup<input type="file" accept=".json,application/json" data-change="loadBackup"></label></p>`;

function draw() {
  if (!app.L) return;
  drawnOn = today();
  $('#tip').style.display = 'none';
  const el = document.activeElement, box = el?.closest?.('#nav,#filters,#po,#page')?.id, at = box ? [...$('#' + box).querySelectorAll(FOCUSABLE)].indexOf(el) : -1;
  const tab = n => h`<button class="${LARGE.includes(n) ? 'large' : ''}" ${S.page === n ? h`aria-current="page"` : ''} data-act="go" data-arg="${n}">${n}</button>`;
  put($('#nav'), h`${PAGES.map(tab)}<button class="morebtn" ${LARGE.includes(S.page) ? h`aria-current="true"` : ''} aria-expanded="false" aria-controls="more" data-act="more">More</button>`);
  put($('#more'), LARGE.map(tab));
  more(false);
  const f = filters();
  put($('#filters'), f);
  $('#filters').hidden = !f;
  $('#filters').className = `filters${unfolded ? ' open' : ''}${$('.ftoggle.on') ? ' on' : ''}`;
  document.title = `${S.page} · PropROI`;
  const empty = !app.L.accounts.length && !app.L.expenses.length && S.page !== 'Plan';
  put($('#page'), empty ? nothing() : VIEW[S.page]());
  if (!empty) AFTER[S.page]?.();
  $('#tagt').textContent = 'Values assume random trades with no edge.';
  drawTools();
  if (at >= 0) $('#' + box)?.querySelectorAll(FOCUSABLE)[at]?.focus({ preventScroll: true });
}

function more(on) {
  $('#more').hidden = !on;
  $('.morebtn')?.setAttribute('aria-expanded', on);
}
document.addEventListener('click', e => { if (!e.target.closest?.('#more,.morebtn')) more(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#more').hidden) { more(false); $('.morebtn')?.focus(); } });

function go(page) {
  S.page = page;
  unfolded = false;
  if (location.hash !== toHash()) history.pushState(null, '', toHash());
  draw();
  scrollTo(0, 0);
}
actions({
  go(p) { if (app.L) go(p); },
  more() { more($('#more').hidden); },
  today() { S.day = null; dayView('Value'); go('Daily'); },
  filter(arg) {
    const i = arg.indexOf(':'), k = arg.slice(0, i);
    S[k] = arg.slice(i + 1);
    if (k === 'firm' && !types().includes(S.type)) S.type = 'All';
    keepUrl(); draw();
  },
  filters() { unfolded = !unfolded; draw(); },
  clearFilters() { Object.assign(S, { firm: 'All', type: 'All', per: 'All', stage: 'All' }); unfolded = false; keepUrl(); draw(); },
  type(_, el) { S.type = el.value; keepUrl(); draw(); },
  theme() {
    const r = document.documentElement, t = r.dataset.theme === 'dark' ? 'light' : 'dark';
    r.dataset.theme = t;
    window.barColour();
    try { localStorage.setItem('proproi-theme', t); } catch { /* private window: lasts until reload */ }
  },
  retry: start,
});
app.redraw = draw;
app.askLogin = () => askLogin(start);

function failed(e) {
  const offline = e instanceof StoreError || /fetch|network|HTTP \d/i.test(e.message);
  if (!offline) console.error(e);
  put($('#page'), h`<h1>${offline ? 'Can’t reach your ledger' : 'Your ledger couldn’t be read'}</h1><p class="lead">${offline ? (login ? 'Check your internet connection, then try again. Nothing was changed.' : 'PropROI’s server isn’t answering. Start PropROI on this PC, then try again.') : `Something in it can’t be worked out (${e.message}). Nothing was changed.`}</p><button class="log" data-act="retry">Try again</button>`);
}

async function start() {
  if (login && top !== self) return put($('#page'), h`<h1>Open PropROI in its own window</h1>`);      // no other site may wrap the login
  if (login && !login.signedIn()) return app.askLogin();
  put($('#page'), h`<p class="mut" role="status">Loading your ledger</p>`);
  try {
    app.T ??= await openTables(new URL('../tables/', import.meta.url).href);
    await Promise.all([load().then(show), app.T.load(plansForSale().map(p => ({ plan: p.id })))]);      // Plan compares every plan
    fromHash(location.hash);
    keepUrl();
    draw();
  } catch (e) {
    app.L = null;
    if (e.kind === 'login') app.askLogin(); else failed(e);
  }
}

addEventListener('popstate', () => { if (app.L) { fromHash(location.hash); draw(); } });
let width = innerWidth, timer;
addEventListener('resize', () => {
  if (width === innerWidth) return;
  width = innerWidth;
  clearTimeout(timer);
  timer = setTimeout(draw, 80);
});
// Coming back to the page: pick up what was logged on another screen, and a new day.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !app.L || $('#dlg').open) return;
  try {
    const rows = await load();
    if ($('#dlg').open) return;
    if (JSON.stringify(rows) !== JSON.stringify(app.rows)) await show(rows);
    else if (drawnOn === today()) return;
    draw();
  } catch (e) { if (e.kind === 'login') app.askLogin(); /* offline: keep showing what we have; saving will say so */ }
});
if (login) keepUpdated();
start();

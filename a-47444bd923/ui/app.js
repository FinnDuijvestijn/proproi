// Starts the app, draws the current page and keeps the URL in step.

import { openTables } from '../core/tables.js';
import { load, login, StoreError } from '../store.js';
import { $, actions, h, put } from './html.js';
import { PAGES, S, app, fromHash, keepUrl, plansForSale, show, toHash, today } from './state.js';
import { home, homeOut } from './home.js';
import { daily, dailyOut, dayView } from './daily.js';
import { accounts, closed } from './accounts.js';
import { accountOut, accountPage } from './account.js';
import { bars } from './bars.js';
import { payouts, payoutsOut } from './payouts.js';
import { results, resultsOut, sizingOut, sizingPage, typesPage } from './results.js';
import { comparePage, plan, planOut, tradePage } from './plan.js';
import { wide } from './parts.js';
import { askLogin } from './login.js';
import { keepUpdated } from './update.js';
import './log.js';
import './settings.js';

const SKELETON = h`<div class="skel" role="status" aria-label="Loading your ledger"><i></i><i></i><i></i><i></i><i></i></div>`;
const VIEW = { Overview: home, Daily: daily, Accounts: accounts, Account: accountPage, Closed: closed, Payouts: payouts, Results: results, Plan: plan, Types: typesPage, Sizing: sizingPage, Compare: comparePage, Trade: tradePage };
const AFTER = { Overview: homeOut, Daily: dailyOut, Account: accountOut, Payouts: payoutsOut, Results: resultsOut, Plan: planOut, Sizing: sizingOut };
const NAME = { Overview: 'Home', Results: 'Insights', Types: 'By account type', Sizing: 'Payout sizing', Compare: 'Compare plans', Trade: 'How to trade' };
const PARENT = { Daily: 'Overview', Account: 'Accounts', Closed: 'Accounts', Types: 'Results', Sizing: 'Results', Compare: 'Plan', Trade: 'Plan' };
let drawnOn = null;

const nothing = () => h`<div class="say"><h1>Nothing here yet</h1><p>Add the first account you bought and your numbers appear here.</p><button type="button" class="main" data-act="form" data-arg="purchase">Add a purchase</button><label class="second filepick">Load a backup<input type="file" accept=".json,application/json" data-change="loadBackup"></label></div>`;

// On a PC an account opens beside the list it is in.
const isShut = () => ['busted', 'retired'].includes(app.L.accounts.find(a => String(a.id) === S.acc).states.at(-1)?.phase);
const beside = () => h`<div class="split2"><div class="pg">${isShut() ? closed() : accounts()}</div><aside aria-label="Account">${accountPage()}</aside></div>`;

function draw() {
  if (!app.L) return;
  drawnOn = today();
  if (S.page === 'Account' && !app.L.accounts.some(a => String(a.id) === S.acc)) { S.page = 'Accounts'; S.acc = ''; keepUrl(); }      // it was just deleted
  document.title = `${NAME[S.page] ?? S.page} · PropROI`;
  const empty = !app.L.accounts.length && !app.L.expenses.length;
  put($('#page'), empty ? nothing() : wide() && S.page === 'Account' ? beside() : h`<div class="pg">${VIEW[S.page]()}</div>`);
  bars();
  if (!empty) AFTER[S.page]?.();
}

// ---------------------------------------------------------------- moving between pages
// Every step in the browser's history knows how deep it is and where the page was scrolled to.
const here = () => history.state ?? { deep: 0, y: 0 };
const slide = cls => { const p = $('#page'); p.className = ''; void p.offsetWidth; p.className = cls; };
$('#page').addEventListener('animationend', e => { if (e.target.id === 'page') e.target.className = ''; });
history.scrollRestoration = 'manual';
const AROUND = ['Accounts', 'Account', 'Closed'];
function go(page, set = {}) {
  history.replaceState({ ...here(), y: scrollY }, '');
  const inward = !!PARENT[page] && !wide(), stay = wide() && AROUND.includes(page) && AROUND.includes(S.page), y = scrollY;
  Object.assign(S, { page }, set);
  if (location.hash !== toHash()) history.pushState({ deep: here().deep + 1, y: 0 }, '', toHash());
  draw();
  scrollTo(0, stay ? y : 0);
  if (inward) slide('push-in');
}
let left = false;
addEventListener('popstate', () => {
  if (!app.L) return;
  if ($('#dlg').open) $('#dlg').close();
  fromHash(location.hash); draw(); scrollTo(0, here().y);
  if (left && !wide()) slide('pull-in');
  left = false;
});
actions({
  go(p) { if (app.L) go(PAGES.includes(p) ? p : 'Overview'); },
  account(i) { if (app.L) go('Account', { acc: String(i) }); },
  closeSide() { go(isShut() ? 'Closed' : 'Accounts'); },
  // Results and Plan are two sides of one page: going back leaves both
  swap(p) { S.page = p; history.replaceState(history.state, '', toHash()); draw(); scrollTo(0, 0); },
  today(v) { dayView(v || 'P&L'); go('Daily', { day: null }); },
  back() { if (here().deep > 0) { left = true; history.back(); } else { S.page = PARENT[S.page] ?? 'Overview'; history.replaceState({ deep: 0, y: 0 }, '', toHash()); draw(); scrollTo(0, 0); } },
  retry: start,
});
app.redraw = draw;
app.askLogin = () => askLogin(start);

function failed(e) {
  const offline = e instanceof StoreError || /fetch|network|HTTP \d/i.test(e.message);
  if (!offline) console.error(e);
  $('#bars').hidden = true;
  put($('#page'), h`<div class="say"><h1>${offline ? 'Can’t reach your ledger' : 'Your ledger couldn’t be read'}</h1><p>${offline ? (login ? 'Check your internet connection. Nothing was changed.' : 'PropROI’s server isn’t answering. Start PropROI on this PC, then try again.') : `Something in it can’t be worked out (${e.message}). Nothing was changed.`}</p><button type="button" class="main" data-act="retry">Try again</button></div>`);
}

async function start() {
  if (login && top !== self) return put($('#page'), h`<div class="say"><h1>Open PropROI in its own window</h1></div>`);      // no other site may wrap the login
  if (login && !login.signedIn()) return app.askLogin();
  put($('#page'), SKELETON);
  try {
    app.T ??= await openTables(new URL('../tables/', import.meta.url).href);
    await Promise.all([load().then(show), app.T.load(plansForSale().map(p => ({ plan: p.id })))]);
    fromHash(location.hash);
    keepUrl();
    draw();
  } catch (e) {
    app.L = null;
    if (e.kind === 'login') app.askLogin(); else failed(e);
  }
}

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

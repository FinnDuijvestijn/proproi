// Signing in and out (online only), and the backup file: saving one, and loading one into an empty ledger.

import { load, login, save } from '../store.js';
import { $, actions, h, put } from './html.js';
import { nice, pl } from './format.js';
import { app, show, today } from './state.js';
import { Stop, commit, toast } from './commit.js';
import { futures } from './futures.js';

let after = () => {};             // what to do once signed in

function page() {
  app.L = app.rows = null;
  document.body.classList.add('out');
  document.title = 'Sign in · PropROI';
  $('#filters').hidden = true;
  put($('#page'), h`<canvas class="sky" aria-hidden="true"></canvas><form class="signin" data-submit="signIn"><h1>PropROI</h1>
    <div class="fields"><div><div class="pair"><input id="email" type="email" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Email" aria-label="Email" required>
    <input id="password" type="password" name="password" autocomplete="current-password" placeholder="Password" aria-label="Password" required></div></div></div>
    <p class="err" id="loginproblem" role="alert"></p><button type="button" class="main" data-act="showSignIn" aria-expanded="false">Sign in</button></form>`);
  futures($('.sky'), $('.signin'));
  overKeyboard();
  drawTools();
}

// On a phone the keyboard covers the bottom of the screen, where the form is: keep it just above.
function overKeyboard() {
  const v = window.visualViewport, form = $('.signin');
  if (form && v) form.style.setProperty('--kb', `${Math.max(0, innerHeight - v.height - v.offsetTop)}px`);
}
for (const k of ['resize', 'scroll']) window.visualViewport?.addEventListener(k, overKeyboard);

// Shows the login page, once an open panel is closed: what is typed there stays readable until then.
export function askLogin(then) {
  if (then) after = then;
  const dlg = $('#dlg');
  if (dlg.open) dlg.addEventListener('close', page, { once: true });
  else page();
}

export function drawTools() {
  put($('#tools'), h`${app.L ? h`<button class="link" data-act="backup">Download backup</button>${login && lastBackup() ? h`<span class="last">last ${nice(lastBackup())}</span>` : ''}` : ''}${login && app.L ? h`<button class="link" data-act="signOut">Sign out</button>` : ''}`);
}

// The online ledger has no backups outside Supabase, so its settings remember the last one saved, for every device.
const REMIND = 30;                // days
const lastBackup = () => app.L?.settings?.backup;
export function backupNudge() {
  const last = lastBackup(), age = last ? Math.round((Date.parse(today()) - Date.parse(last)) / 864e5) : null;
  if (!login || (last && age <= REMIND)) return '';
  return h`<p class="nudge"><span>${last ? `Your last backup is ${pl(age, 'day')} old.` : 'You have no backup of your online ledger yet.'}</span><button class="link" data-act="backup">Download backup</button></p>`;
}
async function remember() {
  if (!login) return;
  try {
    const rows = await load();
    await show((await save([{ op: 'settings', value: { ...rows.settings, backup: today() } }])).ledger);
    app.redraw();
  } catch (e) { if (e.kind === 'login') app.askLogin(); /* the file is saved; only its date isn't */ }
}

const VERSION = 1;
function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { return null; }
  return b?.app === 'proproi' && b.version === VERSION && Array.isArray(b.accounts) && Array.isArray(b.events) && b.settings ? b : null;
}
const loadOps = b => [
  ...b.accounts.map(row => ({ op: 'insert', table: 'accounts', row })),
  ...b.events.map(row => ({ op: 'insert', table: 'events', row })),
  { op: 'settings', value: b.settings },
];

actions({
  // the first tap shows the two fields; from then on the same button signs in
  showSignIn(_, button, e) {
    e.preventDefault();
    button.type = 'submit';
    button.removeAttribute('data-act');
    button.setAttribute('aria-expanded', 'true');
    button.form.classList.add('open');
    $('#email').focus({ preventScroll: true });
  },
  async signIn(_, form) {
    const button = $('button', form), say = $('#loginproblem');
    if (button.disabled) return;
    button.disabled = true;
    say.textContent = '';
    button.textContent = 'Signing in';
    try {
      await login.signIn($('#email').value.trim(), $('#password').value);
      document.body.classList.remove('out');
      after();
    } catch (e) {
      say.textContent = e.message;
      $('#password').select();
    } finally { button.disabled = false; button.textContent = 'Sign in'; }
  },
  async signOut() {
    const done = login.signOut();
    askLogin();
    await done;
    location.reload();            // nothing of the ledger stays in memory
  },
  async backup() {
    const name = `proproi-backup-${today()}.json`, text = JSON.stringify({ app: 'proproi', version: VERSION, saved_on: today(), ...app.rows }, null, 1);
    const file = new File([text], name, { type: 'application/json' });
    // an iPhone app on the home screen can't download, but it can share to Files
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); await remember(); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    await remember();
    toast(`Backup saved as ${name}.`);
  },
  async loadBackup(_, el) {
    const file = el.files[0];
    if (!file) return;
    const b = readBackup(await file.text());
    el.value = '';
    if (!b) { toast('That isn’t a PropROI backup, so nothing was loaded.'); return; }
    await commit(L => {
      if (L.accounts.length || L.expenses.length || L.loose.length) throw new Stop('A backup only loads into an empty ledger, so nothing was loaded.');
      return loadOps(b);
    }, { message: `Backup of ${b.saved_on} loaded: ${b.accounts.length} accounts and ${b.events.length} entries.` });
  },
});

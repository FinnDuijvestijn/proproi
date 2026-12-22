// Keeps the app's own files on the device, so it opens at once (online version only; app.js registers it).
// scripts/publish.py fills in VERSION, HOME and FILES. The ledger is never kept here: it comes from Supabase.
// A new version is fetched whole in the background, then waits until "New version" is tapped.

const VERSION = '1ce2a2b43a', HOME = 'a-d13f063643', FILES = ["a-d13f063643/config.js", "a-d13f063643/core/alpha.js", "a-d13f063643/core/changes.js", "a-d13f063643/core/daily.js", "a-d13f063643/core/history.js", "a-d13f063643/core/ledger.js", "a-d13f063643/core/luck.js", "a-d13f063643/core/numbering.js", "a-d13f063643/core/outcomes.js", "a-d13f063643/core/portfolio.js", "a-d13f063643/core/replay.js", "a-d13f063643/core/sizing.js", "a-d13f063643/core/steps.js", "a-d13f063643/core/tables.js", "a-d13f063643/core/timeline.js", "a-d13f063643/core/value.js", "a-d13f063643/store.js", "a-d13f063643/style.css", "a-d13f063643/supabase.js", "a-d13f063643/tables/alpha-instant-50k-nov27.json", "a-d13f063643/tables/alpha-instant-50k.json", "a-d13f063643/tables/flex-50k-dll-40-eval.json", "a-d13f063643/tables/flex-50k-dll-40.json", "a-d13f063643/tables/flex-50k-dll-50-eval.json", "a-d13f063643/tables/flex-50k-dll-50.json", "a-d13f063643/tables/flex-50k-nodll-40-eval.json", "a-d13f063643/tables/flex-50k-nodll-40.json", "a-d13f063643/tables/flex-50k-nodll-50-eval.json", "a-d13f063643/tables/flex-50k-nodll-50.json", "a-d13f063643/tables/meta.json", "a-d13f063643/ui/account.js", "a-d13f063643/ui/accounts.js", "a-d13f063643/ui/app.js", "a-d13f063643/ui/bars.js", "a-d13f063643/ui/charts.js", "a-d13f063643/ui/commit.js", "a-d13f063643/ui/daily.js", "a-d13f063643/ui/dialog.js", "a-d13f063643/ui/format.js", "a-d13f063643/ui/growth.js", "a-d13f063643/ui/home.js", "a-d13f063643/ui/html.js", "a-d13f063643/ui/icons.js", "a-d13f063643/ui/log.js", "a-d13f063643/ui/login.js", "a-d13f063643/ui/parts.js", "a-d13f063643/ui/payouts.js", "a-d13f063643/ui/plan.js", "a-d13f063643/ui/results.js", "a-d13f063643/ui/settings.js", "a-d13f063643/ui/state.js", "a-d13f063643/ui/theme.js", "a-d13f063643/ui/update.js"];
const PREFIX = 'proproi-', CACHE = PREFIX + VERSION;      // other sites on this address have their own caches

self.addEventListener('install', e => e.waitUntil((async () => {
  const page = await fetch('./', { cache: 'reload' });
  // just after publishing, an old page can still come along with this new file: try again later
  if (!page.ok || !(await page.clone().text()).includes(`"${HOME}/ui/app.js"`)) throw new Error('page and version differ');
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES);
  await cache.put('./', page);
})()));

self.addEventListener('activate', e => e.waitUntil(caches.keys().then(names =>
  Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n))))));

self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

// ignoreVary: servers mark files as differing per asker (Vary), which would make the kept copy miss.
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(r.mode === 'navigate' ? './' : r, { ignoreVary: true })).then(hit => hit ?? fetch(r)));
});

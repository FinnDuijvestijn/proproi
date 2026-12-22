// Keeps the app's own files on the device, so it opens at once (online version only; app.js registers it).
// scripts/publish.py fills in VERSION, HOME and FILES. The ledger is never kept here: it comes from Supabase.
// A new version is fetched whole in the background, then waits until "New version" is tapped.

const VERSION = 'de5ed7b3bd', HOME = 'a-2b9e57f93d', FILES = ["a-2b9e57f93d/config.js", "a-2b9e57f93d/core/alpha.js", "a-2b9e57f93d/core/changes.js", "a-2b9e57f93d/core/daily.js", "a-2b9e57f93d/core/history.js", "a-2b9e57f93d/core/ledger.js", "a-2b9e57f93d/core/luck.js", "a-2b9e57f93d/core/numbering.js", "a-2b9e57f93d/core/outcomes.js", "a-2b9e57f93d/core/portfolio.js", "a-2b9e57f93d/core/replay.js", "a-2b9e57f93d/core/sizing.js", "a-2b9e57f93d/core/steps.js", "a-2b9e57f93d/core/tables.js", "a-2b9e57f93d/core/timeline.js", "a-2b9e57f93d/core/value.js", "a-2b9e57f93d/store.js", "a-2b9e57f93d/style.css", "a-2b9e57f93d/supabase.js", "a-2b9e57f93d/tables/alpha-instant-50k-nov27.json", "a-2b9e57f93d/tables/alpha-instant-50k.json", "a-2b9e57f93d/tables/flex-50k-dll-40-eval.json", "a-2b9e57f93d/tables/flex-50k-dll-40.json", "a-2b9e57f93d/tables/flex-50k-dll-50-eval.json", "a-2b9e57f93d/tables/flex-50k-dll-50.json", "a-2b9e57f93d/tables/flex-50k-nodll-40-eval.json", "a-2b9e57f93d/tables/flex-50k-nodll-40.json", "a-2b9e57f93d/tables/flex-50k-nodll-50-eval.json", "a-2b9e57f93d/tables/flex-50k-nodll-50.json", "a-2b9e57f93d/tables/meta.json", "a-2b9e57f93d/ui/account.js", "a-2b9e57f93d/ui/accounts.js", "a-2b9e57f93d/ui/app.js", "a-2b9e57f93d/ui/charts.js", "a-2b9e57f93d/ui/commit.js", "a-2b9e57f93d/ui/daily.js", "a-2b9e57f93d/ui/dialog.js", "a-2b9e57f93d/ui/format.js", "a-2b9e57f93d/ui/html.js", "a-2b9e57f93d/ui/log.js", "a-2b9e57f93d/ui/login.js", "a-2b9e57f93d/ui/overview.js", "a-2b9e57f93d/ui/payouts.js", "a-2b9e57f93d/ui/plan.js", "a-2b9e57f93d/ui/results.js", "a-2b9e57f93d/ui/sizing.js", "a-2b9e57f93d/ui/state.js", "a-2b9e57f93d/ui/theme.js", "a-2b9e57f93d/ui/update.js"];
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

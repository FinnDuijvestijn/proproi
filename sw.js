// Keeps the app's own files on the device, so it opens at once (online version only; app.js registers it).
// scripts/publish.py fills in VERSION, HOME and FILES. The ledger is never kept here: it comes from Supabase.
// A new version is fetched whole in the background, then waits until "New version" is tapped.

const VERSION = '5410aaf9ca', HOME = 'a-e01d979b70', FILES = ["a-e01d979b70/config.js", "a-e01d979b70/core/alpha.js", "a-e01d979b70/core/changes.js", "a-e01d979b70/core/daily.js", "a-e01d979b70/core/history.js", "a-e01d979b70/core/ledger.js", "a-e01d979b70/core/luck.js", "a-e01d979b70/core/numbering.js", "a-e01d979b70/core/outcomes.js", "a-e01d979b70/core/portfolio.js", "a-e01d979b70/core/replay.js", "a-e01d979b70/core/sizing.js", "a-e01d979b70/core/steps.js", "a-e01d979b70/core/tables.js", "a-e01d979b70/core/timeline.js", "a-e01d979b70/core/value.js", "a-e01d979b70/store.js", "a-e01d979b70/style.css", "a-e01d979b70/supabase.js", "a-e01d979b70/tables/alpha-instant-50k-nov27.json", "a-e01d979b70/tables/alpha-instant-50k.json", "a-e01d979b70/tables/flex-50k-dll-40-eval.json", "a-e01d979b70/tables/flex-50k-dll-40.json", "a-e01d979b70/tables/flex-50k-dll-50-eval.json", "a-e01d979b70/tables/flex-50k-dll-50.json", "a-e01d979b70/tables/flex-50k-nodll-40-eval.json", "a-e01d979b70/tables/flex-50k-nodll-40.json", "a-e01d979b70/tables/flex-50k-nodll-50-eval.json", "a-e01d979b70/tables/flex-50k-nodll-50.json", "a-e01d979b70/tables/meta.json", "a-e01d979b70/ui/account.js", "a-e01d979b70/ui/accounts.js", "a-e01d979b70/ui/app.js", "a-e01d979b70/ui/charts.js", "a-e01d979b70/ui/commit.js", "a-e01d979b70/ui/daily.js", "a-e01d979b70/ui/dialog.js", "a-e01d979b70/ui/format.js", "a-e01d979b70/ui/html.js", "a-e01d979b70/ui/log.js", "a-e01d979b70/ui/login.js", "a-e01d979b70/ui/overview.js", "a-e01d979b70/ui/payouts.js", "a-e01d979b70/ui/plan.js", "a-e01d979b70/ui/results.js", "a-e01d979b70/ui/sizing.js", "a-e01d979b70/ui/state.js", "a-e01d979b70/ui/theme.js", "a-e01d979b70/ui/update.js"];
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

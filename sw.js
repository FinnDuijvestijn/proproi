// Keeps the app's own files on the device, so it opens at once (online version only; app.js registers it).
// scripts/publish.py fills in VERSION, HOME and FILES. The ledger is never kept here: it comes from Supabase.
// A new version is fetched whole in the background, then waits until "New version" is tapped.

const VERSION = 'c04da5499c', HOME = 'a-621dd0b0f7', FILES = ["a-621dd0b0f7/config.js", "a-621dd0b0f7/core/alpha.js", "a-621dd0b0f7/core/changes.js", "a-621dd0b0f7/core/daily.js", "a-621dd0b0f7/core/history.js", "a-621dd0b0f7/core/ledger.js", "a-621dd0b0f7/core/luck.js", "a-621dd0b0f7/core/numbering.js", "a-621dd0b0f7/core/outcomes.js", "a-621dd0b0f7/core/portfolio.js", "a-621dd0b0f7/core/replay.js", "a-621dd0b0f7/core/sizing.js", "a-621dd0b0f7/core/steps.js", "a-621dd0b0f7/core/tables.js", "a-621dd0b0f7/core/timeline.js", "a-621dd0b0f7/core/value.js", "a-621dd0b0f7/store.js", "a-621dd0b0f7/style.css", "a-621dd0b0f7/supabase.js", "a-621dd0b0f7/tables/alpha-instant-50k-nov27.json", "a-621dd0b0f7/tables/alpha-instant-50k.json", "a-621dd0b0f7/tables/flex-50k-dll-40-eval.json", "a-621dd0b0f7/tables/flex-50k-dll-40.json", "a-621dd0b0f7/tables/flex-50k-dll-50-eval.json", "a-621dd0b0f7/tables/flex-50k-dll-50.json", "a-621dd0b0f7/tables/flex-50k-nodll-40-eval.json", "a-621dd0b0f7/tables/flex-50k-nodll-40.json", "a-621dd0b0f7/tables/flex-50k-nodll-50-eval.json", "a-621dd0b0f7/tables/flex-50k-nodll-50.json", "a-621dd0b0f7/tables/meta.json", "a-621dd0b0f7/ui/account.js", "a-621dd0b0f7/ui/accounts.js", "a-621dd0b0f7/ui/app.js", "a-621dd0b0f7/ui/bars.js", "a-621dd0b0f7/ui/charts.js", "a-621dd0b0f7/ui/commit.js", "a-621dd0b0f7/ui/daily.js", "a-621dd0b0f7/ui/dialog.js", "a-621dd0b0f7/ui/format.js", "a-621dd0b0f7/ui/futures.js", "a-621dd0b0f7/ui/growth.js", "a-621dd0b0f7/ui/home.js", "a-621dd0b0f7/ui/html.js", "a-621dd0b0f7/ui/icons.js", "a-621dd0b0f7/ui/log.js", "a-621dd0b0f7/ui/login.js", "a-621dd0b0f7/ui/parts.js", "a-621dd0b0f7/ui/payouts.js", "a-621dd0b0f7/ui/plan.js", "a-621dd0b0f7/ui/results.js", "a-621dd0b0f7/ui/settings.js", "a-621dd0b0f7/ui/state.js", "a-621dd0b0f7/ui/theme.js", "a-621dd0b0f7/ui/update.js"];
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

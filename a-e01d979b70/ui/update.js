// Online only: keeps the app's files on the device (sw.js) and says when a new version is ready.

import { $, actions } from './html.js';

let ready = null;                 // the new version, fetched and waiting

function offer(worker) {
  ready = worker;
  $('#update').hidden = false;
}

export async function keepUpdated() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      // the very first copy isn't an update: nothing older is running
      w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
    });
    // an app on the home screen can stay open for days, so look again each time it comes back
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  } catch { /* a private window: the app works, only without a copy on the device */ }
}

actions({
  update() {
    if (!ready) return;
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    ready.postMessage('update');
  },
});

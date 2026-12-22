// The only file that knows where the ledger is kept: the local server, or Supabase behind a login.
// load() -> { accounts, events, settings }; save(ops) -> { ledger, undo } (all ops or none).

import { ONLINE } from './config.js';
import { StoreError, supabase } from './supabase.js';

export { StoreError };

async function ask(url, options) {
  let r;
  try {
    r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000), ...options });
  } catch {
    throw new StoreError('offline', 'The server didn’t answer.');
  }
  const body = await r.json().catch(() => null);
  if (r.ok && body) return body;
  if (r.status === 422) throw new StoreError('refused', body?.detail?.message || 'The server refused this change.');
  throw new StoreError('offline', `The server had a problem (${r.status}).`);
}
const local = {
  load: () => ask('api/ledger'),
  save: ops => ask('api/batch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ops }) }),
};

// Online only: signedIn(), signIn(email, password), signOut(). null when the ledger is on this PC.
export const login = ONLINE ? supabase(ONLINE) : null;
export const { load, save } = login ?? local;

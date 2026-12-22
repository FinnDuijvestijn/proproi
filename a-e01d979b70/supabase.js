// The ledger in Supabase: login, staying signed in, reading and saving (supabase/schema.sql).
// Plain fetch, no library. The login is kept on this device until you sign out.

export class StoreError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }      // kind: offline | refused | login
}

const KEY = 'proproi-login';
const SOON = 60;                 // seconds before a login pass runs out that it is renewed

export function supabase({ url, key }, box = localStorage) {
  let memory = null;             // when this browser refuses to store anything: signed in until the page closes
  const read = () => { try { return JSON.parse(box.getItem(KEY)) ?? memory; } catch { return memory; } };
  const keep = s => {
    memory = s;
    try { if (s) box.setItem(KEY, JSON.stringify(s)); else box.removeItem(KEY); } catch { /* kept in memory */ }
  };
  const now = () => Date.now() / 1000;
  const signedOut = () => new StoreError('login', 'You’re signed out.');

  async function call(path, body, pass) {
    let r;
    try {
      r = await fetch(url + path, {
        method: 'POST', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000),
        headers: { apikey: key, 'content-type': 'application/json', ...(pass ? { authorization: `Bearer ${pass}` } : {}) },
        body: JSON.stringify(body),
      });
    } catch {
      throw new StoreError('offline', 'Your ledger didn’t answer. Check your internet connection.');
    }
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => null) };
  }

  const accept = b => {
    const s = { access: b.access_token, refresh: b.refresh_token, until: now() + b.expires_in };
    keep(s);
    return s;
  };
  const trouble = r => new StoreError('offline', r.status === 429 ? 'Too many tries. Wait a minute.' : `Your ledger had a problem (${r.status}).`);

  // One renewal at a time, also across tabs: a renewal code works once.
  let renewing = null;
  const alone = f => (navigator.locks ? navigator.locks.request(KEY, f) : f());
  function renew(old) {
    renewing ??= alone(async () => {
      const s = read();
      if (!s) throw signedOut();
      if (s.access !== old) return s;                         // another tab was first
      const r = await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh });
      if (r.ok && r.body?.access_token) return accept(r.body);
      if (r.status === 429 || r.status >= 500) throw trouble(r);
      keep(null);
      throw signedOut();
    }).finally(() => { renewing = null; });
    return renewing;
  }

  async function run(name, args) {
    let s = read();
    if (!s) throw signedOut();
    if (s.until - now() < SOON) s = await renew(s.access);
    let r = await call(`/rest/v1/rpc/${name}`, args, s.access);
    if (r.status === 401) {
      s = await renew(s.access);
      r = await call(`/rest/v1/rpc/${name}`, args, s.access);
      if (r.status === 401) { keep(null); throw signedOut(); }
    }
    if (r.ok && r.body) return r.body;
    if (r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408) throw new StoreError('refused', r.body?.message || 'The change was refused');
    throw trouble(r);
  }

  return {
    signedIn: () => !!read(),
    async signIn(email, password) {
      const r = await call('/auth/v1/token?grant_type=password', { email, password });
      if (r.ok && r.body?.access_token) { accept(r.body); return; }
      if (r.status === 400) throw new StoreError('login', 'That email and password don’t match.');
      throw trouble(r);
    },
    async signOut() {
      const s = read();
      keep(null);
      // also ends the login at Supabase; without internet it only leaves this device
      if (s) await call('/auth/v1/logout?scope=local', {}, s.access).catch(() => {});
    },
    load: () => run('ledger', {}),
    save: ops => run('apply_batch', { ops }),
  };
}

// Solved tables, plan rules and calc summaries, written by scripts/export_tables.py.
// const T = await openTables(); await T.load([{ plan, eval: true }]);

const getJson = async url => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
};

// The solver's state order: floor f, then profit p, then needed total R (all in $100 units).
// at(f, p, R) gives the row of a state, or -1 when the solver has no such state.
function stage(s) {
  const { D, LOCK, T, RMAX } = s, pMax = RMAX - 1, width = pMax + D + 1;
  const first = new Int32Array((D + LOCK + 1) * width).fill(-1);
  let n = 0;
  for (let f = -D; f <= LOCK; f++) {
    const hi = f < LOCK ? Math.min(f + D, pMax) : pMax;
    for (let p = f + 1; p <= hi; p++) {
      first[(f + D) * width + p + D] = n;
      n += RMAX - Math.max(T, p + 1) + 1;
    }
  }
  if (n !== s.V.length) throw new Error(`table has ${s.V.length} states, expected ${n}`);
  const at = (f, p, R = T) => {
    if (f < -D || f > LOCK || p <= f || p > pMax || R > RMAX || R < Math.max(T, p + 1)) return -1;
    const i = first[(f + D) * width + p + D];
    return i < 0 ? -1 : i + R - Math.max(T, p + 1);
  };
  return { ...s, at, start: at(-D, 0) };
}

// Lucid after a payout: the floor is locked, so a profit is a state.
function afterPayout(doc, plan) {
  const { top } = doc, u = plan.unit;
  const D = Math.round(plan.mll / u), LOCK = Math.round((plan.lock - plan.start) / u);
  return { top, D, LOCK, blocks: doc.after, at: (f, p) => (f === LOCK && p > LOCK && p <= top ? p - LOCK - 1 : -1) };
}

// Alpha from its target on. One block per payout count k; at(k, w, f, p, d) gives the row for
// w withdrawn, floor f, profit p (units of plan.unit) and d winning days, or -1: busted or at the live limit.
function paying(doc) {
  const { f0, limit, blocks, shape: [, np, nd] } = doc, nf = doc.shape[0];
  const at = (k, w, f, p, d) => (p <= f || p + w >= limit ? -1 : (((w - blocks[k].w0) * nf + f - f0) * np + p - f0) * nd + d);
  return { f0, limit, blocks, at };
}

export async function openTables(base = 'tables/', fetchJson = getJson) {
  const meta = await fetchJson(base + 'meta.json');
  const evals = {}, funded = {}, alpha = {}, pending = {};

  const plan = id => {
    const p = meta.plans[id];
    if (!p) throw new Error(`unknown plan ${id}`);
    return p;
  };
  const need = (store, id) => {
    if (!store[id]) throw new Error(`tables for ${id} are not loaded`);
    return store[id];
  };
  const once = (name, use) => (pending[name] ??= fetchJson(base + name).then(use)
    .catch(e => { delete pending[name]; throw e; }));

  function loadOne({ plan: id, eval: withEval }) {
    const p = plan(id);
    const jobs = [once(`${id}.json`, doc => {
      if (p.kind === 'instant') { alpha[id] = paying(doc); return; }
      const reach = Object.fromEntries(Object.entries(doc.reach).map(([F, s]) => [F, stage(s)]));
      funded[id] = { reach, after: afterPayout(doc, p) };
    })];
    if (withEval && p.kind === 'eval') jobs.push(once(`${id}-eval.json`, doc => { evals[id] = stage(doc); }));
    return Promise.all(jobs);
  }

  return {
    defaultF: meta.default_F,
    plans: meta.plans,
    plan,
    targets: id => Object.keys(plan(id).calc).map(Number),
    // Summary of a fresh account at cash-out target F: chances, reward, value. No load needed.
    calc(id, F) {
      const c = plan(id).calc[F];
      if (!c) throw new RangeError(`cash-out target ${F} is not available for ${id}`);
      return c;
    },
    load: list => Promise.all(list.map(loadOne)),
    evalStage: id => need(evals, id),
    reach: (id, F) => need(funded, id).reach[F],
    after: id => need(funded, id).after,
    paying: id => need(alpha, id),                 // Alpha only
  };
}

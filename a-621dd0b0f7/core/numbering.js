// Names for Lucid accounts: evals count on as TESTnnn, funded ones as PROnnn.
// Numbers are read from every Lucid label, also closed ones and those with a prefix or a remark around the number.

const FIRM = 'Lucid', EVAL = 'TEST', FUNDED = 'PRO';
export const numbered = plan => plan.firm === FIRM;

const numberIn = (word, label) => Number(new RegExp(`\\b${word}(\\d{1,6})\\b`, 'i').exec(label)?.[1] ?? 0);
// A passed eval gives up its TEST name; settings.renamed keeps it, as { [account id]: { was, now } },
// so its number isn't used twice and the name can come back.
const highest = (L, word) => Math.max(0, ...L.accounts.filter(a => numbered(a.plan))
  .flatMap(a => [a.label, L.settings.renamed?.[a.id]?.was ?? '']).map(l => numberIn(word, l)));

function next(L, word, n) {
  const taken = new Set(L.accounts.map(a => a.label.toUpperCase())), out = [];
  for (let k = highest(L, word) + 1; out.length < n; k++) {
    const name = word + String(k).padStart(3, '0');
    if (!taken.has(name)) out.push(name);
  }
  return out;
}
export const nextEvals = (L, n) => next(L, EVAL, n);

// eval or funded: now, or when it ended. A day that ends an account can still tell what it was before that.
function stage(a) {
  for (const s of [...a.states].reverse())
    for (const x of [s, s.unretired, s.corrected]) if (x?.phase === 'eval' || x?.phase === 'funded') return x.phase;
  return 'eval';
}

// The new names a change brings along. An eval that passes gets the next PRO number, first passed first. When a
// later change takes that pass back, it gets its old name again, unless it was renamed by hand or that name is in use.
// Returns the ops to save together with the change, and the names: passed and back, both [{ from, to }].
export function newNames(before, after) {
  const old = new Map(before.accounts.map(a => [a.id, a])), renamed = {}, label = new Map(after.accounts.map(a => [a.id, a.label]));
  const known = after.settings.renamed ?? {}, back = [], ops = [];
  const name = (a, to) => { label.set(a.id, to); ops.push({ op: 'update', table: 'accounts', id: a.id, row: { label: to } }); return { from: a.label, to }; };
  for (const a of after.accounts) {
    const r = known[a.id];                       // those of deleted accounts are dropped
    if (!r) continue;
    const used = [...label].some(([id, l]) => id !== a.id && l.toUpperCase() === r.was.toUpperCase());
    if (a.error || a.label !== r.now || stage(a) === 'funded' || used) renamed[a.id] = r;
    else back.push(name(a, r.was));
  }
  const day = a => a.states.at(-1).passed_on ?? a.states.at(-1).date;
  const won = after.accounts.filter(a => {
    const was = old.get(a.id);
    return numbered(a.plan) && was && !was.error && !a.error && stage(was) === 'eval' && stage(a) === 'funded' && !numberIn(FUNDED, a.label);
  }).sort((a, b) => (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : a.id - b.id));
  const free = next({ ...after, accounts: after.accounts.map(a => ({ ...a, label: label.get(a.id) })) }, FUNDED, won.length);
  const passed = won.map((a, i) => { renamed[a.id] = { was: a.label, now: free[i] }; return name(a, free[i]); });
  if (passed.length || Object.keys(known).length !== Object.keys(renamed).length) {
    const { renamed: _, ...rest } = after.settings;
    ops.push({ op: 'settings', value: Object.keys(renamed).length ? { ...rest, renamed } : rest });
  }
  return { ops, passed, back };
}

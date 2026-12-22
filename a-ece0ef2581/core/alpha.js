// Alpha accounts: value and today's step of any state. Mirrors engine/instant.py, keep the two in step.
// Before the target: straight at it, in dollars. From there on: the solved policy on a $250 grid, with
// values interpolated between grid points. Profits and floors here are dollars above the start balance.

const EPS = 1e-9, NEAR = 10, GIVE_BACK = 100;
export const payoutCap = (plan, k) => plan.payout_caps[Math.min(k, plan.payout_caps.length - 1)];

// Gross paid out by k payouts nobody logged: each at its cap.
export const usualWithdrawn = (plan, k) => Array.from({ length: k }, (_, i) => payoutCap(plan, i)).reduce((s, x) => s + x, 0);

// What a state looks like to the solver: dollars, winning days, and whether it has reached its target.
export function read(plan, F, s) {
  const k = s.payouts_taken, profit = s.balance - plan.start;
  return {
    k, profit, floor: s.floor - plan.start, d: Math.min(Math.max(s.win_days || 0, 0), plan.win_days),
    withdrawn: k > 0 ? s.withdrawn ?? usualWithdrawn(plan, k) : 0,
    reached: k > 0 || Math.max(s.balance, s.high ?? s.balance) - plan.start >= F - EPS,
  };
}

const split = x => {
  const lo = Math.floor(x + EPS), part = x - lo;
  return part < 1e-6 ? [[lo, 1]] : [[lo, 1 - part], [lo + 1, part]];
};

// Grid points around a state: [weight, withdrawn, floor, profit].
function corners(T, plan, { k, floor, profit, withdrawn, d }) {
  const t = T.paying(plan.id), b = t.blocks[k], u = plan.unit, out = [];
  const w = Math.min(Math.max(withdrawn / u, b.w0), b.w1);
  for (const [f, x] of split(floor / u)) for (const [v, y] of split(w)) for (const [p, z] of split(profit / u))
    if (d < plan.win_days || p + v < t.limit) out.push([x * y * z, v, f, p]);
  const total = out.reduce((s, c) => s + c[0], 0);
  for (const c of out) c[0] /= total;
  return out;
}

const NOTHING = { ev: 0, paid: 0, days: 0 };
function look(T, plan, x) {
  if (x.k >= plan.max_payouts) return NOTHING;
  const t = T.paying(plan.id), b = t.blocks[x.k], out = { ...NOTHING };
  for (const [q, v, f, p] of corners(T, plan, x)) {
    const i = t.at(x.k, v, f, p, x.d);
    if (i < 0) continue;
    out.ev += q * b.EV[i] / 1e4;
    out.paid += q * b.P[i] / 1e8;
    out.days += q * b.E[i] / 1e3;
  }
  return out;
}

// Every way to arrive at the target: [chance, state on arrival], and the trade days it takes.
export function arrivals(plan, F, { floor, profit, d }) {
  const by = new Map(), end = Math.min(plan.lock - plan.start, Math.max(floor, F - plan.mll));
  let alive = 1, days = 0;
  for (let p = profit; p > floor + EPS;) {
    const r = Math.min(plan.day_risk, p - floor), g = F - p, q = r / (r + g), n = Math.min(plan.win_days, d + (g >= plan.win_day_min ? 1 : 0));
    by.set(n, (by.get(n) || 0) + alive * q);
    days += alive;
    alive *= 1 - q;
    p -= r;
  }
  return { days, list: [...by].map(([n, q]) => [q, { k: 0, floor: end, profit: F, withdrawn: 0, d: n, reached: true }]) };
}

export function valueOf(T, plan, F, x) {
  if (x.reached) {
    const v = look(T, plan, x);
    return { ...v, p: v.paid };
  }
  const { list, days } = arrivals(plan, F, x), out = { ev: 0, paid: 0, p: 0, days };
  for (const [q, y] of list) {
    const v = look(T, plan, y);
    out.ev += q * v.ev; out.paid += q * v.paid; out.p += q;
  }
  return out;
}

// Where to stop today: { risk, tp }, or { pay } with the winning days in.
export function stepOf(T, plan, F, x) {
  const { k, d, floor, profit, withdrawn } = x, cushion = profit - floor;
  if (!x.reached) return { risk: Math.min(plan.day_risk, cushion), tp: F - profit, pay: 0 };
  const t = T.paying(plan.id), b = t.blocks[k], u = plan.unit, room = plan.max_profit - profit - withdrawn;
  let near = null;
  for (const c of corners(T, plan, x)) if (t.at(k, c[1], c[2], c[3], d) >= 0 && (!near || c[0] > near[0] + EPS)) near = c;
  const [, v, f, p] = near, i = t.at(k, v, f, p, d), r = b.r[i], g = b.g[i], a = b.a[i], short = plan.keep + plan.min_payout - profit;
  let risk, tp;
  if (a) {
    if (short <= EPS) {
      const cap = payoutCap(plan, k), most = Math.min(cap, profit - plan.keep), whole = a === Math.min(Math.round(cap / u), p - Math.round(plan.keep / u));
      return { risk: 0, tp: 0, pay: whole ? most : Math.min(a * u, most) };
    }
    risk = plan.day_risk; tp = short;
  } else if (r === 1 && g === 1) risk = tp = plan.grind;
  else {
    risk = r === p - f && cushion <= plan.dll ? cushion : r * u;
    tp = Math.max((p + g) * u - profit, plan.win_day_min);
  }
  const most = Math.max(room - NEAR, room / 2);
  if (tp > most) { tp = most; risk = Math.min(risk, Math.max(tp, GIVE_BACK)); }       // close to going live
  return { risk: Math.min(risk, cushion), tp, pay: 0 };
}

// ---------------------------------------------------------------- the whole spread
// From the target on: walk the policy until every path has ended. worth: what a gross payout counts for.
export function spreadOf(T, plan, x, worth, add) {
  const t = T.paying(plan.id), D = Math.round(plan.mll / plan.unit), LOCK = Math.round((plan.lock - plan.start) / plan.unit), done = new Map();
  let live = new Map();
  const put = (m, k, v, f, p, d, cash, w) => {
    if (k >= plan.max_payouts || t.at(k, v, f, p, d) < 0) return add(done, cash, w);
    const key = `${k}|${v}|${f}|${p}|${d}|${cash}`, old = m.get(key);
    if (old) old.w += w; else m.set(key, { k, v, f, p, d, cash, w });
  };
  if (x.k >= plan.max_payouts) return new Map([[0, 1]]);
  for (const [q, v, f, p] of corners(T, plan, x)) put(live, x.k, v, f, p, x.d, 0, q);
  for (let turn = 0; live.size && turn < 5000; turn++) {
    const next = new Map();
    for (const { k, v, f, p, d, cash, w } of live.values()) {
      const b = t.blocks[k], i = t.at(k, v, f, p, d), r = b.r[i], g = b.g[i], a = b.a[i];
      if (w < 1e-13) add(done, cash, w);
      else if (a) put(next, k + 1, v + a, f, p - a, 0, cash + worth(a * plan.unit), w);
      else {
        const q = r / (r + g), trail = y => Math.max(f, Math.min(y - D, LOCK));
        put(next, k, v, trail(p + g), p + g, Math.min(plan.win_days, d + 1), cash, w * q);
        put(next, k, v, trail(p - r), p - r, d, cash, w * (1 - q));
      }
    }
    live = next;
  }
  for (const y of live.values()) add(done, y.cash, y.w);
  return done;
}

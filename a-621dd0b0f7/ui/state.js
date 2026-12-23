// What the screen is showing: the ledger, the page and the filters. Page and filters live in the URL.

import { createLedger, neededTables } from '../core/ledger.js';
import { daily, dayResults, localToday } from '../core/daily.js';
import { history as evHistory } from '../core/history.js';
import { openOutcomes } from '../core/outcomes.js';
import { portfolio } from '../core/portfolio.js';
import { sizing } from '../core/sizing.js';
import { payoutTimeline } from '../core/timeline.js';
import { addDays, shortNames } from './format.js';

export const PAGES = ['Overview', 'Daily', 'Payouts', 'Accounts', 'Results', 'Plan', 'Account', 'Closed', 'Types', 'Sizing', 'Compare', 'Trade'];
export const RANGES = ['7 days', '30 days', '90 days', 'This year', 'Custom', 'All time'];
export const SPANS = ['1 month', '3 months', '1 year', 'Custom'];
export const CHOICES = { per: ['All', '90 days', '30 days'], stage: ['All', 'Eval', 'Funded'] };

export const S = { page: 'Overview', firm: 'All', type: 'All', per: 'All', stage: 'All', range: '30 days', ca: '', cb: '', day: null, span: '1 month', ce: '', acc: '' };
export const app = { T: null, L: null, rows: null, name: l => l, redraw() {}, askLogin() {} };
let memo = new Map();
const once = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key); };

export const today = () => localToday();

export async function ledgerFrom(rows) {
  await app.T.load(neededTables(app.T, rows.accounts));
  return createLedger(app.T, rows);
}
export async function show(rows) {
  const L = await ledgerFrom(rows);
  Object.assign(app, { rows, L, name: shortNames(rows.accounts.map(a => a.label)) });
  memo = new Map();
}

// ---------------------------------------------------------------- filters
export const firms = () => [...new Set(Object.values(app.T.plans).map(p => p.firm))];
export function types(firm = S.firm) {
  const seen = [...app.L.accounts, ...app.L.expenses].filter(x => firm === 'All' || x.firm === firm);
  return [...new Set(seen.map(x => x.type))].sort();
}
export const scope = () => ({ ...(S.firm === 'All' ? {} : { firm: S.firm }), ...(S.type === 'All' ? {} : { type: S.type }) });
export const since = () => (S.per === 'All' ? {} : { from: addDays(today(), -parseInt(S.per, 10)) });

const key = f => JSON.stringify(f) + today();
export const totals = f => once('p' + key(f), () => portfolio(app.L, f));
export const outcomes = f => once('o' + key(f), () => openOutcomes(app.L, f));
export const payouts = (f, to) => once('t' + to + key(f), () => payoutTimeline(app.L, { ...f, today: today(), to }));
export const sizes = f => once('s' + key(f), () => sizing(app.L, f));
export const pastEv = (f = {}) => once('h' + key(f), () => evHistory(app.L, { ...f, today: today() }));
export const days = (f = {}) => once('d' + key(f), () => daily(app.L, { ...f, today: today() }));

export const results = () => once('r', () => dayResults(app.L));

// Plans that can be bought now. Older batches of the same type keep their own rules but aren't sold.
export function plansForSale() {
  const best = {};
  for (const p of Object.values(app.T.plans)) {
    const k = p.firm + p.type;
    if (!best[k] || p.id.length < best[k].id.length) best[k] = p;
  }
  return Object.values(best);
}
export const sameType = plan => Object.values(app.T.plans).filter(p => p.firm === plan.firm && p.type === plan.type).map(p => p.id);
export const planName = p => `${p.firm} ${p.type}`;
export function latestPlan() {
  const last = app.L.accounts.filter(a => !a.entered).reduce((m, a) => (!m || a.bought_on >= m.bought_on ? a : m), null);
  const sale = plansForSale();
  return sale.find(p => last && p.firm === last.firm && p.type === last.type) ?? sale[0];
}
export const freshValue = (id, F) => { const c = app.T.calc(id, F); return c.ticket_ev ?? c.funded_value; };

// ---------------------------------------------------------------- the URL
const KEYS = ['firm', 'type', 'per', 'stage', 'range', 'ca', 'cb', 'day', 'span', 'ce', 'acc'];
const DEFAULTS = { ...S };
export function toHash() {
  const q = new URLSearchParams(KEYS.filter(k => S[k] && S[k] !== DEFAULTS[k] && (S.range === 'Custom' || !/^c[ab]$/.test(k)) && (S.span === 'Custom' || k !== 'ce') && (k !== 'acc' || S.page === 'Account') && (k !== 'day' || S.page === 'Daily')).map(k => [k, S[k]])).toString();
  return `#${S.page.toLowerCase()}${q ? '?' + q : ''}`;
}
export function fromHash(hash) {
  const [page, q] = hash.replace(/^#/, '').split('?'), v = new URLSearchParams(q || '');
  Object.assign(S, DEFAULTS, { page: PAGES.find(p => p.toLowerCase() === page) || 'Overview' });
  const date = x => /^\d{4}-\d\d-\d\d$/.test(x || '') && !Number.isNaN(Date.parse(x));
  if (firms().includes(v.get('firm'))) S.firm = v.get('firm');
  if (types().includes(v.get('type'))) S.type = v.get('type');
  for (const k of ['per', 'stage']) if (CHOICES[k].includes(v.get(k))) S[k] = v.get(k);
  if (RANGES.includes(v.get('range'))) S.range = v.get('range');
  if (SPANS.includes(v.get('span'))) S.span = v.get('span');
  if (app.L.accounts.some(a => String(a.id) === v.get('acc'))) S.acc = v.get('acc'); else if (S.page === 'Account') S.page = 'Accounts';
  for (const k of ['ca', 'cb', 'day', 'ce']) if (date(v.get(k))) S[k] = v.get(k);
}
export const keepUrl = () => { if (location.hash !== toHash()) history.replaceState(history.state, '', toHash()); };

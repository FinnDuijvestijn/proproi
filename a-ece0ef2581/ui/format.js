// How numbers, dates and names are written, and how typed numbers are read.

const fmt = (x, d) => Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const usd = x => (Math.round(x) < 0 ? '−' : '') + '$' + fmt(Math.round(x), 0);
export const sg = x => (Math.round(x) > 0 ? '+' : '') + usd(x);
// cents when there are any: for amounts typed by hand
export const exact = x => (x < 0 ? '−' : '') + '$' + fmt(x, Math.abs(x * 100 - Math.round(x) * 100) > 0.4 ? 2 : 0);
export const pc = x => (Math.round(x * 100) < 0 ? '−' : '') + Math.abs(x * 100).toFixed(0) + '%';
// a chance: never rounded to a certainty it isn't
export const odds = p => (p > 0.995 ? 'over 99%' : p > 1e-9 && p < 0.005 ? 'under 1%' : pc(p));
export const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const word = v => (Math.round(v) > 0 ? 'up' : Math.round(v) < 0 ? 'down' : 'flat');
export const col = v => (Math.round(v) > 0 ? 'g' : Math.round(v) < 0 ? 'l' : 'mut');

const at = d => new Date(d + 'T00:00');
export const nice = d => at(d).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', ...(at(d).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
});
// a coming date: the year only when it could be mistaken
export const soon = d => (Date.parse(d) - Date.now() > 300 * 864e5 ? nice(d) : at(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
export const niceW = d => at(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
export const month = m => at(m + '-15').toLocaleDateString('en-GB', { month: 'short' });

export const monthName = m => at(m + '-15').toLocaleDateString('en-GB', { month: 'long' });
// a simulated amount: only as precise as it is
export const near = (x, to = 50) => Math.round(x / to) * to;

const DAY = 864e5;
export const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
// The same day n months later, or that month's last day.
export function addMonths(d, n) {
  const [y, m, day] = d.split('-').map(Number), end = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, end))).toISOString().slice(0, 10);
}
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// Reads 1,250.50 and 1.250,50 and -300; three digits after one separator are thousands. NaN when unclear.
export function num(s) {
  s = String(s).trim().replace(/[$€\s]/g, '').replace(/[−–]/g, '-');
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}

// Long account numbers are shown by their last part, unless two accounts would look the same.
export function shortNames(labels) {
  const short = l => (/^\w+-\w+-\w+$/.test(l) ? l.split('-').at(-1) : l), seen = {};
  for (const l of labels) seen[short(l)] = (seen[short(l)] || 0) + 1;
  return l => (seen[short(l)] > 1 ? l : short(l));
}

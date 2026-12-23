// The app's own line icons, 24 x 24. A filled part shows only when the icon is on (the current tab).

import { h } from './html.js';

const raw = s => { const x = h``; x.s = s; return x; };        // our own markup, never typed text
const P = {
  home: ['<path d="M4 11.2 12 4l8 7.2V19a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 19z"/>', ''],
  accounts: ['<rect x="3.5" y="8.5" width="17" height="11.5" rx="2.8"/>', '<path d="M6.5 5h11"/>'],
  payouts: ['', '<path d="M12 4v10.5M7.8 10.6l4.2 4.2 4.2-4.2M4 15.5V18a2.2 2.2 0 0 0 2.2 2.2h11.6A2.2 2.2 0 0 0 20 18v-2.5"/>'],
  insights: ['', '<path d="M5 20v-6M12 20V4.5M19 20V10"/>'],
  plan: ['', '<path d="M4.5 4v13.5A2 2 0 0 0 6.5 19.5H20M8 14.5l3.5-5 3 2.5L19 6.5"/>'],
  plus: ['', '<path d="M12 5v14M5 12h14"/>'],
  minus: ['', '<path d="M5 12h14"/>'],
  x: ['', '<path d="m6 6 12 12M18 6 6 18"/>'],
  filter: ['', '<path d="M4 7h16M7 12h10M10 17h4"/>'],
  person: ['<circle cx="12" cy="8.5" r="3.8"/>', '<path d="M4.8 20c.9-3.6 3.8-5.4 7.2-5.4s6.3 1.8 7.2 5.4"/>'],
  left: ['', '<path d="m14.5 6-6 6 6 6"/>'],
  right: ['', '<path d="m9.5 6 6 6-6 6"/>'],
  down: ['', '<path d="m6 9.5 6 6 6-6"/>'],
  more: ['', '<path stroke-width="3" d="M5.5 12h.01M12 12h.01M18.5 12h.01"/>'],
  cal: ['', '<rect x="4" y="5.5" width="16" height="15" rx="3.2"/><path d="M4 10.5h16M8.5 3v4M15.5 3v4"/>'],
  back: ['', '<path d="M9 6h9.5A1.5 1.5 0 0 1 20 7.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5.5-6zM11.5 9.8l4.4 4.4M15.9 9.8l-4.4 4.4"/>'],
  pen: ['', '<path d="M5 19l.8-3.6L16 5.2a1.9 1.9 0 0 1 2.7 2.7L8.5 18.2z"/>'],
  check: ['', '<path d="m5.5 12.5 4.3 4.3 8.7-9.3"/>'],
  trash: ['', '<path d="M5 7h14M9.5 7V5a1.2 1.2 0 0 1 1.2-1.2h2.6A1.2 1.2 0 0 1 14.5 5v2M7 7l.8 11.5A1.6 1.6 0 0 0 9.400 20h5.2a1.6 1.6 0 0 0 1.6-1.5L17 7"/>'],
  bag: ['', '<path d="M6 8.5h12l1 11.5H5zM9 11V7a3 3 0 0 1 6 0v4"/>'],
  card: ['', '<rect x="3.5" y="6" width="17" height="12.5" rx="2.6"/><path d="M3.5 10.5h17"/>'],
  save: ['', '<path d="M12 4v10M8 10.5l4 4 4-4M5 19.5h14"/>'],
  load: ['', '<path d="M12 15V5M8 8.5l4-4 4 4M5 19.5h14"/>'],
  out: ['', '<path d="M10 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H10M14.5 8l4 4-4 4M18 12H9.5"/>'],
  warn: ['', '<path d="M12 4.5 20.5 19h-17zM12 10.5v4M12 16.800h.01"/>'],
};
export const ic = (name, size = 24, { on = false, w = 1.8 } = {}) => {
  const [fill, line] = P[name];
  return raw(`<svg class="ic" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${on && !fill ? 2.4 : w}" stroke-linecap="round" stroke-linejoin="round">${fill ? `<g fill="${on ? 'currentColor' : 'none'}">${fill}</g>` : ''}${line}</svg>`);
};

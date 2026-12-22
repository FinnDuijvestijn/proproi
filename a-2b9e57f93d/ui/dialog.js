// The drawer on the right: opening, swapping its content, form fields and error text.

import { $, actions, h, put } from './html.js';
import { num } from './format.js';

const dlg = $('#dlg');

export function open(label, content) {
  put(dlg, h`<button type="button" class="close" data-act="closeDialog">Close</button>${content}`);
  dlg.setAttribute('aria-label', label);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
actions({ closeDialog() { dlg.close(); } });
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

export function field(id, label, value = '', { type = 'text', mode, max, hint, list, required = true } = {}) {
  const limit = !max ? '' : type === 'date' ? h`max="${max}"` : h`maxlength="${max}"`;
  return h`<label class="field" for="${id}">${label}<input id="${id}" type="${type}" value="${value}" autocomplete="off" ${mode ? h`inputmode="${mode}"` : ''} ${limit} ${list ? h`list="${list}"` : ''} ${required ? h`required` : ''}>${hint ? h`<small>${hint}</small>` : ''}</label>`;
}
export const select = (id, label, options, value) =>
  h`<label class="field" for="${id}">${label}<select id="${id}">${options.map(([v, t]) => h`<option value="${v}" ${String(v) === String(value) ? h`selected` : ''}>${t}</option>`)}</select></label>`;
// The + / − switch in front of an amount: phone number pads often have no minus. Its buttons run act with "key:1" or "key:-1".
const SIGNS = [[1, '+', 'g', 'win'], [-1, '−', 'l', 'loss']];
export const signSwitch = (s, act, key, name) => h`<span class="sign" role="group" aria-label="${name}, win or loss">${SIGNS.map(([v, t, c, word]) => h`<button type="button" class="${c}" tabindex="-1" data-act="${act}" data-arg="${key}:${v}" aria-label="${word}" aria-pressed="${s === v}">${t}</button>`)}</span>`;
export function showSign(box, s) { for (const b of box.querySelectorAll('.sign button')) b.setAttribute('aria-pressed', b.dataset.arg.endsWith(`:${s}`)); }
export const splitSign = text => { const m = text.match(/^\s*([-−–+])/); return m ? { s: m[1] === '+' ? 1 : -1, v: text.replace(m[0], '') } : { s: null, v: text }; };

// A form field for a win or a loss, with that switch in front.
export const signed = (id, label, value) => h`<div class="field signed" id="${id}Box"><label for="${id}">${label}</label><div class="signrow">${signSwitch(value < 0 ? -1 : 1, 'fieldSign', id, label)}<input id="${id}" autocomplete="off" inputmode="decimal" placeholder="0" value="${Math.abs(value)}" required></div></div>`;
export const signedNumber = id => Math.abs(number(id)) * ($(`#${id}Box .l`).getAttribute('aria-pressed') === 'true' ? -1 : 1);
actions({ fieldSign(arg) { const [id, s] = arg.split(':'); showSign($(`#${id}Box`), s); problem(''); } });
dlg.addEventListener('input', e => {
  const box = e.target.closest('.signed');
  if (!box) return;
  const { s, v } = splitSign(e.target.value);
  if (s) { e.target.value = v; showSign(box, s); }
}, true);

export const errorLine = h`<p class="err" id="problem" role="alert"></p>`;

export const read = id => $('#' + id)?.value.trim() ?? '';
export const number = id => num(read(id));
export const bad = (id, ok, message) => { $('#' + id)?.setCustomValidity(ok ? '' : message); return !!ok; };
export function problem(message) {
  const el = $('#problem');
  if (!el) return;
  el.textContent = message;
  if (message) el.scrollIntoView({ block: 'center' });
}

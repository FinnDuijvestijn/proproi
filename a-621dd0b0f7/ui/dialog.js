// Everything that opens over a page: a full screen (the Log, a form) or a sheet from below (a menu, a question).

import { $, actions, h, put } from './html.js';
import { num } from './format.js';
import { ic } from './icons.js';

const dlg = $('#dlg');
dlg.tabIndex = -1;

export function open(label, content, kind = 'full') {
  put(dlg, kind === 'sheet' ? h`<div class="grab" aria-hidden="true"></div><div class="sheet">${content}</div>` : content);
  dlg.className = kind;
  dlg.style.transform = '';
  dlg.setAttribute('aria-label', label);
  if (!dlg.open) dlg.showModal();
  dlg.focus({ preventScroll: true });           // not the first field: a phone would open its keyboard or date picker
  dlg.scrollTop = 0;
}
export const close = () => dlg.close();
actions({ closeDialog: close });
dlg.addEventListener('click', e => { if (e.target === dlg) close(); });

// A sheet follows the finger down and closes when it is let go far enough, or fast enough.
let from = null, when = 0;
dlg.addEventListener('pointerdown', e => {
  if (dlg.className !== 'sheet' || dlg.scrollTop > 0 || e.target.closest('input,select')) return;
  from = e.clientY; when = e.timeStamp;
});
dlg.addEventListener('pointermove', e => {
  if (from === null) return;
  const y = e.clientY - from;
  if (y > 6) { dlg.setPointerCapture(e.pointerId); dlg.classList.add('drag'); dlg.style.transform = `translateY(${y}px)`; }
});
const drop = e => {
  if (from === null) return;
  const y = e.clientY - from, fast = y / Math.max(1, e.timeStamp - when) > 0.5;
  from = null;
  dlg.classList.remove('drag');
  dlg.style.transform = '';
  if (e.type === 'pointerup' && (y > 110 || (y > 30 && fast))) close();
};
for (const k of ['pointerup', 'pointercancel']) dlg.addEventListener(k, drop);

// ---------------------------------------------------------------- forms
export const formHead = (name, sub = '') => h`<header class="push form"><button type="button" class="round fill" aria-label="Close without saving" data-act="closeDialog">${ic('x', 22)}</button><div><h2>${name}</h2>${sub ? h`<p>${sub}</p>` : ''}</div><span class="round"></span></header>`;
const label = (name, hint) => h`<span class="a"><span class="n">${name}</span>${hint !== undefined ? h`<small>${hint}</small>` : ''}</span>`;
export function field(id, name, value = '', { type = 'text', mode, max, hint, list, place, required = true } = {}) {
  const limit = !max ? '' : type === 'date' ? h`max="${max}"` : h`maxlength="${max}"`;
  return h`<label class="it fld" for="${id}">${label(name, hint)}<input id="${id}" type="${type}" value="${value}" autocomplete="off" ${mode ? h`inputmode="${mode}"` : ''} ${limit} ${place ? h`placeholder="${place}"` : ''} ${list ? h`list="${list}"` : ''} ${required ? h`required` : ''}></label>`;
}
export const select = (id, name, options, value, hint) =>
  h`<label class="it fld" for="${id}">${label(name, hint)}<select id="${id}">${options.map(([v, t]) => h`<option value="${v}" ${String(v) === String(value) ? h`selected` : ''}>${t}</option>`)}</select></label>`;
// An amount that can be a win or a loss: phone number pads often have no minus, so the sign is a button.
export const signed = (id, name, value, hint) => h`<div class="it fld" id="${id}Box" data-s="${value < 0 ? -1 : 1}">${h`<label class="a" for="${id}"><span class="n">${name}</span>${hint ? h`<small>${hint}</small>` : ''}</label>`}<button type="button" class="flip" data-act="flip" data-arg="${id}" aria-label="Switch plus and minus">${value < 0 ? '−' : '+'}</button><input id="${id}" autocomplete="off" inputmode="decimal" placeholder="0" value="${Math.abs(value)}" required></div>`;
export const signedNumber = id => Math.abs(number(id)) * Number($(`#${id}Box`).dataset.s);
function setSign(id, s) { const b = $(`#${id}Box`); b.dataset.s = s; $('.flip', b).textContent = s < 0 ? '−' : '+'; }
actions({ flip(id) { setSign(id, -$(`#${id}Box`).dataset.s); problem(''); } });
dlg.addEventListener('input', e => {
  const box = e.target.closest('[data-s]'), m = box && e.target.value.match(/^\s*([-−–+])/);
  if (m) { e.target.value = e.target.value.replace(m[0], ''); setSign(e.target.id, m[1] === '+' ? 1 : -1); }
}, true);

export const errorLine = h`<p class="err" id="problem" role="alert"></p>`;
export const saveBar = (text, cls = '') => h`<div class="savebar">${errorLine}<button class="main ${cls}">${text}</button></div>`;

export const read = id => $('#' + id)?.value.trim() ?? '';
export const number = id => num(read(id));
export const bad = (id, ok, message) => { $('#' + id)?.setCustomValidity(ok ? '' : message); return !!ok; };
export function problem(message) { const el = $('#problem'); if (el) el.textContent = message; }

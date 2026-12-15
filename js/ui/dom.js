// Petits outils d'interface : gabarits HTML échappés, mise en forme du texte pédagogique,
// notifications, fenêtres modales.

import { esc } from '../core/text.js';

const RAW = Symbol('raw');
/** Marque une chaîne comme HTML sûr (déjà échappé ou produit par nous). */
export const raw = s => ({ [RAW]: true, s: String(s ?? '') });

/** Gabarit HTML : toutes les valeurs interpolées sont échappées, sauf raw() et tableaux de raw(). */
export function html(strings, ...vals) {
  let out = strings[0];
  vals.forEach((v, i) => {
    out += render(v) + strings[i + 1];
  });
  return raw(out);
}
function render(v) {
  if (v == null || v === false) return '';
  if (Array.isArray(v)) return v.map(render).join('');
  if (v[RAW]) return v.s;
  return esc(v);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Remplace le contenu d'un élément. */
export function mount(el, content) {
  el.innerHTML = render(content);
  return el;
}

/**
 * Mise en forme légère du texte pédagogique :
 *   **gras**, *italique*, {{anglais}} (mot anglais cliquable pour l'entendre), retours à la ligne.
 */
export function rich(text) {
  if (text == null) return raw('');
  let s = esc(text);
  s = s.replace(/\{\{(.+?)\}\}/g, (_, w) => `<button type="button" class="say" data-say="${w}">${w}</button>`);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(«])\*(?!\s)(.+?)\*(?=[\s).,;:!?»]|$)/g, '$1<em>$2</em>');
  s = s.replace(/\n/g, '<br>');
  return raw(s);
}

/** Phrase avec un trou ___ mis en valeur. */
export function gap(text) {
  return raw(esc(text).replace(/_{3,}/g, '<span class="gap">&nbsp;</span>'));
}

let toastTimer;
export function toast(msg, kind = '') {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.className = `toast show ${kind}`;
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/**
 * Fenêtre modale (feuille qui monte du bas sur mobile). Renvoie { el, close }.
 * `content` peut être une chaîne raw() ou une fonction (el) => raw().
 */
export function sheet(content, { onClose, wide = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><button class="sheet-close" aria-label="Fermer">×</button><div class="sheet-body"></div></div>`;
  document.body.append(wrap);
  const body = $('.sheet-body', wrap);
  const close = () => {
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 220);
    onClose?.();
  };
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('.sheet-close')) close(); });
  mount(body, typeof content === 'function' ? content(body) : content);
  requestAnimationFrame(() => wrap.classList.add('open'));
  return { el: body, close };
}

/** Confirmation simple, renvoie une promesse booléenne. */
export function confirmBox(message, { ok = 'Confirmer', cancel = 'Annuler', danger = false } = {}) {
  return new Promise(resolve => {
    let done = false;
    const s = sheet(html`<p class="confirm-text">${message}</p>
      <div class="row end"><button class="btn ghost" data-a="no">${cancel}</button><button class="btn ${danger ? 'danger' : ''}" data-a="yes">${ok}</button></div>`,
    { onClose: () => { if (!done) resolve(false); } });
    s.el.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      done = true;
      resolve(a === 'yes');
      s.close();
    });
  });
}

export const pct = x => `${Math.round(x * 100)} %`;

/** Pluriel simple : plural(3, 'mot') → « 3 mots ». */
export const plural = (n, word, pluralWord = word + 's') => `${n} ${n > 1 ? pluralWord : word}`;

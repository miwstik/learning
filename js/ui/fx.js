// Effets d'interface : sons discrets générés à la volée (aucun fichier), confettis légers,
// compteurs animés et transitions entre écrans. Tout respecte « Réduire les animations ».

import { state } from '../services/state.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Sons ----------
let ctx = null;
function audio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
/** notes : [fréquence, départ (s), durée (s), forme, volume] */
function tone(notes) {
  if (!state.settings.sound) return;
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + 0.01;
  for (const [f, at, dur, type = 'sine', vol = 0.1] of notes) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t0 + at);
    g.gain.linearRampToValueAtTime(vol, t0 + at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    o.connect(g).connect(ac.destination);
    o.start(t0 + at);
    o.stop(t0 + at + dur + 0.05);
  }
}
export const sfx = {
  good: () => tone([[784, 0, 0.14], [1175, 0.08, 0.3]]),
  almost: () => tone([[659, 0, 0.14], [784, 0.08, 0.22, 'sine', 0.08]]),
  bad: () => tone([[233, 0, 0.2, 'triangle', 0.12], [196, 0.1, 0.26, 'triangle', 0.1]]),
  done: () => tone([[523, 0, 0.2], [659, 0.12, 0.2], [784, 0.24, 0.2], [1047, 0.36, 0.5]]),
  soft: () => tone([[523, 0, 0.2, 'sine', 0.07], [659, 0.14, 0.35, 'sine', 0.07]]),
  combo: n => tone([[880 + Math.min(n, 10) * 40, 0, 0.12, 'sine', 0.06]]),
};

// ---------- Confettis (≈ 90 particules, 1,6 s, canvas temporaire) ----------
export function confetti() {
  if (reduced()) return;
  const cv = document.createElement('canvas');
  cv.className = 'confetti';
  document.body.append(cv);
  const dpr = devicePixelRatio || 1;
  const W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const cols = ['#4B3FE0', '#6B5CFF', '#DB2777', '#FF85B3', '#F5A524', '#17A05A'];
  const ps = Array.from({ length: 90 }, () => ({
    x: W / 2, y: H * 0.32, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 12 - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3, s: 6 + Math.random() * 6, col: cols[(Math.random() * cols.length) | 0],
  }));
  const start = performance.now();
  const frame = now => {
    const t = now - start;
    c.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      c.save();
      c.globalAlpha = Math.max(0, 1 - t / 1600);
      c.translate(p.x, p.y); c.rotate(p.r);
      c.fillStyle = p.col;
      c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      c.restore();
    }
    if (t < 1600) requestAnimationFrame(frame); else cv.remove();
  };
  requestAnimationFrame(frame);
}

/** Fait défiler un nombre de 0 à sa valeur (data-to, data-suf facultatif). */
export function countUp(el, delay = 300) {
  const to = Number(el.dataset.to) || 0;
  const suf = el.dataset.suf ?? '';
  if (reduced()) { el.textContent = to + suf; return; }
  el.textContent = 0 + suf;
  setTimeout(() => {
    const start = performance.now();
    const step = now => {
      const p = Math.min(1, (now - start) / 900);
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))) + suf;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, delay);
}

/** Exécute un changement d'écran dans une transition fluide, si le navigateur la propose. */
export function transition(fn) {
  if (!document.startViewTransition || reduced() || document.hidden) return fn();
  try { document.startViewTransition(fn); } catch { fn(); }
}

// Voix : synthèse vocale du système (gratuite, hors ligne sur iPhone), audio natif Tatoeba,
// reconnaissance vocale quand le navigateur la propose, et enregistrement de sa propre voix.

import { state } from './state.js';

const synth = globalThis.speechSynthesis;
let voices = [];

function refreshVoices() {
  voices = synth?.getVoices?.() ?? [];
}
if (synth) {
  refreshVoices();
  synth.addEventListener?.('voiceschanged', refreshVoices);
}

export const ttsAvailable = () => !!synth;

/** Voix anglaises disponibles, groupées par variante. */
export function englishVoices() {
  refreshVoices();
  const en = voices.filter(v => /^en[-_]/i.test(v.lang));
  return {
    us: en.filter(v => /US/i.test(v.lang)),
    uk: en.filter(v => /GB|UK/i.test(v.lang)),
    other: en.filter(v => !/US|GB|UK/i.test(v.lang)),
  };
}

// Voix réputées naturelles (iOS, macOS, Windows, Android, Chrome) ; les « Enhanced/Premium » d'abord.
const PREFERRED = {
  us: ['Ava', 'Samantha', 'Allison', 'Evan', 'Nathan', 'Zoe', 'Tom', 'Aria', 'Jenny', 'Guy', 'Google US English'],
  uk: ['Serena', 'Daniel', 'Kate', 'Arthur', 'Stephanie', 'Oliver', 'Martha', 'Libby', 'Sonia', 'Ryan', 'Google UK English Female', 'Google UK English Male'],
};
const NOVELTY = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Ralph|Kathy|Grandma|Grandpa|Rocko|Shelley|Sandy|Flo|Eddy|Reed/i;

function pickVoice(variant) {
  const groups = englishVoices();
  const pool = (groups[variant].length ? groups[variant] : [...groups.us, ...groups.uk, ...groups.other]).filter(v => !NOVELTY.test(v.name));
  const chosen = variant === 'uk' ? state.settings.voiceUK : state.settings.voiceUS;
  if (chosen) { const v = pool.find(x => x.name === chosen); if (v) return v; }
  const quality = v => (/(Premium|Enhanced|Natural|Neural)/i.test(v.name) ? 0 : 1);
  for (const name of PREFERRED[variant]) {
    const v = pool.filter(x => x.name.includes(name)).sort((a, b) => quality(a) - quality(b))[0];
    if (v) return v;
  }
  return pool.sort((a, b) => quality(a) - quality(b))[0] ?? null;
}

let mixToggle = false;
/** Variante à utiliser : celle demandée, sinon le réglage (avec alternance en mode « les deux »). */
export function resolveAccent(accent) {
  if (accent === 'us' || accent === 'uk') return accent;
  const pref = state.settings.accent;
  if (pref === 'us' || pref === 'uk') return pref;
  mixToggle = !mixToggle;
  return mixToggle ? 'us' : 'uk';
}

/** Une lettre seule est lue « the letter X » pour éviter que « A » soit lu comme l'article. */
function speakable(text) {
  const t = String(text).trim();
  if (/^[A-Z]$/.test(t)) return `the letter ${t}`;
  return t;
}

let current = null;
/**
 * Lit un texte en anglais. Renvoie une promesse résolue à la fin de la lecture.
 * @param {string} text
 * @param {{accent?: 'us'|'uk', rate?: number, onBoundary?: Function}} opts
 */
export function speak(text, { accent, rate, onBoundary } = {}) {
  stopAudio();
  if (!synth || !text) return Promise.resolve();
  const variant = resolveAccent(accent);
  const u = new SpeechSynthesisUtterance(speakable(text));
  const v = pickVoice(variant);
  if (v) u.voice = v;
  u.lang = v?.lang ?? (variant === 'uk' ? 'en-GB' : 'en-US');
  u.rate = rate ?? state.settings.rate;
  u.pitch = 1;
  if (onBoundary) u.onboundary = onBoundary;
  return new Promise(resolve => {
    const done = () => { if (current === u) current = null; resolve(); };
    u.onend = done;
    u.onerror = done;
    current = u;
    // iOS : un cancel() juste avant speak() peut avaler la phrase ; on laisse un battement.
    setTimeout(() => synth.speak(u), synth.speaking ? 60 : 0);
    // Garde-fou si onend ne se déclenche jamais (bug connu de certains navigateurs).
    setTimeout(done, 1200 + text.length * 140 / (u.rate || 1));
  });
}

let audioEl = null;
export function stopAudio() {
  synth?.cancel();
  current = null;
  if (audioEl) { audioEl.pause(); audioEl = null; }
}

/** Audio natif enregistré par un locuteur de Tatoeba (en ligne), sinon voix de synthèse. */
export function playNative(sentence, opts = {}) {
  if (!navigator.onLine || !sentence.i) return speak(sentence.e, opts);
  stopAudio();
  return new Promise(resolve => {
    const a = new Audio(`https://audio.tatoeba.org/sentences/eng/${sentence.i}.mp3`);
    audioEl = a;
    a.playbackRate = opts.rate && opts.rate < 0.9 ? 0.8 : 1;
    a.onended = () => resolve();
    a.onerror = () => { audioEl = null; speak(sentence.e, opts).then(resolve); };
    a.play().catch(() => { audioEl = null; speak(sentence.e, opts).then(resolve); });
  });
}

/** Joue une suite de répliques (dialogue), avec la voix de chaque personnage. */
export async function speakSequence(items, { onLine, signal } = {}) {
  for (let i = 0; i < items.length; i++) {
    if (signal?.aborted) return;
    onLine?.(i);
    await speak(items[i].text, { accent: items[i].accent });
    if (signal?.aborted) return;
    await new Promise(r => setTimeout(r, 350));
  }
  onLine?.(-1);
}

// ---------- Reconnaissance vocale ----------
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const sttAvailable = () => !!Recognition;

/**
 * Écoute l'apprenant et renvoie les transcriptions possibles (meilleure d'abord).
 * Rejette avec un message en français si le micro ou le service n'est pas disponible.
 */
export function listen({ accent = 'us', timeout = 9000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!Recognition) return reject(new Error('unsupported'));
    stopAudio();
    const rec = new Recognition();
    rec.lang = accent === 'uk' ? 'en-GB' : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    rec.continuous = false;
    let done = false;
    const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); try { rec.stop(); } catch { /* déjà arrêté */ } fn(v); } };
    const timer = setTimeout(() => finish(reject, new Error('timeout')), timeout);
    rec.onresult = e => {
      const alts = [...e.results[0]].map(r => r.transcript);
      finish(resolve, alts);
    };
    rec.onerror = e => finish(reject, new Error(e.error || 'error'));
    rec.onend = () => finish(reject, new Error('no-speech'));
    try { rec.start(); } catch (e) { finish(reject, e); }
  });
}

export function sttErrorMessage(err) {
  const m = err?.message;
  if (m === 'unsupported') return 'La reconnaissance vocale n’est pas disponible ici. Enregistre-toi et compare à l’oreille.';
  if (m === 'not-allowed' || m === 'service-not-allowed') return 'Accès au micro refusé. Sur iPhone : Réglages › Safari › Micro, ou ouvre l’appli dans Safari.';
  if (m === 'no-speech' || m === 'timeout') return 'Je n’ai rien entendu. Rapproche-toi du micro et réessaie.';
  if (m === 'network') return 'La reconnaissance vocale demande une connexion Internet.';
  return 'La reconnaissance vocale a échoué. Utilise l’enregistrement ou la dictée du clavier.';
}

// ---------- Enregistrement de sa voix (shadowing) ----------
export const recorderAvailable = () => !!(navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder);

/** Démarre un enregistrement ; renvoie { stop: () => Promise<url> }. */
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.start();
  return {
    stop: () => new Promise(resolve => {
      rec.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        resolve(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' })));
      };
      rec.stop();
    }),
  };
}

export function playUrl(url) {
  stopAudio();
  const a = new Audio(url);
  audioEl = a;
  return a.play().catch(() => {});
}

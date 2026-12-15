// Icônes au trait, dans l'esprit d'un croquis à la plume (stroke = couleur de l'encre).
import { raw } from './dom.js';

const P = {
  compass: '<circle cx="12" cy="12" r="9.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4"/><path d="M14.8 9.2 13 13l-3.8 1.8L11 11z" fill="currentColor" fill-opacity=".25"/>',
  map: '<path d="M3.5 6.2 9 4l6 2.2 5.5-2.2v13.6L15 19.8 9 17.6l-5.5 2.2z"/><path d="M9 4v13.6M15 6.2v13.6"/><path d="M5.5 9.5l1.5 1.5M7 9.5 5.5 11" stroke-width="1.2"/>',
  chest: '<path d="M3.5 10.5h17v8.2a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/><path d="M3.5 10.5V9a5 5 0 0 1 5-5h7a5 5 0 0 1 5 5v1.5"/><path d="M8 4.4v15.3M16 4.4v15.3"/><rect x="10.6" y="11.6" width="2.8" height="3.4" rx=".6"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v13.5M8 10.5h8"/><path d="M4.5 13.5c.5 4 3.6 7 7.5 7s7-3 7.5-7"/><path d="m3 15 1.5-1.8L6.5 15M17.5 15l2-1.8L21 15"/>',
  quill: '<path d="M20.5 3.5c-6.5.6-11.6 5.2-13 12.5l-1.2 4.5"/><path d="M20.5 3.5c-1 5.5-4.8 9.7-10.8 11"/><path d="M9.5 9.5c2 .2 3.8-.2 5.4-1.2M7.8 13.2c2 .4 3.9.2 5.6-.6"/><path d="M4 21h7"/>',
  helm: '<circle cx="12" cy="12" r="5.2"/><circle cx="12" cy="12" r="1.6"/><path d="M12 2.5v4.3M12 17.2v4.3M2.5 12h4.3M17.2 12h4.3M5.3 5.3l3 3M15.7 15.7l3 3M18.7 5.3l-3 3M8.3 15.7l-3 3"/>',
  speaker: '<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  slow: '<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z"/><path d="M15.5 9.8a3.2 3.2 0 0 1 0 4.4"/><path d="M18 17.5c1.5 1 3 .5 3-1" stroke-width="1.2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" fill-opacity=".25"/>',
  play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor" fill-opacity=".2"/>',
  check: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
  cross: '<path d="M6 6l12 12M18 6 6 18"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke-width="2.4"/>',
  flame: '<path d="M12 21c-4 0-6.5-2.7-6.5-6.2 0-3.8 3.2-5.6 3.8-9.3 2.4 1.4 3.4 3.4 3.3 5.6 1-.7 1.6-1.9 1.7-3.2 2.4 1.9 4.2 4.2 4.2 7 0 3.4-2.5 6.1-6.5 6.1z"/><path d="M12 21c-1.7 0-2.8-1.1-2.8-2.6 0-1.6 1.5-2.4 2.3-4 1.3 1 2.8 2 2.8 4 0 1.5-.9 2.6-2.3 2.6z" fill="currentColor" fill-opacity=".25"/>',
  buoy: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.6"/><path d="M14.6 9.4 18 6M9.4 14.6 6 18M14.6 14.6 18 18M9.4 9.4 6 6"/>',
  hourglass: '<path d="M6.5 3h11M6.5 21h11M7.5 3c0 5 4.5 6 4.5 9s-4.5 4-4.5 9M16.5 3c0 5-4.5 6-4.5 9s4.5 4 4.5 9"/><path d="M9.5 19h5l-2.5-3z" fill="currentColor" fill-opacity=".3"/>',
  bottle: '<path d="M10 2.5h4M10.5 2.5v4.2L7.5 10v10.5h9V10l-3-3.3V2.5"/><path d="M9.5 13h5v4h-5z" stroke-width="1.1"/>',
  shell: '<path d="M12 20.5c-5 0-8.5-3.5-8.5-8 0-4.6 3.8-8 8.5-8s8.5 3.4 8.5 8c0 4.5-3.5 8-8.5 8z"/><path d="M12 20.5V5M12 20.5 6.5 7.5M12 20.5l5.5-13M12 20.5 4 11M12 20.5l8-9.5"/>',
  seal: '<circle cx="12" cy="11" r="6.5"/><circle cx="12" cy="11" r="3.8"/><path d="M8.5 16.5 7 21.5l5-2 5 2-1.5-5"/>',
  parrot: '<path d="M14.5 4.5c-3 0-5.5 2.5-5.5 5.8v3.2c0 3 1.5 5.2 3.8 6.5l-1.3 1.5M14.5 4.5c2.6 0 4.5 1.8 4.5 4l-2.5.8"/><path d="M9 12.5c-1.8.6-3.5 2.5-4 5.5 2.4-.3 4.3-1.6 5.4-3.3"/><circle cx="15" cy="7.6" r=".8" fill="currentColor"/>',
  key: '<circle cx="7.5" cy="12" r="4"/><circle cx="7.5" cy="12" r="1.3"/><path d="M11.5 12h9.5M17.5 12v3M20.5 12v2.2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>',
  book: '<path d="M4 5.5c2.5-1 5.5-1 8 .7 2.5-1.7 5.5-1.7 8-.7v13c-2.5-1-5.5-1-8 .7-2.5-1.7-5.5-1.7-8-.7z"/><path d="M12 6.2v13.2"/>',
  ear: '<path d="M7 9.5a5.5 5.5 0 1 1 11 0c0 3-2.5 4-3.2 6.2-.6 2-1.5 4.3-4.3 4.3-1.6 0-2.7-.8-3.2-1.8"/><path d="M10 9.8a2.5 2.5 0 0 1 5 0c0 1.5-1.4 1.9-1.4 3"/>',
  wave: '<path d="M2.5 9c2.4 0 2.4-2 4.8-2s2.4 2 4.7 2 2.4-2 4.7-2 2.4 2 4.8 2M2.5 15c2.4 0 2.4-2 4.8-2s2.4 2 4.7 2 2.4-2 4.7-2 2.4 2 4.8 2"/>',
  reef: '<path d="M3 19.5h18"/><path d="M5 19.5l2-6 2 3 2.5-8 2.5 6 1.5-2.5 3.5 7.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
  next: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  star: '<path d="m12 3.5 2.5 5.4 5.9.6-4.4 4 1.3 5.8L12 16.4l-5.3 2.9L8 13.5l-4.4-4 5.9-.6z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  download: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 19.5h15"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>',
};

export function icon(name, cls = '') {
  return raw(`<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? ''}</svg>`);
}

/** Drapeaux miniatures stylisés pour marquer l'accent (UK / US). */
export function flag(kind) {
  return raw(kind === 'uk'
    ? '<span class="flag uk" title="Anglais britannique">UK</span>'
    : '<span class="flag us" title="Anglais américain">US</span>');
}

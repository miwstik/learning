// Profil : progrès, semaine, calendrier, prévisions de révisions, réglages et sauvegarde.

import { html, raw, mount, $, $$, toast, confirmBox, pct } from '../dom.js';
import { icon } from '../icons.js';
import { DAY } from '../../core/fsrs.js';
import { streak, dayKey, summary, forecast, retentionRate } from '../../core/stats.js';
import { levelStats, currentTarget } from '../../core/progress.js';
import * as C from '../../services/content.js';
import * as speech from '../../services/speech.js';
import { state, setSettings, exportData, importData, resetAll, reviewLog, markBackup } from '../../services/state.js';
import { sfx, transition } from '../fx.js';

const THEMES = [['auto', 'Auto'], ['day', 'Clair'], ['night', 'Sombre']];

export async function renderProfile(view) {
  const sum = summary(state.cards);
  const s = streak(state.days);
  const days = Object.entries(state.days);
  const totalMin = days.reduce((a, [, d]) => a + (d.min ?? 0), 0);
  const log = await reviewLog().catch(() => []);
  const ret = retentionRate(log);
  const fc = forecast(state.cards, 14);
  const maxFc = Math.max(1, ...fc);
  const cur = C.getCurriculum();
  const target = currentTarget(cur, state.progress, C.isAvailable);
  const lvl = cur.levels.find(l => l.id === target.level) ?? cur.levels.at(-1);
  const goal = state.settings.goal;

  // Les 7 derniers jours.
  const week = Array.from({ length: 7 }, (_, k) => {
    const t = Date.now() - (6 - k) * DAY;
    return { m: state.days[dayKey(t)]?.min ?? 0, d: new Date(t).toLocaleDateString('fr-FR', { weekday: 'narrow' }).toUpperCase(), today: k === 6 };
  });
  const weekMin = week.reduce((a, x) => a + x.m, 0);
  const weekMax = Math.max(goal, ...week.map(x => x.m));

  // Calendrier : 15 dernières semaines, du lundi au dimanche.
  const weeks = 15;
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - ((today.getDay() + 6) % 7) - (weeks - 1) * 7);
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getTime() + i * DAY);
    const m = state.days[dayKey(d.getTime())]?.min ?? 0;
    cells.push({ m, future: d > today, label: `${d.toLocaleDateString('fr-FR')} : ${Math.round(m)} min` });
  }
  const heat = m => (m <= 0 ? 0 : m < 5 ? 1 : m < 15 ? 2 : m < 30 ? 3 : 4);
  const fmt = m => (m >= 120 ? `${(m / 60).toFixed(1).replace('.', ',')} h` : `${Math.round(m)} min`);
  const sw = (key, label, hint) => html`<label class="set"><span><b>${label}</b>${hint ? html`<small>${hint}</small>` : ''}</span>
    <span class="switch"><input type="checkbox" data-set="${key}" ${state.settings[key] ? raw('checked') : ''}><i></i></span></label>`;

  mount(view, html`
    <section class="page profile">
      <header class="head">
        <p class="eyebrow">Toi</p>
        <h1 class="h1">Profil</h1>
      </header>
      <div class="me">
        <div class="avatar">${lvl.cefr}</div>
        <div><b>Niveau ${lvl.cefr} · ${lvl.name}</b><p class="small muted" style="margin:.1rem 0 0">Depuis le ${new Date(state.started).toLocaleDateString('fr-FR')}</p></div>
      </div>

      <div class="stats-grid">
        <div class="stat"><b>${s.days}</b><small>jour${s.days > 1 ? 's' : ''} de suite</small></div>
        <div class="stat"><b>${fmt(totalMin)}</b><small>de pratique</small></div>
        <div class="stat"><b>${sum.words}</b><small>mots appris</small></div>
        <div class="stat"><b>${sum.wordsMature}</b><small>mots ancrés</small></div>
        <div class="stat"><b>${ret == null ? '—' : pct(ret)}</b><small>réussite (30 j)</small></div>
        <div class="stat"><b>${s.buoysLeft}</b><small>joker${s.buoysLeft > 1 ? 's' : ''} de série</small></div>
      </div>

      <div class="section-title"><h2>Cette semaine</h2><span class="small muted">${fmt(weekMin)}</span></div>
      <section class="card">
        <div class="week">${week.map(x => html`<div><i class="${x.today ? 'today' : x.m >= goal ? 'hit' : ''}" style="height:${Math.max(3, x.m / weekMax * 100).toFixed(0)}%" title="${Math.round(x.m)} min"></i><small>${x.d}</small></div>`)}</div>
        <p class="small muted" style="margin-bottom:0">Objectif : ${goal} min par jour. Un jour de joker est gagné tous les 7 jours de suite : il protège ta série si tu oublies un jour.</p>
      </section>

      <details class="card"><summary>${icon('clock')} Assiduité et révisions à venir</summary>
        <h3>Assiduité (15 semaines)</h3>
        <div class="heat" style="--weeks:${weeks}">${cells.map(c => html`<i class="h${c.future ? 'f' : heat(c.m)}" title="${c.label}"></i>`)}</div>
        <h3>Révisions à venir (14 jours)</h3>
        <div class="bars">${fc.map((n, k) => html`<div class="bar" title="${n} cartes"><span style="height:${(n / maxFc * 100).toFixed(0)}%"></span><small>${k === 0 ? 'auj.' : k % 2 ? '' : `J+${k}`}</small></div>`)}</div>
      </details>

      <div class="section-title"><h2>Vers le C2</h2></div>
      <section class="card">
        <ul class="level-bars">${cur.levels.map(l => {
          const st = levelStats(cur, state.progress, l.id);
          return html`<li><span class="tag">${l.cefr}</span><div class="bar-line"><span style="width:${(st.done / st.total * 100).toFixed(0)}%"></span></div><small>${st.done}/${st.total}${st.exam ? ' ✓' : ''}</small></li>`;
        })}</ul>
      </section>

      <div class="section-title"><h2>Réglages</h2></div>
      <section class="card list settings">
        <div class="set stack"><span><b>Apparence</b></span>
          <div class="seg" style="--n:3;--i:${Math.max(0, THEMES.findIndex(([k]) => k === state.settings.theme))}">${THEMES.map(([k, l]) => html`<button class="${state.settings.theme === k ? 'on' : ''}" data-theme="${k}">${l}</button>`)}</div></div>
        ${sw('sound', 'Sons', 'Bonne réponse, erreur, fin de série')}
        ${sw('showFrench', 'Traductions dans les dialogues', 'Visibles par défaut')}
        <label class="set"><span><b>Taille du texte</b></span>
          <select data-set="textSize"><option value="0.9">Petite</option><option value="1">Normale</option><option value="1.12">Grande</option><option value="1.25">Très grande</option></select></label>
        <label class="set"><span><b>Objectif quotidien</b><small>en minutes</small></span><input type="number" min="5" max="240" data-set="goal" inputmode="numeric"></label>
        <label class="set"><span><b>Révisions</b><small>rétention visée</small></span>
          <select data-set="retention"><option value="0.85">85 %</option><option value="0.9">90 % (conseillé)</option><option value="0.95">95 %</option></select></label>
      </section>

      <div class="section-title"><h2>Voix anglaises</h2><button data-testvoice>${icon('speaker')} Tester</button></div>
      <section class="card list settings">
        <label class="set"><span><b>Accent</b></span>
          <select data-set="accent"><option value="mix">Les deux</option><option value="us">Américain</option><option value="uk">Britannique</option></select></label>
        <label class="set"><span><b>Voix US</b></span><select data-set="voiceUS" class="voices-us"></select></label>
        <label class="set"><span><b>Voix UK</b></span><select data-set="voiceUK" class="voices-uk"></select></label>
        <div class="set stack"><span><b>Vitesse</b> <small class="rate-out"></small></span><input type="range" min="0.6" max="1.2" step="0.05" data-set="rate"></div>
      </section>
      <p class="small muted" style="padding:0 .2rem">Sur iPhone, les voix « améliorées » sont bien plus naturelles : Réglages › Accessibilité › Contenu énoncé › Voix › Anglais, puis relance l'appli.</p>

      <div class="section-title"><h2>Sauvegarde</h2></div>
      <section class="card">
        <p class="small" style="margin-top:0">Tes progrès sont enregistrés <b>uniquement sur cet appareil</b>. Exporte régulièrement un fichier (dans Fichiers ou iCloud Drive) : il sert aussi à passer sur un autre appareil.</p>
        <p class="small muted">${state.settings.lastBackup ? `Dernière sauvegarde : ${new Date(state.settings.lastBackup).toLocaleDateString('fr-FR')}` : 'Aucune sauvegarde pour l’instant.'}</p>
        <div class="row">
          <button class="btn grow" data-export>${icon('download')} Exporter</button>
          <label class="btn ghost grow">${icon('upload')} Importer<input type="file" accept="application/json,.json" data-import hidden></label>
        </div>
        <button class="btn plain small block danger" data-reset style="background:none">Tout effacer et recommencer</button>
      </section>

      <details class="card small">
        <summary>${icon('book')} Sources et crédits</summary>
        <ul class="credits">
          <li>Phrases et enregistrements natifs : <a href="https://tatoeba.org" target="_blank" rel="noopener">Tatoeba</a> (CC BY 2.0 FR ; audio sous licences de leurs auteurs).</li>
          <li>Listes de fréquence : NGSL, BSL, NAWL, TSL par Browne, Culligan &amp; Phillips (CC BY-SA 4.0).</li>
          <li>Prononciations : CMU Pronouncing Dictionary (US) et Britfone (UK, licence MIT).</li>
          <li>Correction : <a href="https://languagetool.org" target="_blank" rel="noopener">LanguageTool</a> (API publique gratuite). Définitions : Free Dictionary API / Wiktionary.</li>
          <li>Planification des révisions : algorithme FSRS (open-spaced-repetition).</li>
        </ul>
      </details>
    </section>`);

  // Réglages : valeurs actuelles et enregistrement.
  const fillVoices = () => {
    const v = speech.englishVoices();
    for (const [k, sel] of [['us', $('.voices-us', view)], ['uk', $('.voices-uk', view)]]) {
      const cur = k === 'us' ? state.settings.voiceUS : state.settings.voiceUK;
      sel.innerHTML = '<option value="">Automatique</option>' + v[k].map(x => `<option ${x.name === cur ? 'selected' : ''}>${x.name.replace(/[<>&]/g, '')}</option>`).join('');
    }
  };
  fillVoices();
  speechSynthesis?.addEventListener?.('voiceschanged', fillVoices, { once: true });
  $$('[data-set]', view).forEach(el => {
    const k = el.dataset.set;
    if (el.type === 'checkbox') el.checked = !!state.settings[k];
    else if (!el.classList.contains('voices-us') && !el.classList.contains('voices-uk')) el.value = String(state.settings[k]);
    el.onchange = async () => {
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (['rate', 'retention', 'textSize'].includes(k)) v = Number(v);
      if (k === 'goal') v = Math.max(5, Math.min(240, Number(v) || 20));
      await setSettings({ [k]: v });
      applyLook();
      if (k === 'sound' && v) sfx.good();
    };
  });
  $$('[data-theme]', view).forEach(b => b.onclick = async () => {
    await setSettings({ theme: b.dataset.theme });
    const seg = b.parentElement;
    seg.style.setProperty('--i', String(THEMES.findIndex(([k]) => k === b.dataset.theme)));
    $$('[data-theme]', seg).forEach(x => x.classList.toggle('on', x === b));
    transition(applyLook);
  });
  const rate = $('[data-set="rate"]', view);
  const out = $('.rate-out', view);
  const showRate = () => { out.textContent = `×${Number(rate.value).toFixed(2).replace('.', ',')}`; };
  rate.oninput = showRate;
  showRate();
  $('[data-testvoice]', view).onclick = async () => {
    await speech.speak('Hello! This is the American voice.', { accent: 'us' });
    await speech.speak('And this is the British voice. Lovely weather, isn’t it?', { accent: 'uk' });
  };

  $('[data-export]', view).onclick = async () => {
    const data = await exportData();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const name = `bilingue-sauvegarde-${dayKey()}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Sauvegarde Bilingue' });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
      await markBackup();
      toast('Sauvegarde exportée.', 'good');
      renderProfile(view);
    } catch (e) { if (e.name !== 'AbortError') toast('Export impossible : ' + e.message); }
  };
  $('[data-import]', view).onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!(await confirmBox('Remplacer toute ta progression actuelle par cette sauvegarde ?', { ok: 'Remplacer', danger: true }))) return;
      await importData(data);
      toast('Sauvegarde restaurée.', 'good');
      applyLook();
      renderProfile(view);
    } catch (err) { toast(err.message); }
  };
  $('[data-reset]', view).onclick = async () => {
    if (!(await confirmBox('Effacer définitivement toute ta progression, tes mots et tes écrits ?', { ok: 'Tout effacer', danger: true }))) return;
    if (!(await confirmBox('Vraiment ? Pense à exporter une sauvegarde avant.', { ok: 'Oui, effacer', danger: true }))) return;
    await resetAll();
    toast('Tout a été remis à zéro.');
    renderProfile(view);
  };
}

/** Applique thème et taille du texte. */
export function applyLook() {
  const { theme, textSize } = state.settings;
  const root = document.documentElement;
  const night = theme === 'night' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('dark', night);
  root.style.setProperty('--text-scale', String(textSize || 1));
  try { localStorage.setItem('theme', theme); } catch { /* navigation privée */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#0E0D17' : '#F6F5FA');
}

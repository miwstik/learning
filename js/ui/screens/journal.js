// Le Journal de bord : statistiques, calendrier, prévisions de révisions, réglages et sauvegarde.

import { html, raw, mount, $, $$, toast, confirmBox, pct } from '../dom.js';
import { icon } from '../icons.js';
import { DAY } from '../../core/fsrs.js';
import { streak, dayKey, summary, forecast, retentionRate } from '../../core/stats.js';
import { levelStats } from '../../core/progress.js';
import * as C from '../../services/content.js';
import * as speech from '../../services/speech.js';
import { state, setSettings, exportData, importData, resetAll, reviewLog, markBackup } from '../../services/state.js';

export async function renderJournal(view) {
  const sum = summary(state.cards);
  const s = streak(state.days);
  const days = Object.entries(state.days);
  const totalMin = days.reduce((a, [, d]) => a + (d.min ?? 0), 0);
  const log = await reviewLog().catch(() => []);
  const ret = retentionRate(log);
  const fc = forecast(state.cards, 14);
  const maxFc = Math.max(1, ...fc);
  const cur = C.getCurriculum();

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
  const lvl = m => (m <= 0 ? 0 : m < 5 ? 1 : m < 15 ? 2 : m < 30 ? 3 : 4);

  mount(view, html`
    <section class="page journal">
      <header class="screen-head">
        <h1 class="display">Journal de bord</h1>
        <p class="muted">À bord depuis le ${new Date(state.started).toLocaleDateString('fr-FR')}.</p>
      </header>

      <div class="stats-grid">
        <div class="stat">${icon('flame')}<b>${s.days}</b><small>jours de suite</small></div>
        <div class="stat">${icon('hourglass')}<b>${totalMin >= 120 ? `${(totalMin / 60).toFixed(1)} h` : `${Math.round(totalMin)} min`}</b><small>de pratique</small></div>
        <div class="stat">${icon('chest')}<b>${sum.words}</b><small>mots appris</small></div>
        <div class="stat">${icon('anchor')}<b>${sum.wordsMature}</b><small>mots ancrés (21 j +)</small></div>
        <div class="stat">${icon('star')}<b>${ret == null ? '—' : pct(ret)}</b><small>réussite en révision (30 j)</small></div>
        <div class="stat">${icon('bottle')}<b>${state.writings.length}</b><small>textes écrits</small></div>
      </div>

      <div class="paper-card">
        <h3>Assiduité</h3>
        <div class="heat" style="--weeks:${weeks}">${cells.map(c => html`<i class="h${c.future ? 'f' : lvl(c.m)}" title="${c.label}"></i>`)}</div>
        <p class="small muted">Chaque case est un jour. Plus l'encre est foncée, plus tu as pratiqué.</p>
      </div>

      <div class="paper-card">
        <h3>Révisions à venir (14 jours)</h3>
        <div class="bars">${fc.map((n, k) => html`<div class="bar" title="${n} cartes"><span style="height:${(n / maxFc * 100).toFixed(0)}%"></span><small>${k === 0 ? 'auj.' : k % 2 ? '' : `J+${k}`}</small></div>`)}</div>
      </div>

      <div class="paper-card">
        <h3>Progression vers le C2</h3>
        <ul class="level-bars">${cur.levels.map(l => {
          const st = levelStats(cur, state.progress, l.id);
          return html`<li><span class="tag">${l.cefr}</span><div class="isle-progress"><span style="width:${(st.done / st.total * 100).toFixed(0)}%"></span></div><small>${st.done}/${st.total}${st.exam ? ' ✓' : ''}</small></li>`;
        })}</ul>
      </div>

      <div class="paper-card settings">
        <h3>${icon('helm')} Réglages</h3>
        <label>Accent des voix
          <select data-set="accent"><option value="mix">Les deux (alternés)</option><option value="us">Américain</option><option value="uk">Britannique</option></select></label>
        <label>Voix américaine <select data-set="voiceUS" class="voices-us"></select></label>
        <label>Voix britannique <select data-set="voiceUK" class="voices-uk"></select></label>
        <label>Vitesse de la voix <input type="range" min="0.6" max="1.2" step="0.05" data-set="rate"><output class="rate-out"></output></label>
        <button class="btn ghost small" data-testvoice>${icon('speaker')} Tester les voix</button>
        <p class="small muted">Sur iPhone, les voix « améliorées » ou « premium » sont bien plus naturelles : Réglages › Accessibilité › Contenu énoncé › Voix › Anglais, puis redémarre l'appli.</p>
        <label>Objectif quotidien (minutes) <input type="number" min="5" max="240" data-set="goal" inputmode="numeric"></label>
        <label>Rétention visée en révision
          <select data-set="retention"><option value="0.85">85 % (moins de révisions)</option><option value="0.9">90 % (recommandé)</option><option value="0.95">95 % (plus de révisions)</option></select></label>
        <label>Thème
          <select data-set="theme"><option value="auto">Automatique</option><option value="day">Parchemin (jour)</option><option value="night">Lanterne (nuit)</option></select></label>
        <label>Taille du texte
          <select data-set="textSize"><option value="0.9">Petite</option><option value="1">Normale</option><option value="1.12">Grande</option><option value="1.25">Très grande</option></select></label>
        <label class="inline"><input type="checkbox" data-set="showFrench"> Traductions visibles dans les dialogues</label>
      </div>

      <div class="paper-card">
        <h3>${icon('download')} Sauvegarde</h3>
        <p class="small">Tout est stocké <b>uniquement sur cet appareil</b>. Exporte régulièrement un fichier de sauvegarde (dans Fichiers ou iCloud Drive) : il permet aussi de passer sur un autre appareil.</p>
        <p class="small muted">${state.settings.lastBackup ? `Dernière sauvegarde : ${new Date(state.settings.lastBackup).toLocaleDateString('fr-FR')}` : 'Aucune sauvegarde pour l’instant.'}</p>
        <div class="row wrap">
          <button class="btn" data-export>${icon('download')} Exporter</button>
          <label class="btn ghost">${icon('upload')} Importer<input type="file" accept="application/json,.json" data-import hidden></label>
        </div>
        <button class="btn ghost small danger" data-reset>Tout effacer et recommencer</button>
      </div>

      <div class="paper-card small">
        <h3>${icon('book')} Sources et crédits</h3>
        <ul class="credits">
          <li>Phrases et enregistrements natifs : <a href="https://tatoeba.org" target="_blank" rel="noopener">Tatoeba</a> (CC BY 2.0 FR ; audio sous licences de leurs auteurs).</li>
          <li>Listes de fréquence : NGSL, BSL, NAWL, TSL par Browne, Culligan &amp; Phillips (CC BY-SA 4.0).</li>
          <li>Prononciations : CMU Pronouncing Dictionary (US) et Britfone (UK, licence MIT).</li>
          <li>Correction : <a href="https://languagetool.org" target="_blank" rel="noopener">LanguageTool</a> (API publique gratuite). Définitions : Free Dictionary API / Wiktionary.</li>
          <li>Planification des révisions : algorithme FSRS (open-spaced-repetition).</li>
          <li>Polices : IM Fell (Igino Marini), EB Garamond, Pirata One (OFL), Homemade Apple (Apache).</li>
        </ul>
      </div>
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
    };
  });
  const rate = $('[data-set="rate"]', view);
  const out = $('.rate-out', view);
  const showRate = () => { out.textContent = `×${Number(rate.value).toFixed(2)}`; };
  rate.oninput = showRate;
  showRate();
  $('[data-testvoice]', view).onclick = async () => {
    await speech.speak('Hello! This is the American voice.', { accent: 'us' });
    await speech.speak('And this is the British voice. Lovely weather, isn’t it?', { accent: 'uk' });
  };

  $('[data-export]', view).onclick = async () => {
    const data = await exportData();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const name = `journal-de-bord-${dayKey()}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Sauvegarde Journal de Bord' });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
      await markBackup();
      toast('Sauvegarde exportée.', 'good');
      renderJournal(view);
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
      renderJournal(view);
    } catch (err) { toast(err.message); }
  };
  $('[data-reset]', view).onclick = async () => {
    if (!(await confirmBox('Effacer définitivement toute ta progression, tes mots et tes écrits ?', { ok: 'Tout effacer', danger: true }))) return;
    if (!(await confirmBox('Vraiment ? Pense à exporter une sauvegarde avant.', { ok: 'Oui, effacer', danger: true }))) return;
    await resetAll();
    toast('Journal remis à zéro.');
    renderJournal(view);
  };
}

/** Applique thème et taille du texte. */
export function applyLook() {
  const { theme, textSize } = state.settings;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.setProperty('--text-scale', String(textSize || 1));
  const night = theme === 'night' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#1d1610' : '#e9dab7');
}

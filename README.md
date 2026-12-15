# Logbook : le journal de bord de l'anglais

Application web installable (PWA) pour apprendre l'anglais britannique et américain de zéro jusqu'au C2. Elle est faite pour un usage personnel, d'abord sur iPhone et iPad. Elle n'a pas de compte ni de serveur : tout reste sur l'appareil et elle fonctionne hors ligne.

## Ce que contient l'appli

- **Cap** : la séance du jour, composée selon le temps dont tu disposes. Elle enchaîne les révisions espacées, les récifs (tes erreurs), l'étape suivante de ton unité, puis de l'écoute et de l'oral.
- **Carte** : 7 îles (A0 à C2) et 130 unités, à faire dans l'ordre. Une unité est validée à 80 % à l'épreuve, un niveau à 75 % à l'examen.
- **Coffre** : tout ton vocabulaire avec l'API (alphabet phonétique) US et UK, l'audio, des phrases de locuteurs natifs et le dictionnaire.
- **Atelier** : pratique libre (dictées, shadowing, thème, paires minimales, écriture corrigée, jeux de rôle avec Claude, immersion).
- **Journal** : statistiques, assiduité, prévisions de révision, réglages, sauvegarde et restauration.

Chaque unité comporte 7 étapes : vocabulaire, leçon, dialogue, exercices, prononciation, production (oral et écrit), puis l'épreuve.

**Contenu rédigé à ce jour : A0 (8 unités) et A1 (18 unités).** Les niveaux suivants apparaissent déjà sur la carte (unités marquées d'un sablier) et seront rédigés au fur et à mesure.

## Essayer en local

```bash
npm run serve
```

Puis ouvrir http://localhost:8080. Le service worker et le micro exigent `localhost` ou HTTPS.

## Installer sur iPhone / iPad

1. Héberger le dossier en HTTPS. Tout hébergeur de fichiers statiques gratuit convient (GitHub Pages, Netlify, Cloudflare Pages…) : il n'y a pas d'étape de build.
2. Ouvrir l'adresse dans **Safari**, puis Partager › **Sur l'écran d'accueil**.
3. Conseil : dans Réglages › Accessibilité › Contenu énoncé › Voix › Anglais, télécharge des voix « améliorées » ou « premium » (US et UK). Elles sont bien plus naturelles.

## Sauvegarde

Les données sont dans IndexedDB, sur l'appareil. Exporte régulièrement un fichier depuis **Journal › Sauvegarde** (dans Fichiers ou iCloud Drive). Ce fichier sert aussi à passer d'un appareil à l'autre.

## Développement

```bash
npm test
```

Lance les tests du cœur logique : FSRS, vérification des réponses, progression, séance.

```bash
npm run check:content
```

Vérifie la cohérence des unités : chaque réponse acceptée doit passer le vérificateur.

```bash
node tools/build-sw.mjs
```

À relancer après toute modification de fichier. Ce script met à jour la liste de précache et la version du service worker, ainsi que `data/units/index.json`.

```bash
node tools/build-data.mjs /chemin/vers/sources
```

Régénère `data/lexicon` et `data/sentences` à partir des sources brutes listées en tête du script (voir CREDITS.md).

Organisation :

- `js/core/` : logique pure, sans DOM et testée.
- `js/services/` : stockage, voix, services web.
- `js/ui/` : écrans et lecteur d'exercices.
- `data/units/<niveau>.json` : le contenu pédagogique. Ajouter un niveau revient à ajouter ce fichier, puis à lancer `check:content` et `build-sw`.

## Limites connues

- La reconnaissance vocale dépend du navigateur. Sur iOS, elle peut être indisponible dans l'appli installée sur l'écran d'accueil. L'appli bascule alors sur l'enregistrement et l'auto-évaluation, et tu peux aussi utiliser le micro du clavier.
- LanguageTool et le dictionnaire demandent une connexion. Le reste fonctionne hors ligne une fois les données consultées.
- Le bouton « Claude » copie un prompt et ouvre claude.ai : il faut le coller toi-même. Aucune API payante n'est utilisée.

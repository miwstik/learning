# Sources et licences

Toutes les données utilisées sont libres et gratuites. Merci à leurs auteurs.

| Donnée | Source | Licence | Utilisation dans l'appli |
|---|---|---|---|
| Phrases anglais/français et enregistrements de locuteurs natifs | [Tatoeba](https://tatoeba.org) : exports `per_language` (eng, fra, liens eng-fra) et `sentences_with_audio` sur downloads.tatoeba.org | Textes : CC BY 2.0 FR. Audio : licence propre à chaque contributeur (consultable sur tatoeba.org) | `data/sentences/*.json`, dictées, shadowing, phrases d'exemple du Coffre. L'audio est lu directement depuis audio.tatoeba.org. |
| Listes de fréquence NGSL, NGSL-Spoken (SUP), BSL (Business), NAWL (Academic), TSL (TOEIC) | Browne, Culligan & Phillips, [newgeneralservicelist.com](https://www.newgeneralservicelist.com) | CC BY-SA 4.0 | `data/lexicon/wordlists.json` et `forms.json` : rang de fréquence, niveau des phrases, mots « pro » |
| Prononciation américaine | [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) | BSD (2 clauses) | `data/lexicon/ipa.json`, converti de l'ARPAbet vers l'API |
| Prononciation britannique | [Britfone](https://github.com/JoseLlarena/Britfone), Jose Llarena | MIT | `data/lexicon/ipa.json` |
| Correction grammaticale | [LanguageTool](https://languagetool.org), API publique | Service gratuit (limite d'environ 20 requêtes/min) | Atelier et étape « À toi d'écrire » |
| Définitions | [Free Dictionary API](https://dictionaryapi.dev), basée sur le Wiktionnaire | CC BY-SA | Fiches du Coffre |
| Polices | IM Fell English (Igino Marini), EB Garamond, Pirata One : SIL Open Font License. Homemade Apple : Apache 2.0. Paquets npm @fontsource | OFL / Apache 2.0 | `fonts/` |
| Algorithme de révision | FSRS-5 ([open-spaced-repetition](https://github.com/open-spaced-repetition)), réimplémenté dans `js/core/fsrs.js` | MIT (algorithme) | Planification des révisions |

Les leçons, dialogues, exercices et traductions de `data/units/` ont été rédigés pour ce projet.

Les listes NGSL étant sous CC BY-SA 4.0, les fichiers dérivés de `data/lexicon/` restent sous la même licence.

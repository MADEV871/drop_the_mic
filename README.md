# Drop the mic

Jeu musical local pour 2 à 10 joueurs, conçu pour téléphone et tablette (portrait et paysage). Les cartes proposent un mot en français ou en anglais : il faut chanter une chanson qui le contient.

## Installer l'application

Le jeu est une application web (PWA) : une fois installée, elle a son icône, son nom, un écran de chargement et fonctionne sans connexion. Ouvrir ce lien sur le téléphone ou la tablette :

**https://madev871.github.io/drop_the_mic/**

- **iPhone / iPad** (avec Safari) : bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
- **Samsung / Android** (avec Chrome ou Samsung Internet) : menu **⋮** → **Installer l'application** (ou **Ajouter à l'écran d'accueil**).

*English: open the link above, then on iPhone use Safari → Share → Add to Home Screen; on Android/Samsung use Chrome menu → Install app. The game interface is in French.*

Quand une nouvelle version est publiée, l'application la récupère toute seule au prochain lancement en ligne (les parties en cours et les mots déjà joués sont conservés).

### Sans installation

Il est aussi possible de télécharger le projet (**Code** → **Download ZIP**, puis décompresser) et d'ouvrir `index.html` dans un navigateur. L'installation et le mode hors ligne demandent en revanche l'adresse web ci-dessus (HTTPS).

## Fonctionnement

À l'accueil, choisir un niveau, puis les joueurs (touche `+` pour en ajouter, touche une icône pour la changer ou retirer le joueur).

Les touches **Français** et **Anglais** pigent une carte : turquoise (`#54c2b7`) pour le français, rose (`#e84682`) pour l'anglais, avec l'étiquette de langue et les points à gagner. La carte ne change que lorsqu'on touche l'un de ces deux boutons.

Chanter une chanson contenant le mot, puis toucher la ligne du joueur pour avancer son pion dans la grille de 0 à 10. Le premier à 10 gagne. Le bouton silence d'un joueur le rend muet pour la carte en cours ; il peut l'utiliser autant de fois qu'il veut dans la partie (une fois par carte, il se libère à la carte suivante).

Le pointage est sauvegardé localement dans le navigateur ; l'annulation est disponible pendant la session courante.

### Minuteur (facultatif)

À l'accueil, l'interrupteur **Minuteur** l'active ou le désactive, et le curseur règle la durée par carte (de 5 s à 2 min, par pas de 5 s ; 10 s par défaut). Le réglage est conservé sur l'appareil (clé `micro2_timer`) et s'applique à la prochaine carte pigée.

Avec le minuteur, un anneau apparaît en bas à droite de la carte : il devient ambre et pulse pendant les 3 dernières secondes. À 0, un signal sonore et la mention « Temps écoulé ! » s'affichent 1,6 seconde, puis **la carte reste en jeu** (anneau rouge à 0) : c'est le joueur qui pige le mot suivant quand il est prêt. Le bouton rond à gauche de l'anneau **relance le minuteur** sur la même carte (droit de réplique) et remet le juge à l'écoute ; il est disponible tant qu'une carte est active. Le minuteur s'arrête quand on donne les points ou quand le juge reconnaît une chanson (l'anneau devient une coche), et se met en pause quand une fenêtre est ouverte ou que l'application passe en arrière-plan. Si quelqu'un chante encore au moment où le temps tombe à 0, le jeu attend le verdict du juge (4 secondes au maximum, `JUDGE_GRACE_MS` dans `assets/app.js`). Sans minuteur, la carte reste en jeu sans limite de temps.

### Juge IA (facultatif)

Pendant une carte, le micro écoute le chant et Gemini (API Live) joue le rôle de juge : quand quelqu'un arrête de chanter et que Gemini reconnaît **au moins une phrase** d'une vraie chanson, une popup affiche le titre et l'artiste. Gemini ne parle jamais ; s'il n'est pas sûr, ou si c'est plus court qu'une phrase, rien ne s'affiche.

- **Strict :** Gemini connaît le mot de la carte. Il ne signale une chanson que s'il la reconnaît clairement **et** que ses paroles contiennent ce mot ou une variante très proche (père = papa, dormir = dodo, aimer = aimera). Les conversations, le bruit ambiant et la télé sont ignorés. Une vérification côté application refuse de plus la chanson si le mot cité n'apparaît pas dans la transcription de ce qui a été chanté, ou s'il n'est pas de la même famille que le mot de la carte (sauf équivalent déclaré par Gemini).

- **Quand il écoute :** dès qu'un nouveau mot est pigé, jusqu'au prochain mot ou jusqu'à ce qu'on donne les points. Le micro de l'en-tête indique l'état (connexion, à l'écoute, chant entendu, erreur) ; le toucher met le juge en pause, le relance ou réessaie après une erreur. La popup disparaît aux points, au prochain mot, ou en la touchant.
- **Sans saisir de clé (en local) :** lancer `python tools/dev_server.py` puis ouvrir http://localhost:8765. Ce serveur lit la clé du fichier `.env` (`GOOGLE_API_KEY` ou `GEMINI_API_KEY`) et remet au navigateur un **jeton temporaire** (une seule session, 10 minutes, verrouillé sur le juge) : la clé ne quitte jamais l'ordinateur et la pastille « Juge IA » passe à « activé » toute seule.
- **Sans saisir de clé (en ligne, pour tout le monde) :** il faut un petit service qui garde la clé et fabrique les jetons, car une clé ne peut pas être cachée dans un site public. `server/worker.js` est ce service (Cloudflare Worker, gratuit) ; voir « Mettre le juge en ligne » plus bas.
- **Avec sa propre clé (repli) :** si aucun service n'est disponible, toucher « Juge IA » à l'accueil et coller une clé API Gemini ([en obtenir une](https://aistudio.google.com/apikey)). Elle est vérifiée puis conservée **uniquement dans le navigateur de l'appareil** (clé `micro2_judge`), jamais dans le dépôt. Sans clé ni service, le jeu fonctionne exactement comme avant.
- **À savoir :** le son est envoyé à Google tant que le juge écoute, et l'usage compte sur la clé utilisée. Le micro demande une autorisation, et il faut une connexion internet plus HTTPS ou `localhost`.
- **Technique :** `assets/judge.js` ouvre une connexion WebSocket avec Gemini Live. Le modèle, la consigne et l'unique outil, `song_found(title, artist, lyric_word, match, confidence)`, sont dans `assets/judge-setup.json`, partagé avec les serveurs (le modèle `gemini-live-1` est à mettre à jour si Google en change). Les modèles Live répondent en audio, qui est ignoré : seul l'appel de l'outil est utilisé. `assets/pcm-worklet.js` convertit le micro en PCM 16 kHz.

#### Mettre le juge en ligne (sans clé pour les joueurs)

Une fois, depuis le dossier `server/` (compte Cloudflare gratuit nécessaire) :

1. `npx wrangler login`
2. `npx wrangler secret put GEMINI_API_KEY` puis coller la clé (elle reste chez Cloudflare)
3. `npx wrangler deploy` : affiche l'adresse du service, du type `https://drop-the-mic-judge.<compte>.workers.dev`
4. Mettre cette adresse dans `tokenUrl` de `assets/judge-setup.json` et publier. Le juge s'active alors tout seul chez tout le monde.

Sécurité : le service ne répond qu'aux sites listés dans `ALLOWED_ORIGINS` (`server/wrangler.toml`) et ne fabrique que des jetons d'une session, verrouillés sur le juge. Il reste que toute personne qui ouvre le jeu peut utiliser le juge sur **votre** clé : activer une limite de quota ou de budget pour cette clé dans Google AI Studio ou Google Cloud.

### Mots déjà joués

Un mot pigé ne revient plus, **même dans les parties suivantes**, jusqu'à une réinitialisation des mots. La réinitialisation se fait uniquement depuis l'accueil, avec la pastille « N mots joués » (elle apparaît dès qu'un mot a été joué). Pendant une partie, rien n'indique les mots restants ; si le paquet d'une langue est épuisé à ce niveau, son bouton est grisé, et il suffit de recommencer (↻) puis de réinitialiser les mots à l'accueil. Annuler une pige remet son mot dans le paquet. Les mots joués sont conservés dans le navigateur (clé `micro2_used`), séparément de la partie en cours.

## Niveaux

Un mot est d'autant plus facile qu'il se retrouve dans beaucoup de paroles de chansons, à toutes les époques. Le jeu compte 600 mots : 300 en français et 300 en anglais, soit **100 mots par niveau et par langue**.

| Niveau | Mots (100 par langue) | Valeur d'une carte |
| --- | --- | --- |
| Tempo lent | le tiers des mots les plus fréquents dans les paroles | +1 |
| Rythme soutenu | le tiers du milieu | +1 |
| Virtuose | le tiers des mots les plus rares | +2 |
| Medley surprise | les trois niveaux mélangés au hasard (300 mots par langue) | +1 ou +2 selon le mot |

Le classement est calculé séparément pour le français (environ 18 000 chansons) et pour l'anglais (environ 76 000 chansons) : pour chaque décennie depuis 1960, on mesure la part de chansons qui contiennent le mot, puis on fait la moyenne des décennies. Les formes exactes sont comptées (« aimer » ne compte pas « aime »).

## Organisation

- `index.html` : structure de la page, écran de chargement, logo et bibliothèque d'icônes.
- `manifest.webmanifest` : nom, icônes et couleurs de l'application installée.
- `sw.js` : service worker (mode hors ligne : réseau d'abord, cache en secours).
- `assets/styles.css` : thème bleu nuit avec turquoise (français) et rose (anglais), et mises en page téléphone/tablette (la taille de la grille dépend du nombre de joueurs).
- `assets/app.js` : état, interactions et règles du jeu.
- `assets/boot.js` : écran de chargement avec barre de progression, et enregistrement du service worker.
- `assets/judge.js` et `assets/pcm-worklet.js` : juge IA (micro, connexion à l'API Gemini Live, popup de la chanson).
- `assets/judge-setup.json` : configuration du juge (modèle, consigne, outil, adresse du service de jetons), partagée avec les serveurs.
- `tools/dev_server.py` : serveur local de développement, avec service de jetons à partir du `.env`.
- `server/` : service de jetons en ligne (Cloudflare Worker) pour que le juge marche sans clé chez les joueurs.
- `assets/words.js` : mots par langue et par niveau. **Fichier généré**, ne pas le modifier à la main.
- `assets/favicon.svg` : le logo, source des icônes.
- `assets/icons/` et `assets/splash/` : icônes de l'application et écrans de démarrage iOS. **Fichiers générés** par `tools/build_icons.mjs`.
- `assets/fonts/` : police Rubik du logo (licence SIL OFL 1.1, voir `OFL.txt`).
- `data/words.json` : la liste des mots du jeu (à modifier pour ajouter ou retirer des mots).
- `data/word_levels.csv` : les statistiques de chaque mot (rang, niveau, part des chansons).
- `tools/build_words.py` : calcule les niveaux et régénère `assets/words.js` et `data/word_levels.csv`.
- `tools/build_icons.mjs` : régénère les icônes et les écrans de démarrage à partir de `assets/favicon.svg`.

### Modifier le logo ou les icônes

Modifier `assets/favicon.svg`, puis `cd tools && npm install && npm run icons`. Le script réécrit `assets/icons/`, `assets/splash/` et le bloc `<!-- splash:start -->` de `index.html`.

### Modifier les mots

1. Modifier `data/words.json`. Les niveaux sont des tiers du classement : garder un nombre de mots multiple de 3 par langue (300 actuellement) pour que les trois niveaux aient la même taille. Ajouter des mots peut déplacer des mots existants d'un niveau à l'autre.
2. `pip install -r tools/requirements.txt`
3. `python tools/build_words.py` (le corpus de paroles, environ 120 Mo, est téléchargé une seule fois dans le dossier temporaire du système).

Le corpus est le jeu de données public [English_French_Songs_Lyrics_Translation_Original](https://huggingface.co/datasets/Nicolas-BZRD/English_French_Songs_Lyrics_Translation_Original). Seules des statistiques agrégées sont conservées dans le projet, jamais les paroles. Les accents des paroles françaises y sont abîmés ; le script en tient compte.

La clé de sauvegarde `micro2` reste compatible avec les parties de la version précédente.

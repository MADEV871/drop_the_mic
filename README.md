# Drop the mic

Jeu musical local pour 2 à 10 joueurs, conçu pour téléphone et tablette (portrait et paysage). Les cartes proposent un mot en français ou en anglais : il faut chanter une chanson qui le contient.

## Jouer

1. Sur GitHub, cliquer sur **Code** puis **Download ZIP**, et décompresser le dossier.
2. Ouvrir `index.html` dans un navigateur moderne (Chrome, Safari, Edge, Firefox).

*English: click **Code → Download ZIP**, unzip, and open `index.html` in any modern browser. The game interface is in French.*

Aucune installation ni connexion n'est nécessaire pour jouer (la police du logo se charge en ligne et a une police de secours hors connexion).

## Fonctionnement

À l'accueil, choisir un niveau, puis les joueurs (touche `+` pour en ajouter, touche une icône pour la changer ou retirer le joueur).

Les touches **Français** et **Anglais** pigent une carte : turquoise (`#54c2b7`) pour le français, rose (`#e84682`) pour l'anglais, avec l'étiquette de langue et les points à gagner. La carte ne change que lorsqu'on touche l'un de ces deux boutons.

Chanter une chanson contenant le mot, puis toucher la ligne du joueur pour avancer son pion dans la grille de 0 à 10. Le premier à 10 gagne. Le bouton silence d'un joueur le rend muet pour la carte en cours ; il peut l'utiliser autant de fois qu'il veut dans la partie (une fois par carte, il se libère à la carte suivante).

Le pointage est sauvegardé localement dans le navigateur ; l'annulation est disponible pendant la session courante.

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

- `index.html` : structure de la page, logo et bibliothèque d'icônes.
- `assets/styles.css` : thème bleu nuit avec turquoise (français) et rose (anglais), et mises en page téléphone/tablette (la taille de la grille dépend du nombre de joueurs).
- `assets/app.js` : état, interactions et règles du jeu.
- `assets/words.js` : mots par langue et par niveau. **Fichier généré**, ne pas le modifier à la main.
- `assets/favicon.svg` : icône de l'application (même logo que l'en-tête).
- `data/words.json` : la liste des mots du jeu (à modifier pour ajouter ou retirer des mots).
- `data/word_levels.csv` : les statistiques de chaque mot (rang, niveau, part des chansons).
- `tools/build_words.py` : calcule les niveaux et régénère `assets/words.js` et `data/word_levels.csv`.

### Modifier les mots

1. Modifier `data/words.json`. Les niveaux sont des tiers du classement : garder un nombre de mots multiple de 3 par langue (300 actuellement) pour que les trois niveaux aient la même taille. Ajouter des mots peut déplacer des mots existants d'un niveau à l'autre.
2. `pip install -r tools/requirements.txt`
3. `python tools/build_words.py` (le corpus de paroles, environ 120 Mo, est téléchargé une seule fois dans le dossier temporaire du système).

Le corpus est le jeu de données public [English_French_Songs_Lyrics_Translation_Original](https://huggingface.co/datasets/Nicolas-BZRD/English_French_Songs_Lyrics_Translation_Original). Seules des statistiques agrégées sont conservées dans le projet, jamais les paroles. Les accents des paroles françaises y sont abîmés ; le script en tient compte.

La clé de sauvegarde `micro2` reste compatible avec les parties de la version précédente.

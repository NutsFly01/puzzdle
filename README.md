# Puzzdle 🧩

Le puzzle du jour, façon Pokedle / Loldle : une image est cachée dans un puzzle de 36 pièces,
il faut la **deviner en piochant le moins de pièces possible**.

## Modes

| Mode | Images |
| --- | --- |
| 🖼️ Tableaux | œuvres célèbres (domaine public) |
| 🌍 Lieux | monuments et sites naturels du monde |
| 🐾 Animaux | animaux |

Chaque mode a son puzzle du jour, son score, sa série et ses statistiques.
Quand un mode est fini, le jeu propose le suivant.

## Règles

On part de **100 points**, le plus gros score gagne.

1. **Piocher** une pièce : la première est gratuite, les suivantes coûtent −3.
2. **La poser** en un seul essai ; elle rejoint ensuite sa vraie place.
   Pile au bon endroit : +2, juste à côté (diagonale comprise) : +1, plus loin : 0.
3. **Deviner** à tout moment. Une mauvaise réponse : −5, la pièce en main se pose toute seule
   et une nouvelle arrive.

Tout le monde a la même image et reçoit les pièces dans le même ordre
(tirage déterministe basé sur la date). Le résultat se partage sous forme de grille d'emojis.

## Lancer le jeu

Aucune installation : ouvrir `index.html` dans un navigateur.
Ou servir le dossier, par exemple : `python3 -m http.server`, puis http://localhost:8000.

- `?mode=monuments` : ouvrir directement un mode
- `?jour=3` : rejouer un jour passé (archives, ne compte pas dans les stats)

## Mise en ligne (GitHub Pages)

Le site est 100 % statique : GitHub Pages sert directement les fichiers du dépôt
(Settings → Pages → Deploy from a branch → branche + dossier `/ (root)`).
Le fichier `.nojekyll` désactive le traitement Jekyll, inutile ici.

## Ajouter des images ou un mode

Tout est dans `js/puzzles.js`. Chaque entrée pointe vers un article Wikipédia anglais (`wiki`) :
le jeu affiche l'image principale de l'article (images libres uniquement). Un champ `fichier`
(nom exact sur Wikimedia Commons) permet de forcer une autre image.
Le jour N affiche l'entrée N de la liste, puis on boucle : **ajouter en fin de liste**, sans réordonner.

Après une modification, ouvrir `outils/verifier-images.html` pour vérifier que toutes les images se chargent.

## Structure

```
index.html              page du jeu
style.css               styles
js/puzzles.js           modes et images
js/game.js              logique du jeu
outils/verifier-images.html   vérification des images
```

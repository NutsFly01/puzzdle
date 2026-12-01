# Puzzdle 🧩

Le puzzle du jour, façon Pokedle / Loldle : une image est cachée dans un puzzle de 36 pièces,
il faut la **deviner en piochant le moins de pièces possible**.

## Modes

| Mode | Images |
| --- | --- |
| 🖼️ Tableaux | œuvres célèbres (domaine public) |
| 🏛️ Monuments | lieux et monuments du monde |
| 🐾 Animaux | animaux |

Chaque mode a son puzzle du jour, son score, sa série et ses statistiques.
Quand un mode est fini, le jeu propose le suivant.

## Règles

1. **Piocher** une pièce : +1 au score.
2. **La poser** à sa place. Après 3 essais ratés, elle se place toute seule.
3. **Deviner** à tout moment. Une mauvaise réponse : +3.

Le plus petit score gagne. Tout le monde a la même image et reçoit les pièces dans le même ordre
(tirage déterministe basé sur la date). Le résultat se partage sous forme de grille d'emojis.

## Lancer le jeu

Aucune installation : ouvrir `index.html` dans un navigateur.
Ou servir le dossier, par exemple : `python3 -m http.server`, puis http://localhost:8000.

- `?mode=monuments` : ouvrir directement un mode
- `?jour=3` : rejouer un jour passé (archives, ne compte pas dans les stats)

## Ajouter des images ou un mode

Tout est dans `js/puzzles.js` : un mode = une liste d'images Wikimedia Commons
(`fichier` = nom exact du fichier sur Commons). Le jour N affiche l'image N de la liste, puis on boucle.

Après une modification, ouvrir `outils/verifier-images.html` pour vérifier que toutes les images se chargent.

## Structure

```
index.html              page du jeu
style.css               styles
js/puzzles.js           modes et images
js/game.js              logique du jeu
outils/verifier-images.html   vérification des images
```

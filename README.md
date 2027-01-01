# King's End

Jeu de cartes coopératif pour 1 à 4 joueurs, dans le navigateur. Une personne crée une partie, donne l'ID (ou le lien) aux autres, et c'est parti : ni compte, ni installation, ni serveur de jeu.

Les mécaniques sont celles de *Regicide* (Badgers from Mars). Le nom, les personnages, les textes et tous les visuels sont originaux.

## Mettre en ligne sur GitHub Pages

1. Crée un dépôt public sur GitHub.
2. Envoie-y ce dossier :
   ```
   git init -b main
   git add .
   git commit -m "King's End"
   git remote add origin https://github.com/CO-Orkan/kings-end.git
   git push -u origin main
   ```
3. Dans le dépôt : **Settings → Pages → Deploy from a branch**, branche `main`, dossier `/docs`.

Le jeu est alors sur `https://co-orkan.github.io/kings-end/`.

## Développer

`npm install`, puis `npm start` et ouvrir http://localhost:3000.

| Commande | Effet |
|---|---|
| `npm test` | Règles, sièges, reconnexion, et 4000 parties simulées |
| `node tools/e2e.mjs duo` | Vraie partie entre deux navigateurs (aussi : `quatre`, `solo`, `solofin`, `fiche`, `musique`) ; Edge requis, `npm start` lancé |
| `node tools/fx.mjs images` | Planches d'images des quatre paliers de coup (`sons` : mesure de chaque bruitage) |
| `npm run stamp` | Versionne les modules dans `index.html`, à lancer avant chaque publication |
| `npm run vendor` | Régénère `docs/vendor/` après une mise à jour des dépendances, ou l'usage d'une nouvelle classe three.js |

## Comment ça marche

- `docs/` est le site complet, servi tel quel, sans compilation.
- `engine.js` contient les règles ; `room.js` la table et les sièges ; `net.js` le réseau.
- **L'hôte arbitre.** Sa page contient la partie ; les autres s'y connectent en direct (WebRTC) et ne reçoivent que leur propre main. Le service public gratuit de PeerJS assure la mise en relation.
- `ink.js` est le moteur de gravure, `sculpt.js` modèle les figures par le code, `scene.js` les anime. Il n'y a aucun fichier image.
- `audio.js` mixe de vrais enregistrements CC0 de Kenney (`docs/audio/CREDITS.txt`) avec des sons synthétisés ; `inspect.js` gère la fiche qui s'ouvre quand le curseur reste immobile.
- `music.js` joue un thème par moment (bal, Valets, Dames, Rois) : lecture en flux, boucles calées, fondus, et baisse pendant les gros coups.

## Limites connues

- Si l'hôte ferme son onglet, la partie s'arrête pour tous. S'il recharge la page, elle reprend.
- L'hôte, techniquement, pourrait lire toutes les mains avec les outils de son navigateur.
- Certains réseaux d'entreprise bloquent les connexions directes entre navigateurs.

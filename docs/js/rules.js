export const rulesHTML = (glyph) => `
<header><h2 id="rules-title">Règles</h2><button class="btn" data-do="close">Fermer</button></header>
<p>Vous jouez ensemble. Renversez les douze figures du château : quatre Valets, quatre Dames, puis quatre Rois. Si un seul joueur ne peut plus encaisser un coup, tout le monde perd.</p>

<h3>À ton tour</h3>
<ol>
  <li><b>Attaque</b> avec une carte. Sa valeur est retirée des points de vie de l'ennemi. Tu peux aussi passer.</li>
  <li><b>Le pouvoir</b> de l'enseigne s'applique, avec la même valeur.</li>
  <li><b>L'ennemi riposte</b> s'il est encore debout : défausse des cartes dont le total couvre son attaque.</li>
</ol>
<p>Si tu renverses l'ennemi, tu ne subis pas de riposte et tu attaques aussitôt le suivant.</p>

<h3>Les pouvoirs</h3>
<ul class="powers">
  <li class="tint" data-suit="H">${glyph('H')}<span><b>Cœur.</b> Remet autant de cartes de la défausse, au hasard, sous la pioche.</span></li>
  <li class="tint" data-suit="D">${glyph('D')}<span><b>Carreau.</b> Fait piocher autant de cartes, une par une à tour de rôle, sans dépasser la main maximale.</span></li>
  <li class="tint" data-suit="C">${glyph('C')}<span><b>Trèfle.</b> Double les dégâts.</span></li>
  <li class="tint" data-suit="S">${glyph('S')}<span><b>Pique.</b> Réduit d'autant l'attaque de l'ennemi, jusqu'à sa chute.</span></li>
</ul>
<p>Un ennemi est immunisé contre le pouvoir de sa propre enseigne. Les dégâts de la carte comptent quand même. La couleur du plateau est toujours celle de l'ennemi.</p>

<h3>Jouer plusieurs cartes</h3>
<ul>
  <li><b>As.</b> Il vaut 1 et peut accompagner une autre carte, même un autre As. Les valeurs s'ajoutent et les deux pouvoirs s'appliquent au total.</li>
  <li><b>Combo.</b> Deux à quatre cartes de même valeur, si leur total ne dépasse pas 10. Tous les pouvoirs s'appliquent au total.</li>
</ul>

<h3>Le coup parfait</h3>
<p>Amène l'ennemi à exactement 0 et il passe dans votre camp : il se place sur le dessus de la pioche. En main, un Valet vaut 10, une Dame 15, un Roi 20.</p>

<h3>Les figures</h3>
<table><tr><th>Figure</th><th>Attaque</th><th>Points de vie</th></tr><tr><td>Valet</td><td>10</td><td>20</td></tr><tr><td>Dame</td><td>15</td><td>30</td></tr><tr><td>Roi</td><td>20</td><td>40</td></tr></table>

<h3>Le Bouffon</h3>
<ul>
  <li><b>À 3 ou 4 joueurs</b>, il est mélangé à la pioche (un à 3 joueurs, deux à 4). Joué seul, il brise l'immunité de l'ennemi, évite la riposte, et tu désignes qui joue ensuite. Les piques déjà posés contre un ennemi de pique prennent alors effet.</li>
  <li><b>En solo</b>, tu en as deux de côté. Chacun permet de défausser ta main et de la refaire, avant d'attaquer ou d'encaisser.</li>
</ul>

<h3>Passer et parler</h3>
<p>Passer fait subir la riposte sans attaquer. C'est interdit si tous les autres viennent de le faire. Et n'annoncez jamais le contenu de vos mains !</p>
<p>Mains de départ : 8 cartes en solo, 7 à deux, 6 à trois, 5 à quatre.</p>`;

# Les Anciens : règles proposées

Dec 19, 2026 · document de conception, complète la section Anciens de [races.md](races.md). Rien n'est codé.

Les chiffres sont des valeurs de départ, calées sur celles des races existantes : un char léger coûte environ 18 minerais pour 550 PV, une canonnière environ 100 minerais pour 1 600 PV, l'Arche a 16 000 PV, le Vaisseau-mère 45 000, le bouclier de zone des Industriels tient 30 000 points sur 30 cases. Ils seront fixés pendant l'équilibrage. Les noms des unités, bâtiments et recherches sont explicites et disent leur rôle (20 décembre 2026 : « Bouclier mobile » au lieu d'« Égide », etc. ; règle dans « Anciens », docs/spec/races.md).

La race est une création du jeu : son nom, sa cité, ses vaisseaux et son histoire lui sont propres.

## L'idée en trois phrases

1. Le joueur n'a qu'une base, la Cité : une cité hexagonale qui se pose, qui vole et qui grandit seule, par branches. Il ne pose aucun bâtiment et n'a aucun ouvrier.
2. La race a deux ressources. La masse vient des gisements et des épaves, par des collecteurs volants. L'énergie vient du cœur de la cité et paie tout : bouclier, armes, production, recherche. Le joueur la répartit avec quatre curseurs.
3. La race démarre lentement, à l'abri de son bouclier, avec peu de vaisseaux. La recherche et la taille de la cité la renforcent sans cesse, et elle domine en fin de partie si on l'a laissée grandir.

## Nom et allure

- Nom retenu le 19 décembre 2026 : **les Anciens**, le peuple des ruines, revenu sur son monde. Noms proposés d'abord : les Légataires (nom de la race jusqu'au 19 décembre 2026, resté dans le code : `legataires.rs`, `RACE_LEGAT`), les Veilleurs, les Géomètres.
- La base s'appelle simplement la Cité.
- Allure : métal gris très clair, presque blanc, mat. La cité est faite de dalles hexagonales minces reliées par de longues branches, comme une étoile. Une haute flèche domine le cœur. Chaque dalle porte des constructions basses : coupoles, tours vitrées, terrasses, mâts courts. Au centre, la dalle du cœur est percée d'un puits rond d'où sort la lumière du réacteur. Les joints entre les dalles sont des lignes de lumière à la couleur du joueur.
- Vaisseaux : coques lisses du même gris, formes de lames et de pointes de flèche, une ligne de lumière à la couleur du joueur. Pas de fumée ni de flammes : ils glissent.

## Histoire

Les Anciens ont bâti sur ce monde, puis l'ont quitté. Ils y ont laissé des ruines, des modules à énergie du point zéro, et dans un chantier une cité inachevée, conçue pour se construire seule si on lui donne de la matière et de l'énergie.

Ils reviennent après un long exil, une seule cité avec eux. Ils savent encore la faire marcher, mais ils ne savent plus en bâtir une autre : ils n'ont qu'elle. Ils ne décident pas de sa forme, elle suit le plan de ses premiers bâtisseurs.

L'exil leur a fait perdre presque tout leur propre savoir. Ils le retrouvent pièce par pièce, dans les artefacts qu'ils ont enfouis avant leur départ et qu'eux seuls savent reconnaître. Les ruines des Anciens qu'on trouve sur la carte sont les leurs. Tant qu'ils savent peu, la cité est petite et ils tiennent derrière son bouclier. Chaque découverte la fait grandir et ouvre de nouveaux vaisseaux.

## Vocabulaire

| Terme | Sens |
| --- | --- |
| **Cité** | La cité. C'est l'unité de commandement du joueur, et sa seule base. |
| **Dalle** | Plaque hexagonale de la cité. La Cité de départ en a 7. |
| **Branche** | File de dalles qui part d'un des six côtés de la Cité de départ. |
| **Stade** | Nombre de dalles ajoutées depuis le départ. |
| **Masse** | Matière tirée des gisements de fer, de cuivre et de silicium, et des épaves. Notée M. |
| **Énergie** | Produite par le cœur de la cité et tirée de l'hydrocarbure, des geysers et du cristal. Notée E. |
| **Débit** | Énergie que la cité peut dépenser par seconde. |
| **Curseurs** | Réglage du joueur : la part du débit donnée au bouclier, aux armes, à la production et à la recherche. |
| **Lien** | Zone autour de la Cité où ses unités se réparent et rechargent leur bouclier. |
| **Artefact** | Grand vestige de la carte, visible de tous, que seuls les Anciens savent étudier. |

## La Cité

- C'est le commandant de la race : sa destruction élimine le joueur. On ne peut jamais en construire une seconde.
- Elle remplace tous les bâtiments. Elle porte le réacteur, les réserves de masse et d'énergie, les hangars, les laboratoires, les tourelles et le bouclier.
- Points de vie : 12 000 au départ, 1 500 de plus par dalle ajoutée (66 000 au stade 36).
- Elle se répare seule avec de l'énergie (poste Production des curseurs) : 1 E rend 5 PV.

### Posée ou en vol

La Cité est posée au départ. Elle décolle et se pose sur ordre.

| État | Qui peut la toucher | Ce qui fonctionne |
| --- | --- | --- |
| Posée à terre | Tout ce qui tire au sol | Tout |
| Posée sur l'eau | Tout ce qui tire sur un navire, torpilles comprises | Tout |
| En vol | L'antiaérien et les avions seulement | Bouclier, armes, recherche. Pas de collecte, pas de hangars, pas de croissance. |

- Décoller prend 10 s, se poser aussi. Pendant ce temps elle ne bouge pas.
- Pour se poser, il lui faut sous son cœur un carré de terre plate et libre, ou de l'eau. Les dalles dépassent en porte-à-faux : elles n'ont pas besoin de place au sol.
- Vitesse en vol : 2 cases par seconde au départ, 2 % de moins par dalle ajoutée, jamais moins de 1,2. Elle passe au-dessus de tout : falaises, eau, lave, bâtiments.
- Le vol coûte de l'énergie : la propulsion prend 30 % du débit avant les curseurs. Réserve vide, elle vole à demi-vitesse sur sa seule production. Elle ne tombe pas.
- Raisons de voler : les gisements autour d'elle sont vides, une attaque trop forte arrive, ou le joueur veut porter le lien, le bouclier et les tourelles au front.

## Croissance de la cité

Le joueur lance la croissance (un bouton, avec mise en boucle). Il ne choisit ni la place ni la fonction de la nouvelle dalle : une règle fixe les donne.

- Au départ : la dalle du cœur seule, qui porte la flèche et six aiguilles. Aucune branche.
- Six directions sont numérotées de 0 à 5 en tournant. Chaque stade ajoute une passerelle et une dalle, dans l'ordre 0, 3, 1, 4, 2, 5 : deux directions opposées se suivent, la cité reste équilibrée. Six stades font un cercle.
- Cercle 1 (stades 1 à 6) : six grandes branches partent des six côtés plats du cœur, chacune avec une grande dalle au bout.
- Cercles 2 et 3 (stades 7 à 18) : chaque grande branche s'allonge d'une passerelle courte et d'une dalle plus petite. Une grande branche a donc trois rangs.
- Cercles 4 à 6 (stades 19 à 36) : au lieu d'un quatrième rang, six branches intermédiaires partent des six coins du cœur, à mi-chemin entre deux grandes branches. Chacune a trois rangs. Leurs dalles sont à mi-distance entre deux rangs des grandes branches voisines (la troisième, un demi-pas au-delà du dernier rang) : elles tombent dans les vides.
- Deux directions n'ont jamais plus d'une dalle d'écart.
- Un test vérifie qu'aucune dalle ne touche le cœur, une autre dalle ou la passerelle d'une autre branche.

Fonction d'une dalle, selon sa branche :

| Branches | Quartier | Ce que la dalle apporte |
| --- | --- | --- |
| 0 et 3 | Hangars | 25 % de vitesse de production en plus. Le nombre de dalles de hangar ouvre les paliers d'unités (voir Production). |
| 1 et 4 | Défense | Une tourelle (contre le sol, puis contre les avions, en alternance), 1 500 points de bouclier et 1 case de rayon de bulle. |
| 2 et 5 | Savoir | Un laboratoire, 1 000 E de réserve et 5 E par seconde au cœur. |

Toute dalle apporte en plus 1 500 PV, 5 E par seconde de débit, 250 M de réserve et 2 cases de lien.

- Avec l'ordre 0, 3, 1, 4, 2, 5, chaque cercle donne deux dalles de hangar, deux de défense et deux de savoir.
- Coût d'un stade : 150 M plus 20 M par stade déjà atteint, et deux fois autant d'énergie. Stade 1 : 150 M et 300 E. Stade 18 : 490 M et 980 E. Stade 36 : 850 M et 1 700 E. Les 36 stades : 18 000 M et 36 000 E.
- Durée d'un stade : 30 s plus 5 s par stade déjà atteint, avec toute l'énergie demandée.
- La recherche ouvre les stades par groupes de six : 1 à 6 sans recherche, 7 à 12 avec Plans de la Cité II, 13 à 18 avec Plans de la Cité III, 19 à 36 (branches intermédiaires) avec Plans de la Cité IV.
- La croissance s'arrête en vol et reprend quand la cité est posée.

### Évolutions de la cité

Une évolution ajoute des éléments sur le cœur (émetteurs, anneaux, antennes, plaques, cristaux), sans ajouter de dalle. La croissance agrandit la cité, les évolutions l'équipent. Trois emplacements, deux paliers chacun. Le palier II demande le palier I et le remplace. Payées tout de suite sur le compte, remboursées en entier si on annule.

| Emplacement | Palier I | Palier II |
| --- | --- | --- |
| Défense | Bulle agrandie : un émetteur à chaque coin du cœur. Bulle de 12 cases, 6 000 points. 150 M, 300 E, 30 s. | Grande bulle : anneaux autour de la flèche. Bulle de 14 cases, 9 000 points. 300 M, 700 E, 45 s. |
| Capteurs | Radar étendu : une antenne sur chaque coupole. Radar 60 cases, vision 40. 100 M, 200 E, 25 s. | Grand radar : couronne de capteurs en haut de la flèche, mâts sur les tours. Radar 90 cases, vision 48. 200 M, 500 E, 40 s. |
| Structure | Blindage des dalles : plaques sur les flancs des branches et le bord du cœur. Dégâts subis −15 %. 250 M, 150 E, 30 s. | Blindage autoréparant : cristaux sur les terrasses. Dégâts subis −25 % et 0,3 % des PV regagnés par seconde, même en combat. 350 M, 600 E, 45 s. |

## Masse et collecteurs

- Le **collecteur** est une unité volante sans arme, fabriquée par la Cité. Le joueur en a trois au départ.
- Clic droit sur un gisement : le collecteur s'y pose et en tire ce qu'il contient. Un seul collecteur par gisement.

| Gisement | Donne | Débit de base |
| --- | --- | --- |
| Fer, cuivre, silicium | Masse | 0,5 M par seconde × pureté |
| Hydrocarbure | Énergie | 8 E par seconde × pureté × débit du puits |
| Geyser | Énergie | 12 E par seconde × pureté, avec l'ondulation du geyser |
| Cristal | Énergie | 20 E par seconde |

- Les gisements s'épuisent comme pour les Industriels, avec les mêmes compteurs : un gisement de minerai se vide (800 unités, 2 400 pour le fer, selon la pureté), un puits d'hydrocarbure faiblit jusqu'au quart de son débit, un geyser ne s'épuise jamais. La Cité doit donc changer de place quand les gisements autour d'elle sont vides.
- Portée de collecte : le collecteur se pose sur le gisement et envoie ce qu'il tire à la Cité par lévitation, si elle est posée à 60 cases ou moins. Aucun collecteur ne fait d'aller-retour. Le débit est inversement proportionnel à la distance : plein jusqu'à 12 cases, moitié à 24, un cinquième à 60 (21 décembre 2026 ; formule dans docs/spec/races.md, « Transfert par lévitation »). Hors de portée, quand la Cité vole ou plonge, ou compte plein, il ne tire rien et attend, posé. Un trait semi-transparent relie le collecteur à la Cité, et des paquets de lumière y glissent au rythme du débit.
- Épaves : clic droit sur une épave, le collecteur la recycle en masse.
- Le collecteur est fragile (250 PV). C'est la cible des raids adverses.

## Énergie

- Sources :
  - le cœur de la cité : 20 E par seconde au départ, 5 de plus par dalle de savoir ;
  - les collecteurs posés sur l'hydrocarbure, les geysers et le cristal ;
  - les EPPZ capturés dans les ruines des Anciens (leurs propres ruines) : chacun est branché d'office dans la cité et donne 40 E par seconde, sans socle à construire.
- Brûler de la masse : un bouton à bascule. La cité change 1 M en 5 E, jusqu'à 4 M par seconde. C'est un secours pendant un siège.
- Réserve d'énergie : 2 000 E au départ. Réserve de masse : 1 000 M.
- Débit : 40 E par seconde au départ.

### Curseurs

Quatre postes se partagent le débit : **Bouclier**, **Armes**, **Production**, **Recherche**. Les quatre curseurs font toujours 100 % à eux tous (25 % chacun au départ).

- Chaque seconde, le budget est le débit, dans la limite de ce que la cité a (réserve plus production de la seconde). En vol, la propulsion en prend d'abord 30 %.
- Chaque poste reçoit sa part du budget, sans dépasser ce qu'il demande. Ce qu'un poste n'utilise pas est redonné aux autres, au prorata de leurs curseurs.
- Les curseurs ne changent donc rien quand la cité a assez d'énergie pour tout. Ils décident qui est servi quand elle en manque, surtout en combat.

| Poste | Ce que l'énergie y fait |
| --- | --- |
| Bouclier | Recharge la bulle : 1 E rend 8 points. |
| Armes | Chaque tourelle qui tire demande 2 E par seconde. Avec la moitié de l'énergie demandée, les tourelles tirent deux fois moins vite. |
| Production | Hangars, croissance et réparation de la cité avancent à proportion de l'énergie reçue. |
| Recherche | Chaque laboratoire peut dépenser 10 E par seconde. |

- Quatre réglages enregistrés, chacun sur une touche : Équilibre (25, 25, 25, 25), Bouclier d'abord (70, 20, 5, 5), Armes d'abord (20, 60, 10, 10), Production et recherche (10, 10, 50, 30).
- Exemple : une attaque arrive sur une cité de départ dont la réserve est vide. Elle produit 28 E par seconde (20 du cœur, 8 d'un collecteur sur l'hydrocarbure). Sur Équilibre, la bulle reçoit 7 E, soit 56 points par seconde. Sur Bouclier d'abord, elle en reçoit près de 20, soit 157 points par seconde, mais la production et la recherche s'arrêtent presque.

## Bouclier

- Dès le début de la partie : une bulle de 6 cases de rayon et de 4 000 points autour de la Cité. Elle suit les règles des autres bulles du jeu : elle arrête ce qui vise l'intérieur depuis le dehors ou depuis le ciel.
- Elle protège aussi les collecteurs et les unités qui sont dessous.
- Elle ne se recharge pas seule. Elle se recharge avec l'énergie du poste Bouclier.
- Percée, elle revient dès qu'elle a regagné le quart de ses points.
- Elle grandit avec les dalles de défense : 13 000 points et 12 cases au stade 18, 22 000 points et 18 cases au stade 36.
- Elle reste levée en vol.
- **Surcharge du bouclier** (recherche) : un bouton envoie d'un coup toute la réserve d'énergie dans la bulle. Chaque E donne 4 points au-delà du maximum, gardés 20 s. La réserve tombe à zéro. Le bouton se recharge en 90 s.

## Armes de la cité

- Au départ : une tourelle contre le sol (60 dégâts par seconde, 24 cases) et une tourelle antiaérienne (60 dégâts par seconde en zone, 28 cases).
- Chaque dalle de défense en ajoute une. Au stade 18 : quatre de chaque sorte. Au stade 36 : sept.
- Elles tirent en vol comme posées.

## Production

- Les hangars de la cité fabriquent toutes les unités. Une seule file.
- Une unité coûte de la masse et de l'énergie, payées petit à petit pendant la fabrication. Sans masse ou sans énergie, la fabrication attend.
- Paliers ouverts par le nombre de dalles de hangar : paliers 1 et 2 sans dalle, paliers 3 et 4 avec deux dalles, palier 5 avec quatre, palier 6 avec six.
- Les unités sortent au bord de la cité et vont au point de ralliement.
- Les hangars ne travaillent que cité posée.

## Le lien

- Rayon : 40 cases autour de la Cité, 2 de plus par dalle ajoutée (76 au stade 18, 112 au stade 36).
- Dans le lien, les unités des Anciens rechargent leur bouclier personnel en 20 s et regagnent 1 % de leurs PV par seconde.
- Hors du lien, le bouclier personnel ne se recharge pas et rien ne répare. Les armes tirent normalement.
- Une petite armée de vaisseaux chers tient donc longtemps près de la cité, et s'use loin d'elle. Pour attaquer une base lointaine sans pertes, il faut amener la Cité, donc exposer son commandant.

## Recherche et artefacts

- La recherche se paie en énergie seulement, par le poste Recherche. Une recherche à la fois, avec une file.
- Coût par palier : 300 E, 800 E, 2 000 E, 5 000 E, 12 000 E, 25 000 E.
- Un laboratoire au départ, un de plus par dalle de savoir.

Arbre de la version réduite (12 recherches) :

| Palier | Recherches |
| --- | --- |
| 1 | Collecte renforcée (collecteurs 25 % plus rapides), Chasseurs légers |
| 2 | Boucliers mobiles, Plans de la Cité II (stades 7 à 12), Accumulateurs (réserve d'énergie +50 %) |
| 3 | Vaisseaux d'attaque, Surcharge du bouclier, Réacteur II (cœur +50 %) |
| 4 | Plans de la Cité III (stades 13 à 18), Bulle de la Cité renforcée (points de bouclier +50 %) |
| 5 | Croiseurs, Synthèse de masse (la cité change 10 E en 1 M, jusqu'à 5 M par seconde) |
| 6 | Plans de la Cité IV (stades 19 à 36, branches intermédiaires), ajoutée après la version réduite |

Avec Synthèse de masse, la masse ne dépend plus des gisements : c'est une des raisons de la force de la race en fin de partie.

### Artefacts

Révisé le 21 décembre 2026 (spécification : races.md, « Recherche et artefacts »). Les artefacts ne sont plus enfouis pour chaque joueur. Ce sont cinq grands vestiges de la carte, tirés parmi dix-sept (onze, puis six de plus le même jour, un par film des deux premières trilogies de la saga spatiale), que tous les joueurs voient et qui bloquent le passage. Seuls les Anciens les étudient, chacun pour soi : clic droit d'une navette de recherche, 80 s près de l'artefact, ou exploration automatique avec sa recherche. Le gain ne change pas : 1 500 E de recherche et 5 % de production du cœur. Une voix des Anciens annonce chaque étude finie.

Révisé le même jour, à la demande de l'utilisateur (« la durée de l'étude d'un artefact doit être bien plus longue. Il doit y avoir moins d'artefact dans la map ») : dix artefacts et 20 s d'étude au départ, cinq et 80 s ensuite. Une étude de 80 s garde la navette, sans arme, plus d'une minute à découvert : l'adversaire peut la chasser, et les escorter devient un choix. Cinq artefacts à 80 s font près de 7 minutes d'étude pour tout le bonus (7 500 E et 25 % de production du cœur), contre un peu plus de 3 minutes pour 15 000 E et 50 % : un bonus qui se mérite, sans rien bloquer, puisque aucune recherche ni aucun stade n'en dépend. Les vestiges évoquent des genres de la science-fiction et du jeu vidéo, avec leurs propres formes et noms.

## Unités de la version réduite

| Unité | Palier | Couche | Rôle | PV, bouclier personnel | Prix |
| --- | --- | --- | --- | --- | --- |
| **Cité** | | sol, eau ou air | Commandement, seule base | 12 000 à 39 000, bulle de 4 000 à 13 000 | |
| **Collecteur** | 1 | air | Tire la masse et l'énergie des gisements, recycle les épaves. Sans arme. | 250 | 30 M, 20 E |
| **Navette de recherche** | 1 | air | Petit vaisseau d'exploration, sans arme, à grande vue et à radar. Détecte et fouille les artefacts. | 700 | 40 M, 90 E |
| **Éclaireur au sol** | 1 | sol | Éclaireur au sol. Capture les EPPZ. Arme légère (20 dégâts par seconde). | 400, 200 | 30 M, 30 E |
| **Chasseur léger** | 1 | air | Chasseur léger : 50 dégâts par seconde contre les avions, 25 contre le sol. Escorte les collecteurs. | 500, 250 | 45 M, 60 E |
| **Bouclier mobile** | 2 | sol | Marcheur qui porte une bulle de 4 cases (1 500 points) et un canon (45 dégâts par seconde). Tient un point : une ruine, un gisement. | 1 800 | 110 M, 120 E |
| **Vaisseau d'attaque** | 3 | air | Vaisseau d'attaque au sol, qui vole sur place : 110 dégâts par seconde. | 2 400, 1 200 | 220 M, 300 E |
| **Croiseur** | 5 | air | Grand vaisseau à rayon continu : 300 dégâts par seconde à 30 cases, contre le sol et les bâtiments. | 9 000, 5 000 | 1 100 M, 2 000 E |

Aucune marine. Toutes les armes de la race sont de la famille « énergie » de la matrice des dégâts.

Tous les vaisseaux volent par antigravité : ils n'ont pas d'ailes, font du surplace et restent à plat en virage. Aucun ne tourne en rond autour de sa cible comme un avion.

## Déroulement visé

- **0 à 5 min** : trois collecteurs sur le fer, le cuivre et l'hydrocarbure du départ, puis deux ou trois de plus. Une navette de recherche part chercher les artefacts. Premiers stades de croissance. La bulle et les deux tourelles suffisent contre une première attaque.
- **5 à 12 min** : la race ne peut presque pas attaquer. Elle grandit (stades 1 à 6), fait des chasseurs légers pour protéger ses collecteurs, recherche les Plans de la Cité II. L'adversaire a intérêt à tuer les collecteurs.
- **12 à 20 min** : vaisseaux d'attaque, boucliers mobiles sur une ruine pour l'EPPZ. Elle est à égalité avec les autres races près de sa cité, plus faible loin d'elle.
- **20 à 35 min** : stades 13 à 18, premiers croiseurs. Les gisements du départ se vident : la cité déménage, ou passe à la Synthèse de masse.
- **Après 35 min** : la cité au stade 18 (39 000 PV, bulle de 13 000 points, huit tourelles, lien de 76 cases) vole vers l'adversaire avec ses croiseurs. À ce moment elle doit dominer. Les branches intermédiaires (stades 19 à 36) la rendent ensuite encore plus forte.

## Forces, faiblesses, contres

- **Forces** : défense très forte dès le début, une base qui s'en va quand elle veut, aucune logistique au sol, des unités à bouclier qui reviennent se recharger au lieu de mourir, une économie qui finit par ne plus dépendre de la carte.
- **Faiblesses** :
  - Tout repose sur une seule cité. Une Cité sans énergie n'a plus ni bouclier ni tourelles.
  - Les collecteurs sont fragiles et dispersés. Un adversaire qui les tue sans cesse arrête la croissance.
  - Peu d'unités : la race ne tient pas plusieurs endroits à la fois.
  - Loin de la cité, ses vaisseaux ne se réparent plus.
  - Aucune attaque sérieuse avant 12 minutes.
- **Contre elle** : raids rapides sur les collecteurs, puis antiaérien en nombre et canon à ions quand la cité approche. Les sangsues de la Souche se fixent sur les porteurs de bulle : une sangsue sur la Cité lui retirerait 25 % de son débit. Les Copistes subissent la moitié des dégâts des armes à énergie.
- **Elle bat** la Souche (ses vaisseaux volent hors de portée des morsures) et les Sapeurs (rien à saper sous une cité qui vole).
- **Elle perd contre** les Copistes (armes à énergie) et les Transhumants (raids rapides sur les collecteurs, antiaérien mobile).

## Version réduite : ce qu'elle contient

- La Cité : posée à terre ou sur l'eau, en vol, 36 stades de croissance.
- Masse et énergie, collecteurs sur les quatre sortes de gisements, épuisement, portée de collecte, recyclage des épaves.
- Les quatre curseurs et leurs quatre réglages enregistrés. Brûler de la masse.
- La bulle et sa surcharge, les tourelles de la cité.
- Le lien.
- Les 12 recherches, les artefacts, les EPPZ branchés dans la cité.
- Sept unités : Collecteur, Navette de recherche, Éclaireur au sol, Chasseur léger, Bouclier mobile, Vaisseau d'attaque, Croiseur.
- Interface : barre du haut (masse, énergie, débit), panneau des curseurs, fiche de la cité (stade, file des hangars, recherche), signaux des artefacts.
- Pas de bot : le salon ne propose pas la race aux bots tant que son bot n'existe pas.

## Lot suivant

Les mécaniques demandées qui ne sont pas dans la version réduite :

- **Immersion** : posée sur l'eau, la Cité plonge (8 s). Immergée, seuls le sonar et les torpilles la trouvent et la touchent. Elle ne collecte pas, ne produit pas et ne tire pas. La recherche continue. L'immersion coûte 10 E par seconde et aucun collecteur ne l'alimente : la réserve se vide, la cité doit remonter. Elle ne peut donc pas se cacher toute une partie, ce qui compte face aux Transhumants, qui n'ont pas de marine.
- **Anneaux** : la Cité porte une plateforme d'anneaux, et l'éclaireur au sol en déploie une au sol. Les deux échangent leurs unités terrestres à 60 cases au plus, avec la règle des anneaux de transport existants. Les boucliers mobiles arrivent sur une ruine sans transport.
- **Camouflage de la Cité** (camouflage) : l'éclaireur au sol à l'arrêt est camouflé. Plus tard, la bulle peut camoufler la cité : la cité et ce qui est dessous ne sont plus vus au-delà de 15 cases, et la bulle ne tient plus que la moitié de ses points. Un tir de la cité la révèle 10 s.
- **Drones** (drones guidés) : munition rare et très puissante (400 dégâts chacun). La cité les fabrique lentement (un toutes les 20 s, 20 M et 60 E pièce) et en garde peu : 8, plus 2 par dalle de défense, plus 6 par forge à drones. Elle les tire sur ce qui approche à 45 cases. Les vaisseaux d'attaque (2 drones) et les croiseurs (6) en prennent dans le lien et les tirent eux aussi. Une case « Retenus » garde le stock pour le moment choisi. Deux moyens d'en avoir plus :
  - la recherche **Production de drones doublée** (palier 5) : fabrication deux fois plus rapide, deux fois plus de drones à bord des vaisseaux ;
  - la **forge à drones** : un bâtiment que la cité pose dans son lien (150 M, 300 E). Chaque forge, trois au plus, ajoute 6 drones au stock et accélère la fabrication.
  Ce sont des projectiles, pas des unités : ils ne comptent pas dans la limite de 1 000 unités.
- **Décharge d'énergie** : seconde surcharge. Toute la réserve d'énergie part dans un rayon tiré par le cœur sur un point à 40 cases : 3 dégâts par E dépensé, sur 3 cases.
- **Rameaux** : stades 19 à 60, palier 6, un vaisseau amiral. Les rameaux sont remplacés par les branches intermédiaires. Le vaisseau amiral est réalisé le 20 décembre 2026 : un seul par joueur, il porte le lien avec lui à 24 cases. Refait en vaisseau géant, porteur de vaisseaux d'attaque, le 31 décembre 2026.
- **Orbite** : en fin d'arbre, un satellite de veille (vue sur une zone choisie) et une frappe depuis l'orbite. Le reste de la race vole dans la couche aérienne actuelle.
- **Bot**.

## Autres idées, à trier

- **Bulle réglable** : le joueur règle le rayon de la bulle. Petite, elle est dense. Grande, elle couvre les collecteurs voisins mais chaque point coûte plus d'énergie.
- **Bulle absorbante** : une part des dégâts d'armes à énergie arrêtés par la bulle revient en énergie dans la réserve. Réalisée le 20 décembre 2026 (recherche, le quart des dégâts).
- **Rappel des vaisseaux** : contre de l'énergie, les vaisseaux désignés reviennent d'un coup à la cité, d'où qu'ils soient. Réalisé le 20 décembre 2026 (recherche, un dixième des PV en énergie par vaisseau).
- **Champ de ralentissement** : les unités ennemies au sol sous la bulle avancent deux fois moins vite, tant que le poste Bouclier reçoit assez d'énergie. Réalisé le 20 décembre 2026 (recherche).
- **Dalles éteintes** : sous un certain niveau de PV, les dernières dalles posées s'éteignent une à une (leur tourelle, leur laboratoire, leur hangar) jusqu'à la réparation.

## Ce qu'il faut changer dans le code

- **Race** : race 3 dans `data::RACES`, `races::commander_kind`, champ `race` des unités et des recherches. Aucun bâtiment de race. Hors de `BOT_RACES`.
- **État de la cité** : un `World::cites`, un état par Cité comme `World::arks` pour l'Arche : stade, croissance en cours, réserves de masse et d'énergie, curseurs, points de la bulle, file des hangars, recherche, surcharge. Nouveau format de sauvegarde, état compté dans le hash.
- **Posée, en vol** : deux types d'unité (posée, en vol) échangés sur place en gardant l'identifiant, comme l'organisme qui devient chrysalide. Posée à terre, un bâtiment d'emprise fixe sous le cœur bloque les cases et renvoie ses coups à la cité, comme `ark_dock` sous l'Arche déployée (`ancrage.rs`). Posée sur l'eau, cible navale comme une unité de la couche `Hover`.
- **Taille** : le rayon de collision reste celui du cœur (environ 4 cases, comme le Vaisseau-mère). Les branches ne sont que dessinées. Le rayon grandit par crans comme celui de l'Arche (`ameliorations::ark_radius`) si l'équilibrage le demande.
- **Croissance** : la simulation ne connaît que le stade et ce qu'il donne (nombres de dalles par quartier). La place de chaque dalle est une fonction du stade, écrite une fois dans `packages/shared`, lue par le client pour le modèle, avec son test (dalles reliées, aucune superposée, écart d'une dalle).
- **Collecteurs** : un ordre de collecte sur un gisement, proche de la récolte des ingénieurs (`O_HARVEST`). Épuisement par `gisements` et `puits` (`World::wells`), ondulation des geysers par `geyser_wave`. Recyclage des épaves : ordre existant.
- **Énergie et curseurs** : calcul une fois par seconde, en entiers (parts en ‰), postes servis dans un ordre fixe. Ordre du joueur pour régler les curseurs, un autre pour un réglage enregistré.
- **Bulle** : `combat::collect_shields` et `shield_absorb`, avec des points et un rayon lus dans l'état de la cité. Recharge payée en énergie.
- **Tourelles** : armes de l'unité, en nombre selon le stade (comme `ameliorations::weapons_of`). Cadence selon l'énergie reçue, comme une tourelle électrique dans une zone sous-alimentée.
- **Hangars** : file comme l'atelier embarqué de l'Arche (`O_ARK_QUEUE`), payée au prorata comme l'œuf de la Souche (`ponte::tick_egg`).
- **Lien** : un test de distance à la cité par unité de la race, une fois par seconde.
- **Recherche** : `TechDef` de la race, payée dans la réserve d'énergie de la cité.
- **Artefacts** : générateur à graine à part (comme `puits::WELLS_SEED`), liste par joueur dans le monde, sauvegardée. Le tampon de rendu ne les donne qu'à leur joueur. Fouille : même règle de présence que la capture d'un EPPZ (`nature.rs`).
- **EPPZ** : `Player::eppz` existe. Pour cette race, chaque EPPZ s'ajoute à la production du cœur.
- **Client** : modèle de la cité assemblé dalle par dalle d'après le stade (descriptions de pièces dans `assets/models/`), barre du haut, panneau des curseurs, fiche de la cité, signaux d'artefacts sur la carte et la mini-carte, bulle propre à la race.
- **Points délicats** :
  - Une unité de cette taille posée à terre : champs de flux et séparation autour d'elle. Le bâtiment sous le cœur règle le cas, à mesurer au banc.
  - Atterrissage refusé (pas de place) : la cité reste en vol, avec un message, comme `EV_ANCHOR_FAILED`.
  - Élimination : la règle générale du dernier commandant suffit.
  - Équilibre des curseurs : à mesurer avec des duels automatiques une fois un bot écrit.
- **Taille : grosse.** Étapes proposées :
  1. Race, cité posée, masse, énergie, collecteurs, hangars, Collecteur et Chasseur léger. Réalisée le 19 décembre 2026 (voir « Anciens » dans docs/spec/races.md).
  2. Curseurs, bulle, tourelles, lien. Réalisée le 19 décembre 2026.
  3. Vol, pose sur l'eau. Réalisée le 19 décembre 2026 (bouton « Déployer », sol qui tremble 10 s, 30 E par seconde de vol, demi-vitesse réserve vide ; hangars posés tout en terre ou tout en eau).
  4. Croissance et modèle par dalles. Réalisée le 19 décembre 2026 : stades lancés un par un ou en boucle. Le 20 décembre 2026 : la Cité commence sans extension, 36 stades, trois rangs sur les grandes branches puis trois sur des branches intermédiaires.
  5. Recherche, artefacts, EPPZ, les autres unités. Réalisée le 19 décembre 2026, avec en plus le lot suivant : immersion, anneaux, camouflage, drones, décharge d'énergie, satellite de veille et frappe orbitale.
  6. Interface complète, équilibrage. L'interface est faite ; l'équilibrage attend le bot.

État au 20 décembre 2026 : tout est réalisé sauf le bot et l'équilibrage, ainsi que deux idées à trier (bulle réglable, dalles éteintes). Les rameaux prévus d'abord sont remplacés par les branches intermédiaires (stades 19 à 36). Les règles réalisées sont dans « Anciens », [docs/spec/races.md](../spec/races.md), qui fait foi quand elle diffère de ce document (par exemple : la frappe orbitale reprend le tir orbital des Industriels, 6 000 dégâts sur 6 cases). Depuis le 20 décembre 2026, une dalle pousse vide et le joueur choisit son bâtiment parmi neuf (hangars, tourelle, laboratoire, réacteur, silo de masse, batterie antiaérienne, forge à drones, anneaux, dock amiral) : les quartiers fixes de ce document ne sont plus la règle, et la forge à drones ne se pose plus sur la carte.

## Points à confirmer

Réponses reçues le 19 décembre 2026 et choix faits sans réponse :

- Nom de la race et de la cité.
- « Collecteurs » : compris comme des unités volantes posées au-dessus des gisements, pas comme des bâtiments.
- Énergie : l'hydrocarbure, les geysers et le cristal donnent de l'énergie, les autres gisements de la masse. Les gisements s'épuisent comme pour les Industriels (question restée sans réponse : choix par défaut).
- « Spatial » : couche aérienne actuelle, orbite en fin d'arbre seulement (choix par défaut).
- Rythme : faible en attaque jusqu'à 12 min, à égalité vers 20, dominante après 35 (choix par défaut).
- Quatre curseurs plutôt que trois : la recherche a le sien.
- Une cité en un seul bloc de points de vie dans la version réduite.
- Artefacts propres à chaque joueur, invisibles même de ses alliés.

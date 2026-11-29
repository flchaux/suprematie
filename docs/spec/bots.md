# Bots

> Partie de la spécification. Index et liste des fichiers : [docs/SPEC.md](../SPEC.md).

Les bots tournent sur le serveur, en TypeScript, et envoient leurs ordres au relais comme des joueurs humains. Ils reprennent le fonctionnement de l'IA d'escarmouche de Supreme Commander: Forged Alliance.

- Le bot lit l'état de la partie dans la copie de référence du serveur. Ses ordres suivent le même chemin que ceux d'un humain : délai de 3 ticks, enregistrement dans le replay.
- Le code des bots n'est pas soumis aux règles de déterminisme, puisqu'il ne tourne qu'à un seul endroit. Seuls ses ordres entrent dans la simulation.
- Les bots ne consomment rien sur les PC des joueurs. Leur coût de calcul est sur le VPS.
- Un bot prend ses décisions tous les 10 ticks (une demi-seconde), pas à chaque tick.

Organisation reprise de Supreme Commander ([exemple de builder dans le code de FAF](https://github.com/FAForever/fa/pull/5508)) :

- Le bot dispose d'une liste de builders. Chaque builder décrit une tâche (construire tel bâtiment, produire tel type d'unité), avec une priorité et des conditions (ressources disponibles, nombre d'unités déjà présentes, menace détectée).
- Des gestionnaires (ingénieurs, usines, pelotons) choisissent à chaque décision le builder valide de plus haute priorité.
- Les unités produites sont regroupées en pelotons, chacun avec une mission : attaque, défense, expansion, harcèlement.
- Des personnalités changent les listes de builders et leurs priorités : Adaptive, Rush, Turtle, Tech.
- Une variante AIx triche avec un multiplicateur de ressources et de vitesse de construction réglable dans le lobby, comme dans Forged Alliance ([wiki FAF](https://wiki.faforever.com/Development/AI/Custom-AIs)).
- Dépôts et drones (voir [economie.md](economie.md)) : les bots ne gèrent pas eux-mêmes le ravitaillement (sauf les relais logistiques de leur arsenal, voir plus bas). Ils lisent dans `stock` le total de leurs dépôts et des soutes de leurs constructeurs ; la simulation fait charger d'abord leur soute aux ingénieurs dont le chantier est loin des dépôts, et le drone de chaque générateur va chercher l'hydrocarbure de leurs mines de combustible (à moins de 30 cases ; le gisement d'hydrocarbure le plus proche d'un départ est à 9 à 19 cases).
- Tapis d'amenée et dépôts : un tapis d'amenée ne démarre jamais contre un dépôt de module ou d'arsenal, sauf s'il y entre par son avant (`Planner.startLeaks`, appelé par `planMine` et `planExtractor`). Un début de file qui part d'une face d'un dépôt, ou qui la longe, en devient la sortie (voir Tapis de sortie dans [logistique.md](logistique.md)) : le dépôt y pose son stock à la cadence du tapis, ce stock tourne en boucle sur le tapis principal et manque aux chantiers. Test : `packages/server/test/layout.test.ts`. Une base tracée avant le 23 novembre 2026 (sauvegarde) peut avoir une telle amenée : son dépôt laisse alors en circulation de quoi remplir ces tapis.

- Trains blindés (voir [logistique.md](logistique.md)) : les bots ne posent ni rails ni gares, donc n'achètent pas de trains blindés et ne recherchent pas « Trains blindés ». Ils en combattent comme des autres unités.

## Organisation du code

Dossier `packages/server/src/bots/`. `ai.ts` ne garde que la classe `SkirmishAI` : l'état du bot, ses requêtes de base (`has`, `stock`, `baseCenter`, `enemySum`, `reachable`, `placementState`…) et la boucle de décision `think`, qui appelle les gestionnaires dans un ordre fixe. Le reste est réparti par thème, en fonctions qui reçoivent le bot en premier paramètre (`pickTarget(ai, …)`), comme `navy.ts`, `arsenal.ts` et `landing.ts` :

| Module | Thème |
| --- | --- |
| `strategy.ts` | Adversaire visé (`pickTarget`), rapports de force (`analyse`), objectifs d'attaque (`objective`), appels à l'aide entre alliés |
| `land.ts` | Terres joignables à pied (`landComponents`, `landNear`). Un adversaire est joignable (`SkirmishAI.reachable`) si son commandant est sur la même terre ou, quand ce commandant est sur l'eau (Arche des Transhumants), si un de ses bâtiments y est |
| `engineers.ts` | Gestionnaire des ingénieurs : chantiers (`Project`), bâtisseurs, coûts et réserves, recyclage des épaves |
| `builders.ts` | Liste des builders d'ingénieurs et leurs priorités (`engBuilders`), fabrication des chantiers (emplacements des modules, extracteurs, tourelles, dépôts, modules) |
| `fuel.ts` | Combustible des générateurs : dépôts collés, mines de combustible |
| `economy.ts` | Régulation des recettes par la demande (`economy`), dépôts pleins (`unjam`), amélioration du générateur principal |
| `factories.ts` | Gestionnaire des usines : production, composition de l'armée, amélioration des usines (`factoryUpgrades`) |
| `research.ts` | Gestionnaire de la recherche |
| `commander.ts` | Mise à l'abri du commandant |

Autres modules : `army.ts` (pelotons), `intel.ts` (cartes de menace), `layout.ts` (tracé des modules et de l'arsenal), `personas.ts` (personnalités), ceux de la marine, des transports et de l'arsenal (plus bas), et le dossier `souche/` (bot de la Souche, plus bas).

- Un module de thème importe `SkirmishAI` avec `import type` : aucun import de `ai.ts` à l'exécution. `ai.ts` réexporte `landComponents` et `EngBuilder`.
- Node exécute le TypeScript du serveur tel quel : un appel à une méthode ou à une fonction qui n'existe plus ne casse qu'à l'exécution. Après un déplacement de code ou une fusion de master, lancer `npx tsc --noEmit -p packages/server/tsconfig.json` (4 erreurs connues, aucune nouvelle).

## Bot de la Souche

Code : `packages/server/src/bots/souche/`. Tests : `packages/server/test/souche.test.ts`. La race du bot est lue dans sa vue (`PlayerView::race`) : `SkirmishAI.think` appelle `soucheThink` (`souche/index.ts`) à la place des gestionnaires des Industriels, après le renseignement, le tableau d'équipe et les rapports de force (`analyse`), qui sont communs. L'état propre (`SkirmishAI.souche`, `souche/state.ts`) est fait de données simples, sauvegardé avec le reste ; absent (Industriels), il vaut `null`.

| Module | Thème |
| --- | --- |
| `index.ts` | Boucle de décision, point de ralliement (un poteau poussé à 6 à 14 cases du cœur vers l'ennemi : les organismes y guérissent et peuvent s'y mettre en cocon), sites défendus (graines-mères, organes groupés par carrés de 24 cases, lus par `Army.detectThreats`), revenu de sève |
| `grid.ts` | Cases constructibles (une fois par carte : à terre, sans falaise ni gisement), poteaux et terreau d'après la vue, tracé d'une file de racines (A* depuis les cases collées à un poteau, chaque case collée à la précédente, vérifiée par `canPlaceLine`) |
| `growth.ts` | Builders (priorité, condition, tâche) : rayons de racines, racines vers les gisements, l'eau et les forages, et les organes |
| `sowers.ts` | Semeurs : chaque semeur libre reçoit la tâche du builder valide de plus haute priorité (le plus proche de la tâche) ; une tâche bloquée est abandonnée ; sans tâche, il aide un organe (matrice pendant une recherche, graine-mère, puits, frondaisons les moins aidées) |
| `brood.ts` | Ponte et amélioration des graines-mères |
| `research.ts` | Recherches, mutations, caractères acquis |
| `morph.ts` | Métamorphose |
| `queen.ts` | Reine |
| `harass.ts` | Harcèlement |
| `personas.ts` | Personnalités de la Souche (mêmes noms que celles des Industriels) |

- Économie : rayons de racines (dix directions à partir de celle de l'ennemi, allongés par tronçons de 9 puis 13 cases jusqu'à 45 à 60 cases selon la personnalité, jamais vers une présence ennemie) : chaque racine mange l'herbe de son bord et étend le terreau. Frondaisons placées là où l'aperçu de la simulation (`soilPreview`) promet la meilleure production, près d'un poteau, de plus en plus nombreuses (3 au départ, environ 2 de plus par minute). Racines salines sur les gisements atteints (du plus proche au plus loin), files de racines vers les autres. Bulbe quand la réserve dépasse 70 % du plafond. Matrice dès la première minute (deux pour Tech). Les organes en croissance sont limités (2 à 6 à la fois, plus les racines), pour que la réserve en finisse quelques-uns plutôt que d'en nourrir beaucoup.
- Eau (c'est elle qui limite l'armée : un tiers du prix des organismes) : puits au bord d'un lac à moins de 40 cases (file de racines jusqu'à la rive), sinon forages creusés à deux ou trois à la fois, à 9 cases au moins les uns des autres, de plus en plus loin, ou autour du meilleur forage s'il tire un peu (la nappe est un bruit lisse) ; le débit est lu à la fiche du forage creusé ; un forage d'au moins 0,4 eau/s (0,15 faute de mieux) devient un puits, après une file de racines s'il est hors du terreau. Un à trois puits selon le temps, jusqu'à six quand la sève déborde et que l'eau manque.
- Défense : épines vers l'ennemi (ou entre le cœur et la menace), plus nombreuses pour Turtle, sous la menace et quand la sève déborde ; glandes à fiel, sporanges, dôme de membrane, panse (épaves sur notre terreau), floraison vers l'ennemi, ganglions, cocon (Béhémoth, Métamorphose acquise) quand la recherche les ouvre.
- Ponte : une portée en attente au plus par graine-mère. Semeurs d'abord (3 à 6 au départ, jusqu'à 8 à 12), puis l'espèce la moins représentée par rapport à son poids (`army` de la personnalité, paliers supérieurs favorisés), si la réserve en paie une bonne part (un quart pour l'eau, que les œufs attendent) au-dessus d'un plancher de sève (`armyFloor`, 260 les deux premières minutes, aucun sous la menace). Poids corrigés par le renseignement : dards et frelons contre l'aviation, carapaces, broyeurs et cracheurs contre une armée plus forte. Amélioration des graines-mères (6 puis 12 portées) à 4 et 10 minutes, plus tôt quand la réserve est pleine. Niveau facile : 60 organismes au plus.
- Recherche : liste de la personnalité (mutations comprises : Adaptive Écailles, Acide, Grandes frondaisons, Carapaces d'épines, Venin, Reine-mère, Colosses, Mue rapide ; Rush Sève vive, Fécondité, Venin, Grandes frondaisons, Essaimage, Multitude ; Turtle Écailles, Terreau collant, Acide, Racines profondes, Carapaces d'épines, Colosses ; Tech Écailles, Fécondité, Grandes frondaisons, Sucs digestifs, Reine-mère, Carapaces d'épines, Couvée profonde, Colosses), devant laquelle passent les urgences (Cracheurs et Dards contre l'aviation, Carapaces et Racines profondes contre une armée plus forte). Une mutation dont l'autre de la paire est prise est sautée ; un prérequis à choix exclusif est satisfait par l'une ou l'autre (`prereqOk`, comme `races::prereq_ok`). Caractères acquis (Mémoire du sang) : la famille d'armes qui a fait le plus de dégâts, dès qu'elle peut être fixée (fiche de la Matrice, `adapt`).
- Métamorphose (toutes les 30 s, sauf niveau facile et sous la menace) : organismes du peloton en formation, sur notre terreau, dont la forme supérieure est recherchée, les plus gros gains d'abord, au plus 1 à 6 chrysalides à la fois (une de plus toutes les 5 minutes), si la sève et les sels le permettent (l'eau est attendue par la chrysalide).
- Reine : elle s'enracine sur une case du terreau de la graine-mère, du côté opposé à l'ennemi (5 sève par seconde, organes et œufs plus rapides) ; l'état est lu à sa fiche. Blessée (moins de 45 %) devant une force que la défense locale ne tient pas, elle fuit vers une autre graine-mère ou à l'opposé de l'ennemi, puis revient s'enraciner quand la menace est passée ; ses appels à l'aide rappellent les pelotons (comme pour le commandant des Industriels).
- Armée : celle des Industriels (`army.ts`), avec les réglages d'attaque de la personnalité de la Souche (`armyPersona` : taille de la première attaque 12 à 34 organismes, délai 5 à 18 minutes, croissance) ; pelotons, regroupement, jugement local du combat, retraite, garde des sites et appels à l'aide sont communs. Harcèlement : dès 6 minutes, toutes les 90 s au plus, 6 à 8 organismes rapides (rongeurs, vessies) du peloton en formation partent en mission « raid » quand il en compte au moins 18.
- Les Industriels jugent une graine-mère (sans coût) comme une usine dans leurs cartes de menace (`intel.ts`) : elle devient un objectif.
- Pas encore joués : marine (frayère, murènes, léviathans), apprivoisement des nids de la faune, nouvelles graines-mères (sacrifices), terriers, ronces, Racines étrangleuses menées jusqu'à une base ennemie.
- Contrôle : `npm run test:ai` joue, après les deux parties des Industriels (inchangées), deux parties à quatre où les places paires jouent la Souche en équipe contre les Industriels (`--souche-games 2`, graines 12001 et 12102) ; seuls les jalons de la Souche y sont exigés : organe (première frondaison ou racine saline poussée, 3 min), portée (premier œuf, 4 min), armée (5 organismes, 10 à 14 min), attaque (12 à 22 min), survie (en vie à 20 min), et la production qui augmente à chaque tranche de 3 minutes. Un jalon qui tombe après la victoire d'une équipe n'est plus exigé. `--souche 0,2` : places de la Souche dans les parties ordinaires (chacun pour soi).
- Résultats (novembre 2026, carte de 512 cases, 25 min) : la Souche gagne toutes les parties jouées contre les Industriels, à deux contre deux (10 à 14 min) comme en duel, à tous les niveaux et toutes les personnalités (de 8 à 22 min) ; un bot de la Souche facile bat un bot des Industriels difficile. En face, la Souche contre la Souche dure plus longtemps (une partie à quatre : un gagnant à 22 min). La décision prend 0,6 à 0,9 ms en moyenne.

## Niveaux d'usine

Une unité des paliers supérieurs exige un niveau d'usine (voir Niveaux d'usine dans [contenu.md](contenu.md)) : les gestionnaires de production (usines, marine, transports) ne choisissent que les unités que l'usine peut lancer (`levelOk`, d'après le champ `flevel` des unités et le niveau lu dans la vue du bot).

- Amélioration (`factoryUpgrades`, toutes les 10 s) : une usine à la fois, celle du niveau le plus bas dont la recherche du niveau suivant est faite (à égalité : terrestre, aérienne, navale, puis la plus ancienne), hors pression ennemie et hors pénurie des constructeurs déjà là avant.
- Tant que les dépôts n'ont pas le coût plus 10 %, le bot le met de côté : les chantiers des ingénieurs le comptent comme réservé (`reserved`), et les usines ne lancent pas d'unité qui coûte un objet qui manque encore (`saving`), sauf sous pression. Au bout de 4 minutes sans y arriver, il y renonce pour 6 minutes.
- Contrôle (novembre 2026) : sur les cartes de 512 cases de `npm run test:ai`, les bots n'atteignent pas le palier 3 en 25 minutes, et les jalons sont les mêmes qu'avant. Sur la carte de `naval-check` (1 024 cases, quatre îles), les usines passent au niveau 2 entre 45 et 60 minutes.

## Marine

Code : `packages/server/src/bots/water.ts` (analyse de l'eau), `navy.ts` (usine navale, flotte), `arsenal.ts` (composants). Marine, transports et arsenal sont ceux des Industriels : le bot de la Souche n'en a pas.

- Eau utile (`usefulSea`) : un plan d'eau navigable d'au moins 1 500 cases, à moins de 75 cases du départ du bot, et qui passe à moins de 75 cases du départ d'un adversaire (le meilleur : celui qui en approche le plus à moins de 55 cases, puis le plus proche). À défaut, un plan d'eau contesté : un navire ou une usine navale ennemis devant notre côte. Sans eau utile, rien ne change pour la marine. L'analyse est faite une fois par carte et partagée par les bots.
- Décision (`navyGoal`, toutes les 10 s) : à partir de 5 min si le goût de la personnalité pour la marine (`Persona.naval`) est d'au moins 0,5 (Adaptive 0,7, Turtle 0,6, Tech 0,8, Rush 0,2) ou si aucun adversaire n'est joignable par la terre ; à partir de 4 min, quelle que soit la personnalité, si une flotte ennemie est dans ce plan d'eau. Niveau facile : seulement après 20 min, sur une île ou contre une flotte, quatre navires au plus.
- Recherches : électronique puis marine avant celles de la personnalité (antiaérien d'abord si l'aviation ennemie domine ou sur une île), ensuite chimie, destroyer, croiseur, marine lourde.
- Usine navale : 3 × 3 cases d'eau du plan d'eau, près de l'arsenal, une terre à quelques cases pour le relais électrique, sortie vers le large ; relais logistiques jusqu'au dépôt de l'arsenal s'il est à plus de 29 cases. Une deuxième quand la flotte et la réserve le permettent.
- Flotte : seulement ce que les dépôts peuvent payer, selon des poids (frégate 3, destroyer 4, croiseur 2, cuirassé 2, sous-marin 0,8, porte-avions 0,5) corrigés par la menace : sous-marins +2,5 et destroyers +2 contre une marine, frégates, croiseurs et porte-avions contre l'aviation. Plafond : 12 navires, plus un par tranche de 5 min, plus 10 contre une flotte.
- Missions : la flotte de réserve patrouille devant l'usine et les modules côtiers, engage les navires ennemis à portée de nos côtes si elle tient le combat (sinon elle reste au poste), et attaque quand elle a quatre navires (un de plus à chaque attaque) et 1,2 fois la défense de l'objectif, ou le double de navires. Objectif : bâtiments ou commandant à portée de l'eau (valeur / défense / distance, comme les assauts terrestres), ou marine adverse plus faible ; elle se place sur la case d'eau la plus proche. Elle rentre si l'ennemi local la dépasse de 60 %, s'il reste moins de 30 % des navires, si elle est bloquée, si l'objectif reste hors d'atteinte au bout de 2 min au poste (il est alors moins tentant pendant 5 min) ou s'il n'y en a plus ; une grosse menace sur nos côtes la rappelle. Les navires sont hors des pelotons terrestres et de la puissance terrestre du renseignement (`Intel.navy`).

## Transports et débarquements

Code : `packages/server/src/bots/landing.ts`.

- Décision (`landingGoal`) : sur une île (aucun adversaire joignable par la terre), dès 5 min, c'est le mode d'attaque terrestre normal ; dès 8 min si un adversaire au moins est sur une autre terre ; après 14 min si l'adversaire visé a repoussé quatre assauts terrestres. Niveau facile : seulement sur une île, après 15 min, deux transports.
- Production : usine aérienne à portée du dépôt de l'arsenal (une est construite s'il n'y en a pas) ; `Persona.transports` appareils (Adaptive et Tech 3, Rush et Turtle 2), un de plus sur une île et au niveau difficile ; transports lourds quand la recherche et les composites sont là ; puis quelques chasseurs d'escorte.
- Déroulement : `load` (chaque transport va chercher ses passagers, pris dans le peloton terrestre en formation et retirés des pelotons ; départ quand tous sont à bord, ou au bout de 70 s avec ceux qui y sont), `fly` (vers la case la plus sûre à 9 à 17 cases de l'objectif : valeur / défense au sol / antiaérien ; refusé si l'antiaérien sur place et en route dépasse 300 par transport ; réévalué en vol), débarquement, puis les transports rentrent et les troupes attaquent (groupe : objectif, puis le suivant sur la même terre, le commandant à moins de 20 cases en direct). `return` : base envahie, trop de pertes, plus d'objectif ou vol de plus de 3 min.
- Pertes : un transport abattu emporte ses passagers, les autres continuent ; les soldats restés au sol reviennent à l'armée. Un transport arrêté avec des passagers reçoit de nouveau son ordre ; hors opération, il les dépose à la base. Un groupe débarqué sans objectif sur sa terre attend un transport libre, qui l'emmène ailleurs ou à la base. Un objectif où un groupe a été anéanti est moins tentant pendant 6 min.
- Les chasseurs escortent le transport de tête. Sur une île, l'armée terrestre garde 24 unités plus 10 par transport, et trois tourelles antiaériennes d'avance.

## Arsenal

Les modules « sushi » fournissent mal les paliers 2 à 4 : leur tapis principal finit dans un dépôt plafonné par objet et se bouche quand une plaque atteint le plafond. Un bot qui veut une marine ou des transports, et lui seul, construit un arsenal (`arsenal.ts`, tracé `Planner.planArsenal`).

- Un dépôt, une boucle de tapis qui en part (trois bras) et y revient, et des ateliers le long de la boucle. Les filtres du dépôt choisissent ce qui circule : à chaque décision, les deux objets les plus demandés par les ateliers. Ce dont personne n'a besoin revient au dépôt ; chaque atelier s'arrête (pause) quand son produit est en réserve, chaque source quand le dépôt en a assez, donc la boucle ne se bouche pas. Ateliers : engrenages, câbles collés aux circuits, pièces de bras, lots 1 à 4, munitions, moteurs, carburant, plaquettes, processeurs, composites, laboratoires ; fonderies d'acier sur le tapis d'amenée. La longueur (3 à 7 colonnes) suit la place.
- Pièges de la simulation évités : un objet ne doit pas arriver à un atelier à la fois d'un voisin collé et de la boucle (bras bloqué, main pleine) ; aucun atelier n'est servi par le dépôt lui-même ; un tapis qui passe devant un extracteur en reçoit le minerai brut ; un générateur sans combustible ne relie plus ses voisins (les ouvrages de l'arsenal ne comptent que les relais et le générateur principal : `Planner.robust`, `bridge`).
  - Deux défauts des dépôts, que ce tracé contournait, sont corrigés dans la simulation depuis le 23 novembre 2026 (voir Sorties d'un dépôt dans [economie.md](economie.md)) : le bras d'un dépôt qui n'avait rien à prendre gardait son tour et bloquait les autres bras de ce dépôt (d'où l'absence d'atelier servi par le dépôt), et un dépôt ne posait qu'environ 0,9 objet par seconde sur un tapis simple (6,7 aujourd'hui ; un bras : 1,4). Le tracé de l'arsenal n'a pas été revu depuis.
- Fer et cuivre : liaison depuis le dépôt principal (bras et tapis, tracée en même temps que l'arsenal), filtrée selon ce qui manque, et mines propres. Les mines du module principal sont mises en pause quand son dépôt est presque plein d'une plaque (`unjam`, dans `economy.ts`), et ce dépôt est agrandi.
- Relais logistiques : ils relient l'arsenal au dépôt principal, aux dépôts pleins d'hydrocarbure quand des générateurs sont à sec, à la raffinerie posée sur une mine de combustible (à défaut d'hydrocarbure à l'arsenal) et aux usines navales lointaines. L'acier en trop améliore les mines de fer proches.

## Sauvegarde et contrôle

- L'état de la marine, des débarquements et de l'arsenal (`navy`, `landing`, `arsenal` de `SkirmishAI`) est fait de données simples, sauvegardées avec le reste ; absent d'une sauvegarde plus ancienne, il prend ses valeurs de départ et le bot décide à partir de la partie en cours (la version d'état reste 1).
- Tests : `packages/server/test/navy.test.ts`. Partie entière : `node tools/bench/naval-check.ts --check` (graine 1, quatre îles : usine navale, navire et débarquement constatés), et les mêmes options que les autres bancs pour une autre carte.

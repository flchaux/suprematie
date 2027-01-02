# Technologies, unités, bâtiments

> Partie de la spécification. Index et liste des fichiers : [docs/SPEC.md](../SPEC.md).

## Technologie

La recherche fonctionne comme dans Factorio : des laboratoires consomment des lots de recherche fabriqués dans l'usine, et chaque recherche débloque des bâtiments, des unités, des recettes ou des améliorations. Chaque joueur fait ses propres recherches, avec le même arbre pour tous puisqu'il n'y a qu'une faction.

Produits intermédiaires :

| Produit | Fabriqué dans | Ingrédients |
| --- | --- | --- |
| Plaque de fer | Fonderie | minerai de fer |
| Plaque de cuivre | Fonderie | minerai de cuivre |
| Acier | Fonderie | plaques de fer (4 pour un acier, 8 s ; 5 avant le 13 décembre 2026) |
| Plaquette de silicium | Fonderie | silicium |
| Engrenage | Assembleur | plaques de fer |
| Câble | Assembleur | plaques de cuivre |
| Circuit | Assembleur | plaques de fer, câbles |
| Moteur | Assembleur | acier, engrenages |
| Munitions | Assembleur | acier, plaques de cuivre |
| Processeur | Assembleur | circuits, plaquettes de silicium |
| Carburant | Raffinerie | hydrocarbure |
| Composite | Usine chimique | carburant, acier |
| Cristal raffiné | Raffinerie | cristal |
| Cellule d'énergie | Assembleur | cristal raffiné, processeurs |

Six paliers de recherche, chacun avec son lot. Une recherche d'un palier demande aussi les lots de tous les paliers inférieurs, comme dans Factorio.

| Palier | Lot de recherche | Ingrédients du lot | Débloque notamment |
| --- | --- | --- | --- |
| 1 | Données mécaniques | engrenages, plaques de cuivre | assembleurs, tourelle, radar, rail et gare |
| 2 | Données électroniques | circuits, bras | usine aérienne, centrale d'appoint, artillerie mobile, appareils légers, robot mitrailleur, tourelle lance-flammes |
| 3 | Données militaires | munitions, acier | usine navale, marcheurs d'assaut, chars glisseurs, char incendiaire, canonnières, bombardiers, trains blindés, station de réparation, mur blindé, défense antimissile tactique |
| 4 | Données avancées | processeurs, composites | boucliers, canons à ions (et tourelle à ions), marcheurs de siège, plateforme de transfert, raffinage du cristal, lanceur de missiles tactiques |
| 5 | Données cristallines | cristal raffiné, processeurs | robots de choc et char lourd, porte de transit, bouclier de zone, missile stratégique, réacteur à cristal, tourelle laser |
| 6 | Données orbitales | cellules d'énergie, composites, processeurs | usine géante et unités expérimentales, canon orbital |

Les quantités, les coûts et les durées de recherche sont fixés pendant l'équilibrage.

Durées (24 décembre 2026 : recherches des Industriels 2,5 fois plus rapides, au même prix). Une recherche demande `count` unités (10 à 90) ; un laboratoire fait une unité en `time` secondes (`TechDef::time`) et consomme au début un lot de chaque palier jusqu'au sien. N laboratoires nourris finissent donc en `count × time ÷ N` secondes (module rapide : +50 %).

| Palier | Durée d'une unité (avant) | Recette du lot (avant) | Exemple, 1 laboratoire nourri (avant) |
| --- | --- | --- | --- |
| 1 | 2 s (5 s) | lot 1 : 2 s (5 s) | Automatisation, 10 unités : 20 s (50 s) |
| 2 | 3 s (8 s) | lot 2 : 2,4 s (6 s) | Électronique, 20 unités : 60 s (160 s) |
| 3 | 4 s (10 s) | lot 3 : 4 s (10 s) | Logistique II, 30 unités : 120 s (300 s) |
| 4 | 5 s (12 s) | 2 lots 4 : 5,6 s (14 s) | Boucliers, 40 unités : 200 s (480 s) |
| 5 | 6 s (15 s) | 2 lots 5 : 5,6 s (14 s) | Choc, 60 unités : 360 s (900 s) |
| 6 | 6 s (15 s) | 3 lots 6 : 8,4 s (21 s) | Expérimental, 80 unités : 480 s (1 200 s) |

- Recettes des lots (`pack1` à `pack6`, en ticks, durées à vitesse 100 ; un assembleur simple va à 75 %) divisées par 2,5 en même temps : sans elles, des laboratoires plus rapides manquaient de lots et rien n'allait plus vite (parties de bots, graines 7001 et 7102 : laboratoires occupés 30 % du temps au lieu de 75 %, mêmes durées). Le rapport entre un laboratoire et les assembleurs qui le nourrissent ne change pas.
- Même prix : nombre d'unités, lots par unité et ingrédients des lots inchangés. Seule l'énergie baisse : un laboratoire ou un assembleur consomme sa puissance moins longtemps.
- Parties de bots (graines 7001 et 7102, un laboratoire le plus souvent) : palier 1 en 25 à 36 s (65 à 79 s avant) ; palier 2 en 75 à 150 s (135 à 280 s avant). Au palier 2, les circuits et les pièces de bras deviennent le goulot (laboratoires occupés à 40 à 60 %).
- Test : `industrial_research_is_fast_at_the_same_cost` (`sim/src/tests.rs`).

Forage profond I à V, une recherche par palier de 1 à 5 : chacune agrandit les gisements de minerai, même entamés (800 unités pour un gisement normal, puis 1 200, 1 700, 2 400, 3 300 et 4 500 ; le triple pour le fer). Voir « Gisements qui s'épuisent » dans [economie.md](economie.md).

File de recherche (`Player::research`, `research_queue` ; ordre `O_RESEARCH_QUEUE` = 22, [recherche]) :

- Une recherche se paie au fil de la progression, pas au départ : chaque cycle d'un bâtiment de recherche consomme en commençant un lot de chaque palier (Industriels), de l'ADN (Souche) ou des relevés (Transhumants), et compte une unité à la fin (`tech_progress`). Une recherche en file n'a donc rien coûté.
- L'ordre ajoute une recherche à la file (avec ses prérequis acquis, en cours ou plus tôt dans la file ; 16 au plus) ; sans recherche en cours, la première possible démarre. Sur une recherche déjà en file, il la retire. Sur la recherche en cours, il l'annule (décembre 2026 ; avant, il ne faisait rien). 0 vide la file.
- Retirer ou annuler retire aussi de la file les recherches qui en dépendaient.
- Annulation de la recherche en cours (`orders::cancel_current_research`) : sa progression repart de zéro (relancée plus tard, elle recommence au début) et la première recherche possible de la file démarre aussitôt. Rien n'est rendu, comme pour une recherche retirée de la file : les cycles déjà comptés sont perdus, ainsi que celui que chaque bâtiment de recherche avait commencé pour elle (il s'arrête tout de suite au lieu de finir un cycle inutile) ; les lots qui attendent dans un laboratoire y restent et servent à la recherche suivante. Test : `cancelling_the_current_research_loses_its_progress_and_starts_the_next` (`sim/src/tests.rs`).
- Maj+clic (`O_RESEARCH`) lance une recherche tout de suite à la place de celle en cours, qui garde sa progression ; les bots n'utilisent que cet ordre, quand ils n'ont aucune recherche en cours.

La recherche Production terrestre (`land_prod`, `T_LAND_PROD`) est acquise au départ (`races::start_stock`) : usine terrestre, drone ingénieur, robot de ligne, moto-glisseur et char léger se construisent sans laboratoire, pour que les Industriels aient une armée tôt. L'usine terrestre consomme 150 d'énergie (un générateur simple en fournit 400). Test : `industrials_start_with_land_production` (`sim/src/races_tests.rs`).

## Unités

La faction compte 63 unités, inspirées de Supreme Commander, Star Wars et Stargate. Les noms sont provisoires.

### Paliers des unités

Comme dans Supreme Commander, un rôle a une version par palier : la variante d'un palier supérieur est plus chère, plus résistante et frappe plus fort. Les six paliers de recherche se regroupent en quatre niveaux, ceux de Supreme Commander : paliers 1 et 2, paliers 3 et 4, palier 5, palier 6 (expérimentales). L'usine aérienne arrive au palier 2 et l'usine navale au palier 3 : leurs échelles commencent là. Le palier d'une unité est entre parenthèses. Tests : `sim/src/paliers_tests.rs` (`industrial_roles_climb_the_tiers` : chaque échelle sort de la même usine et ne descend jamais ; la canonnière lourde vole sur place ; torpilles du bombardier torpilleur ; sonar du sous-marin chasseur). Contrôle d'affichage : `tools/e2e-paliers.mjs` (vitrine : les sept variantes, leurs icônes dans la fiche de sélection, des icônes des Transhumants).

| Rôle | Paliers 1 et 2 | Paliers 3 et 4 | Palier 5 | Palier 6 |
| --- | --- | --- | --- | --- |
| Ingénieur | drone ingénieur (1) | drone ingénieur avancé (3) | drone ingénieur suprême (5) | |
| Robot d'assaut | robot de ligne (1), robot mitrailleur (2) | marcheur d'assaut (3), droïde roulant (3) | robot de choc (5) | colosse |
| Char | char léger (1) | Gardien (3), char glisseur (3), char incendiaire (3), marcheur de siège (4) | **char lourd** (5) | Char Blatte, araignée de siège |
| Artillerie | artillerie mobile (2) | lance-roquettes à saturation (3), lance-missiles mobile (3), tourelle mobile déployable (4) | artillerie lourde mobile (5) | |
| Antiaérien | défense antiaérienne mobile (2) | **flak mobile** (4) | | |
| Reconnaissance, discrétion | moto-glisseur (1), sonde de détection (2) | brouilleur mobile (4), commando furtif (4) | | |
| Soutien | | disrupteur (3), générateur de bouclier mobile (4), canon à ions mobile (4), lanceur de drones guidés (4) | | forteresse marchante |
| Avion de reconnaissance | avion éclaireur (2) | avion de guerre électronique (4) | **avion espion** (5) | |
| Chasseur | intercepteur (2) | chasseur de supériorité (4) | | |
| Bombardier | planeur d'attaque (2) | bombardier (3), bombardier furtif (4) | bombardier stratégique (5) | vaisseau-mère |
| Canonnière | | canonnière (3) | **canonnière lourde** (5) | Gros Chinois |
| Torpilleur | | **bombardier torpilleur** (3) | | |
| Transport | transport (2) | transport lourd (4) | | croiseur hyperespace |
| Navire de ligne | | frégate (3), destroyer (4) | cuirassé à canons de rail (5) | Cuirassé stellaire |
| Sous-marin | | sous-marin (3) | **sous-marin chasseur** (5) | |
| Antiaérien naval | | **croiseur antiaérien** (4) | croiseur lance-missiles (5) | |
| Porte-avions | | | porte-avions (5) | |
| Train blindé (gare, sur les rails) | | locomotive blindée (3), wagon antiaérien (3), wagon canon (3) | | |

En gras : les sept variantes ajoutées pour compléter les échelles. Recherches : le char lourd vient avec Assaut lourd (ex-Robots de choc), la flak mobile avec Défense antiaérienne lourde (palier 4, après Assaut), l'avion espion et la canonnière lourde avec Aviation stratégique (ex-Bombardier stratégique), le bombardier torpilleur avec Aviation lourde, le croiseur antiaérien avec Escorte navale (ex-Destroyer), le sous-marin chasseur avec Marine lourde. Le train blindé vient avec Trains blindés (palier 3, après Électronique et Artillerie mobile) ; ses voitures ne sortent d'aucune usine : une gare les achète (voir « Trains blindés » dans [logistique.md](logistique.md)).

#### Puissance des paliers

Règle du 23 décembre 2026 (demande : « les unités des industriels doivent prendre plus de puissance au fil des tiers », précisée ensuite : « je parlais des paliers plutôt […] la montée en palier doit être game changer en terme de puissance ») : une unité de combat des Industriels a 10 % de points de vie et de dégâts de plus par palier de la recherche qui la débloque, au-dessus du premier. Code : `tier_power_pct`, `tier_scaled` et `tiered` (`sim/src/data.rs`), `combat::fire` ; test : `industrial_units_gain_power_with_their_tier` (`sim/src/paliers_tests.rs`).

| Palier de recherche | Points de vie et dégâts | Puissance de combat (PV × DPS) |
| --- | --- | --- |
| 1 | 100 % (inchangé) | × 1 |
| 2 | 110 % | × 1,21 |
| 3 | 120 % | × 1,44 |
| 4 | 130 % | × 1,69 |
| 5 | 140 % | × 1,96 |
| 6 (expérimentales) | 150 % | × 2,25 |

- Le palier compté est celui de la recherche de l'unité (`TECHS[tech].tier`) : la tourelle mobile déployable et le transport lourd, notés palier 4 dans leur fiche, viennent d'une recherche du palier 3 et ont 120 %. Premier réglage du même jour, remplacé : 110 % aux paliers 3 et 4, 120 % au palier 5, 130 % au palier 6 (les « tiers » de Supreme Commander).
- Concernées : les unités des Industriels qui ont une arme et un prix. Non concernées : les unités sans arme (ingénieurs, sonde, brouilleur, bouclier mobile, éclaireur, avion espion, transport), le robot de commandement, la faune, les autres races, les tourelles et tous les bâtiments. Aucune unité des Industriels n'est un bâtiment mobile au sens d'un bâtiment posé : la tourelle mobile déployable est une unité, elle est concernée. Le bouclier de la forteresse marchante n'est pas des points de vie : inchangé.
- Points de vie : les valeurs écrites dans `UNITS` sont celles d'avant la règle ; la table servie au jeu, aux clients (`data_json`) et aux bots les multiplie, arrondies à l'entier le plus proche (`tier_scaled` : (v × % + 50) / 100). Les points de vie cités ailleurs dans ce fichier sont ceux d'avant la règle.
- Dégâts : chaque arme de l'unité, à chaque tir (rayons prolongés, salves, charges du commando compris) : dégâts par coup de l'arme arrondis à l'entier le plus proche, puis la vétérance et les autres multiplicateurs comme avant (`combat::fire`, d'après l'unité qui tire ; un bâtiment qui tire la même arme garde ses dégâts). La table des armes ne change pas : une arme partagée par deux unités de tiers différents (tourelle antiaérienne du transport lourd et de la canonnière lourde) frappe selon l'unité qui tire.
- Ni le coût, ni la vitesse, ni la portée, ni la cadence ne changent.
- Doubles : `power` (%) de chaque unité dans `data_json` ; `tierDmg` (`packages/shared/src/data.ts`) pour la fiche de l'unité (`unitStats.ts`, visualiseur) et la puissance estimée par les bots (`intel.ts`, `kindPowers`).

Avant et après (dégâts par seconde de toutes les armes, cadence pleine pour une arme à lancée) :

| Unité | Palier | Puissance | PV avant | PV après | DPS avant | DPS après |
| --- | --- | --- | --- | --- | --- | --- |
| Robot de ligne | 1 | +0 % | 200 | 200 | 14 | 14 |
| Moto-glisseur | 1 | +0 % | 120 | 120 | 14 | 14 |
| Char léger | 1 | +0 % | 550 | 550 | 30 | 30 |
| Artillerie mobile | 2 | +10 % | 300 | 330 | 18 | 19 |
| Défense antiaérienne mobile | 2 | +10 % | 350 | 385 | 44 | 48 |
| Intercepteur | 2 | +10 % | 400 | 440 | 65 | 73 |
| Planeur d'attaque | 2 | +10 % | 350 | 385 | 45 | 50 |
| Robot mitrailleur | 2 | +10 % | 650 | 715 | 47 | 53 |
| Marcheur d'assaut | 3 | +20 % | 900 | 1 080 | 70 | 85 |
| Char glisseur | 3 | +20 % | 1 800 | 2 160 | 45 | 54 |
| Lance-missiles mobile | 3 | +20 % | 400 | 480 | 26 | 31 |
| Canonnière | 3 | +20 % | 1 600 | 1 920 | 91 | 109 |
| Bombardier | 3 | +20 % | 1 000 | 1 200 | 84 | 101 |
| Frégate | 3 | +20 % | 2 000 | 2 400 | 55 | 66 |
| Sous-marin | 3 | +20 % | 1 500 | 1 800 | 55 | 66 |
| Gardien | 3 | +20 % | 1 500 | 1 800 | 67 | 80 |
| Lance-roquettes à saturation | 3 | +20 % | 450 | 540 | 60 | 72 |
| Tourelle mobile déployable | 3 | +20 % | 2 200 | 2 640 | 96 | 115 |
| Transport lourd | 3 | +20 % | 4 000 | 4 800 | 40 | 48 |
| Droïde roulant | 3 | +20 % | 650 | 780 | 100 | 120 |
| Disrupteur | 3 | +20 % | 450 | 540 | 90 | 108 |
| Bombardier torpilleur | 3 | +20 % | 1 100 | 1 320 | 67 | 80 |
| Locomotive blindée | 3 | +20 % | 6 000 | 7 200 | 60 | 73 |
| Wagon antiaérien | 3 | +20 % | 2 200 | 2 640 | 170 | 205 |
| Wagon canon | 3 | +20 % | 2 600 | 3 120 | 60 | 72 |
| Char incendiaire | 3 | +20 % | 1 400 | 1 680 | 100 | 122 |
| Canon à ions mobile | 4 | +30 % | 700 | 910 | 2 | 2 |
| Lanceur de drones guidés | 4 | +30 % | 800 | 1 040 | 26 | 35 |
| Marcheur de siège | 4 | +30 % | 6 000 | 7 800 | 104 | 135 |
| Chasseur de supériorité | 4 | +30 % | 1 400 | 1 820 | 106 | 139 |
| Destroyer | 4 | +30 % | 6 000 | 7 800 | 183 | 238 |
| Commando furtif | 4 | +30 % | 380 | 494 | 56 | 72 |
| Bombardier furtif | 4 | +30 % | 1 400 | 1 820 | 107 | 139 |
| Avion de guerre électronique | 4 | +30 % | 900 | 1 170 | 1 | 1 |
| Flak mobile | 4 | +30 % | 900 | 1 170 | 100 | 130 |
| Croiseur antiaérien | 4 | +30 % | 4 500 | 5 850 | 210 | 275 |
| Robot de choc | 5 | +40 % | 3 500 | 4 900 | 113 | 159 |
| Artillerie lourde mobile | 5 | +40 % | 1 200 | 1 680 | 81 | 114 |
| Bombardier stratégique | 5 | +40 % | 4 000 | 5 600 | 320 | 448 |
| Croiseur lance-missiles | 5 | +40 % | 7 000 | 9 800 | 140 | 196 |
| Porte-avions | 5 | +40 % | 9 000 | 12 600 | 88 | 123 |
| Cuirassé à canons de rail | 5 | +40 % | 9 500 | 13 300 | 217 | 303 |
| Char lourd | 5 | +40 % | 4 500 | 6 300 | 122 | 171 |
| Canonnière lourde | 5 | +40 % | 5 000 | 7 000 | 273 | 383 |
| Sous-marin chasseur | 5 | +40 % | 4 000 | 5 600 | 109 | 152 |
| Araignée de siège | 6 | +50 % | 40 000 | 60 000 | 745 | 1 126 |
| Colosse | 6 | +50 % | 50 000 | 75 000 | 1 035 | 1 557 |
| Forteresse marchante | 6 | +50 % | 60 000 | 90 000 | 240 | 360 |
| Vaisseau-mère | 6 | +50 % | 45 000 | 67 500 | 160 | 240 |
| Croiseur hyperespace | 6 | +50 % | 35 000 | 52 500 | 473 | 710 |
| Char Blatte | 6 | +50 % | 55 000 | 82 500 | 422 | 633 |
| Gros Chinois | 6 | +50 % | 42 000 | 63 000 | 651 | 977 |
| Cuirassé stellaire | 6 | +50 % | 80 000 | 120 000 | 733 | 1 100 |
| Mastodonte | 6 | +50 % | 46 000 | 69 000 | 380 | 570 |
| Porte-faix | 6 | +50 % | 30 000 | 45 000 | 210 | 315 |

La Souche a ses variantes des paliers supérieurs (grand cracheur, étrangleur, broyeur, raie, matrone) : voir « Profondeur » dans [races.md](races.md) ; et ses géants de fin de partie (pilonneur au palier 5, ruche errante et ver-gouffre au palier 6, avec le Béhémoth) : voir « Géants de la Souche ».

### Niveaux d'usine

Comme dans Supreme Commander, une usine d'unités des Industriels (terrestre, aérienne, navale) a trois niveaux, gagnés par une amélioration sur place (coûts, durées et cadence dans [economie.md](economie.md)). Une unité exige un niveau d'usine d'après son palier de recherche (`factory_level_needed`, `sim/src/data.rs`, exporté aux clients et aux bots dans le champ `flevel` des unités) :

| Usine | Niveau 1 | Niveau 2 | Niveau 3 |
| --- | --- | --- | --- |
| Terrestre, aérienne | paliers 1 et 2 | paliers 3 et 4 | palier 5 |
| Navale (elle arrive au palier 3) | palier 3 | palier 4 | palier 5 |

- Recherches des améliorations : celle qui ouvre les premières unités du niveau dans cette usine. Terrestre : Assaut (palier 3), puis Assaut lourd (palier 5) ; aérienne : Aviation lourde (3), puis Aviation stratégique (5) ; navale : Escorte navale (4), puis Croiseur lance-missiles (5). Les ingénieurs suivent la même règle : drone ingénieur avancé au niveau 2, suprême au niveau 3.
- L'ordre de mise en file (`O_FACTORY_QUEUE`) refuse une unité dont l'usine n'a pas le niveau, recherche faite ou non ; on peut toujours en retirer de la file. Une file d'une partie sauvegardée avant cette règle garde ses unités.
- Panneau de l'usine : une unité dont l'usine n'a pas le niveau est grisée, cadenas, et sa bulle dit « Usine de niveau N requise : améliorez l'usine » (avec la recherche manquante s'il y en a une) ; le raccourci clavier donne le même message. Le bouton d'amélioration, en bas de la fiche, dit au survol le niveau actuel, la cadence et les unités que le niveau suivant ouvre (« 15 unités des paliers 3 et 4 » pour l'usine terrestre), la durée et le coût, ou la recherche manquante.
- L'usine géante (palier 6) n'a pas de niveau.
- Tests : `sim/src/usines_tests.rs` (règle, refus de la file, coût, durée, arrêt pendant le chantier, cadence). Contrôle d'affichage : `tools/e2e-usines.mjs` (vitrine `?demo=vitrine` : rangée d'usines terrestre et aérienne des niveaux 2 et 3 sous les unités ; fiche d'une usine terrestre de niveau 2).

### Commandement

| Unité | Rôle | Palier | Inspiration |
| --- | --- | --- | --- |
| Robot de commandement | Unité de départ, unique. Construit, répare et combat avec un canon lourd, jamais en même temps : il ne tire pas pendant que son rayon travaille (voir « Travailler ou se battre » dans [races.md](races.md)). Sa destruction élimine le joueur. La recherche lui ajoute un bouclier personnel, un canon renforcé et la téléportation par faisceau. | Départ | Supreme Commander (ACU), Stargate (téléportation par faisceau) |
| Drone ingénieur | Construit, répare et recycle les épaves ; récolte les gisements (ressource brute), collecte sur les tapis, ramasse la sortie des machines. Trois modèles de plus en plus rapides. | 0, 3, 5 | Supreme Commander |

Robot de commandement plus puissant (21 décembre 2026, remarque « le robot de commandement devrait être un peu plus puissant ») : 13 000 PV au lieu de 12 000 (+8 %), canon de 100 dégâts au lieu de 90 (+11 %, une salve par seconde, portée 22 ; arme 0 de `WEAPONS`). Le canon renforcé (recherche, arme 1 : 220, plasma en zone) ne change pas. La Reine (10 000 PV, crachat 120 toutes les 1,5 s) et l'Arche (16 000 PV) ne changent pas. Essayé d'abord à 14 000 PV et 110 : dans les parties de contrôle des bots (`npm run test:ai`, graine 7001 avec les Transhumants), le Transhumant « rush » était éliminé à 18 minutes par les Industriels (jalon de survie à 20 minutes manqué) ; à 13 000 et 100, tous les jalons sont atteints. Tests : `commandant_tests.rs` (régénération, 65 PV/s).

Vitesse du robot de commandement (14 décembre 2026, remarque « il faut que le robot de commandement soit plus rapide pour échapper aux robots de ligne et aux mordeurs ») : 34 (3,4 cases par seconde), au lieu de 22.

- **Il distance le robot de ligne** (26, portée 14 cases, aucune amélioration de vitesse). Un robot de ligne qui a l'ordre de l'attaquer reste sur place tant que sa cible est à moins de 90 % de sa portée, puis la suit : parti du contact, le robot de commandement en fuite sort de sa portée en 6 s environ et l'écart se creuse ensuite de 0,8 case par seconde. À 22, le robot de ligne le suivait en tirant sans fin, à 11 ou 12 cases. Test : `the_commander_outruns_a_line_robot_from_contact` (`postures_tests.rs`).
- **Il ne distance aucun mordeur**, et c'est voulu (choix de l'utilisateur, « 3,4, ligne seulement ») : petit mordeur 46, mordeur 40, grand mordeur 34, et 64, 56 et 47 quand ils chargent une unité à moins de 12 cases (voir « Charge » dans [faune.md](faune.md)), encore 20 % de plus sur le terreau de la Souche avec Racines creuses. Les distancer aurait demandé une vitesse de 66, plus qu'une moto (60), ou une exception à la charge. La charge et les mordeurs ne changent pas, et il n'y a pas d'exception pour les unités de commandement. Face à eux, la parade reste de ne pas approcher un nid (territoire de 14 cases ; la horde rentre au-delà de 20 cases) et de se couvrir par des défenses.
- **Il reste mesuré** : plus lent que le drone ingénieur (40), le marcheur d'assaut (36) et la moto (60) ; plus rapide que le char léger (30). Ce n'est ni un éclaireur ni une unité de harcèlement. La Reine (18) et l'Arche (16) ne changent pas.
- La vitesse n'a pas de double : le client et les bots la lisent dans `data_json` (fiche, wiki, cadence de marche du modèle, `packages/client/src/render/entities/units.ts`).

Régénération du robot de commandement et de l'Arche (16 décembre 2026, remarque « le robot de commandement devrait se heal tout seul lentement » ; l'Arche le 17 décembre, « Oui, l'Arche aussi ») : hors combat, le robot de commandement des Industriels et l'Arche des Transhumants regagnent seuls 0,5 % de leurs points de vie maximum par seconde, soit 65 PV/s pour les 13 000 PV du robot (60 pour 12 000 avant le 21 décembre) et 80 PV/s pour les 16 000 de l'Arche (vétérance et blindage compris : le pourcentage porte sur le maximum du moment), et passent de zéro à neuf en 3 min 20 s. La Reine ne l'a pas : elle guérit par la règle des organismes, aux trois quarts (1,5 % par seconde sur le terreau ou près d'une nourrice, doublé enracinée, rien ailleurs sans Sève vive ; voir [races.md](races.md)).

- **Hors combat** : rien pendant 10 s (`races::COMMANDER_CALM`, 200 ticks) après le dernier coup reçu ; chaque coup relance le délai. Compte aussi un coup absorbé en entier par le bouclier personnel du robot (`combat::damage_unit`) ou par la bulle de l'Arche (Bouclier de convoi, `combat::shield_absorb`), même s'il visait une autre unité sous la bulle. Une bulle d'une autre unité alliée qui arrête le tir avant eux ne compte pas, ni un coup reçu par une remorque, une tourelle ou un chenillard attelé à l'Arche. Sous un tir, même lent (un coup toutes les 5 s), ils ne regagnent donc rien : ce n'est pas une parade, seulement de quoi revenir d'eux-mêmes après un repli.
- **Calcul** (`races::commander_regen`, appelé dans `units::update_units` après la recharge du bouclier ; `ameliorations::regen`, le même que les bras de réparation des unités des Transhumants) : une fois par seconde (tick multiple de 20), `max × 5 / 1000` PV, au moins 1, sans dépasser le maximum. Le gain est entier à chaque seconde : pas de reste à garder. Paralysés ou transportés, ils ne régénèrent pas (ces ticks ne passent pas par là).
- **Cumul** : elle s'ajoute aux réparations (ingénieurs, drones, station de réparation, mécano des Transhumants), sans coût. Pour l'Arche, les bras réparateurs (amélioration payante, 1 % par seconde tant qu'aucune de ses armes n'a de cible, voir [races.md](races.md)) restent en plus : 1,5 % par seconde hors combat, soit 240 PV/s et une remise à neuf en 67 s environ ; sous le feu d'un ennemi hors de portée de ses armes, 1 % par seconde, comme avant ; quand elle se bat, rien. C'est le rythme d'une station de réparation (1 %) plus la régénération, pour une amélioration qui occupe son emplacement de soutien.
- **État** : tick du dernier coup reçu (`UnitCold::hurt_at`, sauvegarde version 40). Tests : `sim/src/commandant_tests.rs`.

### Terre

| Unité | Rôle | Palier | Inspiration |
| --- | --- | --- | --- |
| Robot de ligne | Robot d'infanterie bon marché, produit en grand nombre, arme légère | 0 | Star Wars (robots de combat) |
| Robot mitrailleur | Contre l'infanterie : mitrailleuse rotative (7 dégâts par coup, un coup toutes les 3 ticks, portée 18), arme antipersonnel | 2 | Supreme Commander (robots d'assaut à canons rotatifs) |
| Disrupteur | Seule arme à énergie qui défait les réplicateurs et leurs ruches ; contre le reste, un vingtième de ses dégâts aux unités et un cinquième aux bâtiments. Recherche Assaut, usine terrestre de niveau 2 | 3 | Stargate (arme anti-réplicateurs) |
| Droïde roulant | Roule en roue blindée fermée (vitesse 72, sans tirer ni bouclier). Se déploie seul dès qu'il est à l'arrêt, sans ordre du joueur : sans ordre, ou arrêté par son ordre devant une cible (attaque, tir au sol, attaque-déplacement, patrouille), il se déplie en 0,6 s (`ROLL_DEPLOY_TICKS`, 12 ticks d'arrêt de suite) sur trois pattes, tire de ses deux canons jumelés et lève une petite bulle personnelle (600 PV, rayon de 3/4 de case, `ROLL_DROID_SHIELD` : elle n'entoure que lui, pas ses voisins). Un ordre de déplacement le replie aussitôt et il repart. Pas de bouton Déployer. Les Transhumants ont le leur, aux mêmes règles (droïde roulant nomade, voir [races.md](races.md)) | 3 | Star Wars (droïdeka) |
| Moto-glisseur | Éclaireur très rapide et peu blindé | 0 | Star Wars (motos à répulseurs) |
| Char léger | Char d'appui direct de base ; 3 acier, 3 engrenages (plus de circuits depuis le 13 décembre 2026 : de l'acier ou des puces, pas les deux, a demandé l'utilisateur) | 0 | Supreme Commander |
| Artillerie mobile | Tir indirect à moyenne portée | 2 | Supreme Commander |
| Défense antiaérienne mobile | Canon antiaérien sur chenilles | 2 | Supreme Commander |
| Sonde de détection | Se pose et reste sur place comme radar, détecte les unités invisibles | 2 | Star Wars (sondes de reconnaissance) |
| Marcheur d'assaut | Bipède rapide à deux canons légers | 3 | Star Wars (marcheurs bipèdes) |
| Char glisseur | Char lourd sur répulseurs, passe sur l'eau | 3 | Star Wars, Supreme Commander (aéroglisseurs) |
| Char incendiaire | Lance-flammes de tourelle sur chenilles (`flame_tank`, arme 163 : 9 dégâts par tick pendant 1,5 s, toutes les 2,7 s, sur 1,25 case de rayon, portée 10 ; famille Feu : 150 % contre les organismes, 110 % contre l'infanterie mécanique, moitié contre les blindés et les bâtiments). 1 400 PV, vitesse 26 ; 6 acier, 6 carburant, 3 engrenages, 2 circuits. Recherche Chars incendiaires (palier 3, après Lance-flammes et Assaut), usine terrestre de niveau 2. Contre les robots de ligne serrés et les essaims de la Souche ; à garder derrière des chars contre les blindés. Les bots « adaptive » et « turtle » en produisent. Test : `flame_tank_burns_a_crowd_and_barely_scorches_armor` | 3 | Création originale |
| Lance-missiles mobile | Missiles à longue portée contre les défenses fixes | 3 | Supreme Commander |
| Générateur de bouclier mobile | Bouclier d'énergie qui protège les unités proches (rayon de 5 cases) | 4 | Supreme Commander |
| Canon à ions mobile | Paralyse quelques secondes les unités et bâtiments touchés, sans les endommager | 4 | Star Wars |
| Lanceur de drones guidés | Tire des essaims de petits drones explosifs à tête chercheuse | 4 | Stargate (drones de la série) |
| Marcheur de siège | Quadripède très blindé, canons lourds, transporte des robots de ligne | 4 | Star Wars (marcheurs quadripèdes) |
| Robot de choc | Robot d'assaut lourd, arme à plasma | 5 | Supreme Commander (robots d'assaut), Stargate (armes à plasma) |
| Artillerie lourde mobile | Très longue portée, se déploie avant de tirer | 5 | Supreme Commander |
| Char lourd | Char très blindé à canon lourd, variante du char léger au palier 5 | 5 | Supreme Commander (chars de siège) |
| Flak mobile | Flak lourde à éclats contre les avions, variante de la défense antiaérienne mobile | 4 | Supreme Commander (flak mobile) |

### Rail (achetées à une gare, voir « Trains blindés » dans [logistique.md](logistique.md))

| Unité | Rôle | Palier | Inspiration |
| --- | --- | --- | --- |
| Locomotive blindée | Tête du train blindé, très résistante, mitrailleuse contre le sol ; détruite, le train est perdu | 3 | Trains blindés historiques |
| Wagon antiaérien | Flak jumelée contre les avions, en roulant comme à l'arrêt | 3 | Trains blindés (wagons de DCA) |
| Wagon canon | Obusier à longue portée contre le sol, par-dessus les murs ; ne tire pas de près | 3 | Canons sur rail |

### Air

| Unité | Rôle | Palier | Inspiration |
| --- | --- | --- | --- |
| Avion éclaireur | Reconnaissance rapide | 2 | Supreme Commander |
| Intercepteur | Chasseur léger contre les avions | 2 | Supreme Commander, Star Wars (chasseurs) |
| Planeur d'attaque | Chasseur-bombardier rapide et fragile, tir plasma contre le sol | 2 | Stargate (planeurs) |
| Transport | Transporte des unités terrestres | 2 | Supreme Commander |
| Canonnière | Appareil lourd en vol stationnaire, tire sur les unités au sol | 3 | Supreme Commander, Star Wars (canonnières) |
| Bombardier | Bombes contre les unités et les bâtiments | 3 | Supreme Commander |
| Chasseur de supériorité | Chasseur lourd contre les avions | 4 | Supreme Commander |
| Bombardier stratégique | Bombes lourdes contre les bâtiments | 5 | Supreme Commander |
| Bombardier torpilleur | Torpilles larguées contre les navires et les sous-marins | 3 | Supreme Commander |
| Avion espion | Le plus rapide des avions : très grande vision et radar, sans arme | 5 | Supreme Commander |
| Canonnière lourde | Vol stationnaire, très résistante, contre le sol ; antiaérien léger | 5 | Supreme Commander |

### Mer (cartes avec eau)

| Unité | Rôle | Palier | Inspiration |
| --- | --- | --- | --- |
| Frégate | Navire léger polyvalent | 3 | Supreme Commander |
| Sous-marin | Attaque les navires sans apparaître au radar | 3 | Supreme Commander |
| Destroyer | Navire de ligne, armes contre surface et sous-marins | 4 | Supreme Commander |
| Croiseur lance-missiles | Missiles à longue portée et défense antiaérienne | 5 | Supreme Commander |
| Croiseur antiaérien | Missiles antiaériens à longue portée, canon de surface | 4 | Supreme Commander (croiseurs) |
| Sous-marin chasseur | Torpilles lourdes ; son sonar porte à 30 cases (18 pour un sous-marin), il repère et coule les sous-marins | 5 | Supreme Commander |

### Expérimentales (palier 6, construites dans l'usine géante)

| Unité | Rôle | Inspiration |
| --- | --- | --- |
| Araignée de siège | Marcheur à six pattes hautes, rayon laser prolongé (3 s) tiré par le long canon de sa tourelle dorsale | Supreme Commander (araignée expérimentale) |
| Colosse | Chevalier mécanique géant, voûté sous une carapace en dôme, écrase les unités ; laser prolongé tiré par la lance du bras gauche, sulfateuse à barillet au bras droit, lente au départ et dévastatrice une fois lancée (voir « Arme à lancée ») | Supreme Commander (colosse expérimental) |
| Forteresse marchante | Marcheur géant qui produit des unités terrestres en avançant, protégé par un bouclier ; double canon en tourelle principale et deux tourelles secondaires | Supreme Commander (usine mobile), Star Wars (marcheurs géants) |
| Mastodonte | Char géant porté par quatre jambes articulées (hanche, genou, cheville à semelle qui reste à plat) ; obusiers jumelés en tourelle contre le sol et la mer, mitrailleuses de flanc aussi antiaériennes | Création originale (marcheurs quadrupèdes lourds de la science-fiction) |
| Porte-faix | Marcheur de transport d'assaut sur quatre jambes lourdes à cheville : coque ventrue à passerelle vitrée au nez, soute arrière à rampe (12 unités terrestres : il s'agenouille, ventre au sol, et abaisse sa rampe pour les embarquer comme pour les débarquer, ou au bouton « Déployer » de sa fiche : voir [logistique.md](logistique.md)), mitrailleuses en tourelle et nacelles de roquettes ; sans antiaérien | Création originale |
| Vaisseau-mère | Vaisseau volant géant qui lâche des escadrilles de planeurs d'attaque et bombarde le sol | Stargate (vaisseaux-mères), Supreme Commander (soucoupe expérimentale) |
| Croiseur hyperespace | Vaisseau de ligne volant qui saute vers une balise du joueur après un temps de charge | Star Wars (sauts en hyperespace) |
| Char Blatte | Char géant en forme de blatte, sur chenilles avec six pattes articulées ; canons-mandibules à balles et mitrailleuses antiaériennes | Création originale |
| Gros Chinois | Dragon robot volant au corps qui ondule ; souffle de feu prolongé qui brûle une zone, perle d'énergie contre le sol et les avions | Dragons chinois |
| Cuirassé stellaire | Vaisseau géant volant à coque en triangle, le plus long du jeu (17,5 cases, 11,7 avant le 1er janvier 2027), huit batteries laser (traits d'énergie) et huit tourelles antiaériennes de défense rapprochée | Star Wars (vaisseaux de ligne en triangle) |

Toutes ont des composants qui se visent et se détruisent un à un : voir « Composants des grandes unités ».

Les armes se rangent en trois familles, qui se distinguent à l'écran :

- **Cinétiques** (balles, obus) : projectiles métalliques avec un traceur discret (commandant, chars, défense antiaérienne, navires, tourelles légères, trains blindés, Char Blatte).
- **Énergie** : traits lumineux (plasma, ions, traits rouges des unités inspirées de Star Wars, batteries du cuirassé stellaire).
- **Rayons prolongés** : un rayon qui dure plusieurs secondes, suit sa cible et la touche à chaque tick (laser de l'araignée et du colosse, double laser de la tourelle laser, souffle de feu du Gros Chinois). Il s'éteint si la source est détruite ou paralysée, ou si la cible meurt ou sort de portée.

Genres de projectiles ajoutés le 12 décembre 2026 (`data::Proj`), à l'image des jeux de stratégie à grande échelle. Ils ne changent que l'affichage et le son : la simulation les traite comme le genre dont ils dérivent, et les armes qui les portent gardent leurs chiffres et leurs indices (seul le champ `proj` de leur entrée a changé). Les empreintes de `npm run test:determinism` ne bougent pas.

| Genre | Armes (indice dans `WEAPONS`) | Unités et bâtiments | Simulation |
| --- | --- | --- | --- |
| Roquettes (`Proj::Rocket` = 15) : petites roquettes non guidées, tirées en salve dispersée | 46 roquettes à saturation ; 87 roquettes de l'Arche ; 100 nacelles du pisteur ; 135 nacelles du Bouvier ; 140 roquettes d'épaule du Gardian | lance-roquettes à saturation (Industriels) ; Arche, pisteur, Bouvier, Gardian (Transhumants, par leurs améliorations) | comme `Missile` : famille explosifs, en cloche, par-dessus les murs, zone morte, plaque réactive de l'Arche et garde contre le souffle des robots des Transhumants. Pas guidée au départ (salve dispersée : chaque roquette vise son point) ; en vol, elle se recale sur l'unité ou le bâtiment visé comme un missile (comportement d'avant, gardé pour l'équilibre). Jamais un missile tactique : la défense antimissile tactique ne l'abat pas (`tactical_missile` ne connaît que les armes 9, 25 et 158) |
| Double laser continu (`Proj::TwinLaser` = 16) : deux rayons parallèles tenus sur la cible (`sustain`) | 28 ancien double laser du colosse (2,5 s ; plus porté depuis le 16 décembre 2026) ; 148 tourelle laser (2 s) | tourelle laser (Industriels) | comme `Laser` : famille énergie, rayon prolongé (les murs ne l'arrêtent pas, il touche à chaque tick) |
| Plasma en goutte (`Proj::Plasma` = 6, déjà là) | 1, 8, 13, 16, 29, 35, 42, 48, 49, 179 | canon renforcé du commandant, char glisseur, robot de choc, planeur d'attaque, forteresse, tourelle lourde, perle du dragon, charge du commando, tourelle mobile déployée, Cité des Légataires | inchangée ; seul le dessin change (goutte orientée, halo, courte traînée) |

Chiffres inchangés (avant et après) : roquettes à saturation 45 dégâts × 16 toutes les 12 s, portée 6 à 34 ; colosse 45 par tick pendant 2,5 s toutes les 3,3 s, portée 28 ; tourelle laser 40 par tick pendant 2 s toutes les 4 s, portée 36. Le missile guidé (`Proj::Missile`) reste aux lance-missiles, croiseurs, essaims de drones, missiles antiaériens et au lanceur de missiles tactiques ; le laser simple (`Proj::Laser`) à l'araignée, au tripode, au croiseur hyperespace et, depuis le 16 décembre 2026, au colosse. Affichage : voir [rendu.md](rendu.md), « Projectiles ».

Familles d'armes et catégories de cible (5 décembre 2026, `sim/src/familles.rs`) : chaque arme a une famille, chaque cible une catégorie, et la matrice multiplie les dégâts (après le blindage et le bouclier du commandant, avant la règle des réplicateurs et la résistance acquise de la Souche). Rien n'est sauvegardé : tout se déduit des tables.

- Familles, d'après le projectile : **balles** (tir à balles de moins de 45 dégâts : mitrailleuses, tourelles légères, pisteur, herse, antiaérien léger), **canons perforants** (tir à balles de 45 dégâts ou plus : chars, cavaliers, bastion, Arche, navires ; canons de rail ; éperons du bélier, `W_RAM_HORN`, `W_RAM_SAWS`), **explosifs** (obus, bombes, missiles), **énergie** (traits, plasma, lasers, rayons), **ions**, **feu**, **acide** (crachats ; dards de la Souche, `Proj::Dart`), **morsure** (morsures, griffes, mâchoires), **torpilles**.
- Catégories : **organique** (`UnitDef::bio`, toute la Souche y compris ses volants, et les mordeurs de la faune), **mécanisé léger** (machine de moins de 500 PV de base, `ARMORED_HP`), **blindé** (machine de 500 PV ou plus : chars, marcheurs, chenillards et cavaliers, navires, commandants, géants), **aérien** (machine volante), **bâtiment** (tous, y compris ceux de la Souche), **réplicateur** (réplicateurs et ruche : leur propre règle, colonne neutre).
- Matrice (% des dégâts) :

| Arme \ cible | Organique | Méca. léger | Blindé | Aérien | Bâtiment | Réplicateur |
| --- | --- | --- | --- | --- | --- | --- |
| Balles | 125 | 125 | 75 | 100 | 75 | 100 |
| Canons perforants | 75 | 100 | 125 | 100 | 100 | 100 |
| Explosifs | 100 | 125 | 90 | 100 | 125 | 100 |
| Énergie | 110 | 100 | 100 | 100 | 90 | 100 |
| Ions | 50 | 125 | 150 | 125 | 75 | 100 |
| Feu | 150 | 110 | 50 | 100 | 50 | 100 |
| Acide | 75 | 100 | 125 | 100 | 125 | 100 |
| Morsure | 125 | 125 | 75 | 100 | 75 | 100 |
| Torpilles | 100 | 100 | 100 | 100 | 100 | 100 |

- Exceptions : la mitrailleuse rotative (arme antipersonnel) fait 50 % au lieu de 75 % contre un blindé et un bâtiment ; le disrupteur garde sa propre règle (un vingtième aux troupes, un cinquième aux bâtiments) sans la matrice ; l'étranglement des racines de la Souche (part des PV du bâtiment) n'est d'aucune famille. Un coup qui portait garde au moins 1 point.
- Données : `data_json` exporte `families` (noms, matrice, arme antipersonnel), la famille de chaque arme (`fam`) et la catégorie de chaque unité (`cat`) ; `packages/shared/src/familles.ts` refait le calcul pour la fiche et les bots.
- Tests : `sim/src/familles_tests.rs`, `packages/shared/test/familles.test.ts`.

Règles de protection :

- **Boucliers** : une bulle absorbe les tirs ennemis qui retombent dedans quand ils viennent de l'extérieur ou du ciel (avions qui la survolent, bombes). Les tirs qui visent des avions passent. Un bouclier coupé ne consomme rien.
- **Murs** : un mur ennemi arrête les tirs directs (balles, plasma, ions, traits, rails, rayons instantanés) qui le traversent et prend le coup. Obus, missiles, bombes, torpilles, rayons prolongés et tirs vers ou depuis le ciel passent par-dessus.
- **Paralysie** (canon à ions, impulsion électromagnétique ; mine IEM des Transhumants, qui ne paralyse que les machines, voir [races.md](races.md)) : seulement les unités des couches que l'arme vise (sol et mer), et les bâtiments ; les avions ne sont pas touchés.

### Unités à plusieurs armes

Règle du 15 décembre 2026 (`combat::unit_weapons`, tests `sim/src/canons_tests.rs`). Une unité porte un canon par entrée de `UnitDef::weapons` (32 au plus, `MAX_GUNS`) : une arme répétée compte pour autant de canons, et les canons d'une même arme se suivent dans la liste (les huit batteries laser du cuirassé stellaire sont huit fois l'arme 43). Les armes différentes d'une unité sont ses sortes d'armes (quatre au plus, `MAX_WEAPON_KINDS`). Avant le 31 décembre 2026 : 16 canons et deux sortes ; le vaisseau amiral des Anciens a 31 canons de quatre sortes.

- Recharge : chaque canon a la sienne (`UnitCold::cooldown` pour les deux premiers, `reload` pour les suivants) et tire dès qu'elle est finie et que sa sorte d'arme a une cible. Les canons d'une même arme tirent en cascade : un canon ne part pas moins de `cooldown / n` ticks après un autre des `n` canons de son arme. La cadence de chaque canon est celle de son arme ; seuls les départs sont étalés (les huit batteries tirent l'une après l'autre, une toutes les 0,3 s, au lieu de partir toutes ensemble toutes les 2,4 s).
- Ciblage : chaque sorte d'arme choisit sa cible d'elle-même, à sa portée et parmi ce qu'elle peut toucher (`combat::kind_target`, une cible par sorte : `wtarget` pour les deux premières, `aims` pour les suivantes) ; tous les canons d'une sorte visent cette cible. L'antiaérien vise un avion pendant que les canons visent un char, et une arme sans cible à sa portée n'empêche pas les autres de tirer. Une recherche de cible par sorte d'arme et non par canon : huit canons ne coûtent pas huit recherches.
- Canons détruits (1er janvier 2027 ; voir « Composants des grandes unités ») : un canon détruit ne tire plus et les autres gardent leur cadence ; une sorte dont tous les canons sont détruits ne cherche plus de cible ; l'approche et l'entraide ne comptent que les armes qui restent (`ameliorations::live_weapons`).
- Orientation : aucune arme n'oblige l'unité à se tourner vers sa cible ; toutes visent sur 360°. L'angle de tourelle (affichage) suit la cible de la première arme qui en a une.
- Postures (voir « Postures de combat ») : elles s'appliquent arme par arme, chacune à sa portée (`postures::auto_target` reçoit l'arme). En Tenir la position, une unité ne quitte jamais sa place : ses armes courtes ne tirent que sur ce qui entre à leur portée. En attaque-déplacement, elle s'arrête dès qu'une de ses armes a une cible (`units::has_target_in_range`).
- Approche d'une cible désignée (`ameliorations::attack_range`, toutes les races ; ordre d'attaque, tir au sol, entraide) : l'unité s'arrête entre 80 et 90 % de la portée de la plus longue de ses armes qui peuvent toucher la cible, selon que celle-ci vole, est à terre, sur l'eau ou sous l'eau. Un croiseur lance-missiles s'arrête à portée de ses missiles (90 cases) devant un navire, à portée de son antiaérien (34) devant un volant ; un croiseur antiaérien va jusqu'à la portée de son canon (26) devant un navire, un Béhémoth jusqu'à celle de ses griffes (5) devant un char. Si aucune arme ne peut toucher la cible, la plus longue de toutes compte (`units::max_range`).
  - Une arme en cloche dont la cible occupe la zone morte passe après les autres : une Chimère à poche d'acide va mordre un char à moins de 6 cases, et crache de loin sur les autres.
  - Exceptions : le bélier, le Mâtin, le Bouvier, le Gardian et le Berger sans mortier se battent à la portée de leur première arme (`troupeau::closes_in`) ; le cracheur, à celle de son niveau de vétérance (`spitter_weapon`).
  - Correctif (31 décembre 2026) : avant, seuls les Transhumants comptaient ainsi ; les autres races prenaient la plus longue de toutes leurs armes. Une unité qui avait l'ordre d'attaquer un volant s'arrêtait donc à portée d'un canon qui ne tire pas en l'air et restait muette : 240 croiseurs lance-missiles n'ont pas tiré une fois en 8 minutes sur un vaisseau amiral des Anciens. Touchés : frégate, croiseur lance-missiles, araignée de siège, croiseur hyperespace, cuirassé stellaire, cuirassé à canons de rail, Mastodonte, Chasseur léger des Anciens ; dans l'autre sens, croiseur antiaérien et Béhémoth contre une cible en surface, destroyer contre un sous-marin. Tests : `sim/src/approche_tests.rs`.
- Puissance de feu : répartir une arme sur plusieurs canons ne change pas les dégâts par seconde de l'unité (dégâts d'un tir inchangés, cadence de chaque canon divisée d'autant, ou salve partagée). Avant et après, en dégâts par seconde : cuirassé stellaire, batteries 467 (une arme, salve de 4 toutes les 1,2 s ; puis 8 canons, un tir toutes les 2,4 s chacun) et antiaérien 267 (salve de 2 toutes les 0,3 s ; puis 8 canons, un tir toutes les 1,2 s) ; croiseur hyperespace, lasers 373 (salve de 2 ; puis 2 tourelles) et antiaérien 100 (puis 2 tourelles) ; araignée de siège, antiaérien 70 (puis 2 affûts jumelés) ; Char Blatte, canons-mandibules 347 (salve de 2 ; puis 2 canons) ; Mastodonte, obusiers 250 (salve de 2 ; puis 2 obusiers) et mitrailleuses 130 (puis 2 rotules) ; Porte-faix, roquettes 50 (salve de 8 toutes les 8 s ; puis 2 nacelles de 4) ; Forteresse marchante 360 (double canon toutes les 2 s ; puis double canon toutes les 3 s, 240, et 2 tourelles secondaires à double canon de 60 dégâts toutes les 2 s, arme 164, 120 en tout, portée 26 au lieu de 30) ; destroyer 128 (puis 2 tourelles doubles) ; cuirassé à canons de rail 117 (puis 2 tourelles). Les bots évaluaient déjà la force d'une unité en additionnant les dégâts de chaque entrée de `weapons` : chaque canon y compte.
- Affichage : le tir part de l'affût du canon qui tire (voir [rendu.md](rendu.md), « Bouches des armes ») ; la fiche et le wiki donnent une ligne par arme, avec le nombre de canons (× 8), la cadence d'un canon et les dégâts par seconde de tous.
- Sauvegarde : version 33 (`UnitCold::reload`, à la fin ; `Projectile::gun`, `face`, rendu seulement) ; une sauvegarde plus ancienne se relit avec ces canons prêts à tirer. Version 67 : `UnitCold::aims`.

### Composants des grandes unités

Règle du 1er janvier 2027. D'abord pour le vaisseau amiral des Anciens, demandé par l'utilisateur : « Fais en sorte que les composants du vaisseau mère soient listés dans l'interface et qu'ils puissent être détruits / prendre des dégâts localisés » ; puis pour toutes les grandes unités : « le croiseur interstellaire doit grossir de 50% et incorporer le même système de composant. réfléchis et ajoute le système de composant pour les autres unités de grande taille » (le « croiseur interstellaire » est le cuirassé stellaire, confirmé par l'utilisateur). Simulation : `sim/src/composants.rs` (règles), `sim/src/composants/plans.rs` (une table par unité). Tests : `composants_tests.rs`, `legataires_composants_tests.rs` (vaisseau amiral), `legataires_visee_tests.rs` (Cité).

- **Unités concernées** : toutes celles qui font 4,4 cases ou plus à l'écran, et la Cité des Anciens. Le vaisseau amiral et la Cité ont en plus leurs règles propres, dans [races.md](races.md) (« Composants du vaisseau amiral », « Composants de la Cité »). Pas de composants pour la faune (ver des dunes), les chrysalides et cocons, l'Arche des Transhumants et les trains blindés (déjà faits de pièces qui se détruisent une à une), ni pour ce qui est plus petit (Léviathan, Sylve errante, Chimère, croiseur lance-missiles, destroyer, Croiseur des Anciens, Gardian…).

  | Unité | Taille (cases) | PV de la coque | Composants, et PV de chacun |
  | --- | --- | --- | --- |
  | Cuirassé stellaire | 17,5 | 120 000 | 8 batteries laser (7 500), 8 tourelles antiaériennes (3 750), 3 propulseurs (6 000), tour de commandement (12 000) |
  | Vaisseau-mère | 9,0 | 67 500 | soute à bombes (8 250), 8 baies à planeurs (1 500), 6 réacteurs (2 250) |
  | Forteresse marchante | 8,1 | 90 000 | tourelle principale (10 500), 2 tourelles secondaires (5 250), 4 pattes (3 750), générateur de bulle (6 000), soute à robots (3 000) |
  | Gros Chinois | 7,4 | 63 000 | gueule (7 500), perle d'énergie (6 750), 5 anneaux du corps (3 450) |
  | Croiseur hyperespace | 7,2 | 52 500 | 2 tourelles laser (6 375), 2 tourelles antiaériennes (2 250), moteur hyperespace (3 750), 2 propulseurs (1 875), passerelle (1 500) |
  | Mastodonte | 6,8 | 69 000 | 2 obusiers (6 750), 2 mitrailleuses (3 750), 4 jambes (3 375) |
  | Char Blatte | 6,5 | 82 500 | 2 canons-mandibules (6 375), canon antiaérien (6 000), 6 pattes (3 750) |
  | Araignée de siège | 6,3 | 60 000 | laser de siège (6 750), 2 affûts antiaériens (3 750), 6 pattes (2 625) |
  | Porte-faix | 6,3 | 45 000 | tourelle de mitrailleuses (4 500), 2 nacelles à roquettes (3 000), 4 jambes (2 250), rampe (3 000) |
  | Colosse | 5,4 | 75 000 | lance laser (8 250), sulfateuse (8 250), 2 jambes (7 500), tête (6 000) |
  | Porte-avions | 4,7 | 12 600 | tourelle antiaérienne (1 400), 2 ascenseurs (1 050), radar (840), 2 hélices (980) |
  | Cuirassé à canons de rail | 4,5 | 13 300 | 2 tourelles à canons de rail (1 610), lance-missiles antiaérien (1 050), radar (700), 2 hélices (840) |
  | Ver-gouffre | 11,1 | 22 000 | gueule (4 600), 4 anneaux du corps (1 600) |
  | Béhémoth | 6,5 | 36 400 | faux (4 000), dards antiaériens (3 000), 4 pattes (2 800) |
  | Ruche errante | 5,4 | 16 000 | glande à acide (1 800), couveuse (1 400), 6 pattes (800) |
  | Méduse céleste | 5,4 | 18 000 | filaments (3 000), poches à acide (2 500), ombrelle (3 500) |
  | Berger | 5,4 | 92 000 | bras émetteur (10 000), arme d'épaule (8 000), 2 jambes (10 000), émetteur de commandement (6 000), baie d'assemblage (6 000) |

  Valeurs du jeu, puissance du palier comprise. L'arme d'épaule et la baie d'assemblage du Berger n'existent qu'une fois montées (`PartKind::needs`). Tests : `every_table_fits_its_unit`, `an_optional_part_exists_once_fitted`.
- **Points de vie** : la coque garde les siens, et les composants en ont d'autres, en plus : la moitié de ceux de la coque en tout, autant qu'elle pour le cuirassé stellaire et le vaisseau amiral, le tiers pour le cœur de la Cité. Ils montent avec ceux de la coque (palier, vétérance, évolutions ; `max`). L'unité est détruite quand sa coque est à zéro, quel que soit l'état de ses composants. Test : `the_parts_weigh_what_the_rules_say`.
- **Ce qu'on perd** avec un composant détruit, selon son rôle (`Role`) :

  | Composant | Effet |
  | --- | --- |
  | Arme : un composant par canon, dans l'ordre de `UnitDef::weapons` | il ne tire plus. Une sorte d'arme dont tous les canons sont détruits ne cherche plus de cible, et l'approche comme l'entraide ne comptent que les armes qui restent (`ameliorations::live_weapons`) |
  | Propulseurs, réacteurs, hélices, pattes, jambes, anneaux du corps, ombrelle | la vitesse baisse à proportion, par pas de 5 %, jusqu'à 25 % sans aucun (`speed_pct`) ; 50 % pour le ver-gouffre et la Cité en vol |
  | Radar, passerelle, tour de commandement | plus de radar ; la vision reste. Berger : il n'accélère plus les unités autour de lui |
  | Tête du Colosse | il voit deux fois moins loin |
  | Générateur de bulle ou de bouclier | plus de bulle, plus de bouclier |
  | Soute, baies, ascenseurs, couveuse, baie d'assemblage | la fabrication à bord va à la mesure de ceux qui restent, et s'arrête sans aucun (`bays_run`) |
  | Moteur hyperespace | plus de saut vers une balise ; une charge en cours s'arrête, et le joueur est prévenu (`R_BROKEN` = 13) |
  | Rampe du Porte-faix | ses passagers descendent, plus personne ne monte à bord |
  | Poches à acide de la Méduse | plus de traînée |

  Tests : `a_giant_loses_its_guns_and_its_legs_one_by_one`, `the_star_cruiser_fires_with_the_guns_it_has_left`, `radar_and_sight_go_with_their_parts`, `a_shepherd_without_its_emitter_leads_nobody`, `the_fortress_bubble_falls_with_its_generator`, `what_is_built_aboard_needs_a_bay`, `a_hyper_cruiser_needs_its_drive_to_jump`, `a_hauler_without_its_ramp_carries_nobody`, `a_hive_stops_laying_and_a_medusa_stops_dripping`, `a_shepherd_needs_its_bay_to_build_mastiffs`.
- **Partage d'un coup** (`absorb`, appelé par `combat::damage_unit`) : le bouclier encaisse d'abord. Ce qui passe se partage : la moitié pour le composant touché, l'autre pour la coque. La coque prend aussi ce que le composant ne peut plus encaisser, et tout ce qui tombe à la place d'un composant déjà détruit : aucun dégât ne se perd. Test : `a_hit_is_shared_between_the_part_and_the_hull`.
  - Une explosion partage sa moitié entre les composants en service qu'elle couvre. Elle touche l'unité dès qu'elle atteint sa coque vue du dessus (`Hull`, `gap2` : un disque de son rayon, ou un trapèze pour une unité longue), et non plus son centre. Test : `a_blast_wounds_the_parts_it_covers`. Une base posée sur son emprise au sol (Cité des Anciens, Arche déployée) n'est blessée qu'une fois par une même explosion : voir [races.md](races.md), « Composants de la Cité », « Explosions ».
- **Où va un tir** (`aim`) : à la place d'un composant, et non plus au centre de l'unité. Sans consigne, c'est un composant du côté du tireur, en service ou non, tiré au sort et gardé 2 s par ce tireur pour cette arme (`spot` ; tirage par `hash3`, hors du générateur de la partie). Un missile et un rayon continu suivent leur composant quand l'unité bouge. Ni les portées ni le choix des cibles ne changent. Tests : `a_shot_lands_on_the_side_it_comes_from`, `a_missile_follows_the_part_it_aims_at`, `a_steady_beam_holds_on_the_part_it_aims_at`.
- **Désignation** (ordre `O_PART` = 108 : [unité, code] ; `designate`, `UnitCold::marks`, une par joueur) : tous les tirs du joueur sur cette unité vont à ce qu'il a désigné, au composant le plus proche du tireur s'il y en a plusieurs. Code : 0 à 37, un composant ; 64 + sa sorte, tous ceux d'une sorte ; 100, toutes les armes ; 101, la coque seule, et les composants ne prennent rien ; -1, plus rien en particulier ; sur une Cité, aussi les bâtiments des dalles. L'ordre vaut pour une unité ennemie que son équipe voit. Il ne donne pas l'ordre d'attaquer : ses unités et ses défenses tirent sur elle comme avant, mais au bon endroit. La désignation s'efface quand tout ce qu'elle couvre est détruit. Tests : `shots_go_where_the_player_sends_them`, `only_a_visible_enemy_ship_can_be_targeted_by_part`.
- **Réparation** (`heal`) : tout ce qui rend des points de vie à l'unité (atelier, ingénieur, mécano, soins de la Souche, lien des Anciens, niveau gagné…) en rend autant, en proportion, à chaque composant. Une unité dont seuls des composants sont abîmés se répare aussi. Détruit, un composant reprend du service à la moitié de ses PV (`BACK_PM`). Test : `whatever_repairs_a_giant_repairs_its_parts`.
- **Événement** `EV_PART` = 138 : unité, composant | joueur << 8 | 1 << 16 s'il reprend du service | type d'unité << 17, x, y. Une destruction fait aussi une explosion, à sa place et à sa hauteur (`a_wrecked_part_is_announced`).
- **Données du client** : table `unitParts` de `data_json` (`GameData.unitParts` : sortes, places, codes des désignations) ; champ `parts` de la requête `unit` (PV de chaque composant et maximum, 0 pour un équipement que l'unité ne porte pas ; rangs des détruits ; désignations) ; dans l'image, une entrée par grande unité qui a des composants détruits ou que le joueur vise (`composants::view_words`, `VIEW_PARTS` ; `ModView.down`, `aim`). Test : `the_view_tells_what_is_wrecked_and_what_the_viewer_aims_at`. Les composants sont sauvegardés depuis le format 70.
- **Interface** (`ui/UnitParts.svelte`, liste dans `ui/PartsList.svelte`, calculs dans `game/composants.ts`, test `composants.test.ts`) :
  - Une grande unité sélectionnée seule, la sienne ou celle d'un autre, ouvre le cadre « Composants » à droite de sa fiche : la vie de la coque, celle des composants, puis les armes et les systèmes, une ligne par sorte et une case par composant, côté par côté, de l'avant à l'arrière. La case se vide avec les PV du composant ; détruit, elle est barrée et un trait vert montre sa réparation. L'infobulle donne ses PV et ce qu'on perd avec lui. Le cadre se replie d'un clic sur son titre, et le reste d'une sélection à l'autre.
  - Unité ennemie : un clic sur une case, sur le nom d'une sorte, sur « Armes » ou sur « Coque seule » (« Corps seul » pour un organisme) y envoie tous les tirs du joueur. Ce qui est visé est doré. Le même clic une deuxième fois, ou « Répartir », efface la désignation.
  - Dans la vue (`game/clientComposants.ts`, places dans `game/composantsPlace.ts`, test `composantsPlace.test.ts`), un clic droit sur un composant d'une unité ennemie donne l'ordre d'attaquer et désigne ce composant ; une bulle le nomme sous le curseur. Là où la coque est nue, ou vue de trop loin pour distinguer le composant (7 pixels de rayon), la désignation en place ne change pas.
  - Annonces, cliquables pour aller à l'unité (`partNews`) : un système perdu, toutes les pièces d'une sorte, toutes les armes, ou le canon que le joueur visait ; pour sa propre unité, aussi un système de nouveau en service.
- **Rendu** : voir « Composants des grandes unités » dans [rendu.md](rendu.md). Le visualiseur en ligne montre les mêmes composants, qu'on y détruit et répare (même fichier, « Visualiseur en ligne »).
- **Bots** : ils ne désignent rien, leurs tirs se répartissent.
- **Équilibrage** (mesuré le 2 janvier 2027) : nombre d'unités ordinaires d'une même sorte qu'il faut pour détruire la grande unité, seule contre toutes et sans consigne de visée, avant → après (un seul nombre : inchangé). Vaisseau amiral et Cité : voir [races.md](races.md).

  | Grande unité | Il faut |
  | --- | --- |
  | Forteresse marchante | chars lourds 13, marcheurs de siège 14, canonnières 8 |
  | Mastodonte | chars lourds 8, marcheurs de siège 10, canonnières 11 → 10 |
  | Char Blatte | chars lourds 13 → 14, marcheurs de siège 12, canonnières 9 → 10 |
  | Araignée de siège | chars lourds 11 → 12, marcheurs de siège 12 → 11, canonnières 8 |
  | Porte-faix | chars lourds 1, marcheurs de siège 3 → 4, canonnières 2 |
  | Colosse | chars lourds 14, marcheurs de siège 16, canonnières 3 → 4 |
  | Berger | chars lourds 21 → 29, marcheurs de siège 28, canonnières 3 → 4 |
  | Ruche errante | chars lourds 2, marcheurs de siège 2, canonnières 4 |
  | Ver-gouffre | chars lourds 7, marcheurs de siège 5, canonnières 1 |
  | Béhémoth | chars lourds 14, marcheurs de siège 10 → 9, canonnières 9 → 8 |
  | Vaisseau-mère | flaks mobiles 19 → 22, chasseurs de supériorité 2 → 3 |
  | Gros Chinois | flaks mobiles 15 → 16, chasseurs de supériorité 11 → 12 |
  | Croiseur hyperespace | flaks mobiles 52 → 46, chasseurs de supériorité 6 |
  | Cuirassé stellaire | flaks mobiles 54 → 58, chasseurs de supériorité 18 → 20 |
  | Méduse céleste | flaks mobiles 4 → 3, chasseurs de supériorité 1 |
  | Porte-avions | destroyers 1, frégates 1 → 2 |
  | Cuirassé à canons de rail | destroyers 2, frégates 8 → 7 |

  Sur ces 44 mesures, 23 ne changent pas, 14 montent et 7 baissent, presque toujours d'une seule unité. À nombre égal, la bataille dure environ un tiers de plus : la moitié des dégâts va aux composants, mais l'unité perd ses armes et sa vitesse en route. Les PV et les prix n'ont donc pas changé.

### Arme à lancée

Règle du 16 décembre 2026 (`WeaponDef::spin`, `combat::spin_cooldown`, tests `sim/src/sulfateuse_tests.rs`). Une sulfateuse tire lentement au départ et accélère tant qu'elle tire : sa lancée (`UnitCold::spin`, une seule arme à lancée par unité) gagne un tick par tick où sa sorte d'arme a une cible, jusqu'à `spin` ; elle en perd deux (`SPIN_DECAY`) par tick sans cible, paralysée ou pendant que le rayon d'un constructeur travaille. Sa recharge va en ligne droite de `cooldown` (lancée nulle) à `cooldown / SPIN_FAST` (8 fois plus vite) à pleine lancée : la cadence monte d'abord lentement, puis vite à la fin.

- Colosse (seule arme à lancée) : laser de la lance (arme 171, `W_COLOSSUS_LASER` : rayon prolongé de 2,5 s, 32 dégâts par tick, toutes les 3,3 s, portée 28, zone 0,5 case ; 485 dégâts par seconde) et sulfateuse (arme 172, `W_COLOSSUS_GATLING` : balles de 55 dégâts, une toutes les 0,8 s à l'arrêt, toutes les 0,45 s à mi-lancée, toutes les 0,1 s après 4 s de tir, portée 26 ; 69 dégâts par seconde au départ, 550 lancée). En tout, 554 dégâts par seconde au premier contact et 1 035 lancé, contre 682 pour l'ancien double laser (arme 28 : 45 par tick pendant 2,5 s toutes les 3,3 s, portée 28) : le Colosse entre moins fort, puis écrase ce qui tient. Elle ralentit deux fois plus vite qu'elle n'accélère : 2 s sans cible l'arrêtent.
- La fiche, le wiki et le visualiseur donnent la cadence de départ et la cadence lancée (« 0,8 s → 0,1 s ») et les dégâts par seconde lancée ; les données exportées portent `spin` et la recharge lancée (`fast`). Les bots estiment la puissance d'une unité à la cadence de départ (`intel.ts`, `cooldown`).
- Affichage : le barillet de la sulfateuse tourne d'autant plus vite que l'arme est lancée (voir [rendu.md](rendu.md), « Colosse : laser et sulfateuse »).
- Sauvegarde : version 39 (`UnitCold::spin`, à la fin ; arrêtée dans une sauvegarde plus ancienne).

### Portée minimale

Les armes qui tirent en cloche (obus d'artillerie, mortiers, crachats en cloche, missiles et roquettes) ont une zone morte : une cible au sol ou sur l'eau plus proche que leur portée minimale (`WeaponDef::min_range`, en cases, de centre à centre) n'est pas tirable. Une cible en vol n'en a pas (les drones guidés touchent un avion au-dessus d'eux) ; les armes antiaériennes et les intercepteurs n'en ont aucune. Le tir au sol obéit à la même règle.

- Valeurs : de 25 à 33 % de la portée pour l'artillerie lourde, les mortiers et les lance-missiles ; de 13 à 18 % pour les roquettes légères et les drones guidés ; de 21 à 29 % pour le cracheur, à courte portée (14 à 19 cases selon l'expérience) ; 11 à 12 % pour les deux canons à tir tendu de gros calibre (canons de rail du cuirassé, canon lourd de l'Arche, qui reste son arme principale).

| Arme | Race | Portée | Minimale |
| --- | --- | --- | --- |
| Artillerie mobile | Industriels | 34 | 9 |
| Artillerie lourde mobile | Industriels | 90 | 30 |
| Artillerie fixe | Industriels | 150 | 45 |
| Lance-missiles mobile (missiles tactiques) | Industriels | 60 | 15 |
| Croiseur lance-missiles | Industriels | 90 | 22 |
| Lanceur de missiles tactiques (bâtiment) | Industriels | 100 | 30 |
| Wagon canon (obusier) | Industriels | 42 | 10 |
| Lance-roquettes à saturation | Industriels | 34 | 6 |
| Lanceur de drones guidés (au sol seulement) | Industriels | 30 | 4 |
| Cuirassé à canons de rail | Industriels | 75 | 8 |
| Pilonneur (boulet de fiel) | Souche | 70 | 21 |
| Sporange (défense) | Souche | 75 | 22 |
| Grand cracheur | Souche | 36 | 9 |
| Cracheur | Souche | 14 à 19 | 4 |
| Canon tracté ; à obus à grappe ; à chargeur | Transhumants | 40 | 10 |
| Canon tracté à tube allongé | Transhumants | 54 | 14 |
| Mortier lourd du Berger | Transhumants | 50 | 14 |
| Mortier d'épaule du Gardian | Transhumants | 44 | 12 |
| Tourelle mortier de l'Arche | Transhumants | 32 | 8 |
| Canon lourd de l'Arche | Transhumants | 42 | 5 |
| Roquettes de l'Arche | Transhumants | 36 | 6 |
| Roquettes d'épaule du Gardian | Transhumants | 34 | 5 |
| Nacelles de roquettes du Bouvier | Transhumants | 30 | 4 |
| Nacelles de roquettes du pisteur | Transhumants | 22 | 3 |

- Le missile stratégique n'en a pas : il n'est pas une arme de la table, le silo le lance sur n'importe quel point et il touche aussi les unités de son joueur (décision du joueur).
- Ciblage (`combat::too_close`) : l'unité au repos ou en attaque-déplacement prend la cible tirable la plus proche, hors de sa zone morte, et ne s'arrête pas pour une cible trop proche (elle poursuit son chemin). Une tourelle fixe se tait tant que rien n'est au-delà de sa zone morte.
- Ordre d'attaque (unité ou tir au sol) : la zone morte est la plus petite de celles des armes qui peuvent viser la cible (`ameliorations::attack_min_range` ; 0 si l'une d'elles n'en a pas, contre un avion, ou pour le Bouvier et le Gardian, qui se battent à la portée de leur arme principale ; une morsure ne compte pas pour un tir au sol). À moins d'une case au-delà, l'unité recule en ligne droite à l'opposé de la cible, vers un point à mi-chemin de ses deux portées (deux cases au-delà de la zone morte au moins, `units::back_off`) ; une unité déployée (artillerie lourde, canon tracté) se replie avant, puis se redéploie à l'arrêt. Dos au bord de la carte, ou sans avancer depuis 6 s, elle renonce à l'ordre plutôt que de rester coincée.
- Client : zone morte en rouge dans les cercles de portée de la sélection (dès 2 cases) et en anneau intérieur rouge pendant la pose d'une défense ; la fiche d'une unité donne « 9 à 34 cases ».
- Tests : `sim/src/portee_min_tests.rs`.

### Mise en batterie de l'artillerie

Demande du 24 décembre 2026 : l'artillerie ne tire pas en se déplaçant ; à l'arrêt, elle se met en batterie avant son premier tir (`combat::battery_ticks`, `units::special`).

- Unités concernées : les pièces dont le rôle est de tirer en cloche, de loin (obus, roquettes, crachats d'acide), et que le jeu nomme artillerie.

| Unité | Race | Arme | Mise en batterie |
| --- | --- | --- | --- |
| Artillerie mobile | Industriels | obus, 34 cases | 1,5 s (30 ticks) |
| Lance-roquettes à saturation | Industriels | 16 roquettes, 34 cases | 1,5 s |
| Artillerie lourde mobile | Industriels | obus, 90 cases | 3 s (déjà là) |
| Canon tracté et ses variantes | Transhumants | obus, 40 à 54 cases | 3 s, 1,5 s avec la mise en batterie rapide (déjà là) |
| Grand cracheur | Souche | acide en cloche, 36 cases | 1 s : il se plante sur ses pattes |
| Pilonneur | Souche | boulet de fiel, 70 cases | 2 s : colosse de siège |

- Valeurs : 1,5 s pour l'artillerie légère, moins qu'une recharge (4 s pour l'artillerie mobile, 12 s pour les roquettes) : elle pèse sur l'artillerie qui se déplace sans cesse, pas sur celle qui tient sa place. Plus long pour les pièces lourdes : le pilonneur 2 s, l'artillerie lourde et le canon tracté gardent leurs 3 s. Le grand cracheur, organisme, 1 s.
- Pas concernés : le cracheur (14 à 19 cases, moins qu'une tourelle légère : il se bat dans la mêlée), les lance-missiles (missiles guidés, pas des obus), le wagon canon (le train le mène), la tourelle mortier de l'Arche (elle a déjà son déploiement à son poste), les armes en plus des grandes unités (mortiers du Berger et du Gardian, canon lourd et roquettes de l'Arche, nacelles du Bouvier et du pisteur), les bâtiments (artillerie fixe, sporange, canon à longue portée des Anciens). Les Anciens n'ont pas d'artillerie mobile : le char flottant tire en tir tendu à 24 cases.
- Règle : l'unité ne tire que déployée (`UnitCold::deployed`). À l'arrêt (aucun pas d'ordre ce tick-ci : la poussée des voisins ne compte pas), avec une cible à portée ou un ordre d'attaque, elle compte ses ticks dans `UnitCold::timer` ; à la durée voulue, elle est en batterie. Le moindre pas remet le compte à zéro, et une unité en batterie qui repart se replie (`units::steer_paced`) : la mise en batterie recommence au prochain arrêt.
- Ordre d'attaque sur une cible hors de portée : elle avance, s'arrête à portée, se met en batterie, puis tire. Attaque en mouvement ou patrouille : elle s'arrête dès qu'une cible est à portée, se met en batterie, tire, et reprend sa route, repliée, quand il n'y en a plus. Simple déplacement : elle ne tire pas en route.
- L'artillerie mobile, le lance-roquettes, le grand cracheur et le pilonneur se déploient seuls : ni bouton Déployer, et ils prennent part à l'entraide comme avant (ils s'approchent, s'arrêtent, se mettent en batterie).
- Sauvegarde : rien de nouveau (`deployed` et `timer` existaient déjà).
- Client : la fiche de l'unité seule dit « Ne tire pas en se déplaçant : mise en batterie de 1,5 s à l'arrêt », puis le temps restant avec une barre, puis « En batterie » (`info_unit`, champ `battery` : [ticks faits, ticks voulus]). Pas d'animation de déploiement sur les modèles.
- Tests : `sim/src/batterie_tests.rs`.

### Tourelle mobile déployable des Industriels

Demande du 24 décembre 2026 : « les tourelles déployables des industriels doivent être déployables et doubler en puissance une fois déployées ; le déploiement prend du temps » (`sim/src/tourelle_mobile.rs`).

- Unité concernée : la tourelle mobile déployable (`U_DEPLOY_TURRET`, recherche Défense lourde), seule unité des Industriels qui devient une tourelle. Avant : elle ne tirait que déployée, se déployait seule en 3 s à l'arrêt devant une cible (comme l'artillerie lourde) et n'avait pas de bouton.
- Repliée : elle roule et tire comme une unité ordinaire, à sa puissance de base (arme 49 : 240 dégâts toutes les 2,5 s, soit 96 dégâts/s ; 115 avec le bonus de palier de 120 %). Elle prend part à l'entraide.
- Ordre « Déployer » (`O_DEPLOY`, bouton de la fiche et touche de déploiement) : ses ordres sont effacés, elle se déploie en 4 s (80 ticks, `DEPLOY_TICKS`), immobile et sans tirer. Un ordre de déplacement pendant ce temps annule le déploiement : elle repart aussitôt, repliée.
- Déployée : immobile (ni ordre de marche, ni poussée des voisins, ni entraide), dégâts doublés (`DEPLOYED_DMG_PCT` = 200 %, multiplié avec la vétérance et le bonus de palier : 192 dégâts/s, 230 au palier), et −30 % de dégâts subis (blindage, déjà là). Portée et points de vie inchangés : la portée (40 cases) dépasse déjà celle de l'artillerie mobile, et doubler les dégâts par seconde suffit à doubler sa puissance de feu ; le blindage la rend en plus deux fois plus dure à abattre qu'une unité ordinaire de mêmes points de vie, à 30 % près.
- « Replier » : le même ordre sur une tourelle déployée (le bouton de la fiche dit alors « Replier »). Elle se replie en 2 s (40 ticks, `FOLD_TICKS`), immobile et sans tirer. Un ordre de déplacement (ou d'attaque d'une cible hors de portée) sur une tourelle déployée la replie de même d'abord (`units::steer_paced`), puis elle part ; un ordre d'attaque d'une cible à portée ne la replie pas.
- État : `UnitCold::deployed`, et pendant la transition `pack` (`PACK_DEPLOYING`, `PACK_FOLDING`) et `ready_tick`, comme les chenillards des Transhumants. Sauvegarde : rien de nouveau.
- Client : fiche « Repliée : elle roule et tire… », barre « Déploiement » ou « Repli » avec le temps restant, puis « Déployée : immobile, dégâts doublés… ». Modèle : quatre bras stabilisateurs (pivots « dep|… ») sortent des flancs pendant la première moitié du déploiement, puis leur vérin descend poser un patin au sol.
- Bots (`packages/server/src/bots/tourelles.ts`) : les tourelles qui attendent sans ordre au point de rassemblement du peloton en formation (défense de la base) se déploient ; l'ordre de départ de l'attaque les replie. La vue du bot ne dit pas si une unité est déployée : il retient la place de chaque tourelle qu'il a déployée, et une tourelle qui en a bougé s'est repliée.
- Tests : `sim/src/tourelle_mobile_tests.rs`.

### Déplacements

- Séparation des unités (`update_units` dans `sim/src/units.rs`) : deux unités ne se bloquent jamais, elles se repoussent quand elles sont plus proches que la somme de leurs rayons (sauf une grosse unité à pattes et une petite : voir plus bas). Entre alliés (même équipe), cette distance est tolérée plus courte, pour que les groupes passent mieux les passages étroits, se croisent et traversent des unités garées :
  - tous deux en marche : 75 % (`SEP_MARCH`), et chacun ne corrige que 3/8 du recouvrement (`SEP_MARCH_PUSH`) un tick sur deux. À 6/8, la paire corrigeait 150 % : elle se repoussait trop loin et l'avance s'annulait dans la foule ;
  - au moins un des deux à l'arrêt : 90 % (`SEP_REST`). Pas moins : un groupe garé plus serré prendrait nettement plus de dégâts des tirs de zone, et les modèles (2,3 rayons de long) se recouvriraient en permanence ;
  - entre ennemis, et pour les très grosses unités (rayon de plus de 500) : 100 %.
  - En marche : l'unité suit un déplacement, une patrouille, une attaque, une entrée dans un transporteur, un déploiement ou une navette, et n'est pas arrêtée pour tirer (`marching`). La règle lit l'ordre, jamais le mouvement réel : une unité bousculée à l'arrêt ne passe pas pour une unité en marche, donc un groupe arrivé se redéploie et s'immobilise. Le rayon lui-même (taille des modèles, portée, places des formations) ne change pas.
  - Tests : `sim/src/separation_tests.rs`.
- Anticipation des chenillards et chariots des Transhumants (`units::anticipate`, décembre 2026 ; tests `sim/src/anticipation_tests.rs`) : chacun voit le trajet prévu de ses voisins au sol et en tient compte, au lieu de compter sur la seule séparation (deux chenillards face à face se rentraient dedans jusqu'à 42 % de la somme de leurs rayons, puis se poussaient).
  - Trajet prévu d'un voisin (unité, remorque, alliée ou non) : en marche (`marching`), son dernier pas réel prolongé (`World::moves`, x − px relevé dans `update_units` avant la remise à zéro de px, borné à une demi-case : un saut n'est pas un pas ; px est sauvegardé, le calcul reste déterministe après un chargement) ; sinon, l'arrêt. Le cap seul ne suffisait pas : un chariot qui attend à un module, sa navette en cours, passait pour roulant.
  - Choix : parmi sept caps (tout droit, 20, 40 ou 60 degrés de part et d'autre) à pleine allure ou à moitié, et l'arrêt, celui qui coûte le moins : l'écart au cap voulu (`|écart| / 64`, plus 12 à gauche), le ralentissement (150, l'arrêt 300), plus, pour chaque voisin que ce trajet toucherait dans les 50 ticks (`ANTICIPATE_TICKS` ; distance gardée : la somme des rayons, `ANTICIPATE_GAP`), 12 par tick d'avance sur le choc. Ne comptent pas : un voisin déjà au contact (la séparation s'en charge : s'arrêter devant un voisin immobile ne menait à rien), l'Arche déployée (son bâtiment bloque déjà), ni le voisin auquel l'unité se rend (son but est sous lui : un chariot qui rentre à l'Arche déployée tournait autour d'elle sans l'atteindre). Deux unités face à face s'écartent donc toutes deux sur leur droite ; la plus rapide double la plus lente par le côté.
  - Pas près du but (3 cases), pas attelé, pas coincé depuis 2 s (`stuck` ≥ 40), pas sans se rapprocher du but depuis 3 s (`noprog` ≥ 60) : la séparation reprend la main. Calcul en entiers, voisins par la grille.
- Grosses unités à pattes (`UnitDef::strides`, rendu `strides` au client) : elles enjambent les unités au sol nettement plus petites, alliées ou ennemies (`units::strides_over`). « Nettement plus petite » : un rayon d'au plus la moitié du leur, et qui n'enjambe pas elle-même.
  - Unités : les expérimentales à pattes des Industriels (Araignée de siège, Colosse, Forteresse marchante, Mastodonte, Porte-faix), le Béhémoth, la Ruche errante et la Sylve errante de la Souche, le Berger des Transhumants, le tripode de l'invasion. Pas le Char Blatte (une caisse sur chenilles), ni le pilonneur (six pattes trapues sous un corps massif), ni les bipèdes de taille moyenne (Bouvier, Gardian), ni la Chimère ni le Léviathan.
  - Règle : la paire est ignorée par la séparation, dans les deux sens. La grosse unité passe au-dessus sans pousser ni être ralentie ; une petite unité qui avance vers elle passe aussi entre ses jambes (sans cela, la petite unité poussée hors de son emprise serait bousculée à chaque passage). Entre deux grosses unités à pattes, ou face à une grosse unité sans pattes (Char Blatte), la séparation reste.
  - Arrêt : une grosse unité qui s'arrête au-dessus de petites ne les déplace pas, et elles ne la déplacent pas ; personne ne tremble, chacune repart librement. Les petites unités restent dessous tant qu'on ne les déplace pas.
  - Bâtiments, falaises, eau et lave bloquent toujours (`try_move`, masque de passage de la couche). Les champs de flux ne voient pas les unités : rien n'y change.
  - Écrasement : seul le Colosse écrase ce qu'il a sous lui (`troupeau::stomp`, 150 dégâts par tick aux ennemis au sol de rayon inférieur à 300 dont le centre est sous lui). Avant cette règle, il les repoussait hors de son emprise ; il les enjambe désormais, et ils restent écrasés tant qu'ils sont dessous. Les autres grosses unités à pattes n'écrasent rien.
  - Affichage : rien de particulier ; les jambes sont posées au sol autour des petites unités, et un pied peut traverser une petite unité.
  - Tests : `sim/src/enjambe_tests.rs`.
- Déplacement en formation orientée (clic droit glissé, comme dans Supreme Commander) : le point d'appui est le but, la direction du glisser donne l'angle. Le groupe s'y range en rectangle tourné vers l'angle, chaque unité à sa place selon son rôle.
  - Rectangle : les places sont calculées par la simulation (`plan` et `rectangle` dans `sim/src/formation.rs`), centrées sur le but. Les rangées se remplissent de l'avant vers l'arrière dans l'ordre des rôles. La largeur visée est le double de la profondeur (d'après la place qu'occupent les unités, une demi-case entre voisines), puis la plus petite qui donne le même nombre de rangées : 24 unités de même taille font 4 rangées de 6. Chaque rangée occupe toute la largeur (les écarts s'ouvrent si ses unités sont plus petites) ; la dernière est centrée, aux écarts normaux, si elle remplit moins des deux tiers de la largeur. Entre deux rangées : la somme de leurs plus grands rayons plus une demi-case. Dans une rangée, chacun garde son côté (gauche ou droite) pour ne pas croiser ses voisins ; entre unités du même type, celles qui sont déjà devant y restent. Chaque famille d'unités (terrestres et glisseurs, navales, volantes) forme son propre bloc centré sur le but.
  - Rôles, de l'avant vers l'arrière (`rank`) : corps à corps (portée d'au plus 4 cases) ; ligne de tir direct et sacs à points de vie ; porteurs de bouclier sans arme, dont la bulle couvre les deux côtés ; tireurs (portée d'au moins 28 cases) et unités qui ne tirent que sur l'air ; unités sans arme (constructeurs, chariots, transports, brouilleurs) ; unité de commandement. Un tireur qui a au moins 150 points de vie par case de portée compte comme sac à points de vie (colosse, araignée, destroyer). Dans un rôle, les plus résistants (points de vie et bouclier) sont devant ; parmi les tireurs, les plus longues portées sont derrière. Les valeurs sont celles du type d'unité, sans les améliorations.
  - Ordre : `O_MOVE` avec les drapeaux 4 et 8, suivi de l'angle (16 bits), chaque unité portant le but du groupe ; elle reçoit sa place, puis un `Order::Face` mis en file derrière son déplacement. Le drapeau 4 sans le 8 (places données par l'ordre) reste accepté. Avec Maj, le rectangle part de la fin des files ; s'il prolonge une formation en file, le groupe passe le point précédent sans s'arrêter pour se tourner.
  - Aperçu : une flèche par place et une grande flèche pour l'angle suivent le glisser. Le client demande les places à la simulation du worker (`formation_preview`, requête `formation`, une à la fois) : ce sont celles que l'ordre donnera, aux mouvements près entre l'aperçu et l'application de l'ordre.
  - Allure : chaque unité va au plus à la vitesse de la plus lente du groupe, quelle que soit la distance de sa place (`paces` dans `sim/src/formation.rs`, champ `Order::Move::pace` en seizièmes de sous-unité par tick). Un groupe d'une seule sorte d'unité n'est donc jamais ralenti. Le terreau de la Souche s'applique par-dessus. Chaque famille d'unités (terrestres et glisseurs, navales, volantes : `formation::family`) règle son allure sur sa plus lente ; les avions à voilure fixe et une unité seule de sa famille gardent leur vitesse.
  - Trajet : le champ de flux mène au but du groupe. En formation, une unité le lit à sa position moins son écart dans la formation (là où serait le but du groupe si elle était à sa place) : elle suit un chemin parallèle à celui du centre du groupe, qui garde sa disposition en route au lieu de se resserrer sur le chemin le plus court ; bloquée (plus de 10 ticks sans avancer) ou si cette case est hors du champ, elle lit sa propre case. À moins de 5 cases de sa place, elle y va droit, si la ligne droite est libre (sinon, mur ou portail à prendre : voir « Place derrière un mur » dans [architecture.md](architecture.md)). Hors formation, une unité quitte le champ pour aller droit à sa place dès qu'elle est à moins de 5 cases de celle-ci ou qu'elle est aussi près du but du groupe que sa place (à 5 cases près). Sans cette règle, dans un grand groupe, une unité dont la place est à plus de 5 cases du but tournait autour du but sans l'atteindre et s'arrêtait loin de sa place.
  - Arrivée : en formation, chaque unité va jusqu'à moins d'un quart de case de sa place (au lieu de s'arrêter dès qu'elle la touche), pour que les lignes restent droites (elle attend 5 s sans progrès avant de renoncer, le temps qu'un voisin qui croise son chemin se dégage), puis se tourne exactement vers l'angle. Une unité qui bute sur une voisine la contourne (cap écarté de 60°, d'un côté puis de l'autre). Les premières arrivées attendent les autres à leur place, 15 s au plus, en se tournant déjà vers l'angle ou le point suivant ; poussées par un retardataire qui passe, elles y reviennent (`hold` dans `sim/src/formation.rs`). Tests : `sim/src/formation_tests.rs` (`dragged_formation_*`, `formation_ranks_by_role`, `formation_of_one_kind_is_not_slowed`, `formation_goes_at_the_slowest_speed`, `big_crossing_formation_reaches_every_slot`) et `packages/shared/test/formation.test.ts` ; en jeu : `?demo=formation` (une armée mêlée du joueur 0, ordres appliqués en local) et `tools/e2e-formation.mjs`.

- Déplacement en formation en file (Maj + clic droit sur le terrain, plusieurs unités ; aussi sur la mini-carte) : `O_MOVE` avec les drapeaux 1 et 8, chaque unité portant le but du groupe ; la simulation calcule les places (`sim/src/formation.rs`, `planned_formation` dans `sim/src/orders.rs`). Chaque famille forme son propre bloc centré sur le but.
  - Premier point de la file : le groupe se range dans le même rectangle par rôles que la formation orientée, face à la direction qui va du centre des fins de file des unités (positions actuelles, ou fin de leur dernier déplacement en file) vers le but (si le but est à moins de 2 cases de ce centre : l'orientation de la première unité).
  - Points suivants : si toutes les unités finissent leur file par la même formation (dernier déplacement en formation, même but et même angle, puis l'orientation finale), le groupe garde sa disposition, tournée vers la direction du nouveau segment (du point précédent au nouveau ; tout droit, elle est seulement déplacée). L'orientation finale du point précédent est retirée : seul le dernier point a une orientation finale. Un tournant fait pivoter le bloc progressivement le long du segment : l'extérieur va à la vitesse du plus lent, l'intérieur, qui a moins de chemin, ralentit en proportion.
  - Point intermédiaire : le groupe s'y attend (`hold`) et repart ensemble dès que chacun est à moins d'une demi-case de sa place et tourné vers le point suivant. Un groupe déjà en rangs ne marque qu'un bref arrêt, le temps de pivoter ; une unité en retard (détour, combat) y reprend sa place dans les rangs.
  - Cas limites : une unité ajoutée à la sélection, ou des unités qui ne partagent pas la même formation, font repartir en rangées depuis la fin de leurs files. Une unité tuée en route laisse un trou ; les autres gardent leur place. Une unité qui bute sur un obstacle le contourne par sa propre case du champ de flux ; le groupe l'attend au point suivant. Un ordre sans Maj annule la file et la formation ; le Maj + clic droit suivant range à nouveau le groupe. Une fois le groupe arrivé et tourné (file vide), le Maj + clic droit suivant range à nouveau le groupe (à l'identique s'il n'a pas bougé). Les navires mêlés à des unités terrestres forment leur propre bloc sur le même but, et s'arrêtent au plus près s'il est sur la terre. Une seule unité va droit au but. Un Maj + clic droit glissé range à nouveau le groupe en rectangle, face à l'angle choisi ; le Maj + clic droit suivant garde ce rectangle. Tests : `queued_formation_*` dans `sim/src/formation_tests.rs` ; en jeu : `tools/e2e-formation-file.mjs` (démo `?demo=formation`, deux Maj + clic droit).

### Postures de combat

Idée de Supreme Commander et de StarCraft. Chaque unité a une posture, que le joueur règle sur une sélection (ordre `O_STANCE` = 82 : [posture, n, unités ou bâtiments…] ; `sim/src/postures.rs`). Toutes les races jouables, et les bots, qui n'en changent pas (ils restent en Feu à volonté).

- Comportement de toujours (vérifié dans le code avant de concevoir ; voir Entraide plus bas depuis le 18 décembre 2026) : une unité sans ordre ne quitte jamais sa place pour poursuivre ; elle tire sur ce qui entre à sa portée (`combat::find_target`, la cible tirable la plus proche, unités avant bâtiments). En attaque-déplacement et en patrouille, elle s'arrête tant qu'elle a une cible à portée, puis repart. Seul le Mâtin chasse (`troupeau::chase`) : sans ordre, en marche offensive, en patrouille ou en escorte, il court sus à ce qui approche. Depuis le 9 décembre 2026, les organismes au corps-à-corps de la Souche et les mordeurs apprivoisés chassent de même (`morsure::chase`, voir [races.md](races.md), Souche) : avant, en Feu à volonté, un rongeur ne mordait que ce qui venait le toucher, il paraissait passif.
- Feu à volonté (0, par défaut) : ce comportement. À leur création, une partie où personne ne touchait aux postures se jouait exactement comme avant (la posture ne compte dans l'empreinte que si elle n'est pas Feu à volonté) ; la chasse des organismes au corps-à-corps (9 décembre 2026) a changé ensuite le Feu à volonté de la Souche.
- **Entraide** (Feu à volonté, 18 décembre 2026, remarque « il faut que les unités s'avancent pour combattre si une unité proche alliée se fait attaquer » ; `postures::help`, appelée par `units::idle`) : avant, une unité sans ordre ne regardait qu'à la portée de ses armes, jamais à sa vision ; un robot de ligne (portée 14) restait immobile pendant qu'un char léger (portée 18) détruisait son voisin, ou lui-même.
  - Déclencheur : une unité sans ordre, sans cible à sa portée, voit qu'un allié (unité ou bâtiment de son équipe, elle comprise) à moins de 10 cases d'elle (`RIPOSTE_R`) a été touché depuis moins de 5 s (`RIPOSTE_TICKS`) par un ennemi que son équipe voit et qu'une de ses armes peut viser, à au plus 12 cases au-delà de la portée de cette arme (`HELP_STEP`). C'est la règle de Riposter pour le choix de l'agresseur, avec une portée allongée. Recherche toutes les 0,5 s (`HELP_SCAN`), l'agresseur le plus proche d'abord.
  - Action : elle va vers lui jusqu'à 80 % de sa portée, comme sur un ordre d'attaque, et ses armes le visent dès qu'il est à portée (sinon elles tirent sur ce qui passe à portée). Elle reste une unité sans ordre : ni chemin affiché, ni ordre en file.
  - Laisse : elle lâche sa proie détruite, hors de vue, ou partie à plus de 16 cases au-delà de sa portée depuis la place d'où elle est partie (`HELP_STEP + HELP_SLACK`), puis cherche un autre agresseur ; s'il n'y en a plus, elle revient à sa place (`UnitCold::post`, à un quart de case ; bloquée, elle s'arrête là). Elle ne va donc jamais chercher une artillerie qui la bombarde de loin, ni une unité ennemie qui ne touche personne.
  - Un ordre du joueur (ou d'un bot) annule l'entraide et le retour : déplacement, arrêt, attaque… (`units::clear_orders`, `postures::leave_post`). En Tenir la position, Riposter et Halte au feu, rien ne change : l'entraide est propre au Feu à volonté.
  - Qui : unités mobiles armées des joueurs, au sol, glisseurs, navires et sous-marins. Pas le commandant (robot de commandement, Reine, Arche : leur perte élimine le joueur), ni les constructeurs, les chenillards, les pièces d'Arche, les unités qui ne tirent que déployées (artillerie lourde, tourelle déployable, canon tracté, droïde roulant), ni les avions, ni la faune. Le Mâtin et les organismes au corps-à-corps gardent leur chasse (`troupeau::chase`, `morsure::chase`).
  - Réaction en chaîne voulue : une unité qui soutient et se fait toucher appelle à son tour ses voisines à moins de 10 cases ; chacune reste tenue par sa propre laisse.
  - Supreme Commander (recherche du 18 décembre 2026 dans le code de Forged Alliance Forever) : le rayon de recherche de garde (`AI.GuardScanRadius`, 110 % de la portée de l'arme principale par défaut, 80 % pour l'antiaérien au sol, plafonné de 40 à 160 selon le palier) ne sert qu'à l'attaque-déplacement et à la patrouille ; un correctif du moteur le met à 0 pour une unité sans ordre, qui ne poursuit donc rien. Aucune règle d'entraide pour une unité sans ordre n'y a été trouvée : celle-ci est propre au jeu, plus proche de l'« appel à l'aide » des STR à la Warcraft.
  - Pas de champ nouveau : la proie est dans `UnitCold::work`, la place dans `UnitCold::post` (sauvegardés depuis longtemps). Tests : `idle_units_step_up_when_a_nearby_ally_is_attacked`, `a_helper_closes_in_to_the_weapon_that_can_hit`, `helping_stays_measured`, `an_order_cancels_the_return` (`postures_tests.rs`).
  - Correctif (21 décembre 2026) : la portée visée est la plus longue des armes du moment qui peut toucher l'agresseur (`ameliorations::attack_range`, la même que sur un ordre d'attaque), plus seulement celle de la fiche, et une unité qui a une cible pour l'une de ses deux armes ne cherche rien d'autre. Avant, la Chimère, dont l'acide est un trait acquis, se croyait à portée de morsure et courait au contact des chars qui la visaient (`acid_pouch_spits_in_an_area_and_leaves_a_puddle` échouait sur master).
- Tenir la position (1) : elle tire de même mais ne quitte jamais sa place d'elle-même. Le Mâtin et les organismes au corps-à-corps ne chassent plus. Sa place (`UnitCold::post`) est celle où s'achève son dernier ordre ; poussée à plus d'une case (voisins qui passent, foule, souffle), elle y revient jusqu'à un quart de case ; bloquée (pas de progrès pendant 1 s), elle tient sa place là où elle est. Déplacée de plus de 12 cases autrement (transport, téléportation, porte de transit), sa place devient l'endroit où elle se trouve. Les ordres explicites du joueur restent obéis (déplacement, attaque d'une cible, tir au sol, escorte…) ; à l'arrivée, elle tient sa nouvelle place.
- Riposter (2) : elle ne prend d'elle-même pour cible que ce qui l'a touchée, ou a touché une unité ou un bâtiment de son équipe à moins de 10 cases d'elle (`RIPOSTE_R`), depuis moins de 5 s (`RIPOSTE_TICKS`) ; le plus proche de ces agresseurs qui soit tirable (portée, couche, vue). Elle ne va pas le chercher : un agresseur hors de portée (artillerie) n'a pas de réponse. Chaque unité et chaque bâtiment note son dernier agresseur ennemi et son tick (`hit_by`, `hit_tick`) : l'unité qui a tiré, ou, pour un tir de défense, le bâtiment d'où part le coup (centre du bâtiment). Le Mâtin et les organismes au corps-à-corps ne chassent que ces agresseurs (les organismes : à moins de 6 cases, ou plus loin leur propre agresseur s'il est dans leur vision).
- Halte au feu (3) : elle ne tire jamais d'elle-même, seulement sur un ordre d'attaque (cible désignée, tir au sol). Une unité camouflée (commando) ne se révèle pas ; un fouisseur enterré ne surgit pas ; le Mâtin et les organismes au corps-à-corps ne chassent pas.
- Attaque-déplacement et patrouille : ce sont des ordres du joueur, obéis quelle que soit la posture. L'unité s'arrête tant qu'elle a une cible, et la posture décide de ce qui est une cible : en Halte au feu, elle passe sans s'arrêter ni tirer ; en Riposter, elle ne s'arrête que pour un agresseur ; en Tenir la position, comme en Feu à volonté (elle ne poursuit pas, elle s'arrête pour ce qui est à portée).
- **Ordre d'attaque d'une unité qui tire plus loin qu'elle ne voit** (22 décembre 2026, `units::run_order`, `target_seen`) : une arme ne vise que ce que l'équipe voit. Une unité dont la portée dépasse 80 % de sa vision (char lourd et marcheur de siège : portée 26, vision 20 ; robot de choc, char glisseur, canon à ions, tourelle déployable, gardien, herse…) s'arrêtait à 80 % de sa portée sans voir sa cible et attendait sans tirer : seule, sous le feu d'une tourelle lourde (portée 30), elle mourait sans lui retirer un point de vie. Désormais, tant que l'équipe ne voit pas la cible, elle s'approche jusqu'à 80 % de sa vision ; dès qu'elle la voit (ou qu'un allié, un radar la montre), elle reprend sa portée entière. Pas pour une unité dont la portée minimale atteint sa vue (artillerie lourde : 30 cases au plus près, vision 20) : elle reste où elle est, et il lui faut un éclaireur. Test : `a_long_range_attacker_closes_in_until_it_sees_its_target` (`defenses_tests.rs`).
- Unités qui se déploient (artillerie lourde, tourelle déployable, canon tracté, droïde roulant, Reine) : la posture ne change que le choix de la cible, pas le déploiement. Une unité qui ne se déploie qu'avec une cible ne se déploie donc pas en Halte au feu sans ordre d'attaque ; le droïde roulant se déplie toujours à l'arrêt.
- Constructeurs armés et commandant : la posture règle leurs armes comme pour les autres ; leur rayon (construction, réparation, recyclage, récolte) n'en dépend pas. Un constructeur sans arme accepte la posture (Tenir la position le garde à sa place), mais la fiche ne la propose que pour une sélection armée.
- Tourelles d'Arche : celle de leur Arche. Unités nées d'une unité (robots de la forteresse, planeurs, intercepteurs, rongeurs de la ruche, Mâtins du Berger) : celle de leur parent à la naissance.
- Défenses fixes : Feu à volonté, Riposter ou Halte au feu (embuscade : la défense se tait jusqu'à ce que le joueur la repasse en Feu à volonté) ; Tenir la position ne les concerne pas (refusé). La défense antimissile et les boucliers ne dépendent pas de la posture.
- Usines (toutes les races : usines, couveuses de la Souche, ateliers des Transhumants) : elles prennent les quatre postures, qu'elles donnent à leurs unités neuves, comme le point de ralliement (l'œuf d'une couveuse la garde jusqu'à l'éclosion ; l'atelier la donne aussi à l'unité qu'il répare ; un module replié en chenillard la garde). L'atelier embarqué de l'Arche n'en donne pas (Feu à volonté).
- Sauvegarde : version 29 (`UnitCold::stance`, `post`, `hit_by`, `hit_tick` ; `Building::stance`, `hit_by`, `hit_tick`, à la fin des structures) ; une sauvegarde plus ancienne se relit en Feu à volonté, sans agresseur noté.
- Interface : voir [rendu.md](rendu.md) (boutons de la fiche de sélection, Maj + L, T, R, H). Tests : `sim/src/postures_tests.rs`, `packages/client/test/stances.test.ts`.

## Bâtiments

Les bâtiments de production viennent de Factorio, les bâtiments militaires de Supreme Commander, et les bâtiments spéciaux reprennent des mécaniques de Stargate et de Star Wars. Le palier 0 signifie disponible dès le départ.

- **Solidité des Industriels** (8 décembre 2026) : leur base est fixe, elle doit tenir le temps que les défenses répondent. Points de vie doublés pour la production et l'énergie : extracteur 800 (400 avant), fonderie 800 (350), assembleurs 800, 1 200 et 1 600 (400, 600, 800), raffinerie et usine chimique 1 200 (600), laboratoire 800 (400), dépôt 1 000 (500), générateur 1 000 (500), centrale à hydrocarbure 2 400 (1 200), relais 300 (150), relais logistique 1 200 (600), radar 600 (300) ; tourelle légère 2 200 (1 500), tourelle antiaérienne 2 000 (1 400). Tapis, bras, usines et autres défenses sont inchangés. Mesure (`cracheurs_tests.rs`, scène de huit cracheurs recrues) : un assembleur ou une fonderie tombait en une seule volée (moins d'une seconde après le premier impact) ; il en faut deux, et une tourelle légère à 4 cases a le temps de tirer. Un cracheur touche un bâtiment pour 45 points (36, +25 % de l'acide contre les bâtiments ; 52 avant le 16 décembre, voir « Zone dégressive du cracheur » dans [races.md](races.md)).
- **Tourelles légère et lourde renforcées** (21 décembre 2026, demande : « vraiment trop faibles ») : seules, elles tombaient devant moins de deux fois leur coût. Tourelle légère : 3 500 PV (2 200 avant), 40 dégâts toutes les 0,8 s, soit 50 par seconde (30 toutes les secondes avant) ; reste une arme à balles (moins de 45 dégâts : pas perforante), donc 125 % contre l'infanterie et les mécanisés légers, 75 % contre les blindés. Tourelle lourde : 8 000 PV (5 000), 200 dégâts de plasma toutes les 2 s, soit 100 par seconde (150, 75 avant), zone inchangée. La Cité des Légataires tirait avec l'arme de la tourelle lourde (n° 35) : elle garde l'ancienne, copiée en n° 179 (150 dégâts toutes les 2 s), pour que le renforcement ne touche que les tourelles. Portées (22 et 30), coûts, vision et recherches inchangés : l'artillerie mobile (34) reste la réponse, hors de leur portée. Mesure (`industrial_turrets_hold_against_their_tier`, `defenses_tests.rs`, unités qui chargent une tourelle seule ; coûts en minerai : tourelle légère 25, robot de ligne 6, char léger 18, tourelle lourde 122, marcheur d'assaut 60, char glisseur 76) : la tourelle légère tient contre 12 robots de ligne (elle tombait en en tuant 2) et 3 chars légers (elle tombait en en tuant 1), et tombe devant 4 chars légers après en avoir détruit 2 ; la tourelle lourde tient contre 6 chars légers, 4 marcheurs d'assaut et 3 chars glisseurs (elle tombait devant chacune de ces vagues), et tombe devant 10 chars légers après en avoir détruit 5. Une station de réparation lui rend toujours 1 % de ses PV par seconde, donc 80 PV pour la tourelle lourde. Bots : aucun réglage à valeur fixe ; ils construisent ces tourelles comme avant.

### Production et énergie

| Bâtiment | Rôle | Palier |
| --- | --- | --- |
| Extracteur | Extrait une ressource brute sur un gisement | 0 |
| Tapis roulant | Transporte les objets ; niveaux 2 et 3 deux et trois fois plus rapides, posés par-dessus un tapis pour le remplacer | 0, 3, 5 |
| Bras | Prend et dépose les objets entre tapis et bâtiments | 0 |
| Fonderie | Fond les minerais et le silicium | 0 |
| Assembleur | Fabrique les produits intermédiaires ; niveaux 2 et 3 de plus en plus rapides, construits ou améliorés sur place | 1, 3, 5 |
| Raffinerie | Transforme l'hydrocarbure et le cristal | 2 |
| Usine chimique | Fabrique les composites | 3 |
| Laboratoire | Consomme les lots de recherche | 0 |
| Dépôt | Stocke les objets (600 par objet, 2 000 amélioré) où les drones des constructeurs viennent puiser ; ressort ses objets (filtrés ou non) sur les tapis et les bras | 0 |
| Générateur principal | Générateur de départ : grande zone, brûle de l'hydrocarbure | 0 |
| Générateur | Crée une zone électrique, brûle de l'hydrocarbure ou du carburant | 0 |
| Relais | Étend une zone électrique (petite zone) et relie les zones | 0 |
| Relais logistique | Étend le réseau des dépôts : ses drones portent, depuis les dépôts reliés de relais en relais, ce qui manque aux chantiers et usines de sa zone (voir economie.md) | 1 |
| Centrale d'appoint | Réserve de secours (200 hydrocarbures) : ne produit que ce que les autres sources de sa zone ne couvrent pas (voir energie.md) | 2 |
| Centrale géothermique | Brûle sans combustible le gaz des geysers, qui ondule : celui que lui portent les tuyaux, ou celui du geyser sous elle | 2 |
| Tuyau de gaz | Porte le gaz d'un extracteur posé sur un geyser aux centrales géothermiques (voir energie.md) | 2 |

### Militaire

| Bâtiment | Rôle | Palier |
| --- | --- | --- |
| Usine terrestre | Produit les unités terrestres | 0 |
| Usine aérienne | Produit les appareils | 2 |
| Usine navale | Produit les navires | 3 |
| Usine géante | 9 × 9 cases, à ciel ouvert : construit les unités expérimentales, montées pièce par pièce sur son aire | 6 |
| Radar | Détecte les unités dans un large rayon | 1 |
| Mur | Bloque le passage et les tirs directs | 1 |
| Portail | Pan de mur que franchissent les unités terrestres de son équipe, jamais l'ennemi | 1 |
| Tourelle (`light_turret`) | Défense contre les unités terrestres légères | 1 |
| Tourelle antiaérienne | Défense contre les appareils | 2 |
| Tourelle antiaérienne niveau 2 (`aa_turret2`) | Plus de portée et de dégâts contre les appareils ; construite ou améliorée sur place | 3 |
| Mur niveau 2 (`armored_wall`) | Mur de 5 000 points de vie (le mur en a 1 500) | 3 |
| Mur et portail niveau 3 (`reactive_wall`, `reactive_gate`) | Troisième niveau des murs et des portails : renvoie au tireur un quart des tirs directs reçus | 4 |
| Défense antimissile tactique | Abat en vol les missiles tactiques ennemis | 3 |
| Tourelle lance-flammes | Contre les essaims, de près : jet de flammes en zone, portée 15 | 2 |
| Tourelle niveau 2 (`heavy_turret`) | Défense contre les unités blindées ; construite ou améliorée sur place depuis la tourelle | 3 |
| Station de réparation | Répare les unités et bâtiments proches | 3 |
| Artillerie fixe | Tir à longue portée sur les bases adverses | 4 |
| Lanceur de missiles tactiques | Missiles lents à longue portée, contre les bâtiments ; ils s'abattent en vol | 4 |
| Tourelle à ions | Paralyse les unités et bâtiments d'une zone | 4 |
| Générateur de bouclier fixe | Bouclier qui protège les bâtiments proches | 4 |
| Tourelle laser | Double laser continu contre les unités lourdes | 5 |

#### Murs et portails

Les murs des Industriels ont trois niveaux, les portails les mêmes (décembre 2026). Tests : `sim/src/murs_tests.rs`, `packages/client/test/kindUpgrade.test.ts`.

| Niveau | Mur | Portail | Recherche | Points de vie |
| --- | --- | --- | --- | --- |
| 1 | Mur : 3 plaques de fer, 1 s | Portail : 6 plaques de fer, 2 engrenages, 2 s | Défense légère (1) | 1 500 |
| 2 | Mur niveau 2 : 4 acier, 3 s | Portail niveau 2 : 6 acier, 2 engrenages, 4 s | Défense lourde (3) | 5 000 |
| 3 | Mur niveau 3 : 6 acier, 2 munitions, 5 s | Portail niveau 3 : 8 acier, 2 munitions, 2 engrenages, 6 s | Artillerie fixe (4) | 7 000 |

- **Portail** (`wall_gate`, `armored_gate`, `reactive_gate` ; `data::is_wall_gate`, code dans `sim/src/buildings/murs.rs`) : idée des dépôts qu'on abaisse dans StarCraft. Un segment de mur (classe `Wall` : il arrête les tirs directs ennemis et compte comme un mur pour les pans dessinés entre voisins) que les unités terrestres et les glisseurs de l'équipe de son joueur (alliés compris) franchissent ; un ennemi ne passe jamais, portail ouvert ou fermé. Les navires et les avions ne sont pas concernés. Un chantier de portail bloque comme un mur ; le passage s'ouvre à la fin du chantier.
  - Pose : seul (clic) ou dans une ligne glissée, comme un mur ; posé par le joueur sur un pan de son propre mur des Industriels (pose avec remplacement, comme sur un tapis), il le remplace : le pan est démonté et son coût rendu. Ni un mur ni un autre bâtiment ne remplacent un mur. Le portail posé est du niveau 1, quel que soit le mur remplacé.
  - Ouverture (affichage) : le portail s'ouvre quand une unité terrestre de son équipe est à moins de 3 cases (`GATE_SENSE`), reste ouvert 1 s après son départ (`GATE_HOLD`), et ses battants s'ouvrent ou se ferment en 8 ticks (`GATE_OPEN_TICKS`) ; état gardé dans `Building::timer` et `phase` (champs existants, pas de changement de version), `working` vrai pendant l'ouverture. Image : mot auxiliaire (aux1) = ouverture (0 à 8), drapeau « en marche ». Sans unité de son équipe autour, il ne regarde que tous les 4 ticks. L'ouverture ne change rien au passage : il est réglé par l'équipe seule.
  - Tirs : ouvert ou fermé, le portail arrête les tirs directs ennemis comme un mur (les battants restent dans l'embrasure).
  - Recherche de chemin : voir « Portails » dans [architecture.md](architecture.md).
- **Amélioration sur place** (`KIND_UPGRADES`, `sim/src/data.rs` ; ordre `O_UPGRADE` comme l'assembleur ; règle commune dans [economie.md](economie.md), « Amélioration au modèle suivant ») : mur → niveau 2 → niveau 3, portail de même. La recherche est celle du modèle visé, le coût la différence des prix des deux modèles (le prix entier avant le 24 décembre 2026), payé aussitôt dans les dépôts à portée (paiements immédiats, voir [economie.md](economie.md)) ; le mur reste debout et bloque pendant le chantier, un portail reste franchissable par son équipe et s'ouvre toujours ; les points de vie gardent leur proportion. Le mur niveau 2 se construit aussi directement (menu).
  - Toute une ligne : plusieurs murs ou portails sélectionnés (ou tout bâtiment qui a un modèle suivant, voir economie.md) s'améliorent d'un coup (bouton de la fiche de sélection multiple ; ordre `O_UPGRADE_ALL` = 83 : n, références). Chacun est payé à son tour, dans l'ordre de la sélection, tant que les dépôts à sa portée suffisent ; les autres restent tels quels. Un mur déjà en amélioration est laissé tel quel (l'ordre n'annule jamais, contrairement à `O_UPGRADE`). La fiche donne le coût total, le nombre déjà en amélioration et celui qui attend une recherche.
- **Mur niveau 3** (`reactive_wall`, mur réactif : plaques explosives) : 25 % (`REFLECT_PCT`) des dégâts de chaque tir direct ennemi qu'il reçoit (balles, plasma, ions, traits, rails, rayons instantanés ; ceux qu'il arrête sur la trajectoire comme ceux qui le visent) reviennent à l'unité qui a tiré. Obus, missiles, bombes, rayons prolongés et morsures : rien (l'artillerie reste la réponse aux murs). Choix : la régénération lente demandait un tick par mur endommagé et doublait la station de réparation ; le renvoi ne coûte rien hors des coups reçus et punit les tireurs au contact, qui sont ceux qu'un mur doit arrêter. Mesure (`a_reactive_wall_returns_a_quarter_of_direct_fire`) : un char léger qui tire 20 s sur un mur réactif perd un quart des dégâts qu'il lui fait ; sur un mur blindé, rien.
- Races : la ronce de la Souche reste son mur vivant (ni portail ni amélioration) ; les Transhumants ne construisent pas de murs (pas de portail). Les bots ne construisent pas de murs : aucun portail à laisser.
- Interface : menu Défense : mur, portail, mur niveau 2, puis les tourelles (le radar passe en dernier dans l'onglet Spécial). Le jeu tourne le modèle du portail le long de sa ligne (murs voisins du même camp) et fait pivoter ses deux battants (pivots « battant_g » et « battant_d », un quart de tour vers l'arrière) d'après l'ouverture, glissée entre deux ticks (`render/gateAnim.ts`). Modèles : `assets/models/murs.ts` (portails, mur réactif et son pan).

#### Défenses des paliers 2 à 5

Chaque palier a sa défense, avec un rôle à elle : tourelle (1), antiaérienne et lance-flammes (2), tourelle et antiaérienne niveau 2 (3), artillerie fixe et tourelle à ions (4), tourelle laser (5). Le menu de construction range les tourelles et les murs dans l'onglet Défense, le générateur de bouclier, la station de réparation et l'antimissile dans l'onglet Spécial.

| Ajout | Palier, recherche | Coût | Chiffres |
| --- | --- | --- | --- |
| Robot mitrailleur | 2, Armes rotatives (après Production terrestre) | 3 acier, 3 engrenages, 2 munitions, 1 circuit ; 7 s | 650 PV, vitesse 24 ; 7 dégâts tous les 3 ticks (47 par seconde), portée 18 |
| Tourelle lance-flammes | 2, Lance-flammes (après Hydrocarbures) | 10 acier, 6 carburant, 4 engrenages, 3 circuits | 2 400 PV, sans énergie ; jet de 2 s toutes les 3 s, 10 dégâts par tick en zone (1,5 case), portée 15 (plus que le robot de ligne, 14 ; moins que le char léger, 18) ; le feu fait 50 % de plus aux organismes |
| Station de réparation | 3, Ingénierie avancée | 12 acier, 6 engrenages, 8 circuits | 1 800 PV, 200 d'énergie ; 1 % des PV par seconde, rayon 10 |
| Mur niveau 2 | 3, Défense lourde | 4 acier | 5 000 PV |
| Tourelle antiaérienne niveau 2 | 3, Défense lourde | 18 acier, 8 circuits, 6 munitions ; amélioration sur place : 10 acier, 4 circuits, 6 munitions, 12 s | 4 000 PV, sans énergie ; 70 dégâts toutes les 0,6 s (117 par seconde), éclats de 1,25 case, portée 42, vision 42 ; contre les avions seulement (tourelle antiaérienne : 2 000 PV, 45 dégâts, 75 par seconde, éclats d'une case, portée 34) |
| Tourelle à ions | 4, Canons à ions | 14 acier, 5 processeurs, 6 circuits | 2 500 PV, 150 d'énergie ; décharge de 20 dégâts en zone (2 cases) toutes les 5 s qui paralyse 2,5 s, portée 26 |
| Tourelle laser | 5, Tourelle laser (après Défense lourde et Raffinage du cristal) | 30 acier, 12 composites, 10 processeurs, 8 cristaux raffinés | 7 000 PV, 600 d'énergie ; double laser continu de 2 s toutes les 4 s, 40 dégâts par tick (400 par seconde en moyenne), portée 36 |

- **Arme antipersonnel** (mitrailleuse rotative du robot mitrailleur, `data::antipersonnel`) : demi-dégâts contre une unité d'au moins 500 points de vie de base (`ARMORED_HP` : char léger et plus lourd) et contre les bâtiments (les autres balles : 75 %, voir Familles d'armes) ; 125 % contre l'infanterie et les organismes. Le robot mitrailleur bat trois robots de ligne et perd contre un char léger.
- **Station de réparation** (`BClass::Repair`, `buildings/speciaux.rs`) : alimentée, elle rend chaque seconde 1 % de leurs points de vie aux unités (hors transport) et aux bâtiments achevés de son joueur à moins de 10 cases (`REPAIR_RANGE`). Les stations ne se cumulent pas : une cible à portée de plusieurs stations n'est réparée que par celle de plus petit indice.
- L'arme d'un bâtiment est un `i16` (les indices d'armes dépassent 127).
- Équilibre (`early_waves_against_the_new_defenses`, une défense seule contre une vague du palier 1) : 12 robots de ligne qui chargent la tourelle lance-flammes sont tous brûlés ; 3 chars légers la détruisent sans perte, hors de sa portée ; 8 robots et 2 chars la détruisent en perdant les 8 robots (la tourelle légère, elle, tombait en 9 s après un seul robot abattu ; depuis son renforcement du 21 décembre 2026, elle tombe en 33 s après 8 unités abattues). La tourelle à ions seule ne tue rien : elle sert les autres défenses. La tourelle laser seule tient contre 8 robots et 2 chars et les abat tous en 37 s. Dans les parties de bots (`ai-check`, graines 7001 et 7102, 45 min, AIx 100 ou 300), les bots ne dépassent pas le palier 1 : jalons identiques à ceux d'avant ces ajouts.
- Tests : `sim/src/defenses_tests.rs`, `packages/server/test/defenses.test.ts`.

#### Missiles tactiques

Outil de siège entre l'artillerie et le missile stratégique, qui se pare (Supreme Commander : Forged Alliance, lanceur de missiles tactiques et défense antimissile tactique). Code : `sim/src/missiles.rs` ; tests : `sim/src/missiles_tests.rs`.

| Bâtiment | Palier, recherche | Coût | Chiffres |
| --- | --- | --- | --- |
| Lanceur de missiles tactiques (`tac_launcher`, 2 × 2) | 4, Missiles tactiques (après Assaut ; 45 unités, 12 s) | 30 acier, 12 processeurs, 10 composites ; 25 s | 3 500 PV, 150 d'énergie ; portée 30 à 100 ; 1 200 dégâts (explosifs : 1 500 contre un bâtiment) sur une case ; un missile par seconde au plus, stock de 4 |
| Défense antimissile tactique (`tac_defense`, 1 × 1) | 3, Défense lourde | 6 acier, 4 circuits ; 5 s | 1 200 PV, 50 d'énergie ; rayon 12, un missile abattu toutes les 2 s |

- **Missile** (arme 158, `W_TAC_MISSILE`, famille explosifs) : 15 cases par seconde, 2 à 7 s de vol de 30 à 100 cases, en cloche (flèche de 30 % de la distance, 24 cases au plus, `missiles::arc_peak`). Guidé sur une unité ou un bâtiment ; un tir au sol garde son point.
- **Fabrication** (`BClass::TacLauncher`) : comme le silo, le lanceur fabrique ses missiles avec ce qu'on lui livre (3 acier, 4 munitions, 2 processeurs par missile ; 15 s à pleine énergie, `TAC_MISSILE_COST`, `TAC_MISSILE_TIME`) et en garde 4 au plus (`TAC_MISSILE_STOCK`). Deux drones à lui (`TAC_LAUNCHER_DRONES`) vont chercher les composants du missile suivant dans les dépôts à 20 cases, comme une usine ; bras, tapis, transfert direct et robots logistiques le servent aussi. Sans énergie, rien ne se fabrique ; les missiles prêts partent quand même.
- **Tir** : seul, sur l'ennemi le plus proche à portée, bâtiments d'abord (murs et relais en dernier), hors de la zone morte ; ou sur la cible que désigne le joueur (ordre `O_SPECIAL` : unité ou bâtiment ennemi, visé dès qu'il est à portée et jusqu'à sa destruction ; un point du sol à portée reçoit un seul missile ; un point hors de portée ou dans la zone morte est refusé ; l'ordre sur le lanceur lui-même rend le tir libre). Cible désignée gardée dans `Building::link` (aucun champ sauvegardé de plus). Un stock plein part en une salve d'un missile par seconde : c'est ce qui sature une défense.
- **Posture** (voir « Postures de combat ») : le lanceur prend Feu à volonté, Riposter ou Halte au feu comme les autres défenses (`postures::auto_target` pour son tir libre) ; la cible ou le point désigné est obéi quelle que soit la posture. La défense antimissile tactique n'en a pas : elle ne vise que des missiles en vol, jamais une unité ni un bâtiment, et la faire taire laisserait passer les missiles sans rien épargner. Test : `the_launcher_follows_its_stance`.
- **Défense** (`BClass::TacDefense`) : alimentée, elle abat le missile tactique ennemi dont la position du tick est dans son rayon de 12 cases (`TAC_DEFENSE_RANGE`), celui qui est le plus près de son impact, puis recharge 2 s (`TAC_DEFENSE_COOLDOWN`). Elle abat les missiles du lanceur, du lance-missiles mobile (arme 9) et du croiseur lance-missiles (arme 25) : `data::tactical_missile`. Ni obus, ni roquettes (`Proj::Rocket` : salves des lance-roquettes et des Transhumants), ni missiles antiaériens, ni le missile stratégique (c'est la défense antimissile qui l'abat). Aucune autre race n'a d'arme du même genre : le boulet de fiel du pilonneur (Souche) est un crachat. Une défense ne parcourt que la liste des missiles tactiques en vol du tick (`World::tac_missiles`, dérivée, refaite avant les bâtiments).
- **Équilibre** (`one_defense_stops_a_lone_missile_but_not_a_salvo_of_four`) : un missile seul contre une défense est abattu ; une salve de quatre (un par seconde) passe en partie : la défense (recharge 2 s) en abat deux, les deux autres frappent ; deux défenses les abattent tous. Le lanceur détruit d'un missile un bâtiment de production (800 PV), en deux une tourelle légère (2 200), en quatre une tourelle lourde (5 000) ; le lance-missiles mobile (260 dégâts) sert contre les défenses légères. Portée entre le lance-missiles mobile (60) et l'artillerie fixe (150), zone morte de 30 % comme l'artillerie lourde.
- **Bots** (Industriels) : deux défenses antimissile tactiques, plus une par paire de tireurs vus (lance-missiles mobiles, croiseurs lance-missiles, et deux par lanceur fixe), six au plus, dès qu'un adversaire en a et que Tourelle lourde est faite (`enemyTacticalMissiles`, `builders.ts`), placées entre les défenses du module menacé. Missiles tactiques est en fin de liste de recherche de l'adaptatif, de la tortue et de la technologie ; la tortue pose deux lanceurs après 25 minutes (`Persona.tacLaunchers`), près du centre du module. Dans les cartes de menace, le lanceur compte pour sa cadence soutenue (un missile par fabrication), pas pour celle de son arme.
- **Affichage** : missile en haute cloche (la même que la simulation) avec sa flamme et sa traînée, explosion à l'impact ; interception (`EV_TAC_INTERCEPT` : case de la défense, position et hauteur du missile) : trait de la défense au missile, éclat et étincelles en l'air ; la tête de la défense et l'affût du lanceur se tournent vers leur cible. Fiche du lanceur : stock (« Missiles : 3/4 »), fabrication du suivant, composants, bouton « Désigner une cible » (puis clic) et « Tir libre » ; fiche de la défense : prête ou en recharge. Menu : le lanceur à la fin de l'onglet Défense (avec l'artillerie fixe), la défense à la fin de l'onglet Spécial (avec l'antimissile) ; les deux onglets avaient déjà leurs dix places au clavier : ces deux-là se prennent à la souris.

### Bâtiments spéciaux

| Bâtiment | Rôle | Palier | Inspiration |
| --- | --- | --- | --- |
| Plateforme de transfert | Téléporte un petit groupe d'unités vers une autre plateforme proche | 4 | Stargate (anneaux de transport) |
| Porte de transit | Paire de portes : les unités qui entrent dans l'une ressortent par l'autre, n'importe où sur la carte. Grosse consommation d'énergie à l'ouverture | 5 | Stargate (portes) |
| Bouclier de zone | Grand bouclier qui couvre une base entière | 5 | Stargate (boucliers de cité), Supreme Commander |
| Réacteur à cristal | Très grosse production d'énergie, explose quand il est détruit | 5 | Stargate (sources d'énergie) |
| Silo de missile stratégique | Missile à très longue portée qui détruit une zone entière | 5 | Supreme Commander |
| Défense antimissile | Abat les missiles stratégiques | 5 | Supreme Commander |
| Balise d'hyperespace | Point d'arrivée des sauts du croiseur hyperespace | 6 | Star Wars |
| Canon orbital | Superarme qui frappe n'importe quel point de la carte à intervalles longs | 6 | Star Wars, Supreme Commander (artillerie expérimentale) |

# Architecture, simulation, réseau, performance

> Partie de la spécification. Index et liste des fichiers : [docs/SPEC.md](../SPEC.md).

## Pile technique

La simulation est écrite en Rust et compilée en WebAssembly. Tout le reste est en TypeScript.

| Couche | Technologie | Raison du choix |
| --- | --- | --- |
| Simulation | Rust compilé en WebAssembly (wasm-bindgen), dans un Web Worker | Même résultat au bit près dans tous les navigateurs et dans Node.js, vitesse proche d'un programme natif, pas de ramasse-miettes |
| Rendu 3D | Three.js, moteur WebGPU avec repli automatique sur WebGL2 | Bibliothèque 3D la plus utilisée sur le web, donc celle que Claude connaît le mieux |
| Interface | HTML et CSS avec Svelte, par-dessus le canvas | Menus, infobulles et statistiques plus simples à faire qu'avec un moteur de jeu |
| Réseau | WebSocket (bibliothèque ws) | Suffit pour le lockstep, fonctionne dans tous les navigateurs |
| Serveur | Node.js sur le VPS | Relais des ordres, lobby, bots, copie de référence de la partie avec le même fichier .wasm |
| Outils | Vite, Vitest, cargo test, Clippy, ESLint, Playwright | Compilation, tests, contrôle des règles, captures d'écran |

Options écartées :

- Unity et Unreal : leurs outils réseau sont faits pour la réplication client-serveur, et leur physique ne donne pas le même résultat sur deux machines.
- Bevy : le moteur est encore en version 0.x ([Bevy 0.20, octobre 2026](https://bevy.org/news/bevy-0-20/)), chaque version demande une migration et l'éditeur n'est pas encore livré.
- Simulation en TypeScript : le ramasse-miettes provoque des pauses et la vitesse est plus faible, ce qui pèse avec 8 joueurs et des bots.
- Version native : un peu plus rapide que WebAssembly, mais on perd la partie lancée depuis un lien.

## Architecture

Le dépôt contient trois parties qui partagent le même module de simulation : le client dans le navigateur, le serveur Node.js et la simulation compilée en WebAssembly.

&#91;embedded content: architecture · navigateur, serveur et flux réseau\]

Le navigateur et le serveur font tourner le même fichier sim.wasm. Seuls les ordres, les hash d'état et l'état complet envoyé à un joueur qui arrive passent par le réseau.

Déroulement d'un tick :

1. Le joueur donne un ordre, et l'interface l'envoie au relais.
2. Le relais regroupe les ordres de tous les joueurs pour le tick N+3 et les renvoie à tous.
3. Chaque Worker applique les ordres du tick, fait avancer la simulation et calcule le hash.
4. Le Worker transmet le tampon de rendu au thread principal, sans copie.
5. Le rendu interpole entre les deux derniers ticks pour afficher 60 images par seconde.

Organisation du dépôt :

```text
/
├── sim/              Rust : simulation déterministe, compilée en sim.wasm
├── packages/
│   ├── shared/       TypeScript : types des ordres, protocole réseau
│   ├── client/       TypeScript : rendu Three.js, interface Svelte, Worker
│   └── server/       TypeScript : relais, lobby, bots, copie de référence
├── assets/models/    descriptions des unités et bâtiments (kit de pièces)
├── tools/
│   ├── viewer/       visualiseur de modèles et captures
│   └── bench/        banc de performance
├── docs/SPEC.md      index de cette spécification (un fichier par thème dans docs/spec/)
└── CLAUDE.md         règles pour Claude Code
```

## Simulation déterministe

La simulation doit produire exactement le même état, au bit près, sur toutes les machines. Le moindre écart désynchronise la partie. Ces règles sont obligatoires dans tout le dossier `sim/` :

1. Pas de temps fixe : 20 ticks par seconde. L'heure réelle n'entre jamais dans la simulation.
2. Positions, vitesses, quantités et points de vie en entiers ou en virgule fixe. Aucun nombre à virgule flottante dans l'état de la partie.
3. Trigonométrie et racines carrées par tables précalculées ou par fonctions en entiers.
4. Un seul générateur aléatoire, initialisé avec une graine partagée en début de partie. Son état fait partie de l'état de la partie.
5. Pas de HashMap ni de HashSet parcourus : tableaux indexés, ou BTreeMap quand un ordre trié est nécessaire.
6. Les entités sont traitées dans un ordre fixe, par identifiant croissant.
7. Pas d'horloge, pas de réseau, pas de lecture ni d'écriture de fichiers dans la simulation. Elle reçoit des ordres et rien d'autre.
8. Pas d'instructions WebAssembly « relaxed SIMD », dont le résultat peut changer d'une machine à l'autre.
9. Calcul sur un seul thread au départ. Un découpage sur plusieurs threads n'est accepté que s'il donne le même hash que le calcul sur un thread.

Le module expose six fonctions :

| Fonction | Rôle |
| --- | --- |
| `init(graine, carte)` | Crée une partie |
| `step(ordres)` | Applique les ordres du tick, avance d'un tick, renvoie le hash d'état |
| `advance(ordres)` | Comme `step`, sans calculer le hash (2 janvier 2027). Le serveur, le Worker et le banc ne demandent le hash qu'un tick sur `HASH_EVERY` (20), le seul qu'ils envoient ou comparent : `step` les autres ticks coûtait 0,9 ms par tick sur la partie de référence. `Sim.advance` retombe sur `step` avec un module plus ancien. |
| `render_buffer()` | Donne le tampon de rendu : positions, orientations et états de ce qui est visible (bâtiments de la zone vue, plus ceux de la sélection, épinglés : voir [rendu.md](rendu.md)) |
| `snapshot()` | Sérialise tout l'état en octets, de façon compacte |
| `restore(octets)` | Recharge un état sérialisé |

Code des bâtiments : `sim/src/buildings.rs` est une façade (boucle `update_buildings`, sommeil et réveil, pause) et le reste est rangé par thème dans `sim/src/buildings/`. Tout ce qui est public reste accessible par `crate::buildings::xxx` (ré-exports). Chaque module commence par `use super::*;` ; un élément privé qui sert à un autre module est `pub(super)`.

| Module | Thème |
| --- | --- |
| `pose.rs` | Emprise et face avant, règles de pose (`can_place`), remplacement des tapis, fantômes à reconstruire, chantier, rotation, fin de chantier, retrait |
| `energie.rs` | Combustible et générateurs, zones électriques (`rebuild_power`), tick du réseau (`power_tick`), consommation (`use_power`) |
| `sorties.rs` | Sorties d'un bâtiment (bras, tapis de sortie, voisins collés), tour de rôle entre elles (`next_outlet`, `share_turn`), tick des bras |
| `jumelles.rs` | Machines jumelles : partage des ingrédients, des produits et du combustible |
| `objets.rs` | Ce qu'un bâtiment accepte, reçoit et rend (`accepts`, `insert_item`, `take_output`, `push_to`), tapis de contrôle |
| `debits.rs` | Débits mesurés (`flow_add`, `flow_per_min`) et débit maximal (`flow_max`) |
| `depot.rs` | Dépôts et collecteurs |
| `production.rs` | Extracteur, fabricants, laboratoire, cadence |
| `usine.rs` | Usines d'unités : réserve de composants, production de la file |
| `niveaux.rs` | Améliorations sur place (`upgrade`) |
| `speciaux.rs` | Bouclier, munitions (silo, antimissile), porte de transit |
| `murs.rs` | Portails : passage de l'équipe (`gate_lets`), ouverture des battants |
| `voie.rs` | Câble des voies ferrées : zones électriques reliées par une voie continue (`rail_links`, appelé par `rebuild_power`) |

Données tirées de la carte générée, dérivées et jamais sauvegardées, recalculées à la création comme au chargement : biomes (`sim/src/biomes.rs`, en entiers ; repliés pour les cartes dessinées, `sim/src/cartes.rs` ; le client les lit par l'export `map_biomes` au lieu de les calculer, et la Souche en tire une règle), nappes phréatiques (`sim/src/eau.rs`), lacs de lave (`sim/src/lave.rs`, d'après la graine et les biomes ; absents d'une sauvegarde d'avant le format 34 ; le client les lit dans `map_info`). Ce qui en change en jeu est sauvegardé à part (cases terraformées `World::terra`, eau tirée `World::drawn`).

## Algorithmes de performance

Ces choix d'algorithmes pèsent plus sur la performance que le langage. Ils sont en place dès les premières versions, car les ajouter plus tard oblige à réécrire la simulation.

- Les tapis roulants sont stockés comme une suite d'écarts entre objets. Faire avancer une ligne revient en général à modifier un seul nombre. Un objet sur un tapis n'est jamais une entité.
- Un bâtiment qui attend un ingrédient ou de la place en sortie est mis en sommeil et ne fait aucun calcul. Il est réveillé par l'événement qu'il attend.
- Les unités se déplacent avec des champs de flux (flow fields), calculés par secteur de carte et partagés par toutes les unités qui vont au même endroit. Seuls les secteurs où un bâtiment a été posé ou détruit sont recalculés.
  - Dans un secteur, chaque case de sortie vers un secteur plus proche du but coûte sa distance octile au but : une unité quitte son secteur du côté de sa destination, pas par le bord le plus proche.
  - Le champ ne donne que 8 directions. Quand la ligne droite vers la destination passe entre deux directions qui sont toutes deux sur un plus court chemin, l'unité suit la ligne droite au lieu d'avancer en escalier.
  - Classes de déplacement : terrestre, glisseur, navire, et, seulement sur une carte qui a de la lave, glisseur qui passe sur la lave (`flow::LAVA_CLASS`, masque `P_LAVA_HOVER` : l'Arche, les chenillards, le chariot à patins ; 15 décembre 2026, voir « Lacs de lave » dans [jeu.md](jeu.md)). Sans lave, la quatrième classe n'est ni allouée ni calculée (`Nav::classes` = 3). Avec : une région par case (1 Mo sur une carte de 20 km) et un graphe de plus, recalculé avec les secteurs posés ou détruits. La partie de référence de `stress.ts` a un lac (166 cases) : 11,3 à 11,7 ms par tick avant comme après (écart dans le bruit de la machine, 15 décembre 2026).
- Portails (murs que franchit l'équipe de leur joueur, voir « Murs et portails » dans [contenu.md](contenu.md)) : la case d'un portail reste bloquante dans la carte (`Map::pass`), donc hors des régions et identique pour tous. Chaque portail terminé devient un nœud de plus du graphe des régions des classes terrestre et glisseur (`Nav::gates`, nœud `base() + rang`), relié aux régions de ses quatre cases voisines et aux portails voisins de la même équipe ; il est retiré puis relié de nouveau à chaque recalcul de secteurs (`process_dirty`), et reconstruit après une restauration (`rebuild_gates`, rien de sauvegardé).
  - Équipe dans la clé du but (`goal_key`, bits 41 à 50 : équipe + 1) : le parcours du graphe d'un but ne traverse que les portails de son équipe, et son champ fin compte leurs cases comme libres, à la distance de leur nœud. Une équipe sans portail garde des buts sans équipe (bits à 0) : même clé, même calcul et mêmes champs partagés qu'avant les portails, d'où un coût nul pour la partie de référence. À son premier portail, ses unités terrestres oublient leur but sans équipe et en reprennent un à son nom au tick suivant. Les buts navals restent sans équipe.
  - Place derrière un mur (24 décembre 2026, `units::steer_paced`, `flow::line_clear`) : une unité qui irait droit à sa place (à moins de 5 cases, ou aussi près du but du groupe que sa place) regarde d'abord la ligne droite jusqu'à sa distance d'arrêt, un point par demi-case (cases franchissables pour elle ou portails de son équipe, `flow::tile_ok` ; au-delà de 24 cases, tenue pour libre). Ligne bloquée (mur, rive) : elle suit le champ du but du groupe, donc passe par le portail, et ce détour ne compte pas comme une absence de progrès, sauf dans la foule autour du but du groupe (à moins de `stop` + 4 cases : sinon une unité bousculée là ne renonçait jamais à une place inaccessible). Avant, elle allait droit dans le mur et s'y arrêtait, « arrivée » au bout d'une seconde. Seulement vers une place sur une case libre (une cible sur un bâtiment, un chantier, garde la ligne droite), et seulement près de la place (au plus `stop` + 6 cases) : quelques lectures de cases par unité en fin de trajet.
  - Formation et portail : la case lue à la place virtuelle (voir « Trajet » de la formation orientée dans [contenu.md](contenu.md)) n'est suivie que si l'unité ne longe aucun obstacle (ses huit pas possibles, `flow::step_ok`) ; sinon, elle suit sa propre case. Une unité qui suit le champ ne fait pas le pas de côté de 60° de la formation. Avant, les unités écartées du centre lisaient le champ à côté du portail, butaient sur le mur, puis allaient et venaient le long entre les deux lectures. (Une règle plus large, « à 45° au plus de la direction de sa propre case », cassait les grandes formations qui se croisent en terrain libre.)
  - Mesure (`a_group_crosses_its_gate_both_ways`, `sim/src/murs_tests.rs`) : 16 chars légers, sondes, marcheurs d'assaut ou chars glisseurs dans une enceinte de 20 cases à un portail, sortie puis retour (ticks, 20 par seconde). Clic droit : sortie 94 à 120, retour 114 à 144 (avant : sortie pareille, mais au retour 9 ou 10 unités sur 16 restaient collées au mur, jamais rentrées). Formation orientée : sortie 107 à 139, retour 129 à 167 (avant : sortie en 738 à 1 067 ticks ou jamais, retour jamais). But à 5 cases de l'autre côté du mur : sortie 94 à 123, retour 58 à 76 (avant : jamais dans les deux sens).
  - Coût (skill `comparer-perf`, `stress.ts 1400`, trois passages en alternance, charge de 1,5 à 3,7) : master 12,20, 12,21 et 12,22 ms par tick, branche 12,06, 12,38 et 12,31 : écart moyen (+0,3 %) plus petit que la dispersion d'une même version.
  - Déplacement : `units::try_move` laisse entrer une unité terrestre ou glisseur sur la case d'un portail terminé de son équipe (`buildings::gate_lets`, regardé seulement quand la case est bloquante) ; une unité sur un portail de son équipe n'est pas repoussée hors de la case.
  - Passages des Transhumants (18 décembre 2026, voir « Passages » dans [races.md](races.md)) : les cases de part et d'autre d'une jonction entre deux bâtiments collés du réseau de transfert sont des portails de plus (une case chacune, sans battants), ajoutés et retirés par `transfert::refresh_junctions`, et reconnus par `gate_lets` (`transfert::junction_team`). Une équipe transhumante qui a un camp a donc des buts à son équipe.
  - Coût mesuré (skill `comparer-perf`, `stress.ts 1400`, partie de référence sans portail, trois passages en alternance, charge de 5 à 7) : avant 14,2, 13,9 et 14,6 ms par tick, après 15,2, 14,8 et 14,0 : écart moyen (+3 %) plus petit que la dispersion d'une même version. Une partie sans portail fait exactement le même calcul qu'avant (mêmes clés de buts, mêmes champs).
- La recherche de cibles passe par une grille spatiale : une unité ne cherche ses cibles que dans les cases voisines.
- Les données sont rangées en tableaux contigus par type d'entité, une colonne par propriété, et pas en objets dispersés en mémoire.

## Réseau et multijoueur

Le jeu utilise le lockstep déterministe : seuls les ordres des joueurs circulent sur le réseau, et chaque machine calcule la partie complète.

- Un ordre donné au tick N s'exécute au tick N+3, soit 150 ms plus tard. L'interface affiche tout de suite une réaction locale (marqueur de destination, bâtiment en transparence) pour que le joueur ne sente pas ce délai.
- Chaque client se connecte en WebSocket au relais Node.js. Le relais regroupe les ordres reçus pour chaque tick et les renvoie à tous les joueurs. Il envoie aussi un message vide quand personne n'a joué, pour que toutes les simulations avancent ensemble.
- Si les ordres d'un tick ne sont pas arrivés, la simulation attend. Le serveur indique quel joueur ralentit la partie.
- Un joueur qui rejoint la partie ou se reconnecte reçoit l'état complet de la copie de référence du serveur, puis les ordres depuis cet état.
- Chaque client envoie son hash d'état tous les 20 ticks. Le serveur le compare au hash de sa copie. En cas d'écart, il enregistre le tick, les ordres et les états concernés dans un rapport de désynchronisation.
  - Rapport (`Game.reportDesync`, `packages/server/src/game.ts`) : `data/desync/desync-<ms>-<joueur>.json`, douze au plus par partie (`DESYNC_REPORTS`, les suivants seulement au journal). Il porte le tick, le joueur, les deux hash, la version du code (`commit`, `git rev-parse --short HEAD`) et du module (`wasm`, début du sha256 de sim.wasm), les paramètres, tous les ordres de la partie, les hash du serveur, l'instantané d'où part la copie du serveur (`gameBase` : celui de la sauvegarde reprise, sinon rien, partie partie de `init`), celui d'où part le client (`clientBase` : le dernier instantané qu'il a reçu, à son arrivée, sa reconnexion ou une resynchronisation, sinon celui de la reprise) et l'instantané du serveur au moment de l'écart. Le client est ensuite resynchronisé (instantané complet).
  - Analyse : `node tools/desync.mjs <rapport.json>` rejoue la copie du serveur depuis `gameBase` (ou `init`) et vérifie qu'elle retrouve l'instantané du rapport, puis recharge `clientBase` au tick où le client l'a reçu et fait avancer les deux ensemble : il nomme le premier tick d'écart et les parties de l'état qui diffèrent (`snapshot_sections`, une étiquette par champ, jusqu'aux éléments des listes : `units.x`, `buildings[240].wake`), puis les données dérivées qui diffèrent un tick après le rechargement (`derived_hashes`, `sim/src/diag.rs` : cases bloquées, grilles, régions de navigation, réseaux de transfert…). Sans `clientBase`, le rapport précédent du même joueur peut le donner (`--depuis`).
  - Cause trouvée le 31 décembre 2026 (désynchronisations des 6, 21 et 31 décembre, toutes d'un joueur arrivé par un instantané : reconnexion ou resynchronisation ; jamais de ceux partis de `init` comme le serveur) : une partie rechargée n'était pas exactement celle d'origine. Un forage de la Souche devenu puits gardait des cases praticables dans la partie, bloquantes dans une partie relue (`niveaux::kind_changed`) ; la relecture réveillait les producteurs des réseaux de transfert des Transhumants (`transfert::rebuild_loaded`) ; une allée bouchée ou ouverte par un bâtiment hors réseau ne refaisait pas les réseaux (`transfert::occ_changed`). Chaque resynchronisation renvoyait le joueur dans le même piège, d'où des rafales de rapports. Contrôle : `node tools/reload-check.ts` (lancé par `npm run test:determinism`) recharge régulièrement une partie entre bots des trois races et compare instantanés et données dérivées ; tests `a_borehole_turned_well_blocks_like_a_well_and_reloads_the_same` (`eau_tests.rs`), `a_reloaded_network_wakes_its_producers_at_the_same_tick` et `a_foreign_wall_in_the_alley_cuts_the_network_at_once` (`transfert_tests.rs`). Règle : toute donnée dérivée (non sauvegardée) doit, dans la partie, rester égale à ce que `save::rebuild` recalculerait ; un état sauvegardé ne doit pas être touché par la relecture.
- Le serveur vérifie qu'un ordre ne porte que sur les unités et bâtiments du joueur qui l'envoie.
- Ordres d'administration (15 décembre 2026, menu F6 de l'hôte, voir [rendu.md](rendu.md)) : `O_ADMIN_SPAWN` fait apparaître de 1 à 50 unités d'un type pour n'importe quel joueur ou la faune, en carré autour d'un point (une place impraticable prend la case praticable la plus proche, à moins de 12 cases, sinon l'unité n'apparaît pas) ; `O_ADMIN_DESTROY` détruit des unités et des bâtiments de n'importe quel joueur, comme au combat (explosion, épave, fantôme à reconstruire), sauf une unité transportée ou attachée à une Arche et la ruine des Anciens ; `O_ADMIN_INVASIONS` (16 décembre 2026) coupe ou rétablit les invasions de tripodes pour toute la partie (voir [faune.md](faune.md), « Invasion » ; annonce « coupe les invasions de tripodes » ou « rétablit les invasions de tripodes »). Œufs, chrysalides, tourelles et remorques d'Arche, voitures de train ne peuvent pas apparaître seuls (`admin::spawnable`). La simulation (`sim/src/admin.rs`, tests `admin_tests.rs`) les applique quel que soit l'envoyeur ; c'est le serveur qui les réserve à l'hôte : `Game.submitFrom` (`packages/server/src/game.ts`) refuse ceux d'un autre joueur (message d'erreur, rien n'est relayé) et annonce chacun à tous dans la discussion, au nom d'« Administration » (« Hélène fait apparaître 5 × Char léger pour Jules », texte de `adminText`, `packages/shared/src/orders.ts`), et dans le journal du serveur (test `packages/server/test/admin.test.ts`). Ils restent dans le replay comme les autres ordres. Une démo locale les envoie sans serveur ni contrôle.
- Un replay se compose de la graine, de la carte et de la liste des ordres. Il se rejoue avec le même fichier .wasm.

Il n'y a pas de comptes, et le serveur n'héberge qu'une partie à la fois. Les joueurs ouvrent le lien du jeu dans Chrome, choisissent un pseudo et arrivent au menu principal, puis au salon par « Escarmouche » (voir « Menu principal » dans [rendu.md](rendu.md)) ; le lien d'invitation mène directement au salon. Le premier joueur arrivé en est l'hôte : il ajoute les bots et lance la partie. Un joueur qui quitte le salon garde sa place 15 s (`LEAVE_GRACE`, `packages/server/src/main.ts`) : s'il revient avec le même jeton (page rafraîchie), il retrouve son rang, son équipe, sa race et, s'il l'était, le rôle d'hôte ; sinon sa place est libérée et les suivantes remontent d'un cran. Les places gardées sont libérées au lancement. Contrôle : `node tools/salon-rafraichir.mjs <port>` contre un serveur de test.

Expulsion (1er janvier 2027) : au salon, l'hôte a un bouton « Expulser » sur la ligne de chaque autre joueur humain, connecté ou parti avec sa place gardée (message `{ t: "kick", slot }`, fonction `kick` de `packages/server/src/main.ts`). Le serveur refuse l'expulsion demandée par un autre que l'hôte, pendant une partie, de l'hôte par lui-même et d'une IA (qui se retire toujours par `removeSlot`). Le joueur expulsé reçoit `{ t: "kicked" }`, puis toutes ses connexions sont fermées ; sa place n'est pas gardée : elle disparaît tout de suite et les suivantes remontent d'un cran (dans une sauvegarde chargée, elle redevient une place libre au nom de la sauvegarde). Son client ne se reconnecte pas : il revient au menu principal avec « Vous avez été expulsé du salon par l'hôte ». Retour : pendant 60 s (`KICK_BAN`), une connexion avec le même jeton reçoit `kicked` et se ferme ; ce délai couvre une page rechargée et la reconnexion automatique d'un client d'avant la fonction, et laisse à l'hôte le temps de lancer. Ensuite le joueur peut revenir, comme un nouveau venu, en dernière place : une expulsion par erreur se répare en attendant une minute, sans liste de bannis à gérer. Le refus suit le jeton du navigateur, pas le pseudo : c'est une politesse entre amis, pas une protection contre un joueur décidé (le jeu reste privé par son code d'invitation). Expulsion par l'administrateur du serveur (même jour) : `node tools/expulser.mjs <pseudo> [--heures N | --secondes N]`, sur la machine du serveur, expulse un joueur humain du salon par son pseudo (casse ignorée), hôte compris : c'est le recours quand l'hôte a laissé son navigateur ouvert, puisque l'hôte ne peut pas s'expulser et que personne d'autre n'a le bouton. Route `POST /api/admin/kick?nom=…&secondes=…`, protégée par la clé d'administration (en-tête `x-admin-key`), créée au premier lancement dans `admin-key.txt` du dossier des données ; le code d'invitation ne suffit pas. Même effet qu'une expulsion par l'hôte (refusée aussi pendant une partie), mais le retour est refusé 12 h par défaut (7 jours au plus) : un onglet chargé avant la fonction ne comprend pas `kicked` et se reconnecte toutes les 2 s ; chaque essai est refusé jusqu'à ce que la page soit rechargée, et le nouveau client reste alors au menu. Les refus ne sont gardés qu'en mémoire : un redémarrage du service les lève. Tests : `packages/server/test/expulsion.test.ts` (le vrai serveur dans un processus à part), `packages/client/test/route.test.ts`.

Couleurs des joueurs (16 décembre 2026, demandé par l'utilisateur : « fais en sorte qu'on puisse changer sa couleur dans le lobby (et la couleur du méchant) ») :
- Palette : les huit couleurs d'avant le choix (`PLAYER_COLORS`, `PLAYER_COLOR_NAMES`, `packages/shared/src/protocol.ts`) : bleu, rouge, vert, jaune, violet, orange, cyan, rose. Pas de nuancier libre. La faune garde sa couleur (`NATURE_COLOR`), hors palette, donc jamais proposée.
- Choix : une rangée de pastilles dans chaque place du salon (action `setColor`). Un joueur humain choisit la sienne ; l'hôte choisit celle de tous, bots compris, comme pour la race. Une partie chargée garde ses couleurs.
- Deux joueurs n'ont jamais la même couleur : une couleur portée par un autre joueur est grisée et hachurée, son infobulle nomme le joueur, et le serveur la refuse avec un message (`setPlayerColor`). Le serveur traite les demandes une à une : de deux demandes simultanées, la première l'emporte.
- Par défaut : la couleur de son numéro de place, comme avant. `colorOrder` : les choix d'abord, puis chacun garde celle de son numéro si elle est libre, sinon la première libre (une place qui arrive sur une couleur déjà choisie, ou qui change de numéro quand un bot est retiré).
- Affichage seulement : ni la simulation ni les bots ne la voient. Elle part avec le lancement (`GameStart.colors`, un indice de palette par joueur, aussi dans l'instantané d'un joueur qui rejoint) ; elle est enregistrée dans la méta de sauvegarde (`players[].color`, relue par `lobbyPlayersFromSave`) et dans le replay (`colors`). Absente (sauvegardes et replays d'avant le choix) : les couleurs par défaut (`gameColors`).
- Le client la lit par `game/colors.ts` (`setPlayerColors` au lancement, `ownerColor`, `playerColorOf`) : modèles, minicarte, pings, fiches, statistiques et bilan de fin de partie ; l'aperçu de la carte du salon suit le salon (`colorOrder`).
- Tests : `packages/server/test/colors.test.ts`, `packages/client/test/playerColors.test.ts`. Tant qu'une partie est en cours, aucune autre ne peut être lancée. Les ordres des bots passent par le relais comme ceux des humains (voir Bots).

Sauvegardes de partie (`packages/server/src/saves.ts`, dossier `saves` des données du serveur, `SUPREME_DATA`) : deux fichiers par sauvegarde, `<id>.sav` (JSON compressé : instantané de la simulation, état des IA, ordres en attente et passés, relevés) et `<id>.meta.json` (résumé lu par le salon), chacun écrit dans un fichier temporaire puis renommé, pour qu'une coupure pendant l'écriture n'abîme aucune sauvegarde existante. Sauvegardes automatiques (9 décembre 2026) : toutes les 5 minutes de jeu, quand l'hôte quitte vers le salon, quand plus aucun humain n'est connecté depuis 5 minutes, et à l'arrêt du service. Elles tournent par partie : identifiant `auto-<début de la partie, 14 chiffres>-<tick>` ; la partie en garde les trois plus récentes (`AUTOSAVES_PER_GAME`), la nouvelle remplace la plus ancienne (effacée seulement une fois la nouvelle écrite), et le serveur garde celles des cinq dernières parties (`AUTOSAVE_GAMES`). Une partie reprise d'une sauvegarde automatique continue le roulement de celle-ci ; une ancienne sauvegarde automatique unique (`auto-<14 chiffres>`, d'avant le roulement) se lit telle quelle et compte comme la première de sa partie. Le salon les liste de la plus récente à la plus ancienne, les précédentes d'une partie juste sous la plus récente, avec leur date et leur minute de jeu (`packages/client/src/game/saveList.ts`). Reprise après un redémarrage : au lancement d'une partie, le serveur note la partie en cours (`partie-en-cours.json` dans le dossier des données), effacée à la fin, quand l'hôte quitte, ou quand il charge ou décharge une sauvegarde dans le salon. S'il la trouve au démarrage, le service s'est arrêté pendant la partie : il charge dans le salon sa sauvegarde automatique la plus récente qui se lit correctement, sinon la suivante (et à défaut celle d'où la partie avait repris) ; les joueurs retrouvent leur place en se reconnectant et l'hôte relance. Le format de l'instantané de la simulation n'en dépend pas (`save::VERSION`, voir [processus.md](processus.md)). Tests : `packages/server/test/autosaves.test.ts`, `save.test.ts`.

Le rollback de type GGPO est écarté : resimuler plusieurs ticks d'un monde de cette taille à chaque ordre en retard coûte trop cher. WebTransport, disponible dans Chrome, pourra remplacer WebSocket plus tard, mais n'est pas nécessaire au départ.

## Objectifs de performance

La partie de référence doit tenir sous 25 ms de simulation par tick sur un PC fixe de milieu de gamme avec Chrome, avec un affichage à 60 images par seconde. Un tick dure 50 ms à 20 ticks par seconde, donc l'objectif garde la moitié de ce temps en réserve pour les pics de combat.

| Indicateur | Objectif |
| --- | --- |
| Machine de référence | PC fixe de milieu de gamme, Chrome |
| Carte | 20 km (1 024 × 1 024 cases) |
| Joueurs | 8, humains ou bots |
| Limite d'unités | 1 000 par joueur |
| Unités en combat | 8 000 |
| Bâtiments et tapis | 40 000 |
| Fréquence de simulation | 20 ticks par seconde |
| Temps de simulation par tick | moins de 25 ms |
| Affichage | 60 images par seconde |
| Délai d'exécution des ordres | 150 ms (3 ticks) |
| Bots sur le serveur | 7, dans la seule partie hébergée, sans la ralentir |

Un banc de performance (`tools/bench`) fait jouer 8 bots entre eux à partir d'une graine fixe, sans affichage. Il mesure séparément le temps de simulation par tick (moyenne et 99e centile) et le temps de calcul des bots. Il tourne à chaque modification, et une dégradation de plus de 10 % par rapport à la mesure précédente bloque la modification.

### Mesurer où part le temps

- Simulation, par système : `node tools/cargo.mjs test --release stress_profile -- --ignored --nocapture` (`sim/src/stress.rs`, partie de référence, `PROFIL_TICKS` ticks, 1 400 par défaut). Chaque système de `World::advance` est enveloppé dans `prof!("nom", …)` (`sim/src/prof.rs`) : des compteurs en nanosecondes tenus hors de l'état de la partie, compilés seulement pour les tests (hors test, la macro n'est que l'expression), éteints tant que `prof::start` n'est pas appelé. `update_units` ajoute trois sous-parties (séparation, ordres, armes). Le natif va un peu plus vite que WebAssembly (11,7 à 13 ms contre 12,5 à 14 ms avant la passe), avec la même répartition à quelques points près.
- Simulation, par fonction, en WebAssembly : `node --cpu-prof tools/bench/stress.ts 1400 --wasm sim/target/wasm32-unknown-unknown/release/sim.wasm`. Le module brut de cargo garde les noms des fonctions (celui de `packages/client/public` les a perdus). `stress.ts` affiche aussi l'empreinte de la partie : un remaniement qui ne change rien doit la garder.
- Natif, par ligne, sans sudo : `gprofng collect app` sur le binaire de test compilé avec `CARGO_PROFILE_RELEASE_DEBUG=line-tables-only` (dans un `CARGO_TARGET_DIR` à part, pour ne pas recompiler celui des autres sessions).
- Bots : `node --cpu-prof tools/bench/bench.ts`. Le banc joue exactement la même partie avant et après un remaniement des bots ou de la simulation (mêmes lignes par joueur chaque minute) : c'est le contrôle que rien n'a changé.

### Passe d'optimisation du 2 janvier 2027

Aucune règle ne change : mêmes empreintes de `test:determinism`, même empreinte de `stress.ts` (defd28e9), même partie du banc à 8 bots. Mesure (skill `comparer-perf`, `stress.ts 1400`, trois passages en alternance, charge de 1,1 à 1,4) : avant 12,72, 13,03 et 12,54 ms par tick, après 10,10, 10,20 et 10,22 (−20 %) ; 99e centile de 29 à 31 ms à 21 ms. Banc à 8 bots : simulation 0,575 à 0,595 → 0,556 ms par tick, bots 5,0 à 5,3 → 4,6 à 4,8 ms par décision.

- Hash un tick sur 20 (`advance`, voir plus haut) : −0,9 ms par tick.
- Ciblage (`combat::find_target_within`, `unit_target_ok`) : les refus les moins chers passent d'abord (distance, puis équipe, avant toute lecture des données froides `cold`), et une candidate n'est validée que si elle est plus proche que la meilleure déjà trouvée (comparaison stricte, donc même gagnante en cas d'égalité). `unit_target_ok` 3,05 → 1,4 ms, `find_target_within` 3,8 → 2,3 ms par tick.
- Séparation (`Crowded::pushed_by`) : le test de distance passe avant les règles d'exception (Arche, remorques, couches, terriers), qui sont des refus purs. −0,1 ms.
- Brouillard (`update_visibility`) : une table à accès direct (4 096 places, remise à zéro à chaque passage) retient, par équipe, bit de vision et case de centre, le plus grand rayon déjà tamponné ; un tampon déjà couvert est sauté. 4,7 → 2,1 ms par passage (un tick sur dix).
- Bots : `armyWeights` (`factories.ts`) garde son résultat pour une même vue et une même décision (`thinkN`) au lieu de le recalculer pour chaque usine. −0,4 ms par décision.
- Essais sans gain, retirés : racine entière de la bibliothèque standard (`u64::isqrt`), bits d'équipe de la grille lus une seule fois, boucle des boucliers réordonnée (plus lente en WebAssembly, 0,45 → 0,7 ms).

Répartition après la passe (partie de référence, 10,1 ms par tick en WebAssembly) : `update_units` 7,9 ms (armes et ciblage 2,8, ordres et chemins 2,6 dont `steer_paced` 2,4, requête de la séparation 1,2, champs de flux 0,7) ; reconstruction de la grille des unités 0,5 ; boucliers 0,5 à 0,7 (parcourt les 40 000 bâtiments) ; `update_buildings` 0,4 ; brouillard 0,2 ; hash 0,05. Client (Node, vue bataille de 160 × 100 cases) : `render_buffer` 2 ms dans le Worker, `Entities.update` 25 à 33 ms par image, dont les trois quarts dans `drawUnits`.

Si l'objectif n'est pas tenu, on mesure d'abord où part le temps et on corrige l'algorithme concerné. La répartition de la simulation sur plusieurs threads vient en dernier : WebAssembly le permet si le serveur envoie les en-têtes COOP et COEP, ce qui se règle sur le VPS.

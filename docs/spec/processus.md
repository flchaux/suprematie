# Tests, règles pour Claude Code, étapes

> Partie de la spécification. Index et liste des fichiers : [docs/SPEC.md](../SPEC.md).

## Tests et règles pour Claude Code

Le test de déterminisme et le banc de performance tournent à chaque modification. Le risque principal d'un code écrit par Claude est un appel à l'horloge ou à l'aléatoire ajouté dans la simulation sans que personne ne le voie : la partie marche en solo et se désynchronise à deux.

Tests automatiques :

- Déterminisme : deux simulations reçoivent la même graine et la même suite d'ordres pendant 10 000 ticks. Leurs hash doivent être identiques à chaque tick.
- Déterminisme entre Node.js et Chrome : le même scénario tourne dans Node.js et dans Chrome via Playwright. Les hash doivent être identiques.
- Sauvegarde : après `snapshot()` puis `restore()`, la suite de la partie donne les mêmes hash que sans interruption.
- Rechargement fidèle (`tools/reload-check.ts`, lancé par `npm run test:determinism` sur 12 minutes) : une partie entre bots (Industriels, Souche, Transhumants, faune, eau) est rechargée toutes les minutes ; la copie doit garder le même instantané, octet pour octet, 20 ticks durant, et les mêmes données dérivées (`derived_hashes`) un tick après. Le hash d'état ne couvre qu'une partie de l'état : sans ce contrôle, un écart de rechargement ne se voyait qu'en partie, chez un joueur reconnecté (voir « Réseau et multijoueur » dans [architecture.md](architecture.md)).
- Format des sauvegardes versionné (`save.rs`) : en-tête « SUP2 » puis `VERSION`. Un champ sauvegardé ajouté à une structure se déclare après « since N » dans `ser_struct!` (et `VERSION` passe à N) : les sauvegardes plus anciennes se chargent, le champ y prend sa valeur par défaut. La version 3 (22 novembre 2026) remplace la réserve du joueur par le stock de chaque dépôt : à la lecture d'une sauvegarde plus ancienne, la réserve devient un dépôt rempli (voir [economie.md](economie.md)). Les sauvegardes sans numéro (« SUPR », jusqu'au 21 novembre 2026) sont lues comme la version 1. Ne jamais insérer un champ au milieu d'une structure ni en retirer un sans gérer les anciennes versions. La version 20 (3 décembre 2026) passe les recherches acquises du joueur de deux masques de 64 bits à un ensemble de 256 (`world::Techs`) : la structure du joueur s'écrit à la main (`Ser for Player`, `world.rs`) ; les mots 0 et 1 gardent les places des anciens `researched` et `researched2`, les mots suivants sont ajoutés à la fin, précédés de leur nombre (agrandir l'ensemble ne changera plus le format) ; une sauvegarde plus ancienne se relit avec ses recherches 0 à 127 (test `a_save_of_format_19_keeps_its_researches`, `sim/src/recherches_tests.rs`). La version 21 (4 décembre 2026) ajoute un objet, le minerai métallique des Transhumants (objet 32) : les tableaux d'objets d'une sauvegarde plus ancienne ont 32 cases (`data::items_in`), ses stocks en listes sont élargis à la lecture (`save::widen_items`) ; test `a_save_of_format_20_keeps_its_items` (`sim/src/fonte_mixte_tests.rs`). La version 22 (5 décembre 2026) garde le format : à la lecture d'une sauvegarde plus ancienne, les bras tournés sont réorientés pour garder leurs cases de prise et de dépose (voir [logistique.md](logistique.md)). La version 24 (5 décembre 2026) ajoute les demandes de ravitaillement des constructeurs à soute (`UnitCold::requests`, à la fin de la structure ; vides dans une sauvegarde plus ancienne ; voir [economie.md](economie.md)) ; test `requests_survive_snapshot_and_count_in_the_hash` (`sim/src/ravitaillement_tests.rs`). La version 28 (8 décembre 2026) ajoute la priorité des bâtiments consommateurs (`Building::prio`) et les demandes et satisfactions par priorité des zones électriques (`Net::dnext_hi`… `sat_lo`), à la fin des structures ; normale partout dans une sauvegarde plus ancienne ; test `the_priority_order_is_saved_and_hashed` (`sim/src/priorite_tests.rs`). La version 25 (6 décembre 2026) ajoute la hauteur du départ et de l'arrivée des projectiles (`Projectile::h0`, `h1`, rendu seulement, à la fin de la structure ; au sol dans une sauvegarde plus ancienne ; voir [rendu.md](rendu.md)) ; test `shots_keep_the_height_of_what_flies` (`sim/src/essaim_tests.rs`). La version 29 (8 décembre 2026) ajoute les postures de combat (`UnitCold::stance`, `post`, `hit_by`, `hit_tick` ; `Building::stance`, `hit_by`, `hit_tick`, à la fin des structures ; Feu à volonté dans une sauvegarde plus ancienne ; voir [contenu.md](contenu.md)) ; test `stances_survive_a_snapshot` (`sim/src/postures_tests.rs`). La version 30 (8 décembre 2026) ajoute les outils de guérilla des Transhumants : mines à bord du chariot mineur et recharge des fumigènes (`UnitCold::mines`, `smoke_at`, à la fin de la structure), nuages de fumigènes (`World::smokes`, à la fin du fichier) et deux ordres d'unité (`Order::LayMines`, code 27 ; `Order::PlantBeacon`, code 28) ; rien de tout cela dans une sauvegarde plus ancienne ; test `guerilla_state_survives_a_save_and_an_older_save_still_loads` (`sim/src/guerilla_tests.rs`). La version 31 (13 décembre 2026) ajoute les paliers de progression des invasions (`Invasion::seen`, `ready`, à la fin de la structure ; aucun palier payé dans une sauvegarde plus ancienne ; voir [faune.md](faune.md)) ; test `invasions_survive_a_snapshot` (`sim/src/invasion_tests.rs`). La version 35 (15 décembre 2026) ajoute la ponte de l'ichneumon de la Souche (`UnitCold::parasite`, `parasite_by`, à la fin de la structure ; aucune unité parasitée dans une sauvegarde plus ancienne ; voir [races.md](races.md)) ; test `a_parasite_survives_a_save_and_an_older_save_still_loads` (`sim/src/volants_tests.rs`). La version 37 (15 décembre 2026) ajoute les fusions en Chimère de la Souche (`World::chimeras`, à la fin du fichier) et un ordre d'unité (`Order::Fuse`, code 29) ; aucune fusion dans une sauvegarde plus ancienne ; tests `a_fusion_survives_save_and_restore` et `an_older_save_loads_without_chimeras` (`sim/src/chimere_tests.rs`). La version 38 (16 décembre 2026) ajoute l'interrupteur des invasions de tripodes du menu d'administration (`Invasion::off`, à la fin de la structure ; invasions actives dans une sauvegarde plus ancienne ; voir [faune.md](faune.md)) ; test `the_switch_survives_a_snapshot` (`sim/src/invasion_tests.rs`). La version 39 (16 décembre 2026) ajoute la lancée de l'arme à lancée (`UnitCold::spin`, à la fin de la structure ; arrêtée dans une sauvegarde plus ancienne ; voir « Arme à lancée » dans [contenu.md](contenu.md)) ; tests `the_gatling_winds_down_without_target_and_keeps_its_spin_in_saves` et `an_older_save_loads_with_the_gatling_stopped` (`sim/src/sulfateuse_tests.rs`). La version 40 (16 décembre 2026) ajoute le tick du dernier coup reçu par le robot de commandement (`UnitCold::hurt_at`, à la fin de la structure ; 0 dans une sauvegarde plus ancienne, il régénère dès la relecture ; voir « Régénération du robot de commandement » dans [contenu.md](contenu.md)) ; test `the_pause_after_a_hit_survives_a_save` (`sim/src/commandant_tests.rs`). La version 41 (16 décembre 2026) ajoute le repli des hordes de la faune (`Raid::razed`, `killed`, `size` ; `Nature::truce`, à la fin des structures ; rien compté et aucune trêve dans une sauvegarde plus ancienne ; voir « Repli » dans [faune.md](faune.md)) ; test `the_retreat_survives_a_snapshot` (`sim/src/repli_tests.rs`). La version 42 (18 décembre 2026) ajoute l'ancrage de l'Arche des Transhumants (`Ark::anchor`, `anchor_end`, `bx`, `by`, `shop`, `aboard`, `gen_at`, à la fin de la structure ; Arche en route, sans usine de base à bord, dans une sauvegarde plus ancienne ; voir « Arche ancrée » dans [races.md](races.md)) ; test `deployment_survives_a_save` (`sim/src/ancrage_tests.rs`). La version 43 (18 décembre 2026) garde le format : l'Arche déployée devient un seul bâtiment de 4 × 4 cases ; à la lecture d'une sauvegarde plus ancienne, ses anciens bâtiments `ark_dock` disparaissent et ses Arches repartent en route (`ancrage::drop_old_docks`) ; test `deployment_survives_a_save` (`sim/src/ancrage_tests.rs`). La version 50 (20 décembre 2026) ajoute la fabrication de l'Arche déployée des Transhumants (`Ark::craft`, recette + 1, à la fin de la structure ; aucune dans une sauvegarde plus ancienne ; voir « Arche déployée » dans [races.md](races.md)) ; test `the_deployed_ark_smelts_in_its_hold` (`sim/src/ancrage_tests.rs`). (Les versions 44 à 49 et 51 à 70 sont décrites dans `save.rs` ; la 61, décombres et verrou de réparation, dans « Décombres et réparation sous le feu » de [races.md](races.md).)
- Partie entre bots : 8 bots jouent 30 minutes de jeu entre eux, sans désynchronisation ni blocage.
- Tests unitaires Rust (`cargo test`) pour les tapis, les bâtiments, le déplacement et le combat.
- Banc de performance (voir Objectifs de performance).

Tests dans le navigateur (`tools/e2e-*.mjs`, captures) : sur ce serveur sans carte graphique, le rendu est logiciel. Un navigateur prend un à deux cœurs sur quatre, et une partie y avance à moins d'une image par seconde. Ils sont donc réservés à ce que Node ne peut pas vérifier :

- La logique de jeu (bâtiments, races, économie, combat) se teste dans la simulation : tests Rust, ou un scénario Node qui appelle `sim.step` comme `tools/determinism.mjs`. On n'attend jamais des milliers de ticks dans un navigateur pour vérifier une règle du jeu.
- Le navigateur sert à l'affichage et aux interactions : un écran, un menu, un raccourci, une erreur WebGPU. On préfère une scène de démonstration (`?demo=…`, qui démarre directement sur la situation voulue), arrêtée au tick voulu, plutôt qu'une partie lancée depuis le salon contre une IA.
- Un seul scénario, le plus court qui montre la modification, et une seule fois en fin de tâche. Après une fusion de master sans conflit dans le code du client, on ne le relance pas. On ne relance pas les scénarios des autres fonctionnalités.
- Tout passe par `launchBrowser` (`tools/browser.mjs`) : un seul navigateur à la fois sur toute la machine (verrou `~/.cache/supreme-browser.lock`, les autres attendent leur tour) et une priorité basse (nice 10), pour que le serveur de jeu reste fluide.

Contrôles automatiques du code :

- Clippy dans `sim/` : `float_arithmetic` interdit, et `disallowed_types` pour HashMap, HashSet, Instant et SystemTime.
- ESLint dans `packages/shared` et dans le Worker : Math.random, Date.now et performance.now interdits.

Ce qui guide Claude Code dans le dépôt :

- `CLAUDE.md` à la racine : les règles valables partout (lire la spécification, déterminisme de la simulation, worktrees, contrôles avant de terminer, déploiement, modèles 3D, fichiers à ne pas lire). Il reste court : il est chargé dans chaque session.
- `sim/CLAUDE.md`, `packages/client/CLAUDE.md`, `packages/server/CLAUDE.md` : les contrôles à lancer et les pièges de chaque partie du code. Ils ne sont chargés que lorsque la session lit des fichiers de ce dossier.
- `.claude/skills/` : les recettes qui reviennent, chargées à la demande. `ajouter-contenu` (unité, bâtiment, recherche, objet), `generer-images` (icônes et textures), `comparer-perf` (deux versions de la simulation en alternance), `essai-navigateur` (captures, WebGPU réel, client d'un worktree).
- `.claude/settings.json` : interdit la lecture des fichiers lourds ou générés (`target/`, `dist/`, `node_modules/`, `.wasm`, `.glb`, `.gltf`) et autorise sans question les commandes de test et de contrôle du projet (tests Rust et Vitest, Clippy, ESLint, déterminisme, jalons des IA, `stress.ts`). Rien qui écrive hors des fichiers générés n'y figure : ni `npm run build`, ni `npm run bench`, ni git, ni le redémarrage du service.

Outils de travail :

- `npm run setup` (`tools/setup.mjs`) : prépare un worktree en une commande. Un worktree n'a ni `node_modules` ni `sim.wasm` ; Node, Vite et Vitest trouvent les dépendances dans le dossier principal, mais « @supreme/shared » y mène au code partagé du dossier principal. Vite, Vitest et le visualiseur lisent donc le code partagé du dossier courant par un alias (`tools/shared-alias.mjs`), et le script crée pour Node un `node_modules` qui ne contient que des liens vers les paquets du worktree, puis compile la simulation.
- `npm run deploy` (`tools/deploy.mjs`) : met master en production depuis le dossier principal. Il refuse si le dossier n'est pas sur master ou a des modifications non validées, et si une partie est en cours (code de sortie 2). Le client est construit à côté (`packages/client/dist.next`) et mis en place juste avant le redémarrage, après un second contrôle : une partie lancée pendant la construction n'est pas coupée et la production n'a pas changé. Il vérifie ensuite que le service est actif et que le site répond. Un seul déploiement à la fois sur la machine (verrou `~/.cache/supreme-deploy.lock`). `npm run deploy -- --etat` dit seulement si on peut déployer.
- `npm run test:determinism` affiche l'empreinte de chaque scénario (hash du dernier tick) : un remaniement sans changement de comportement doit donner les mêmes empreintes qu'avant.

## Maîtrise du coût d'utilisation de Claude

Le coût dépend surtout de la longueur des sessions, car chaque message renvoie toute la conversation au modèle.

- Une session par tâche, avec `/clear` entre deux tâches.
- Opus pour la conception (architecture, simulation, réseau, kit 3D). Sonnet pour les tâches courantes (descriptions d'unités, interface, corrections simples).
- Un `CLAUDE.md` court. Cette spécification reste dans `docs/` (index `docs/SPEC.md`, un fichier par thème dans `docs/spec/`) : seuls les fichiers utiles à la tâche sont lus.
- Les fichiers lourds ou générés sont interdits en lecture (voir `.claude/settings.json`).
- Pour les modèles 3D : captures réduites à environ 800 pixels, plusieurs unités par image, deux ou trois tours de correction par lot au maximum.
- Claude écrit des générateurs (modèles, cartes, scénarios de test) plutôt que les données elles-mêmes.

## Étapes de réalisation

Le déterminisme et la mesure de performance passent avant les graphismes, car ils sont très difficiles à ajouter après coup. Chaque étape est terminée quand son critère est vérifié par un test.

1. Squelette du dépôt : structure des dossiers, `CLAUDE.md`, `.claude/settings.json`, Vite, Vitest, Clippy, ESLint, exécution automatique des tests.
   - Terminée quand une commande lance tous les tests sur un projet vide.
2. Simulation minimale et lockstep : le générateur de cartes, des unités qui se déplacent sur une carte générée, deux clients reliés par le relais, affichage par des boîtes simples, première version du banc de performance.
   - Terminée quand deux onglets Chrome restent synchronisés 10 000 ticks avec des ordres aléatoires.
3. Économie et recherche : extraction, tapis roulants en écarts, fonderies, assembleurs, réseau électrique, dépôts, laboratoires et lots de recherche, mise en sommeil.
   - Terminée quand une chaîne complète produit les lots du palier 3 et que les tests de déterminisme passent.
4. Combat : robot de commandement et condition de victoire, armes, points de vie, épaves, grille spatiale, champs de flux par secteur.
   - Terminée quand deux armées de 1 000 unités s'affrontent sans désynchronisation.
5. Kit 3D et visualiseur : générateur, palette, 8 couleurs de joueur, trois unités et deux bâtiments d'exemple.
   - Terminée quand la capture du visualiseur est validée par le porteur du projet.
6. Interface et caméra : barre de construction, minicarte, statistiques, zoom stratégique avec icônes.
7. Bots : builders, gestionnaires, pelotons, une seule personnalité par race (ex-Adaptive ; Rush, Turtle et Tech retirées le 24 décembre 2026), variante AIx.
   - Terminée quand une partie à 8 bots se joue jusqu'à la victoire d'un camp sans intervention.
8. Optimisation sur la partie de référence complète.
   - Terminée quand le banc à 8 bots tient moins de 25 ms par tick.
9. Arrivée en cours de partie, reconnexion, replays et rapports de désynchronisation.
10. Lobby par lien d'invitation et mise en ligne sur le VPS.

## Questions ouvertes

- [x] Construction des bâtiments : livraison par drones depuis les dépôts proches, comme les robots de construction de Factorio (voir Dépôts et drones dans [economie.md](economie.md)).
- [ ] Recherche individuelle (proposée) ou partagée entre coéquipiers.

## Sources

- [Bevy 0.20](https://bevy.org/news/bevy-0-20/)
- [WebGPU is now supported in major browsers (web.dev)](https://web.dev/blog/webgpu-supported-major-browsers)
- [GPG Map Editor, tailles de cartes de Supreme Commander (wiki FAF)](https://wiki.faforever.com/en/Development/Mapping/GPG-Map-Editor)
- [Exemple de builder de l'IA de Forged Alliance (dépôt FAForever/fa)](https://github.com/FAForever/fa/pull/5508)
- [Custom AIs, variantes et versions AIx (wiki FAF)](https://wiki.faforever.com/Development/AI/Custom-AIs)

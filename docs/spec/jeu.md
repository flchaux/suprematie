# Règles du jeu : cartes, victoire, brouillard

> Partie de la spécification. Index et liste des fichiers : [docs/SPEC.md](../SPEC.md).

Une partie se joue sur une carte de 10 ou 20 km et se termine quand il ne reste qu'une équipe avec un robot de commandement. La faune (nids de bêtes hostiles, voir Faune) ne compte pas.

## Cartes

- Deux tailles, reprises des cartes moyennes et grandes de Supreme Commander : 10 km (512 × 512 cases) et 20 km (1 024 × 1 024 cases) ([wiki FAF](https://wiki.faforever.com/en/Development/Mapping/GPG-Map-Editor)).
- Une case correspond à une unité de carte de Supreme Commander. Les bâtiments et les tapis se posent sur cette grille, comme dans Factorio.
- Chaque position de départ a des gisements de fer, de cuivre, de silicium et d'hydrocarbure à proximité. Un anneau de six gisements de plus attend juste au-delà de la zone du générateur principal, à portée de sa zone améliorée (voir Économie). Les gisements de cristal sont rares et placés dans des zones disputées. Les gisements d'hydrocarbure sont des puits qui faiblissent ; chaque carte en a au moins deux par joueur en zone disputée (voir « Puits qui faiblissent » dans [energie.md](energie.md)).
- Les cartes sont produites par un générateur à graine (relief, eau, gisements, positions de départ), avec ou sans eau.
- Cartes dessinées (5 décembre 2026, `sim/src/cartes.rs`, tests `sim/src/cartes_tests.rs` et `packages/shared/test/cartes.test.ts`) : au lieu de la carte au hasard, l'hôte choisit dans le salon (menu « Terrain ») une des dix cartes ci-dessous. Chacune est une forme tracée dans la part d'un joueur (secteur du disque centré sur la carte, en coordonnées polaires : distance au centre, position entre le rayon de son départ et la frontière avec son voisin), recopiée pour chaque joueur par rotation et par miroir de part et d'autre du rayon de son départ (rotation seule pour la spirale) : symétrique pour le jeu quel que soit le nombre de joueurs (1 à 8). Le disque de jeu est entouré d'océan, pour que les coins de la carte carrée n'avantagent personne.
  - La graine en fait varier l'orientation, les côtes (bruit lu au point replié, donc symétrique) et les gisements. Gisements de départ et de l'anneau du générateur principal : les mêmes, au même endroit par rapport à chaque départ. Gisements répartis (autant que sur la carte au hasard, à plus de 60 cases de tout départ en distance de Manhattan) et cristal et geysers propres à la carte : tirés dans la part du premier joueur et recopiés, avec la même pureté. Biomes repliés de même (`Biomes::fold`) : chaque joueur a les mêmes, ce qui compte pour la Souche.
  - Toujours vrai (test sur chaque carte, de 1 à 8 joueurs, à 10 et à 20 km) : terre sur 46 cases autour de chaque départ (`cartes::CLEAR` : base, gisements, anneau), tous les départs reliés à pied, mêmes gisements autour de chaque départ, terre et gisements de chaque part égaux à quelques % près.
  - Paramètres d'init : mot 2, l'eau au bit 0 et le numéro de la carte aux bits 8 à 15 (0 ou inconnu : carte au hasard ; l'eau ne compte que pour elle). Le salon garde `LobbyState::mapId` (sauvegardé dans la méta) ; liste `DRAWN_MAPS` (protocol.ts), double de `cartes::MAPS` (données du jeu : `maps`, test d'égalité). L'aperçu de la carte du salon la montre ; `tools/bench/ai-check.ts --map N` fait jouer les IA dessus.

  | N° | Carte | Forme |
  |---|---|---|
  | 1 | Grande plaine | terre d'un seul tenant ; cristal au centre et entre voisins |
  | 2 | Le Cratère | lac central (30 % du rayon), île de cristal au milieu, prise par l'eau |
  | 3 | Les Fleuves | un fleuve sur chaque frontière entre voisins, deux gués (42 % et 76 % du rayon), place ouverte au centre |
  | 4 | La Couronne | canal circulaire (41 à 48 % du rayon) autour d'un centre riche, ponts sur les frontières |
  | 5 | Archipel | une île par joueur, chaussée étroite vers l'île du centre ; îlots de cristal entre voisins, par l'eau seulement |
  | 6 | Péninsules | bases au bout de péninsules, isthme étroit (55 à 59 % du rayon) vers le continent central |
  | 7 | Les Digues | deux digues d'eau en arc : brèche devant chaque base (extérieure), puis à la frontière (intérieure) |
  | 8 | Les Oasis | terre semée de lacs : devant chaque base, entre voisins, autour du centre |
  | 9 | La Spirale | bras d'eau enroulés autour du centre, tous dans le même sens (sans miroir) |
  | 10 | Forteresses | douves autour de chaque base (54 à 60 cases), deux portes sur les côtés ; citadelle centrale dans un anneau d'eau, ponts face aux frontières |

  - Faune : ses nids ne sont pas repliés (pas symétriques).
- Biomes (prairie, forêt, désert, savane, toundra, marais, terres volcaniques) : affichage seul, calculé par le client d'après les données de carte ; ils ne changent ni les règles, ni la simulation, ni les sauvegardes (voir Sol et biomes dans [rendu.md](rendu.md)).
- Pureté des gisements (`Spot::purity`, `map::spot_purity`) : impur (rendement 50 %), normal (100 %) ou pur (200 %). Les gisements de départ et le cristal sont normaux. Les autres sont tirés d'après la position (`hash3`, sans toucher au générateur aléatoire de la carte), selon la distance au départ le plus proche : à moins de 18 % de la largeur de la carte, 50 % d'impurs, 45 % de normaux et 5 % de purs ; au-delà de 25 %, en zone disputée, 10 % d'impurs, 60 % de normaux et 30 % de purs ; entre les deux, 25 % d'impurs, 60 % de normaux et 15 % de purs. La pureté est relevée à la pose (`Building::purity`) et multiplie le débit de l'extracteur, la récolte du commandant et la production d'une centrale géothermique. Fiche du gisement et de l'extracteur : pureté et rendement ; `map_info` ajoute la pureté de chaque gisement après la liste des gisements.
- Geysers : « gisements » de vapeur (`GEYSER`, 250, pas un objet), en zone disputée (près des points de cristal, plus un par 65 536 cases, à plus de 18 % de la largeur de la carte de tout départ), avec une pureté. Seuls la centrale géothermique des Industriels et le générateur nomade des Transhumants s'y posent (celui-ci le couvre en entier ; voir « Générateur, turbine à vapeur » dans [races.md](races.md)) ; ni extracteur ni autre bâtiment.

## Victoire

- Chaque joueur commence avec son seul robot de commandement.
- Quand le robot de commandement est détruit, il explose et endommage tout autour de lui. Le joueur est éliminé, et toutes ses unités et tous ses bâtiments sont détruits.
- Les équipes sont fixées dans le lobby. La dernière équipe qui a encore au moins un robot de commandement gagne.
- Emplacements de départ (5 décembre 2026) : les départs sont sur un anneau, un par joueur, numérotés dans l'aperçu de la carte du salon. Chaque joueur choisit le sien dans sa ligne (menu « Départ », ou clic sur l'emplacement dans l'aperçu), l'hôte celui de tous, bots compris ; « auto » prend le plus petit emplacement libre (`startOrder`, `packages/shared/src/protocol.ts`). Un emplacement déjà pris : les deux joueurs échangent (action `setStart` du salon). Paramètres d'init : un emplacement par joueur après les races (`params[6 + np × 5 + i]`), seulement si l'ordre diffère de celui des places ; la simulation réordonne `Map::starts` en conséquence (`World::new`, après le calcul des biomes, qui dépendent de l'ordre des départs : la carte et ses biomes restent ceux de l'aperçu), donc sauvegardes et replays les gardent ; absents ou pas une permutation : le joueur i part du i-ème départ. Test : `players_start_from_their_chosen_place` (sim/src/tests.rs), `packages/shared/test/starts.test.ts`.
- En partie solo (un seul joueur humain, contre des IA), la vitesse de jeu se règle de ×0,5 à ×4 (pavé ×/÷, ou boutons à côté de l'horloge) : le serveur cadence les ticks plus ou moins vite, la simulation est inchangée.
- Pause : c'est la vitesse 0 (message `speed`, `Game.setSpeed`). Le serveur cesse de produire des ticks ; comme chaque client n'avance qu'aux ticks reçus, tous s'arrêtent sur le même, et la simulation n'est pas touchée (rien n'est ajouté aux sauvegardes ni aux replays). En solo, le joueur met en pause et reprend ; à plusieurs, seul l'hôte le fait (il ne change pas la vitesse, qui reste ×1), et tous voient « Partie en pause · par X ». La reprise repart à la vitesse d'avant la pause, l'horloge du serveur recalée sur le tick en cours. Pendant la pause, la caméra, la sélection, les panneaux et les ordres restent possibles ; les ordres partent au premier tick après la reprise. L'affichage reste sur le dernier tick (pas d'interpolation), unités, tourelles et effets figés. Touches : Pause ou F10, bouton à côté de l'horloge. Test : `packages/server/test/pause.test.ts` (aucun tick pendant la pause, ticks consécutifs, hash identiques chez un client qui rejoue les ticks reçus).
- Quitter vers le salon (menu Échap, voir [rendu.md](rendu.md)) : l'hôte arrête la partie pour tous (message `quit`). Le serveur fait d'abord une sauvegarde automatique, puis remet le salon à zéro ; la partie se reprend en chargeant cette sauvegarde.

## Brouillard de guerre

Chaque équipe voit autour de ses unités et de ses bâtiments ; le reste de la carte est inexploré ou assombri, et les bâtiments ennemis déjà aperçus y restent en fantômes. L'hôte peut désactiver le brouillard dans le salon (activé par défaut).

- Sans brouillard, tous les joueurs voient toute la carte en permanence : terrain, unités et bâtiments ennemis, sans zone inexplorée ni fantôme. Tout est ciblable sans repérage, même les unités furtives (commando camouflé, bombardier furtif, unités brouillées) et les sous-marins.
- C'est le dernier paramètre d'init de la simulation, après la faune : 1 activé, 0 désactivé, absent activé (les sauvegardes d'avant ce réglage gardent leur brouillard). La simulation le relit dans ses paramètres, donc il suit les sauvegardes et les replays ; la méta de sauvegarde le garde aussi (`fog`) pour le salon.
- Côté simulation (`World::fog`), chaque équipe est alors omnisciente comme la faune, et sa grille de vision est pleine (vue, radar, détection, explorée). Côté client, le rendu du brouillard et le voile de la minimap sont coupés comme pour un spectateur.

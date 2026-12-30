# Campagne

Deux campagnes solo de huit missions, une par faction : « La longue route » apprend les Transhumants (missions 1 à 8), « La ligne » les Industriels (missions 9 à 16). Aucune mission ne demande d'éliminer l'adversaire. Le joueur a la place 0. L'adversaire a la place 1 et n'a pas d'IA : la simulation place et conduit ses groupes. Ce sont les Industriels dans la première campagne, des clans pillards (unités des Transhumants) dans la seconde.

À l'écran, chaque campagne numérote ses missions de 1 à 8 (`missionRank`). Le numéro interne (1 à 16) sert partout ailleurs.

## Missions des Industriels, « La ligne »

| Mission | Ce qu'elle apprend | Objectifs | Défaite, en plus de la perte du robot de commandement |
| --- | --- | --- | --- |
| 1 (9). La concession | Extraction, fonte, assemblage, courant | 100 plaques de fer et 40 engrenages produits, un extracteur alimenté dans la concession de l'est, Automatisation. Facultatif : moins de 15 minutes | |
| 2 (10). La mine noyée | Puissance électrique, lignes de relais | Les 3 pompes en marche ensemble, mine vidée | Mine pleine, ou une pompe détruite |
| 3 (11). Les commandes | Chaînes de production | Au quai, dans l'ordre : 400 plaques de fer, 150 engrenages, 120 circuits, 80 munitions. Facultatif : aucun retard | Deuxième retard, ou quai détruit |
| 4 (12). Le défilé | Tourelles, murs, artillerie | Tunnel percé à 100 % | Radar du tunnelier détruit |
| 5 (13). La voie ferrée | Rails, gares, trains | 300 plaques de fer et 100 aciers livrés par le train. Facultatif : 60 munitions | Gare de la ville détruite |
| 6 (14). Le pont aérien | Carburant, transports aériens | 8 équipes sur 12 ramenées de l'île. Facultatif : les 12 | Moins de 8 équipes restantes |
| 7 (15). Les trois postes | Attaque, prise de position | 3 postes tenus ensemble, 90 s en tout | |
| 8 (16). Le Colosse | Tout ce qui précède | Colosse construit, puis amené à la porte de la vallée | |

Règles propres à ces missions (`sim/src/campagne/industriels.rs`) :

- **Eau** (10) : 30 % au départ, +0,12 % par seconde, -0,15 % par seconde et par pompe. Sans rien faire, la mine est pleine en 9 minutes 45. Une pompe prend 600 kW et tourne si elle en reçoit au moins 90 %. Les pillards visent, toutes les 4 minutes, le milieu de la ligne d'une pompe.
- **Commandes** (11) : le quai est un dépôt du joueur. Il ne compte que l'objet de la commande en cours, 20 par seconde. Délai : 7 minutes, puis 6 par commande. Le premier retard donne 3 minutes de plus.
- **Forage** (12) : 0,2 % par seconde quand le radar reçoit au moins 90 % des 900 kW du tunnelier. Vagues toutes les 75 secondes après la quatrième minute.
- **Train** (13) : seuls comptent les objets « reçus » de la gare de la ville, donc déchargés par un véhicule. Deux tourelles gardent la gare au départ.
- **Île** (14) : une équipe est une sonde de détection. Elle est sauvée une fois posée à l'ouest de la mer. Un premier cylindre de tripodes tombe après 11 minutes, sur une équipe restée à terre, puis un autre toutes les 3 minutes.
- **Postes** (15) : pris après 30 secondes avec des unités armées au sol dans le cercle et sans ennemi, repris de la même façon. La première prise donne 2 marcheurs d'assaut et un drone ingénieur. L'armée de départ prend le premier poste, pas les trois.
- **Colosse** (16) : l'usine géante, deux centrales d'appoint et la moitié des pièces sont données. Un Colosse seul est détruit en route, avec l'armée de départ il passe. Détruit, il peut être reconstruit.

## Missions des Transhumants, « La longue route »

| Mission | Ce qu'elle apprend | Objectifs | Défaite, en plus de la perte de la dernière Arche |
| --- | --- | --- | --- |
| 1. Le premier camp | Déployer l'Arche, modules, exploration | Arche déployée, 4 modules reliés au camp (collés ou à une case, de proche en proche), 4 bornes lues par un pisteur (5 s chacune), Fonte mixte | |
| 2. Les cendres | Replier, rouler, traverser la lave | Arche, 8 modules ou chenillards et 600 plaques de fer derrière le col | |
| 3. Le désert | Fuir, se servir des vers | Poursuite à zéro, ou Arche et 6 chenillards à l'est. Facultatif : 10 ennemis avalés | |
| 4. Les villages | Soutes, chariots, escorte | 250 plaques de fer à chacun des 3 villages | Un village sans réserve, ou sa soute perdue ou repliée |
| 5. Le dépôt | Discrétion, butin, épaves | 3 dépôts pillés, 2 Bouviers et 1 Gardian réparés. Facultatif : pas d'alerte de palier 3 | |
| 6. Le signal | Haltes courtes | 800 plaques de fer et 100 aciers produits. Facultatif : signal jamais complet | |
| 7. Les trois feux | Plusieurs Arches, défense | 180 s avec les trois Arches déployées dans leurs cercles (le temps ne redescend pas) | Une des trois Arches détruite |
| 8. Le passage | Tout ce qui précède | Arche et 8 familles sur 12 dans la vallée. Facultatif : les 12 | Moins de 8 familles restantes |

## Règles propres aux missions des Transhumants

- **Cendres** (2) : le front part de l'ouest après 3 minutes, avance de 15 cases par minute et ôte 2 % des points de vie par seconde à ce qu'il recouvre.
- **Poursuite** (3) : la jauge baisse de 0,4 % par seconde quand aucun ennemi ne voit l'Arche ni un chenillard, et monte du double sinon. Elle ne descend pas sous 30 % tant que l'Arche est à moins de 60 cases du premier camp. La colonne (14 chars, 5 marcheurs d'assaut) entre au sud-ouest dès que l'Arche se replie, au plus tard après 5 minutes, puis 8 chars toutes les 4 minutes. Hors de vue, elle retrouve les traces de l'Arche toutes les 20 secondes, à une douzaine de cases près. Deux barrages (6 chars et un marcheur chacun) tiennent la route de l'est en (235, 256) et (345, 256). Les vers écoutent dès le début de la mission, sans les 5 minutes de sommeil d'une partie ordinaire, et n'attaquent pas les Transhumants. L'Arche seule perd en allant tout droit. Avec l'armée de départ, par le territoire des vers, elle passe.
- **Réserves** (4) : 250 plaques au départ, une de moins toutes les 3 secondes. Un village servi donne deux cavaliers. Des pillards partent toutes les 4 minutes vers le village le moins servi.
- **Alerte** (5) : elle monte quand une unité du joueur est vue près du dépôt et ne redescend jamais sous le palier atteint. Paliers : patrouille, chars, puis une armée vers le camp toutes les 4 minutes.
- **Signal** (6) : plein en 4 minutes Arche déployée, vide en 100 secondes Arche repliée. Plein, un cylindre de tripodes tombe sur le camp et l'impact ôte la moitié des points de vie aux bâtiments à 14 cases.
- **Vagues** (7) : toutes les 75 secondes dès une minute après le premier feu, vers chaque colline à tour de rôle.
- **Passage** (8) : lave au nord (Arche et chenillards seulement), porte au centre, lac au sud. Un convoi sans armée est arrêté sur les trois routes. Renforts toutes les 5 minutes, de plus en plus nombreux.

## Ce que le joueur garde

Après une victoire, les six meilleures unités de combat suivent (vétérance, puis valeur), choisies par la simulation : terrestres ou aériennes, sorties d'une usine ordinaire, chez les Industriels. L'Arche garde aussi ses améliorations. Rien ne passe d'une campagne à l'autre. L'avancement est dans le navigateur (`localStorage`, `campaignProgress.ts`) : une mission s'ouvre quand la précédente de sa campagne est gagnée, et la première de chaque campagne est toujours ouverte. Les recherches des missions passées sont acquises d'office, si bien qu'une victoire difficile ne bloque pas la suite. La simulation vérifie la liste reçue.

## Fonctionnement

- `sim/src/campagne.rs` : état, sauvegarde, hash, `campaign_info` pour l'interface. `campagne/missions.rs` (Transhumants) et `campagne/industriels.rs` : mise en place et règles, une fois par seconde. `campagne/cartes.rs` : cartes fixes de 512 cases.
- Paramètres d'init : la mission est dans le mot 2 (bits 16 à 23) et demande exactement 2 joueurs. Ce que le clan garde suit les races et les emplacements.
- `packages/shared/src/campagne.ts` : campagnes (`CAMPAIGNS`), textes (ceux des Industriels dans `campagneIndustriels.ts`), salon d'une mission, lecture de `campaign_info`. Les objectifs, les lieux et les messages y suivent l'ordre de la simulation (message : mission × 10 + numéro).
- Serveur : l'action de salon `mission` lance la partie si aucun autre joueur n'est connecté au salon et si aucune partie n'est en cours ; sinon le serveur répond pourquoi. Le salon d'avant est rétabli à la fin. Une mission se sauvegarde comme une autre partie et se reprend depuis le salon, bouton « Sauvegardes ».
- Client : « Campagne », au menu principal, ouvre le choix de la faction (`ui/CampaignFactions.svelte`, adresse `#campagne`), puis la liste des missions (`ui/CampaignList.svelte`, `#campagne-industriels` ou `#campagne-transhumants`) ; panneau d'objectifs en jeu, lieux et front sur la minicarte, repères sur le terrain.
- Lieux sur le terrain (`render/campaignSites.ts`, modèles `assets/models/nomades/campagne.ts` et `assets/models/campagne-industriels.ts`, test `packages/client/test/campaignSites.test.ts`) : visuel seulement, les unités passent au travers.
  - Borne gravée (mission 1), dont les gravures et la lanterne s'allument une fois lue ; deux piliers à étendard de part et d'autre d'un passage à atteindre (2, 3 et 8) ; trois yourtes autour de la soute d'un village (4) ; mât de halte (6) ; grand feu, qui brûle tant que le lieu est tenu (7). La mission 5 a déjà ses dépôts et ses épaves.
  - Industriels : panneau de concession, qui s'allume une fois branché (9) ; tête de puits à côté de chaque pompe (10) ; grue du quai (11) ; entrée du tunnel (12) ; maisons autour de la gare (13) ; manches à air du terrain d'atterrissage et tentes de l'île (14) ; poste de radio, allumé quand il est tenu (15) ; deux tours à la porte de la vallée (16).
  - Le feu et le mât sont à 9 cases au nord du centre, pour laisser la place à l'Arche. Aperçu : `node tools/viewer/capture.mjs campagne`.

## Pour ajouter une mission

Carte et départs dans `cartes.rs`, mise en place et règle dans `missions.rs` ou `industriels.rs`, textes dans `campagne.ts` ou `campagneIndustriels.ts`, modèle de ses lieux dans `campaignSites.ts`, puis un test qui la gagne et un test qui la perd dans `campagne_tests.rs` ou `campagne_industriels_tests.rs`. L'avancement du navigateur et les sauvegardes gardent le numéro interne : une mission se remplace, elle ne se décale pas.

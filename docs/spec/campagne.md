# Campagne

« La longue route » : huit missions solo pour apprendre les Transhumants. Aucune ne demande d'éliminer l'adversaire. Le joueur y a les Transhumants (place 0), les Industriels ont la place 1 et n'ont pas d'IA : la simulation place et conduit leurs groupes.

## Missions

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

## Règles propres aux missions

- **Cendres** (2) : le front part de l'ouest après 3 minutes, avance de 15 cases par minute et ôte 2 % des points de vie par seconde à ce qu'il recouvre.
- **Poursuite** (3) : la jauge baisse de 0,4 % par seconde quand aucun ennemi ne voit l'Arche ni un chenillard, et monte du double sinon. Elle ne descend pas sous 30 % tant que l'Arche est à moins de 60 cases du premier camp. La colonne arrive après 5 minutes, puis 6 chars toutes les 4 minutes. Les vers n'attaquent pas les Transhumants.
- **Réserves** (4) : 250 plaques au départ, une de moins toutes les 3 secondes. Un village servi donne deux cavaliers. Des pillards partent toutes les 4 minutes vers le village le moins servi.
- **Alerte** (5) : elle monte quand une unité du joueur est vue près du dépôt et ne redescend jamais sous le palier atteint. Paliers : patrouille, chars, puis une armée vers le camp toutes les 4 minutes.
- **Signal** (6) : plein en 4 minutes Arche déployée, vide en 100 secondes Arche repliée. Plein, un cylindre de tripodes tombe sur le camp et l'impact ôte la moitié des points de vie aux bâtiments à 14 cases.
- **Vagues** (7) : toutes les 75 secondes dès une minute après le premier feu, vers chaque colline à tour de rôle.
- **Passage** (8) : lave au nord (Arche et chenillards seulement), porte au centre, lac au sud. Un convoi sans armée est arrêté sur les trois routes. Renforts toutes les 5 minutes, de plus en plus nombreux.

## Ce que le clan garde

Après une victoire, l'Arche garde ses améliorations et les six meilleures unités de combat suivent (vétérance, puis valeur), choisies par la simulation. L'avancement est dans le navigateur (`localStorage`, `campaignProgress.ts`) : une mission s'ouvre quand la précédente est gagnée. Les recherches des missions passées sont acquises d'office, si bien qu'une victoire difficile ne bloque pas la suite. La simulation vérifie la liste reçue.

## Fonctionnement

- `sim/src/campagne.rs` : état, sauvegarde, hash, `campaign_info` pour l'interface. `campagne/missions.rs` : mise en place et règles, une fois par seconde. `campagne/cartes.rs` : cartes fixes de 512 cases.
- Paramètres d'init : la mission est dans le mot 2 (bits 16 à 23) et demande exactement 2 joueurs. Ce que le clan garde suit les races et les emplacements.
- `packages/shared/src/campagne.ts` : textes, salon d'une mission, lecture de `campaign_info`. Les objectifs, les lieux et les messages y suivent l'ordre de `missions.rs` (message : mission × 10 + numéro).
- Serveur : l'action de salon `mission` lance la partie si aucun autre joueur n'est connecté au salon et si aucune partie n'est en cours ; sinon le serveur répond pourquoi. Le salon d'avant est rétabli à la fin. Une mission se sauvegarde comme une autre partie et se reprend depuis le salon, bouton « Sauvegardes ».
- Client : écran « Campagne » du menu principal (`ui/CampaignList.svelte`, adresse `#campagne`), panneau d'objectifs en jeu, lieux et front sur la minicarte, repères sur le terrain.
- Lieux sur le terrain (`render/campaignSites.ts`, modèles `assets/models/nomades/campagne.ts`, test `packages/client/test/campaignSites.test.ts`) : visuel seulement, les unités passent au travers.
  - Borne gravée (mission 1), dont les gravures et la lanterne s'allument une fois lue ; deux piliers à étendard de part et d'autre d'un passage à atteindre (2, 3 et 8) ; trois yourtes autour de la soute d'un village (4) ; mât de halte (6) ; grand feu, qui brûle tant que le lieu est tenu (7). La mission 5 a déjà ses dépôts et ses épaves.
  - Le feu et le mât sont à 9 cases au nord du centre, pour laisser la place à l'Arche. Aperçu : `node tools/viewer/capture.mjs campagne`.

## Pour ajouter une mission

Carte et départs dans `cartes.rs`, mise en place et règle dans `missions.rs`, textes dans `campagne.ts`, puis un test qui la gagne et un test qui la perd dans `campagne_tests.rs`.

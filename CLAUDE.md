# Règles du projet

Lire docs/SPEC.md (index), puis les fichiers de docs/spec/ utiles à la tâche, avant toute tâche qui touche à l'architecture, au réseau ou à la simulation. Une règle nouvelle va dans le fichier de son thème.
Rust est installé par apt : `/usr/lib/rust-1.97/bin` (les scripts tools/*.mjs l'ajoutent au PATH).

## Simulation (dossier sim/)
- Jamais de f32 ni de f64 dans l'état de la partie : entiers ou virgule fixe.
- Jamais de HashMap ni de HashSet parcourus, jamais d'horloge, jamais d'aléatoire hors du générateur à graine de la partie.
- Les entités sont traitées par identifiant croissant.
- Pas d'instructions relaxed SIMD.

## Worktrees
- Dans un worktree, lancer npm run setup avant tout test ou outil : il relie le code partagé du worktree et compile la simulation. Aucune configuration Vitest ou Vite temporaire n'est nécessaire. Créer le worktree dans .claude/worktrees/ : ailleurs, les dépendances du dossier principal ne sont pas trouvées.

## Avant de terminer une tâche
- Ne jamais désactiver un test ou une règle de lint pour faire passer une modification.
- Tests lourds (la machine est partagée par plusieurs sessions) : seulement ceux que la modification concerne, une seule fois en fin de tâche, jamais relancés après une fusion sans conflit.
  - sim/ ou packages/shared/ modifiés : npm run test:determinism et npm run bench.
  - Règle de jeu, coût, recette ou code des bots modifiés : npm run test:ai aussi.
  - Client seul (interface, rendu) : ni test:ai, ni bench, ni test:determinism.
- Navigateur (tools/e2e-*.mjs, captures) : pas par défaut. Seulement si l'utilisateur le demande, ou si la modification touche aux shaders, aux matériaux, aux attributs de sommets ou au pipeline WebGPU, où aucun test Node ne voit d'erreur. Sinon, dire dans le compte rendu que l'affichage n'a pas été vu à l'écran.
  - Ne pas ajouter de scénario tools/e2e-*.mjs au dépôt : adapter un scénario existant dans un fichier temporaire hors du dépôt. Un nouveau scénario n'est versionné que si l'utilisateur le demande.
  - Un seul passage par tâche (deux si le premier a échoué à cause du script lui-même), toujours par tools/browser.mjs.

## Déploiement
- Après chaque tâche terminée, fusionnée dans master et poussée : npm run deploy depuis le dossier principal. Il vérifie lui-même qu'aucune partie n'est en cours, construit, redémarre le service et contrôle. S'il refuse (code 2, partie en cours), ne pas déployer : le dire dans le compte rendu, et c'est tout. Ne jamais attendre la fin de la partie, ni relancer le déploiement en boucle ou en arrière-plan : le prochain déploiement d'une autre tâche l'emportera. Ne jamais redémarrer le service à la main.

## Règles par dossier et recettes
- sim/CLAUDE.md, packages/client/CLAUDE.md, packages/server/CLAUDE.md : contrôles à lancer et pièges de chaque partie du code.
- .claude/skills/ : ajouter-contenu (unité, bâtiment, recherche, objet), generer-images (icônes, textures), comparer-perf, essai-navigateur.

## Modèles 3D
- Deux voies, voir docs/spec/rendu.md (« Modèles Sculta ») : des descriptions de pièces dans assets/models/, ou une source Sculta `assets/sculta/<clé>.sculta` exportée en GLB par `npm run sculta` (modèle de assets/models/ marqué `sculta: "<clé>"`, ses pièces servant de repli). Sculta : `sculta spec`, `sculta spec --topic …`.
- Jamais de sommets écrits à la main ni de fichier .glb ou .gltf versionné : les GLB sont produits par l'outil depuis les sources, à chaque construction.
- `npm run sculta -- --critique --apercu <clé>` (critique de Sculta, aperçu dans tools/viewer/captures/sculta/), puis vérifier le résultat avec npm run viewer:capture.

## Fichiers à ne pas lire
- target/, dist/, node_modules/, fichiers .wasm, .glb et .gltf.

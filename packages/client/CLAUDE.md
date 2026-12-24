# Client (packages/client)

Spécification : docs/spec/rendu.md (rendu, interface, sons, modèles 3D).

## Contrôles
- `npx tsc --noEmit -p packages/client/tsconfig.json` : aucune erreur ; n'en ajouter aucune. Types TSL du rendu : `THREE.Node<"float">`, `THREE.Node<"vec3">`… pour les paramètres (pas `ReturnType<typeof float>`, trop étroit).
- Les fichiers `.svelte` ne sont vérifiés par aucun outil de types (`test/svelteCompile.test.ts` les compile : il voit une erreur de syntaxe ou un identifiant déclaré deux fois, pas une erreur de type). Après avoir renommé ou retiré un champ ou une méthode, chercher ses usages dans `src/ui/*.svelte` et dans `tools/*.mjs` (les scénarios de navigateur lisent `window.__game.client`).
- `npm run test:js` et `npx eslint packages`.
- Navigateur : pas par défaut (règle à la racine) ; l'interface se teste dans Node en sortant sa logique des composants. Pas de nouveau scénario `tools/e2e-*.mjs` au dépôt. Marche à suivre, quand l'essai est justifié : skill `essai-navigateur`.

## Organisation
- `src/game/client.ts` garde la classe `GameClient` : ses champs et une ligne de délégation par méthode utilisée hors de la classe. Le code est dans `src/game/client*.ts`, un module par thème (réseau, simulation, vue, événements, souris, clavier, sélection, ordres, pose, bâtiments, minicarte), en fonctions qui reçoivent le client en premier paramètre (`c`, ou `gc` quand la fonction a déjà une variable `c`).
- Une méthode nouvelle : la fonction dans le module de son thème, et une délégation dans la classe seulement si l'interface, un test ou un scénario de `tools/` l'appelle. Les scénarios remplacent certaines méthodes du client (`send`, `cmd`, `onWorker`, `updateUi`, `queueUnit`) : les modules les appellent donc par `c.xxx()`, pas directement.
- `src/render/entities.ts` garde la classe `Entities` et `update`, qui enchaîne les passes de `src/render/entities/*.ts` (unités, bâtiments, fret, projectiles, épaves, repères, trappes). Les passes se partagent les compteurs de l'image par `FrameCtx` et les temporaires de `entities/common.ts`.
- Liste des modules : docs/spec/rendu.md. Un fichier qui dépasse 1 000 lignes se découpe de la même façon.

## Règles
- Le Worker (`src/game/worker.ts`) et `packages/shared` n'ont droit ni à l'horloge ni à l'aléatoire (ESLint le vérifie) : ils font tourner la simulation.
- Code exécuté à chaque image (`src/render/`) : pas d'allocation, de fermeture ni de copie de tableau dans les boucles par entité.
- Maillage instancié rempli à chaque image : l'envoyer par `sendInstances` / `sendRange` (`render/entities/common.ts`, seulement les instances dessinées), jamais `instanceMatrix.needsUpdate = true` seul (toute la capacité repart). Un maillage qui projette une ombre et peut être vide : `castShadow = count > 0`.
- Modèles : matériau partagé (`teamInstancedMesh`, voir rendu.md). Une valeur propre à une sorte d'entité passe par un uniforme lu dans le maillage (`onObjectUpdate`), jamais en constante dans le graphe : chaque valeur distincte ferait un shader de plus, compilé à la première apparition.
- Une animation liée au jeu suit le temps de la simulation (tick et fraction d'image), pas `performance.now()` : elle se fige en pause et se capture à un tick précis.
- Icônes : générées (skill `generer-images`), trouvées par clé (`src/ui/sprites.ts`). Une clé sans icône ou sans modèle garde un affichage de repli, sans erreur : rien ne signale l'oubli.
- Ce que le client lit de la simulation passe par `packages/shared/src/render.ts` (tampon de rendu) : un mot ajouté là a son double dans `sim/src/render.rs`.

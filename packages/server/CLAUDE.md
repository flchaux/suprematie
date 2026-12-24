# Serveur et bots (packages/server)

Spécification : docs/spec/bots.md (IA d'escarmouche), docs/spec/architecture.md (réseau, relais, salon).

## Contrôles
- Bots : `npm run test:ai` (d'abord une partie solo, un bot des Industriels seul sur la carte jusqu'à 240 minutes, qui doit faire toutes les recherches et produire chaque ressource au moins une fois, `--solo-games` ; puis parties entre IA : deux des Industriels, puis deux où la Souche fait équipe contre eux, `--souche-games`, et deux pour les Transhumants, `--transh-games`, puis quatre duels avec la faune normale contre un joueur passif, `--fauna-games`, où le bot doit arriver chez l'adversaire malgré les nids posés entre les deux départs, sans que la faune l'élimine (jalon « faune » : graine 8506 au niveau facile) ; sortie 1 si un jalon est manqué, dont « blindé », la première unité terrestre qui coûte de l'acier, ou si un module des Industriels reste plein avec un plan non fini, « plan gelé » ; `node tools/bench/ai-check.ts --games N --seed S` pour d'autres parties) et `node tools/bench/naval-check.ts --check` (marine, transports, débarquements).
- Les bots tirent leurs nombres d'un générateur à graine (`SkirmishAI.random`) : même graine, même partie. Pour un remaniement, les jalons doivent être identiques avant et après ; pour un changement de comportement, les comparer à ceux de master sur les mêmes graines.
- `npm run test:js` (tests dans `packages/server/test`) et `npx eslint packages`.
- `npx tsc --noEmit -p packages/server/tsconfig.json` : aucune erreur ; n'en ajouter aucune. Node exécute le TypeScript tel quel : sans ce contrôle, un appel à une fonction déplacée ou renommée ne casse qu'à l'exécution de la ligne en cause. À relancer après chaque fusion de master.
- `npm run bench` réécrit `tools/bench/last.json` : le restaurer avant le commit (`git checkout tools/bench/last.json`).

## À savoir
- `bots/ai.ts` garde l'état de l'IA et la boucle de décision ; le reste est en modules par thème, en fonctions qui reçoivent l'IA en premier paramètre (`engineers(ai, out)`, pas `ai.engineers(out)`). Liste des modules : docs/spec/bots.md.
- Les bots jouent les trois races : la Souche (`bots/souche/` : sa boucle de décision) et les Transhumants (`bots/transh/` : classe `TranshAI`, qui hérite de `SkirmishAI`), avec l'armée, la stratégie et le renseignement communs ; voir docs/spec/bots.md. Races qu'un bot sait jouer : `BOT_RACES` (`packages/shared/src/protocol.ts`).
- La vue d'un bot (`parseBotDump`, `packages/shared/src/render.ts`) ne liste pas les tapis.
- Une règle du jeu modifiée dans `sim/` peut changer ce que les bots construisent : un jalon manqué après un changement de simulation se corrige souvent ici, dans leur planification.
- Seuls les duels `--fauna-games` de `test:ai` se jouent avec la faune, qui est pourtant le réglage par défaut du salon : une règle de marche ou de combat des pelotons se vérifie aussi là (nids au milieu de chaque paire de départs).
- Le serveur n'héberge qu'une partie à la fois. Serveur de test : skill `essai-navigateur`.
- Mise en production : `npm run deploy` depuis le dossier principal (voir le CLAUDE.md de la racine).

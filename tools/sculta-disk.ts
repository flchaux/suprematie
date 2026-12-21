// Modèles Sculta lus sur le disque, pour les outils lancés par Node et les tests (le client passe par
// packages/client/src/models/scultaLoad.ts), à côté de tools/sculta.mjs qui écrit ces fichiers. Rend les clés
// enregistrées ; aucune si `npm run sculta` n'a pas été lancé.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { registerSculta, scultaFileKey } from "../packages/client/src/models/sculta.ts";

/** Dossier des GLB exportés (tools/sculta.mjs). */
export const SCULTA_OUT = fileURLToPath(new URL("../packages/client/src/assets/sculta/", import.meta.url));

export function loadScultaFromDisk(dir = SCULTA_OUT): string[] {
  if (!existsSync(dir)) return [];
  const keys: string[] = [];
  for (const f of readdirSync(dir).sort()) {
    const k = scultaFileKey(f);
    if (!k || k.lo) continue;
    const lo = join(dir, k.key + ".lo.glb");
    registerSculta(k.key, readFileSync(join(dir, f)), existsSync(lo) ? readFileSync(lo) : null);
    keys.push(k.key);
  }
  return keys;
}

// Accès sans code : seuls le visualiseur de modèles en ligne (/visualiseur) et le wiki (/wiki, voir docs/spec/rendu.md) sont publics, avec ce
// qu'ils chargent (code et images du client construits dans /assets/, simulation). Le salon, les parties, les API, les
// sauvegardes et les replays restent derrière le code d'invitation.
import { posix } from "node:path";

const PUBLIC_FILES = new Set(["/visualiseur", "/visualiseur/", "/visualiseur.html", "/wiki", "/wiki/", "/wiki.html", "/sim.wasm"]);

/** Chemin (déjà décodé) servi sans code d'invitation. */
export function publicPath(path: string): boolean {
  const p = posix.normalize(path);
  return PUBLIC_FILES.has(p) || (p.startsWith("/assets/") && p.length > "/assets/".length);
}

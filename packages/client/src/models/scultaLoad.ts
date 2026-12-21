// Chargement des modèles Sculta dans le client (jeu, visualiseurs) : les GLB exportés par `npm run sculta` dans
// src/assets/sculta/ sont empaquetés par Vite comme les textures, puis lus et enregistrés (models/sculta.ts). À part de
// models/sculta.ts : `import.meta.glob` n'existe que sous Vite (les outils lancés par Node lisent le disque,
// tools/sculta-disk.ts).
import { registerSculta, scultaFileKey } from "./sculta.ts";

/** Fichiers exportés présents à la construction du client (aucun : `npm run sculta` n'a pas été lancé). */
const files = import.meta.glob("../assets/sculta/*.glb", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

let loading: Promise<string[]> | null = null;

/**
 * Charge tous les modèles Sculta du client (une fois). À attendre avant de construire les modèles (création des
 * maillages du jeu, du visualiseur) : un modèle construit avant reste sur ses pièces. Un fichier en échec est signalé
 * dans la console et laissé de côté : son modèle garde ses pièces. Rend les clés chargées.
 */
export function loadScultaModels(): Promise<string[]> {
  loading ??= (async () => {
    const byKey = new Map<string, { hi?: string; lo?: string }>();
    for (const [path, url] of Object.entries(files)) {
      const k = scultaFileKey(path);
      if (!k) continue;
      const e = byKey.get(k.key) ?? {};
      e[k.lo ? "lo" : "hi"] = url;
      byKey.set(k.key, e);
    }
    const fetchBytes = async (url: string) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url} : ${r.status}`);
      return r.arrayBuffer();
    };
    const done: string[] = [];
    await Promise.all(
      [...byKey].map(async ([key, e]) => {
        if (!e.hi) return;
        try {
          const [hi, lo] = await Promise.all([fetchBytes(e.hi), e.lo ? fetchBytes(e.lo).catch(() => null) : null]);
          registerSculta(key, hi, lo);
          done.push(key);
        } catch (err) {
          console.warn(`modèle Sculta ${key} indisponible : repli sur ses pièces`, err);
        }
      }),
    );
    return done.sort();
  })();
  return loading;
}

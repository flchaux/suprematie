// Exporte les modèles Sculta : chaque source assets/sculta/<clé>.sculta devient packages/client/src/assets/sculta/<clé>.glb
// (vue de près) et <clé>.lo.glb (version allégée), que le client charge (packages/client/src/models/sculta.ts).
//   npm run sculta                       tout exporter (aussi lancé par npm run setup, npm run build et npm run deploy)
//   npm run sculta -- art_porte art_ver   seulement ces modèles
//   npm run sculta -- --critique          contrôle de facture de Sculta (sortie 1 au moindre avertissement, hors
//                                         remarques d'assemblage : voir ASSEMBLY)
//   npm run sculta -- --apercu            aperçu de Sculta (vue iso) dans tools/viewer/captures/sculta/<clé>.png
//
// Avant chaque source sont posés `D = 1` (de près) ou `D = 0.4` (de loin), puis assets/sculta/_commun.sculta (matières
// et formes partagées). Une source règle ses nombres de côtés et de détails sur D : `segs=round(48*D)`.
// Les GLB ne sont pas versionnés : ils se refont à chaque construction depuis les sources (voir docs/spec/rendu.md).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(root, "assets/sculta");
const OUT = join(root, "packages/client/src/assets/sculta");
const PREVIEW = join(root, "tools/viewer/captures/sculta");
/**
 * Remarques de la critique de Sculta admises : elles visent les pièces à imprimer ou à usiner. Un modèle de jeu est un
 * assemblage de pièces qui se recouvrent, comme ceux du générateur en pièces (coques séparées dans une même matière,
 * pièces qui s'interpénètrent).
 */
const ASSEMBLY = new Set(["FLOATING_SHELL", "PART_INTERSECTION"]);
/** Détail de la version de près et de la version allégée (scalaire `D` des sources). */
const DETAIL = { hi: 1, lo: 0.4 };

const args = process.argv.slice(2);
const critique = args.includes("--critique");
const apercu = args.includes("--apercu");
const only = args.filter((a) => !a.startsWith("--"));

let loadSculta;
try {
  ({ loadSculta } = await import("sculta-3d"));
} catch {
  console.error("Sculta introuvable (paquet sculta-3d) : lancer « npm install » dans le dossier principal.");
  process.exit(1);
}
const engine = await loadSculta();

if (!existsSync(SRC)) {
  console.log("Aucune source Sculta (assets/sculta/).");
  process.exit(0);
}
const common = existsSync(join(SRC, "_commun.sculta")) ? readFileSync(join(SRC, "_commun.sculta"), "utf8") : "";
const sources = readdirSync(SRC)
  .filter((f) => f.endsWith(".sculta") && !f.startsWith("_"))
  .map((f) => basename(f, ".sculta"))
  .sort();
for (const k of only) if (!sources.includes(k)) {
  console.error(`Pas de source assets/sculta/${k}.sculta.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });

/** Évalue une source à un détail donné ; rend la session (à libérer). Les numéros de ligne des erreurs sont ceux du fichier. */
function evaluate(key, detail) {
  const head = `D = ${detail}\n` + common + "\n";
  const offset = head.split("\n").length - 1;
  const code = head + readFileSync(join(SRC, key + ".sculta"), "utf8");
  const session = engine.createSession();
  let obs;
  try {
    obs = session.eval(code);
  } catch (e) {
    session.free();
    const msg = String(e.message ?? e).replace(/line (\d+)/g, (_, n) => (Number(n) > offset ? `${key}.sculta:${Number(n) - offset}` : `_commun.sculta:${Number(n) - 1}`));
    throw new Error(msg);
  }
  if (!obs.ok) {
    session.free();
    throw new Error(obs.text);
  }
  return { session, obs };
}

let failed = 0;
let warned = 0;
const t0 = performance.now();
for (const key of only.length ? only : sources) {
  try {
    const hi = evaluate(key, DETAIL.hi);
    const tris = Object.values(hi.obs.parts).reduce((n, p) => n + p.tris, 0);
    writeFileSync(join(OUT, key + ".glb"), hi.session.exportSceneBytes("glb"));
    if (apercu) {
      mkdirSync(PREVIEW, { recursive: true });
      writeFileSync(join(PREVIEW, key + ".png"), hi.session.exportScenePngBytes(768, "iso"));
    }
    let report = "";
    if (critique) {
      const lint = hi.session.lint();
      const kept = lint.findings.filter((f) => !ASSEMBLY.has(f.code));
      warned += kept.filter((f) => f.severity === "warn").length;
      const tolerated = lint.findings.length - kept.length;
      report = (kept.length ? "\n" + kept.map((f) => `    [${f.severity}] ${f.part} ${f.code} : ${f.message}`).join("\n") : " ; critique : rien à redire") + (tolerated ? ` (${tolerated} remarque(s) d'assemblage admises)` : "");
    }
    for (const w of hi.obs.warnings ?? []) report += `\n    [avertissement] ${w}`;
    hi.session.free();
    const lo = evaluate(key, DETAIL.lo);
    const trisLo = Object.values(lo.obs.parts).reduce((n, p) => n + p.tris, 0);
    writeFileSync(join(OUT, key + ".lo.glb"), lo.session.exportSceneBytes("glb"));
    lo.session.free();
    console.log(`${key} : ${tris} triangles de près, ${trisLo} de loin${report}`);
  } catch (e) {
    failed++;
    // un export en échec ne laisse pas d'ancien fichier : le jeu reprend le modèle en pièces
    rmSync(join(OUT, key + ".glb"), { force: true });
    rmSync(join(OUT, key + ".lo.glb"), { force: true });
    console.error(`${key} : échec — ${e.message}`);
  }
}
// fichiers dont la source a disparu
if (!only.length) {
  for (const f of readdirSync(OUT)) {
    const k = f.replace(/(\.lo)?\.glb$/, "");
    if (f.endsWith(".glb") && !sources.includes(k)) rmSync(join(OUT, f));
  }
}
console.log(`Sculta : ${(only.length || sources.length) - failed} modèle(s) exporté(s) en ${Math.round(performance.now() - t0)} ms vers packages/client/src/assets/sculta/.`);
if (failed) process.exit(1);
if (critique && warned) {
  console.error(`Critique : ${warned} avertissement(s).`);
  process.exit(1);
}

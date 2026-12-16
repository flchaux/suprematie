// Sauvegardes de parties : état complet de la simulation (instantané), état interne des IA, ordres
// déjà émis mais pas encore exécutés, et ordres passés (pour que le replay final couvre toute la partie).
// Deux fichiers par sauvegarde dans data/saves : <id>.sav (JSON compressé) et <id>.meta.json (résumé
// affiché dans le salon, lu sans décompresser la sauvegarde).
// Sauvegardes automatiques : un roulement par partie (identifiant auto-<début de la partie>-<tick>), dont on
// garde les AUTOSAVES_PER_GAME plus récentes ; voir docs/spec/processus.md.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync, renameSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { join } from "node:path";
import type { LobbyPlayer, SaveMeta, StatSample } from "@supreme/shared";
import { validColor } from "@supreme/shared";

export interface SaveData {
  version: 1;
  meta: SaveMeta;
  params: number[];
  /** instantané de la simulation (base64) */
  snapshot: string;
  /** état interne de chaque IA (base64) */
  bots: { slot: number; state: string }[];
  /** ordres émis pour des ticks futurs */
  pending: { tick: number; player: number; cmd: number[] }[];
  /** ordres passés (replay) */
  replay: [number, number[]][];
  /** relevés statistiques (absent des sauvegardes plus anciennes) */
  stats?: StatSample[];
}

/**
 * Places du salon d'une sauvegarde chargée : composition, équipes, races et couleurs de la partie sauvegardée (une
 * sauvegarde d'avant le choix des couleurs n'en a pas : chacun reprend celle de sa place, comme alors). Les humains
 * sont à reprendre (`savedName`), les bots sont présents.
 */
export function lobbyPlayersFromSave(meta: SaveMeta): LobbyPlayer[] {
  return meta.players.map((p, i) => ({
    slot: i,
    name: p.name,
    bot: p.bot,
    personality: p.personality,
    aix: p.aix,
    level: p.level,
    team: p.team,
    race: p.race ?? 0,
    ...(validColor(p.color) ? { color: p.color } : {}),
    connected: p.bot,
    host: false,
    ...(p.bot ? {} : { savedName: p.name }),
  }));
}

const ID_RE = /^[a-z0-9-]{1,80}$/;
export const validSaveId = (id: unknown): id is string => typeof id === "string" && ID_RE.test(id);

export function writeSave(dir: string, data: SaveData): void {
  mkdirSync(dir, { recursive: true });
  const id = data.meta.id;
  if (!validSaveId(id)) throw new Error("identifiant de sauvegarde invalide");
  // écriture atomique de chaque fichier : fichier temporaire puis renommage (une coupure n'abîme rien)
  writeAtomic(join(dir, `${id}.sav`), gzipSync(JSON.stringify(data), { level: 6 }));
  writeAtomic(join(dir, `${id}.meta.json`), JSON.stringify(data.meta));
}

function writeAtomic(file: string, content: string | Buffer): void {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, content);
  renameSync(tmp, file);
}

export function readSave(dir: string, id: string): SaveData | null {
  if (!validSaveId(id)) return null;
  const f = join(dir, `${id}.sav`);
  if (!existsSync(f)) return null;
  try {
    const d = JSON.parse(gunzipSync(readFileSync(f)).toString("utf8")) as SaveData;
    return d.version === 1 ? d : null;
  } catch {
    return null;
  }
}

export function listSaves(dir: string): SaveMeta[] {
  if (!existsSync(dir)) return [];
  const out: SaveMeta[] = [];
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".meta.json")) continue;
    const id = f.slice(0, -10);
    if (!existsSync(join(dir, `${id}.sav`))) continue;
    try {
      out.push(JSON.parse(readFileSync(join(dir, f), "utf8")) as SaveMeta);
    } catch {
      // résumé illisible : ignoré
    }
  }
  // la plus récente en premier ; à la même date (même milliseconde), la plus avancée
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt) || b.tick - a.tick);
}

export function readSaveMeta(dir: string, id: string): SaveMeta | null {
  if (!validSaveId(id)) return null;
  return listSaves(dir).find((m) => m.id === id) ?? null;
}

export function deleteSave(dir: string, id: string): void {
  if (!validSaveId(id)) return;
  for (const f of [`${id}.sav`, `${id}.meta.json`]) if (existsSync(join(dir, f))) unlinkSync(join(dir, f));
}

// ---------- Sauvegardes automatiques : roulement par partie ----------
/** sauvegardes automatiques gardées pour une partie (la nouvelle remplace la plus ancienne) */
export const AUTOSAVES_PER_GAME = 3;
/** parties dont on garde les sauvegardes automatiques (les plus récentes) */
export const AUTOSAVE_GAMES = 5;

const GROUP_RE = /^auto-\d{14}/;
/**
 * Partie d'une sauvegarde automatique : « auto-<14 chiffres> », début de l'identifiant. Une ancienne sauvegarde
 * automatique unique (« auto-<14 chiffres> », d'avant le roulement) est la première de sa partie.
 */
export function autoGroup(id: string): string {
  return GROUP_RE.exec(id)?.[0] ?? id;
}
/** Identifiant d'une sauvegarde automatique de la partie `group` au tick `tick`. */
export function autosaveId(group: string, tick: number): string {
  return `${group}-${tick}`;
}

/** Sauvegardes automatiques de la partie `group`, la plus récente en premier. */
export function autosavesOf(dir: string, group: string): SaveMeta[] {
  return listSaves(dir).filter((m) => m.auto && autoGroup(m.id) === group);
}

/**
 * Roulement : garde les `perGame` sauvegardes automatiques les plus récentes de chaque partie, et celles des
 * `games` parties sauvegardées le plus récemment.
 */
export function pruneAutosaves(dir: string, perGame = AUTOSAVES_PER_GAME, games = AUTOSAVE_GAMES): void {
  const seen = new Map<string, number>();
  for (const m of listSaves(dir)) {
    if (!m.auto) continue;
    const g = autoGroup(m.id);
    const n = seen.get(g);
    if (n === undefined && seen.size >= games) deleteSave(dir, m.id);
    else if ((n ?? 0) >= perGame) deleteSave(dir, m.id);
    else seen.set(g, (n ?? 0) + 1);
  }
}

/**
 * Reprise après un redémarrage du service pendant une partie : la sauvegarde automatique la plus récente de la
 * partie qui se lit correctement, sinon la suivante ; à défaut, la sauvegarde `from` d'où la partie avait repris.
 */
export function resumeSave(dir: string, group: string, from?: string | null): SaveData | null {
  const ids = autosavesOf(dir, group).map((m) => m.id);
  if (from && !ids.includes(from)) ids.push(from);
  for (const id of ids) {
    const d = readSave(dir, id);
    if (d) return d;
  }
  return null;
}

/** Partie en cours, notée au lancement et effacée à la fin : trouvée au démarrage, le service s'est arrêté pendant la partie. */
export interface RunningGame {
  /** partie des sauvegardes automatiques (autoGroup) */
  group: string;
  /** sauvegarde d'où la partie avait repris */
  from: string | null;
}
const RUNNING = "partie-en-cours.json";
export function markRunning(dir: string, r: RunningGame): void {
  mkdirSync(dir, { recursive: true });
  writeAtomic(join(dir, RUNNING), JSON.stringify(r));
}
export function clearRunning(dir: string): void {
  if (existsSync(join(dir, RUNNING))) unlinkSync(join(dir, RUNNING));
}
export function readRunning(dir: string): RunningGame | null {
  try {
    const r = JSON.parse(readFileSync(join(dir, RUNNING), "utf8")) as RunningGame;
    return typeof r.group === "string" ? r : null;
  } catch {
    return null;
  }
}

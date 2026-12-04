// Accès commun à l'API d'images d'OpenAI pour tools/sprites/generate.mjs et tools/textures/generate.mjs.
// La clé vient de la variable OPENAI_API_KEY ou, à défaut, du fichier .env à la racine du dossier
// principal (non versionné, lu aussi depuis un worktree) ; elle n'est jamais affichée.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * La clé de l'API, ou arrêt du script si elle manque. Une variable OPENAI_API_KEY déjà posée l'emporte ;
 * sinon le .env de la racine du worktree, puis celui du dossier principal, est chargé
 * (`process.loadEnvFile`, qui n'écrase pas une variable existante).
 */
export function apiKey() {
  if (!process.env.OPENAI_API_KEY) {
    const repo = dirname(dirname(fileURLToPath(import.meta.url)));
    const roots = [repo];
    try {
      const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: repo, encoding: "utf8" }).trim();
      roots.push(dirname(common));
    } catch {
      // pas de git : seule la racine du dépôt compte
    }
    for (const root of roots) {
      const file = join(root, ".env");
      if (existsSync(file)) process.loadEnvFile(file);
      if (process.env.OPENAI_API_KEY) break;
    }
  }
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    console.error("OPENAI_API_KEY manquante (ni variable d'environnement, ni fichier .env à la racine du dossier principal)");
    process.exit(1);
  }
  return key;
}

/**
 * Modèle par défaut. gpt-image-1.5 et gpt-image-1 ont été retirés (« le modèle n'existe pas ») ;
 * gpt-image-2 refuse les fonds transparents ; gpt-image-2.5-flare les gère (icônes des géants de la
 * Souche, décembre 2026). Un autre se choisit avec --model.
 */
export const DEFAULT_MODEL = "gpt-image-2.5-flare";

/**
 * Vérifie, avant toute génération, que la clé est acceptée et que `model` existe sur le compte. Sinon,
 * affiche les modèles d'images disponibles et arrête le script : aucune image n'est demandée pour rien.
 * La liste des modèles ne coûte rien.
 */
export async function checkModel(key, model) {
  let body;
  try {
    const res = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
    body = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error(`API d'OpenAI : ${body.error?.message ?? res.status}`);
      process.exit(1);
    }
  } catch (e) {
    console.error(`API d'OpenAI injoignable : ${e.message}`);
    process.exit(1);
  }
  const ids = (body.data ?? []).map((m) => m.id);
  if (!ids.includes(model)) {
    const images = ids.filter((id) => /image|dall-e/i.test(id)).sort();
    console.error(`Modèle « ${model} » absent du compte. Modèles d'images disponibles : ${images.join(", ") || "aucun"}.`);
    console.error("Choisir avec --model <nom>, ou changer DEFAULT_MODEL dans tools/openai-images.mjs.");
    process.exit(1);
  }
}

/** Erreur qu'un nouvel essai ne corrigera pas (requête refusée) : toutes les 4xx sauf 429 (trop de requêtes). */
export const isFinal = (status) => status >= 400 && status < 500 && status !== 429;

// Rendu des entités : préparation des modèles en tâche de fond (render/warmUp.ts), pour que la première apparition d'une sorte
// d'entité ne fige pas l'image. Un modèle aux milliers de pièces (`Model.simpleAo` : vaisseau amiral, cuirassé stellaire) avance
// par étapes de quelques millisecondes (models/steps.ts) ; les autres se construisent d'un trait.
import { buildModelSteps, unitSize } from "../../models/generator.ts";
import { UNIT_MODELS } from "../../../../../assets/models/units.ts";
import type { Entities } from "../entities.ts";
import { inBackground } from "../warmUp.ts";
import type { KindMesh } from "./kindMesh.ts";

/** Prépare les modèles `all` qui ne sont pas encore apparus, sauf le vaisseau amiral (warmFlagship). */
export function warmModels(e: Entities, all: KindMesh[]): void {
  const flagship = e.unitMeshes[e.flagshipKind];
  inBackground(all.filter((km) => km !== flagship).map((km) => () => {
    const def = e.data.units[e.unitMeshes.indexOf(km)];
    const model = def && UNIT_MODELS[def.key];
    // (lire son échelle construit un modèle d'un trait)
    return model?.simpleAo ? km.warm(buildModelSteps(model, unitSize(def))) : (km.scale, null);
  }));
}

/** Prépare le vaisseau amiral des Anciens et la coque de son bouclier (vrai : c'est lancé). Demandé dès qu'un joueur des Anciens
 * est dans la partie. */
export function warmFlagship(e: Entities): boolean {
  const kind = e.flagshipKind;
  const km = e.unitMeshes[kind];
  const def = e.data.units[kind];
  const model = def && UNIT_MODELS[def.key];
  if (km && model) inBackground([() => km.warm(buildModelSteps(model, unitSize(def))), () => (e.hulls.surface(kind, km), null)]);
  return true;
}

// Son de chaque arme, tiré de sa définition : la famille de projectile, sauf le corps-à-corps de la Souche, qui
// claque comme des mandibules d'insecte au lieu de mordre comme une bête (faune, Mâtin, bélier).
import { RACE_SOUCHE, type GameData } from "@supreme/shared";
import { PROJ_MANDIBLE } from "./synth.ts";
import type { WeaponSound } from "./sound.ts";

const BITE = 12;
const cache = new WeakMap<GameData, WeaponSound[]>();

/** Sons des armes du jeu, dans l'ordre de `data.weapons` (calculés une fois par jeu de données). */
export function weaponSounds(data: GameData): WeaponSound[] {
  let list = cache.get(data);
  if (list) return list;
  const souche = new Set<number>();
  const others = new Set<number>();
  for (const u of data.units) for (const w of u.weapons) (u.race === RACE_SOUCHE ? souche : others).add(w);
  list = data.weapons.map((w, i) => (w.proj === BITE && souche.has(i) && !others.has(i) ? { ...w, proj: PROJ_MANDIBLE } : w));
  cache.set(data, list);
  return list;
}

// Liaison d'une origine vers une destination refusée, ou faite mais en attente (train ou drone de fret, train blindé,
// porte de transit, terrier, anneaux de transport, saut hyperespace, téléportation) : le message qui dit au joueur
// pourquoi. La simulation envoie l'événement EV.LINK_FAILED (sim/src/liaisons.rs) ; clientEvents.ts l'affiche,
// clientOrders.ts reprend le cas « ce n'est pas la bonne cible » sans attendre la simulation (le mode reste ouvert).
import { BClass, LINK_FAIL, LINK_MECH, LINK_WAIT } from "@supreme/shared";

/** Mots d'une mécanique : sujet du message, échec et réussite (accordés), départ, arrivée, cible à cliquer. */
interface MechWords {
  what: string;
  fail: string;
  ok: string;
  here: string;
  there: string;
  pick: string;
  /** la destination peut être à un allié */
  allies: boolean;
  /** bâtiment de la Souche : il pousse au lieu d'être en chantier */
  grows: boolean;
}

const TRAIN: MechWords = { what: "Train", fail: "non ajouté", ok: "ajouté", here: "cette gare", there: "la gare d'arrivée", pick: "cliquez une autre gare, la vôtre ou celle d'un allié", allies: true, grows: false };

const WORDS: Record<number, MechWords> = {
  [LINK_MECH.TRAIN]: TRAIN,
  [LINK_MECH.DRONE]: { ...TRAIN, what: "Drone de fret", here: "cet héliport", there: "l'héliport d'arrivée", pick: "cliquez un autre héliport, le vôtre ou celui d'un allié" },
  [LINK_MECH.ARMORED]: { ...TRAIN, what: "Train blindé" },
  [LINK_MECH.GATE]: { what: "Porte de transit", fail: "non reliée", ok: "reliée", here: "cette porte", there: "la porte d'arrivée", pick: "cliquez une autre de vos portes de transit", allies: false, grows: false },
  [LINK_MECH.BURROW]: { what: "Terrier", fail: "non relié", ok: "relié", here: "ce terrier", there: "le terrier de sortie", pick: "cliquez un autre de vos terriers", allies: false, grows: true },
  [LINK_MECH.RINGS]: { what: "Transfert", fail: "impossible", ok: "lancé", here: "cette plateforme", there: "la plateforme d'arrivée", pick: "cliquez une autre de vos plateformes d'anneaux de transport", allies: false, grows: false },
  [LINK_MECH.JUMP]: { what: "Saut hyperespace", fail: "impossible", ok: "lancé", here: "le croiseur", there: "la balise", pick: "cliquez une de vos balises d'hyperespace", allies: false, grows: false },
  [LINK_MECH.TELEPORT]: { what: "Téléportation", fail: "impossible", ok: "lancée", here: "le commandant", there: "la destination", pick: "cliquez la destination", allies: false, grows: false },
};

/** Secondes (arrondies au-dessus) de `ticks` ticks de simulation (20 par seconde). */
const secs = (ticks: number) => Math.max(1, Math.ceil(ticks / 20));

/**
 * Texte du message. `itemName` : nom d'un objet ; `near` : rayon (cases) des dépôts qui paient un véhicule
 * (NEAR_SUPPLY, `data.depot.near`).
 */
export function linkFailText(why: number, mech: number, detail: number, itemName: (i: number) => string | undefined, near = 30): string {
  const m = WORDS[mech] ?? TRAIN;
  const no = `${m.what} ${m.fail} : `;
  const unfinished = m.grows ? "pousse encore" : "est encore en chantier";
  switch (why) {
    case LINK_FAIL.NOT_TARGET:
      return `${m.what} : ${m.pick}`;
    case LINK_FAIL.SRC_BUILDING:
      return `${no}${m.here} ${unfinished}`;
    case LINK_FAIL.DST_BUILDING:
      return `${no}${m.there} ${unfinished}`;
    case LINK_FAIL.FOREIGN:
      return `${no}${m.there} ${m.allies ? "n'est ni à vous ni à un allié" : "n'est pas à vous"}`;
    case LINK_FAIL.FULL:
      return mech === LINK_MECH.DRONE
        ? `${no}${detail} drones partent déjà de cet héliport, c'est le maximum`
        : `${no}${detail} trains partent déjà de cette gare (trains blindés compris), c'est le maximum`;
    case LINK_FAIL.COST: {
      // stocks qui paient : dépôts et soute du robot de commandement (demandes comprises) à moins de `near` cases,
      // réseau des relais (sim : drones::pay_at_station)
      const item = itemName(detail & 0xff)?.toLowerCase() ?? "un objet";
      return `${no}il manque ${detail >> 8} × ${item} à moins de ${near} cases de ${m.here} (dépôts, soute du robot de commandement, réseau de ses relais)`;
    }
    case LINK_FAIL.UNIT_CAP:
      return `${no}plafond de ${detail} unités atteint (chaque voiture compte pour une unité)`;
    case LINK_FAIL.WAITS:
      return `${m.what} ${m.ok}, mais ${waitText(detail)}`;
    case LINK_FAIL.RECHARGE:
      return mech === LINK_MECH.RINGS
        ? `${no}les anneaux se rechargent encore ${secs(detail)} s`
        : `${no}${m.here} se recharge encore ${secs(detail)} s`;
    case LINK_FAIL.UNPOWERED:
      return `${no}${detail === 1 ? m.here : m.there} n'est pas alimentée`;
    case LINK_FAIL.BUSY:
      return `${no}les anneaux de ${detail === 1 ? m.here : m.there} sont déjà en marche`;
    case LINK_FAIL.TOO_FAR:
      return `${no}${m.there} est à ${detail & 0xffff} cases (${detail >> 16} au plus${mech === LINK_MECH.RINGS ? " ; au-delà, il faut une porte de transit" : ""})`;
    case LINK_FAIL.BROKEN:
      return `${no}le moteur hyperespace du croiseur est hors service`;
    case LINK_FAIL.GONE:
      return `${no}${m.there} a été détruite`;
    default:
      return `${m.what} ${m.fail}`;
  }
}

/** Liaison faite mais en attente : ce qui manque, et ce qui se passe en attendant (LINK_WAIT). */
function waitText(detail: number): string {
  switch (detail) {
    case LINK_WAIT.NO_RAIL_SRC:
      return "aucun rail terminé ne touche cette gare : il attend à quai";
    case LINK_WAIT.NO_RAIL_DST:
      return "aucun rail terminé ne touche la gare d'arrivée : il attend à quai";
    case LINK_WAIT.OFF_NET:
      return "ce terrier n'est sur aucun réseau de racines : il reste fermé";
    case LINK_WAIT.OTHER_NET:
      return "le terrier de sortie n'est pas sur le même réseau de racines : il reste fermé";
    case LINK_WAIT.GROWING:
      return "le terrier de sortie pousse encore : il s'ouvrira ensuite";
    default:
      return "aucune voie terminée ne relie les deux gares : il attend à quai";
  }
}

/** Bâtiment vu par le client : classe (BClass) et clé. */
export interface LinkEnd { ref: number; cls: number; key: string }

/** Mécanique d'une liaison qui part du bâtiment `src` (mode « link » ou « transfer ») ; null s'il n'en a pas. */
export function sourceMech(src: LinkEnd): number | null {
  switch (src.cls) {
    case BClass.Station: return LINK_MECH.TRAIN;
    case BClass.CargoPad: return LINK_MECH.DRONE;
    case BClass.Gate: return src.key === "burrow" ? LINK_MECH.BURROW : LINK_MECH.GATE;
    case BClass.Transfer: return LINK_MECH.RINGS;
    default: return null;
  }
}

/**
 * Le clic sur `target` (null : aucun bâtiment) vise-t-il le bon type de bâtiment pour une liaison partie de `src` ?
 * Une gare (un héliport) cliquée sur elle-même retire ses véhicules : c'est permis. Le reste (chantier, propriétaire,
 * distance, énergie) est vérifié par la simulation.
 */
export function targetFits(src: LinkEnd, target: LinkEnd | null): boolean {
  // anneaux des Anciens : vers une autre plateforme, ou vers l'aire de pose de la Cité posée (sim/src/liaisons.rs)
  if (src.key === "l_anneaux" && target?.key === "cite_dock") return true;
  if (!target || target.cls !== src.cls) return false;
  const mech = sourceMech(src);
  if (mech === LINK_MECH.TRAIN || mech === LINK_MECH.DRONE) return true;
  if (target.ref === src.ref) return false;
  // une porte de transit ne se relie qu'à une porte, un terrier qu'à un terrier
  return (src.key === "burrow") === (target.key === "burrow");
}

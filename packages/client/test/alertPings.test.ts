// Pings d'alerte de la minicarte (game/alertPings.ts) : naissance depuis les événements de la simulation (les mêmes
// que les messages et les annonces vocales, dans clientEvents.ts), regroupement par zone et par délai, durée de vie,
// brouillard de guerre, alliés et spectateur. Faux client minimal, sans affichage.
import { describe, it, expect, vi, beforeEach } from "vitest";

const messages: { text: string; kind: string; at?: { x: number; z: number } }[] = [];
vi.mock("../src/audio/sound.ts", () => ({ sfx: new Proxy({}, { get: () => () => {} }) }));
vi.mock("../src/audio/voice.ts", () => ({ say: () => {} }));
const ui = { me: 0, spectator: false, fog: true, names: [] as string[], race: 0 };
vi.mock("../src/game/state.svelte.ts", () => ({ ui, pushMessage: (text: string, kind = "info", at?: { x: number; z: number }) => messages.push({ text, kind, at }) }));
vi.mock("../src/game/keys.svelte.ts", () => ({ keyOf: () => "Espace" }));

const { handleEvents } = await import("../src/game/clientEvents.ts");
const { AlertPings, ALERT_PING_TICKS, ALERT_GAP, ALERT_ZONE, pingLook } = await import("../src/game/alertPings.ts");
const { EV, WORM_PHASE, INVASION_PHASE, ORE_LOW_FLAG, ATTACKED_COMMANDER, ATTACKED_HOME } = await import("@supreme/shared");
const TILE = 256;

/** Image au tick donné ; `vis` : grille de vision 16 × 16 (cellules de 4 cases), tout vu par défaut. */
function frame(tick: number, events: number[][], players = [{ team: 0 }, { team: 1 }], vis?: Uint8Array) {
  return { tick, buf: new Int32Array(events.flat()), nEvents: events.length, eventOff: 0, vis: vis ?? new Uint8Array(256).fill(1), visW: 16, players } as never;
}

function client() {
  return {
    scene: { target: { x: 32, z: 32 }, distance: 40, project: () => false, entities: undefined, addMarker: () => {} },
    map: { size: 64, heights: new Float32Array(65 * 65), spots: [{ kind: 0 }] },
    data: { weapons: [], buildings: [], units: [], techs: [], items: [{ name: "Fer" }] },
    canvasEl: null,
    journal: { version: 0, unread: 0, markRead: () => {}, add: (_e: unknown) => {} },
    alertPings: new AlertPings(),
    alertPos: null as { x: number; z: number } | null,
    lastBaseHit: -1e9, lastCmdHit: -1e9, lastAllyHit: -1e9, lastOreVoice: -1e9, lastWormVoice: -1e9, lastInvasionVoice: -1e9,
    powerWasLow: false, lastPowerAlert: -1e9,
  };
}
type C = ReturnType<typeof client>;
const run = (c: C, f: unknown) => handleEvents(c as never, f as never);
const kinds = (c: C) => c.alertPings.list.map((p) => [p.kind, p.x, p.z]);

beforeEach(() => {
  messages.length = 0;
  ui.me = 0;
  ui.spectator = false;
  ui.fog = true;
});

describe("naissance d'un ping", () => {
  it("une unité ou un bâtiment du joueur touché : ping rouge d'attaque à cet endroit, qui devient la dernière alerte", () => {
    const c = client();
    run(c, frame(100, [[EV.ATTACKED, 0, 10 * TILE, 20 * TILE, 0]]));
    expect(kinds(c)).toEqual([["attack", 10, 20]]);
    expect(c.alertPos).toEqual({ x: 10, z: 20 });
    // la notification porte le lieu : un clic dessus y mène la caméra
    expect(messages.find((m) => m.kind === "alert")?.at).toEqual({ x: 10, z: 20 });
  });

  it("commandant touché : ping d'attaque aussi", () => {
    const c = client();
    run(c, frame(100, [[EV.ATTACKED, 0, 40 * TILE, 40 * TILE, 1]]));
    expect(kinds(c)).toEqual([["attack", 40, 40]]);
  });

  it("allié touché chez lui : ping orange et message ; ennemi touché : rien", () => {
    const c = client();
    const players = [{ team: 0 }, { team: 0 }, { team: 1 }];
    run(c, frame(100, [[EV.ATTACKED, 1, 5 * TILE, 5 * TILE, ATTACKED_HOME], [EV.ATTACKED, 2, 50 * TILE, 50 * TILE, ATTACKED_HOME]], players));
    expect(kinds(c)).toEqual([["ally", 5, 5]]);
    expect(messages.some((m) => m.text.includes("est attaqué"))).toBe(true);
  });

  it("allié touché loin de ses bâtiments (c'est lui qui attaque) : ni ping, ni message, ni journal", () => {
    const c = client();
    const noted: unknown[] = [];
    c.journal.add = (e: unknown) => noted.push(e);
    const players = [{ team: 0 }, { team: 0 }];
    run(c, frame(100, [[EV.ATTACKED, 1, 5 * TILE, 5 * TILE, 0], [EV.ATTACKED, 1, 9 * TILE, 9 * TILE, ATTACKED_COMMANDER]], players));
    expect(kinds(c)).toEqual([]);
    expect(messages.length).toBe(0);
    expect(noted.length).toBe(0);
  });

  it("nos troupes touchées loin de la base : alerte comme avant (seule celle de l'allié change)", () => {
    const c = client();
    run(c, frame(100, [[EV.ATTACKED, 0, 70 * TILE, 70 * TILE, 0]]));
    expect(kinds(c)).toEqual([["attack", 70, 70]]);
    expect(messages.some((m) => m.kind === "alert")).toBe(true);
  });

  it("invasion et ver des dunes : seulement pour le joueur dont les unités sont visées", () => {
    const c = client();
    const warn = WORM_PHASE.WARN | (6 << 4) | (60 << 12);
    const fall = INVASION_PHASE.FALL | (8 << 4) | (100 << 12);
    run(c, frame(100, [[EV.WORM, 30 * TILE, 30 * TILE, warn, 1 << 1], [EV.INVASION, 60 * TILE, 10 * TILE, fall, 1 << 1]]));
    expect(kinds(c)).toEqual([]);
    run(c, frame(101, [[EV.WORM, 30 * TILE, 30 * TILE, warn, 1 << 0], [EV.INVASION, 60 * TILE, 10 * TILE, fall, (1 << 0) | (1 << 1)]]));
    expect(kinds(c)).toEqual([["worm", 30, 30], ["invasion", 60, 10]]);
  });

  it("gisement épuisé : ping ambre ; presque épuisé : message seulement", () => {
    const c = client();
    run(c, frame(100, [[EV.ORE_EMPTY, 0, 8 * TILE, 8 * TILE, 0 | ORE_LOW_FLAG]]));
    expect(kinds(c)).toEqual([]);
    run(c, frame(101, [[EV.ORE_EMPTY, 0, 8 * TILE, 8 * TILE, 0]]));
    expect(kinds(c)).toEqual([["ore", 8, 8]]);
  });

  it("événements sans intérêt pour le joueur : pas de ping (chantier terminé, recherche, gisement d'un autre)", () => {
    const c = client();
    run(c, frame(100, [[EV.ORE_EMPTY, 1, 8 * TILE, 8 * TILE, 0], [EV.BUILT, 0, 0, 3, 3]]));
    expect(kinds(c)).toEqual([]);
  });
});

describe("brouillard de guerre et spectateur", () => {
  it("missile ennemi : ping au point visé seulement s'il est en vue ; le nôtre : aucun", () => {
    const vis = new Uint8Array(256); // rien de vu…
    vis[(40 / 4) * 16 + 40 / 4] = 1; // …sauf la cellule de (40, 40)
    const c = client();
    run(c, frame(100, [[EV.NUKE, 1, 4 * TILE, 4 * TILE, 300]], undefined, vis));
    expect(kinds(c)).toEqual([]);
    // la notification ne donne pas non plus le lieu caché
    expect(messages[0].at).toBeUndefined();
    run(c, frame(101, [[EV.NUKE, 1, 40 * TILE, 40 * TILE, 300], [EV.NUKE, 0, 41 * TILE, 41 * TILE, 300]], undefined, vis));
    expect(kinds(c)).toEqual([["nuke", 40, 40]]);
  });

  it("spectateur : aucun ping, de personne", () => {
    ui.me = -1;
    ui.spectator = true;
    const c = client();
    run(c, frame(100, [[EV.ATTACKED, 0, 10 * TILE, 10 * TILE, ATTACKED_HOME], [EV.ATTACKED, 1, 20 * TILE, 20 * TILE, ATTACKED_HOME], [EV.NUKE, 1, 30 * TILE, 30 * TILE, 300]]));
    expect(kinds(c)).toEqual([]);
  });
});

describe("regroupement (anti-spam)", () => {
  it("un combat qui dure au même endroit : un ping toutes les 6 s au plus, pas un par coup reçu", () => {
    const c = client();
    // une attaque toutes les 2 s (le plus souvent que la simulation la signale) pendant 12 s, autour du même point
    for (let t = 0; t <= 240; t += 40) run(c, frame(1000 + t, [[EV.ATTACKED, 0, (10 + (t % 3)) * TILE, 10 * TILE, 0]]));
    // pings nés à 0 s, 6 s et 12 s
    expect(c.alertPings.list.map((p) => p.born)).toEqual([1000, 1120, 1240]);
    // la notification, elle, n'est venue qu'une fois (20 s de répit remis à zéro à chaque dégât)
    expect(messages.filter((m) => m.kind === "alert").length).toBe(1);
  });

  it("par zone : une seconde attaque ailleurs fait son propre ping ; une autre sorte au même endroit aussi", () => {
    const p = new AlertPings();
    expect(p.add("attack", 10, 10, 0)).not.toBeNull();
    expect(p.add("attack", 10 + ALERT_ZONE - 1, 10, 20)).toBeNull();
    expect(p.add("attack", 10 + ALERT_ZONE + 1, 10, 20)).not.toBeNull();
    expect(p.add("ally", 10, 10, 20)).not.toBeNull();
    expect(p.add("attack", 10, 10, ALERT_GAP - 1)).toBeNull();
    expect(p.add("attack", 10, 10, ALERT_GAP)).not.toBeNull();
    expect(p.last).toMatchObject({ kind: "attack", x: 10, z: 10, born: ALERT_GAP });
  });

  it("compte les naissances : 3 pings pour 12 s de combat au même endroit", () => {
    const p = new AlertPings();
    let n = 0;
    for (let t = 0; t <= 240; t += 40) if (p.add("attack", 10, 10, t)) n++;
    expect(n).toBe(3);
  });
});

describe("durée de vie et aspect", () => {
  it("un ping vit 2,5 s puis disparaît ; un retour en arrière (replay) l'efface aussi", () => {
    const p = new AlertPings();
    p.add("attack", 10, 10, 100);
    p.prune(100 + ALERT_PING_TICKS - 1);
    expect(p.list.length).toBe(1);
    p.prune(100 + ALERT_PING_TICKS);
    expect(p.list.length).toBe(0);
    p.add("ore", 3, 3, 500);
    p.prune(400);
    expect(p.list.length).toBe(0);
    expect(ALERT_PING_TICKS / 20).toBeGreaterThanOrEqual(2);
    expect(ALERT_PING_TICKS / 20).toBeLessThanOrEqual(3);
  });

  it("le cercle s'élargit et s'efface", () => {
    const ping = { kind: "attack" as const, x: 0, z: 0, born: 0 };
    const a = pingLook(ping, 5, 14)!;
    const b = pingLook(ping, 30, 14)!;
    expect(b.r).toBeGreaterThan(a.r);
    expect(b.alpha).toBeLessThan(a.alpha);
    expect(b.r).toBeLessThanOrEqual(14);
    expect(pingLook(ping, ALERT_PING_TICKS, 14)).toBeNull();
    expect(pingLook(ping, -1, 14)).toBeNull();
  });

  it("clic sur la minicarte : le ping vivant le plus proche, dans le rayon donné", () => {
    const p = new AlertPings();
    p.add("attack", 10, 10, 0);
    p.add("ally", 40, 40, 0);
    expect(p.near(12, 11, 4, 10)?.kind).toBe("attack");
    expect(p.near(25, 25, 4, 10)).toBeNull();
    expect(p.near(12, 11, 4, ALERT_PING_TICKS)).toBeNull();
  });
});

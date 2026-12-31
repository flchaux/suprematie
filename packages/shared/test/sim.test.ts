// Tests de l'enveloppe de simulation, des ordres et du tampon de rendu.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { Sim } from "../src/sim.ts";
import { pack, move, build, research, O, validCmd, target, setPause, upgradeAll } from "../src/orders.ts";
import { parseFrame, parseBotDump, UNIT_WORDS, hasTech, setTech, MAX_TECHS } from "../src/render.ts";
import type { GameData } from "../src/data.ts";

const wasm = readFileSync(new URL("../../client/public/sim.wasm", import.meta.url));
const params = [7, 512, 1, 2, 0, 0, 100, 100, 1, 1, 100, 100];
let data: GameData;

beforeAll(async () => {
  const s = await Sim.load(wasm);
  data = JSON.parse(s.dataJson());
});

describe("données", () => {
  it("donne la vitesse et la dispersion de chaque arme (stand de tir du visualiseur)", () => {
    expect([data.weapons[0].speed, data.weapons[0].spread]).toEqual([40, 0]);
    // roquettes à saturation : 16 cases/s, dispersées de 900/256 de case
    expect([data.weapons[46].speed, data.weapons[46].spread, data.weapons[46].salvo]).toEqual([16, 900, 16]);
    expect(data.weapons.every((w) => typeof w.speed === "number" && typeof w.spread === "number")).toBe(true);
  });
  it("contient 146 unités (des Industriels et de la faune, dont les trois voitures du train blindé, le ver des dunes, le tripode, le Mastodonte, le Porte-faix et le char incendiaire, 34 de la Souche dont 3 œufs, 2 chrysalides, 4 géants (méduse céleste comprise), l'ichneumon, la Sylve errante, la sangsue, la Chimère et son cocon, 30 des Transhumants dont 3 tourelles, la remorque d'Arche, le chariot bouclier, le mécano, le Bouvier, le Gardian, la mine IEM, la mine à charge creuse et le chariot mineur, 11 des Anciens : la Cité, posée et en vol, le collecteur, la Pointe, la navette de recherche, l'Arpenteur, l'Égide, la Lame, le Prisme, le vaisseau amiral et le bâtiment de dalle), 124 bâtiments (83 dont la tourelle antiaérienne niveau 2, les dix-sept artefacts de la carte, le relais logistique, les portails, les murs réactifs, les deux bâtiments des missiles tactiques et le tuyau de gaz, 23 dont le terraformeur et la Sylve enracinée, 12 : neuf modules, le poteau nomade, le groupe de l'Arche et la balise sismique, 4 des Anciens : les hangars de la Cité, les anneaux, la forge à drones et le relai des collecteurs) et 172 recherches (62 dont les cinq Forage profond, Missiles tactiques, Mastodonte, Porte-faix et Chars incendiaires, 54 dont Méduses célestes, Ichneumons, Sangsues, Sylves errantes, Chimères et Désalinisation, 35, 21 des Anciens)", () => {
    expect(data.units.length).toBe(148);
    expect(data.buildings.length).toBe(124);
    // tourelle antiaérienne niveau 2 (amélioration sur place de la tourelle antiaérienne), dernière entrée
    expect(data.buildings[123].key).toBe("aa_turret2");
    // dix-sept artefacts de la carte, posés pour la faune quand un joueur des Anciens est dans la partie
    expect(data.buildings.filter((b) => b.key.startsWith("art_")).length).toBe(17);
    // murs et portails : trois niveaux, améliorés sur place ; les portails sont repérés par leur type
    const bk = (i: number) => data.buildings[i].key;
    expect((data.wallUpgrades ?? []).map(([a, b]) => [bk(a), bk(b)])).toEqual([["wall", "armored_wall"], ["armored_wall", "reactive_wall"], ["wall_gate", "armored_gate"], ["armored_gate", "reactive_gate"]]);
    // toutes les améliorations au modèle suivant (assembleurs, murs et portails, tourelles)
    expect((data.kindUpgrades ?? []).map(([a, b]) => [bk(a), bk(b)])).toEqual([["assembler1", "assembler2"], ["assembler2", "assembler3"], ["wall", "armored_wall"], ["armored_wall", "reactive_wall"], ["wall_gate", "armored_gate"], ["armored_gate", "reactive_gate"], ["light_turret", "heavy_turret"], ["aa_turret", "aa_turret2"]]);
    expect((data.wallGates ?? []).map(bk)).toEqual(["wall_gate", "armored_gate", "reactive_gate"]);
    expect(data.buildings.filter((b) => b.race === 1).length).toBe(23);
    expect(data.buildings.filter((b) => b.race === 2).length).toBe(12);
    expect(data.buildings.filter((b) => b.race === 3).map((b) => b.key)).toEqual(["cite_dock", "l_anneaux", "l_forge", "l_relai", "l_garde", "l_avant_poste"]);
    // une seule arme est le drone des Anciens (data::W_DRONE), dessinée à part par le client
    expect(data.weapons.flatMap((w, i) => (w.drone ? [i] : []))).toEqual([177]);
    expect(data.techs.length).toBe(191);
    expect(data.techs.filter((t) => t.race === 3).length).toBe(38);
    expect(data.techs.filter((t) => !t.race).length).toBe(62);
    expect(data.techs.filter((t) => t.key.startsWith("deep_mining")).map((t) => t.tier)).toEqual([1, 2, 3, 4, 5]);
    expect(data.techs.filter((t) => t.race === 2).length).toBe(37);
    expect(data.techs.filter((t) => t.race === 1).length).toBe(54);
    expect(data.races.map((r) => r.key)).toEqual(["industriels", "souche", "transhumants", "anciens"]);
    expect(data.units.filter((u) => u.race === 3).map((u) => u.key)).toEqual(["cite", "l_collector", "l_pointe", "l_navette", "cite_vol", "l_arpenteur", "l_egide", "l_lame", "l_prisme", "l_amiral", "l_dalle", "l_char", "l_colon"]);
    expect(data.units.filter((u) => u.race === 1).length).toBe(34);
    // Souche : les organismes naissent par portées de 3 à 6 œufs ; un œuf ne sort d'aucune usine
    const eggs = data.units.filter((u) => u.egg);
    expect(eggs.map((u) => u.key)).toEqual(["egg_s", "egg_m", "egg_l"]);
    for (const u of eggs) expect([u.factory, u.litter, u.speed, u.weapons.length]).toEqual([0, 0, 0, 0]);
    // métamorphose : chrysalides immobiles, sans arme ni usine ; échelle d'évolution des organismes (le cocon de la
    // Chimère se conduit comme une chrysalide)
    const chrys = data.units.filter((u) => u.chrysalis);
    expect(chrys.map((u) => u.key)).toEqual(["chrysalis", "chrysalis_l", "chimera_cocoon"]);
    for (const u of chrys) expect([u.factory, u.litter, u.speed, u.weapons.length, u.cost.length]).toEqual([0, 0, 0, 0, 0]);
    expect(data.units.filter((u) => (u.evolves ?? -1) >= 0).map((u) => [u.key, data.units[u.evolves!].key, u.morphTime])).toEqual([
      ["gnawer", "shell", 2700], ["spitter", "membrane", 2700], ["shell", "behemoth", 4500], ["vine", "nurse", 2700],
      ["burster", "membrane", 2700], ["dart", "hornet", 3300], ["burrower", "chasm_worm", 4500], ["nurse", "matron", 3900], ["leviathan", "behemoth", 4500],
      ["great_spitter", "ray", 3900], ["strangler", "matron", 3900], ["crusher", "behemoth", 4500], ["ray", "medusa", 4500],
      ["matron", "hive", 4500],
    ]);
    // gratuite, mais exige une vétérance : 1 jusqu'au palier 4, 2 au palier 5, 3 pour les géants
    expect(["gnawer", "nurse", "burrower", "matron"].map((k) => data.units.find((u) => u.key === k)?.morphLevel)).toEqual([1, 2, 3, 3]);
    // entretien en eau (centièmes par minute) : selon la taille ; la Reine, les semeurs, les œufs ne boivent pas
    expect(["gnawer", "shell", "behemoth", "queen", "sower", "egg_s", "light_tank"].map((k) => data.units.find((u) => u.key === k)?.thirst)).toEqual([400, 1975, 25600, 0, 0, 0, 0]);
    expect(data.units.filter((u) => u.litter > 0).map((u) => [u.key, u.litter])).toEqual([["sower", 3], ["gnawer", 6], ["spitter", 4], ["shell", 3], ["vine", 4], ["membrane", 3], ["burster", 5], ["dart", 4], ["burrower", 4], ["nurse", 3], ["hornet", 4], ["great_spitter", 3], ["strangler", 3], ["crusher", 3], ["ray", 3], ["matron", 3], ["pounder", 3], ["ichneumon", 4], ["sylvan", 1], ["leech", 3]]);
    expect(data.units.filter((u) => u.race === 2).length).toBe(30);
    // tourelles de l'Arche : aucune usine ne les produit, elles ne reçoivent pas d'ordres
    expect(data.units.filter((u) => u.turret).map((u) => [u.key, u.factory])).toEqual([["turret_gun", 0], ["turret_aa", 0], ["turret_mortar", 0]]);
    expect(data.units.filter((u) => u.car).map((u) => [u.key, u.factory])).toEqual([["ark_car", 0]]);
    // trains blindés : achetés à une gare, menés par leur train (aucune usine, pas d'ordres)
    expect(data.units.filter((u) => u.rail).map((u) => [u.key, u.factory])).toEqual([["armored_loco", 0], ["flak_wagon", 0], ["gun_wagon", 0]]);
    expect(data.arkRadii).toEqual([360, 395, 430, 465]);
    expect(data.turretKinds.map((k) => data.units[k].key)).toEqual(["turret_gun", "turret_aa", "turret_mortar"]);
    // améliorations : cinq emplacements pour l'Arche, trois pour une unité de combat, deux (à deux choix) par module,
    // trois pour le générateur (lignes : deux paliers, à la place des câbles longs de sa spécialité ; spécialité : grands
    // réservoirs ou turbine à vapeur) ; le coût compte
    // les relevés (objet 30)
    expect(data.arkSlots.map((s) => s.key)).toEqual(["arm", "hull", "deck", "drive", "support"]);
    const ark = data.units.findIndex((u) => u.key === "ark");
    expect(data.mods.filter((m) => m.host === ark).length).toBe(25);
    expect([data.unitSlots.map((s) => s.key), data.moduleSlots.map((s) => s.key)]).toEqual([["arm", "frame", "kit"], ["yield", "spec"]]);
    for (const u of data.units.filter((u) => u.deploys >= 0)) expect(data.mods.filter((m) => data.units[m.host] === u).length, u.key).toBe(u.key === "ch_generator" ? 7 : u.key === "ch_workshop" ? 6 : u.key === "ch_drill" ? 5 : 4);
    // lave : l'écumoire (foreuse) et l'échangeur (générateur), troisièmes spécialités ; les patins du chariot
    const drill = data.units.findIndex((u) => u.key === "ch_drill");
    expect(data.mods.filter((m) => m.host === drill && m.slot === 1).map((m) => m.key)).toEqual(["drill_quick", "drill_deep", "drill_lava"]);
    const tcart = data.units.findIndex((u) => u.key === "t_cart");
    expect(data.mods.filter((m) => m.host === tcart).map((m) => m.key)).toEqual(["cart_big", "cart_fast", "cart_lava"]);
    expect(data.generatorSlots?.map((s) => s.key)).toEqual(["yield", "spec", "lines"]);
    // atelier : troisième emplacement, le tracteur de son mécano (deux paliers : 2 puis 3 épaves à la fois)
    expect(data.shopSlots?.map((s) => s.key)).toEqual(["yield", "spec", "tow"]);
    const shop = data.units.findIndex((u) => u.key === "ch_workshop");
    expect(data.mods.filter((m) => m.host === shop && m.slot === 2).map((m) => [m.key, m.rank])).toEqual([["shop_tow1", 1], ["shop_tow2", 2]]);
    // le Gardian : un quatrième emplacement, ses épaules
    expect(data.herderSlots?.map((s) => s.key)).toEqual(["arm", "frame", "kit", "shoulder"]);
    const gen = data.units.findIndex((u) => u.key === "ch_generator");
    expect(data.mods.filter((m) => m.host === gen).map((m) => [m.key, m.slot, m.rank])).toEqual([["gen_big", 0, 1], ["gen_lean", 0, 1], ["gen_tank", 1, 1], ["gen_lines1", 2, 1], ["gen_lines2", 2, 2], ["gen_steam", 1, 1], ["gen_lava", 1, 1]]);
    expect(data.shieldSlots?.map((s) => s.key)).toEqual(["emitter", "cells", "regen"]);
    const cart = data.units.findIndex((u) => u.key === "t_shield_cart");
    expect(data.mods.filter((m) => m.host === cart).map((m) => [m.slot, m.rank])).toEqual([[0, 1], [0, 2], [0, 3], [0, 1], [1, 1], [1, 2], [1, 3], [2, 1], [2, 2]]);
    for (const key of ["tracker", "rider", "harrow", "towed_gun", "ram", "mastiff", "shepherd", "t_roll_droid"]) expect(new Set(data.mods.filter((m) => data.units[m.host]?.key === key).map((m) => m.slot)), key).toEqual(new Set([0, 1, 2]));
    // pas de relevés (objet 30) dans le coût d'une amélioration (31 décembre 2026)
    expect(data.mods.find((m) => m.key === "ark_turrets2")?.cost).toEqual([[8, 20], [10, 20], [12, 8]]);
    expect(data.mods.some((m) => m.cost.some(([it]) => it === 30))).toBe(false);
    // une unité de commandement par race (la Cité des Anciens, posée ou en vol)
    expect(data.units.filter((u) => u.commander).map((u) => u.key)).toEqual(["commander", "queen", "ark", "cite", "cite_vol"]);
    expect(data.units[0].key).toBe("commander");
    // la faune : aucune usine ne produit ses bêtes, et son nid n'est pas une construction de joueur
    for (const k of ["beast_s", "beast_m", "beast_l"]) expect(data.units.find((u) => u.key === k)?.factory).toBe(0);
    expect(data.buildings.find((b) => b.key === "nest")?.cls).toBe(26);
  });
});

describe("ordres", () => {
  it("encode longueur, type et joueur", () => {
    const out: number[] = [];
    pack(3, research(5), out);
    expect(out).toEqual([3, O.RESEARCH, 3, 5]);
  });
  it("garde la formation autour du but", () => {
    const c = move([{ id: 1, x: 0, y: 0 }, { id: 2, x: 512, y: 0 }], 10000, 10000);
    expect(c.slice(0, 5)).toEqual([O.MOVE, 0, 10000, 10000, 2]);
    expect(c[6]).toBeLessThan(c[9]);
  });
  it("pause d'une sélection de bâtiments : [pause, n, réf…]", () => {
    const out: number[] = [];
    pack(1, setPause([0x40000005, 0x40000009], true), out);
    expect(out).toEqual([6, O.SET_PAUSE, 1, 1, 2, 0x40000005, 0x40000009]);
    expect(setPause([7], false)).toEqual([O.SET_PAUSE, 0, 1, 7]);
  });
  it("amélioration d'une ligne de murs : [n, réf…]", () => {
    expect(upgradeAll([0x40000005, 0x40000009])).toEqual([O.UPGRADE_ALL, 2, 0x40000005, 0x40000009]);
  });
  it("rejette les ordres mal formés", () => {
    expect(validCmd([1, 2, 3])).toBe(true);
    expect(validCmd([1, 2.5])).toBe(false);
    expect(validCmd("x")).toBe(false);
    expect(validCmd([])).toBe(false);
  });
});

describe("simulation", () => {
  it("donne le même hash à graine et ordres identiques", async () => {
    const a = await Sim.load(wasm);
    const b = await Sim.load(wasm);
    expect(a.init(params)).toBe(b.init(params));
    for (let t = 0; t < 200; t++) expect(a.step([])).toBe(b.step([]));
  });
  it("ignore les ordres sur les unités d'un autre joueur", async () => {
    const a = await Sim.load(wasm);
    const b = await Sim.load(wasm);
    a.init(params);
    b.init(params);
    const view = parseBotDump(a.botDump());
    const enemyCommander = view.players[1].commander;
    const o: number[] = [];
    pack(0, move([{ id: enemyCommander, x: 0, y: 0 }], 2560, 2560), o);
    for (let t = 0; t < 50; t++) expect(a.step(t === 0 ? o : [])).toBe(b.step([]));
  });
  it("le commandant construit un générateur avec le stock", async () => {
    const a = await Sim.load(wasm);
    a.init(params);
    const v = parseBotDump(a.botDump());
    const c = v.units.find((u) => u.id === v.players[0].commander)!;
    const tx = (c.x >> 8) + 3;
    const ty = (c.y >> 8) + 3;
    let ok = false;
    for (let dx = 0; dx < 8 && !ok; dx++) if (a.canPlace(0, 13, tx + dx, ty, 0)) {
      const o: number[] = [];
      pack(0, build([c.id], 13, tx + dx, ty, 0), o);
      a.step(o);
      ok = true;
    }
    expect(ok).toBe(true);
    for (let t = 0; t < 400; t++) a.step([]);
    const v2 = parseBotDump(a.botDump());
    expect(v2.buildings.some((b) => b.kind === 13 && b.build >= 65536)).toBe(true);
    expect(v2.players[0].stock[6]).toBeLessThan(300);
  });
  it("la fiche d'un tapis donne son contenu (case et file), null pour un autre bâtiment", async () => {
    const a = await Sim.load(wasm);
    a.init(params);
    const belt = data.buildings.findIndex((b) => b.key === "belt1");
    const v = parseBotDump(a.botDump());
    const c = v.units.find((u) => u.id === v.players[0].commander)!;
    let spot: [number, number] | null = null;
    for (let d = 3; d < 30 && !spot; d++) if (a.canPlace(0, belt, (c.x >> 8) + d, (c.y >> 8) + 3, 0)) spot = [(c.x >> 8) + d, (c.y >> 8) + 3];
    expect(spot).not.toBeNull();
    const o: number[] = [];
    pack(0, build([c.id], belt, spot![0], spot![1], 0), o);
    a.step(o);
    for (let t = 0; t < 300; t++) a.step([]);
    // les tapis ne sont pas dans la vue des bots : on les cherche par leur case
    const ref = a.buildingAt(spot![0], spot![1]);
    const info = a.infoBuilding(ref) as { kind: number; build: number; belt: unknown };
    expect([info.kind, info.build]).toEqual([belt, 65536]);
    expect(info.belt).toMatchObject({ tile: [], line: [], tiles: 1, cap: 4, jam: 0 });
    // le bâtiment de départ n'est pas un tapis : pas de contenu de tapis
    const other = parseBotDump(a.botDump()).buildings.find((x) => x.owner === 0);
    expect(other).toBeDefined();
    expect((a.infoBuilding(other!.ref) as { belt: unknown }).belt).toBeNull();
  });
  it("aperçu des jumelles : deux laboratoires posés côte à côte sont liserés sur leur côté commun", async () => {
    const a = await Sim.load(wasm);
    a.init(params);
    const lab = data.buildings.findIndex((b) => b.key === "lab");
    const v = parseBotDump(a.botDump());
    const c = v.units.find((u) => u.id === v.players[0].commander)!;
    let spot: [number, number] | null = null;
    for (let d = 3; d < 30 && !spot; d++) {
      const [x, y] = [(c.x >> 8) + d, (c.y >> 8) + 3];
      if (a.canPlace(0, lab, x, y, 0) && a.canPlace(0, lab, x + 2, y, 0)) spot = [x, y];
    }
    expect(spot).not.toBeNull();
    const [x, y] = spot!;
    // côtés : 0 (+x), 2 (-x) ; deux cases par côté (bits côté × 8 + case)
    expect(Array.from(a.twinPreview([0, lab, x, y, 0, x + 2, y, 1]))).toEqual([0b11, 0b11 << 16]);
    // un seul laboratoire, ou une case impossible : aucun liseré
    expect(Array.from(a.twinPreview([0, lab, x, y, 0]))).toEqual([0]);
    expect(Array.from(a.twinPreview([0, lab, x, y, 0, -50, -50, 0]))).toEqual([0, 0]);
  });
  it("disponible à portée (couleur des coûts) : soute du commandant près de lui, ou partout s'il construit", async () => {
    const a = await Sim.load(wasm);
    a.init(params);
    const v = parseBotDump(a.botDump());
    const c = v.units.find((u) => u.id === v.players[0].commander)!;
    const iron = data.items.findIndex((it) => it.key === "iron_plate");
    const [cx, cy] = [c.x >> 8, c.y >> 8];
    // ressources de départ dans sa soute : à portée près de lui
    expect(a.reachStock([0, cx + 5, cy, 30])[iron]).toBe(300);
    // loin de lui, sans constructeur : rien (pas le stock de tout le joueur)
    expect(a.reachStock([0, cx + 120, cy, 30])[iron]).toBe(0);
    // loin, mais construit par le commandant : il emporte sa soute
    expect(a.reachStock([0, cx + 120, cy, 30, c.id])[iron]).toBe(300);
    // pas compté deux fois quand il est à portée
    expect(a.reachStock([0, cx + 5, cy, 30, c.id])[iron]).toBe(300);
  });
  it("produit un tampon de rendu lisible", async () => {
    const a = await Sim.load(wasm);
    a.init(params);
    a.step([]);
    const f = parseFrame(a.render(0, 0, 512, 512, 2, 0, true));
    // deux joueurs, plus le joueur caché de la faune (la carte a du désert : il possède les vers des dunes)
    expect(f.players.length).toBe(3);
    expect(f.nUnits).toBe(2);
    expect(f.vis?.length).toBe(128 * 128);
    expect(f.buf[f.unitOff + 1] & 0xff).toBe(0);
    expect(UNIT_WORDS).toBe(9);
    // recherches : 256 bits par joueur (production terrestre des Industriels acquise au départ)
    expect(f.players[0].researched.length).toBe(MAX_TECHS / 32);
    expect(hasTech(f.players[0], data.techs.findIndex((t) => t.key === "land_prod"))).toBe(true);
    expect(f.players[0].researched.slice(2).every((x) => x === 0)).toBe(true);
  });
  it("lit et marque les recherches au-delà de 127", () => {
    const p = { researched: [1, 0, 0, 0, 0, 0, 0, 0] };
    expect(data.techs.length).toBeGreaterThan(128);
    expect(hasTech(p, 128)).toBe(false);
    setTech(p, 128);
    setTech(p, 255);
    expect(p.researched[4]).toBe(1);
    expect(hasTech(p, 128) && hasTech(p, 255) && !hasTech(p, 129) && !hasTech(p, 127)).toBe(true);
    setTech(p, 255, false);
    expect(hasTech(p, 255)).toBe(false);
  });
  it("snapshot puis restore reprend à l'identique", async () => {
    const a = await Sim.load(wasm);
    a.init(params);
    const v = parseBotDump(a.botDump());
    const o: number[] = [];
    pack(0, target(O.ATTACK, [v.players[0].commander], v.players[1].commander), o);
    a.step(o);
    for (let t = 0; t < 100; t++) a.step([]);
    const snap = a.snapshot();
    const b = await Sim.load(wasm);
    b.restore(snap);
    for (let t = 0; t < 200; t++) expect(b.step([])).toBe(a.step([]));
  });
});

describe("événements d'un tick", () => {
  it("tickEvents rend les événements du dernier tick, ceux que porte l'image", async () => {
    const s = await Sim.load(wasm);
    s.init(params);
    s.journalDemo();
    let total = 0;
    for (let t = 0; t < 120; t++) {
      s.step([]);
      const ev = s.tickEvents();
      const f = parseFrame(s.render(0, 0, 1024, 1024, 1, 0, false));
      expect(ev.length).toBe(f.nEvents * 5);
      expect(Array.from(ev)).toEqual(Array.from(f.buf.subarray(f.eventOff, f.eventOff + f.nEvents * 5)));
      total += f.nEvents;
    }
    expect(total).toBeGreaterThan(0);
  });
});

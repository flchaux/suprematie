<script lang="ts">
  import { ui, hasTechUI } from "../game/state.svelte.ts";
  import { ADAPT_FAMILIES } from "../game/traits.ts";
  import SplitIcon from "./SplitIcon.svelte";
  import { UNIT_DESCS } from "../game/unitDescs.ts";
  import { BUILDING_DESCS } from "../game/buildingDescs.ts";
  import { client } from "../game/client.ts";
  import { unitMatchup, BClass, Layer, RECIPE_NONE, ADN, SEVE, SELS, EAU, PACK1, HYDROCARBON, ENERGY_CELL, RACE_TRANSH, RACE_LEGAT, ANCHOR, TOURELLE_DEPLOY, TOURELLE_FOLD, LAST_RAW, pausableClass, recipeIn, carryOf } from "@supreme/shared";
  import { mixedReplaced, recipeOfRace } from "../game/research.ts";
  import { GEYSER, gasOf, gasNetText, gasLost } from "../game/gas.ts";
  import { recipeSheet, type CrafterInfo } from "../game/recipeSheet.ts";
  import Item from "./Item.svelte";
  import Cost from "./Cost.svelte";
  import Upgrades from "./Upgrades.svelte";
  import CitePanel from "./CitePanel.svelte";
  import { GARDE_SECS, LIFT_E, RELAI_SECS, RELAI_STEP, citeBubble, collectLines, milliEText, queueLock, recallList, rateText, relayLines } from "../game/cite.ts";
  import KitPanel from "./KitPanel.svelte";
  import Hulks from "./Hulks.svelte";
  import { hasKits, kitsOf } from "../game/kits.ts";
  import { canPay } from "../game/reach.ts";
  import Icon from "./Icon.svelte";
  import { sprite } from "./sprites.ts";
  import { playerColorOf } from "../game/colors.ts";
  import { NATURE_COLOR } from "@supreme/shared";
  import { workshopUnitKinds } from "../game/catalog.ts";
  import { UNIT_TABS, queuedIn, queuedInTier, shownTab, shownTier, tierTabs, unitTabs, visibleKinds } from "../game/shopTabs.ts";
  import { keyOf } from "../game/keys.svelte.ts";
  import { BIOMES, BIOME_NAMES } from "../render/biomes.ts";
  import { fixedSelPanel } from "../game/selPanel.ts";
  import { isMiner } from "../game/harvest.ts";
  import { ferryText } from "../game/ferryRoutes.ts";
  import { unitStats, fmtStat, fmtRange } from "../game/unitStats.ts";
  import { chimeraLines, fuseState } from "../game/chimere.ts";
  import UnitStats from "./UnitStats.svelte";
  import Requests from "./Requests.svelte";
  import DronePlaces from "./DronePlaces.svelte";
  import { padStock } from "../game/droneItems.ts";
  import { kindUpgradeOf, levelTitle, upgradeGain, wallUpgradeOf } from "../game/kindUpgrade.ts";
  import { PRIO_BUTTONS, priorityNote, prioritySummary } from "../game/priority.ts";
  import { SURPLUS_BUTTONS, SURPLUS_KEEPS, surplusKeepShown, surplusRule, surplusSame, surplusSummary } from "../game/surplus.ts";
  import { STANCES, STANCE_HOLD, stanceBuilding, stanceTitle, stanceUnit } from "../game/stances.ts";
  import { aboardCap, cargoGroups, cartJobText, cartsFullText, hitchTitle, rampButton } from "../game/soute.ts";
  import { modeState } from "../render/unitMode.ts";
  import { droneCarriers, rackHeld, rackState } from "../game/citeDrones.ts";
  import FlagshipDrones from "./FlagshipDrones.svelte";
  import { FLAGSHIP } from "../game/hangar.ts";
  import HangarRow from "./HangarRow.svelte";
  import OutpostPanel from "./OutpostPanel.svelte";

  const d = $derived(ui.data);
  const sb = $derived(ui.selBuilding);
  const bdef = $derived(sb && d ? d.buildings[sb.kind] : null);
  const info = $derived(ui.buildingInfo as Record<string, any> | null);
  /** avancement de ce que produit le bâtiment sélectionné (0 à 1 ; -1 : rien), lu dans l'image à chaque tick */
  const prod = $derived(ui.selBuilding?.prod ?? -1);
  const mine = $derived(!!sb && sb.owner === ui.me);
  /** fiche de taille fixe : usine, machine qui produit, ou barre de progression affichée (game/selPanel.ts) */
  const fixed = $derived(
    !!bdef &&
      fixedSelPanel({
        cls: bdef.cls,
        key: bdef.key,
        mine,
        prod,
        upgrade: info?.upgrade ?? 0,
        heart: !!info?.souche?.heart,
        hatch: info?.souche?.hatch ?? -1,
        modJob: !!info?.transh?.mods?.job,
        taming: ((info?.nest as number[] | null | undefined)?.[7] ?? -1) >= 0,
      }),
  );
  const kinds = $derived(ui.selUnits.map((g) => g.kind));
  const has = (key: string) => !!d && kinds.some((k) => d.units[k].key === key);
  const anyFerry = $derived(!!d && kinds.some((k) => d.units[k].carry > 0 && d.units[k].layer === 4));
  // (vaisseau amiral des Anciens : le réglage de ses hangars, HangarRow, remplace « Décharger »)
  const anyCarrier = $derived(!!d && kinds.some((k) => carryOf(d.units[k]) > 0 && d.units[k].key !== FLAGSHIP));
  const anyEng = $derived(!!d && kinds.some((k) => d.units[k].buildPower > 0));
  // mécanos des Transhumants : ils réparent les alliés abîmés, sans coût (sim/src/mecano.rs)
  const anyMecano = $derived(!!d && kinds.some((k) => d.units[k].key === "mecano"));
  // déploiement : sonde, artillerie lourde, canon tracté, chenillards des Transhumants (ils deviennent leur module)
  const chenillards = $derived(!!d && kinds.some((k) => (d.units[k].deploys ?? -1) >= 0));
  const carts = $derived(!!d && kinds.some((k) => d.units[k].key === "t_cart"));
  // Reine de la Souche : « Enraciner » (sur son terreau) ou « Déraciner »
  const queen = $derived(has("queen"));
  const rooted = $derived(queen && !!ui.unitInfo?.deployed);
  // Sylve errante de la Souche : « S'enraciner » en graine-mère provisoire (voir sim/src/sylve.rs)
  const sylvanSel = $derived(has("sylvan"));
  // Arche des Transhumants : elle se déploie en bâtiment (générateur, soute du camp, fonderie ou assembleur) ou se replie
  const arkSel = $derived(has("ark"));
  const arkDeployed = $derived(arkSel && (ui.unitInfo?.mods?.ark?.anchor ?? 0) >= ANCHOR.ANCHORING && (ui.unitInfo?.mods?.ark?.anchor ?? 0) <= ANCHOR.ANCHORED);
  // Cité des Anciens : « Déployer » la fait décoller (le sol tremble 3 s) ou se poser (10 s) ; voir sim/src/legataires.rs
  const citeSel = $derived(has("cite") || has("cite_vol"));
  const citePhase = $derived(citeSel ? (ui.unitInfo?.cite?.phase ?? (has("cite_vol") ? 2 : 0)) : 0);
  const citeLeft = $derived(Math.ceil((ui.unitInfo?.cite?.left ?? 0) / 20));
  const citeTitle = $derived.by(() => {
    const e = ui.unitInfo?.cite?.flyE ?? 30;
    if (citePhase === 1) return `Décollage dans ${citeLeft} s, le sol tremble : « Déployer » de nouveau l'annule`;
    if (citePhase === 2) return `Se poser (10 s) : elle redéploie son aire de pose là où elle se trouve, s'il y a la place. En vol, elle coûte ${e} d'énergie par seconde. Quand la réserve ne paie plus le vol, elle se pose d'elle-même à la place libre la plus proche`;
    if (citePhase === 3) return `Atterrissage dans ${citeLeft} s : « Déployer » de nouveau la fait remonter`;
    return `Décoller : ${LIFT_E} d'énergie, payée tout de suite. Le sol tremble 3 s, puis la Cité s'envole et replie son aire de pose (la fabrication en cours est remboursée). En vol, elle coûte ${e} d'énergie par seconde. Quand la réserve ne paie plus le vol, elle se pose d'elle-même à la place libre la plus proche`;
  });
  // éclaireur au sol des Anciens (l_arpenteur) : pose une plateforme d'anneaux une fois la recherche faite
  const ringsSel = $derived(has("l_arpenteur") && !!d && hasTechUI(d.techs.findIndex((t) => t.key === "l_anneaux")));
  // Anciens : rappel des vaisseaux sélectionnés auprès de la Cité (recherche Rappel ; sim/src/legataires/flotte.rs)
  /** Anciens : exploration automatique des navettes de recherche, si la recherche est faite */
  const autoTech = $derived(!!d && hasTechUI(d.techs.findIndex((t) => t.key === "l_exploration")));
  /** prix du relai en texte, total et débit (sim legataires/relai.rs) */
  const relayCost = $derived.by(() => {
    const b = d?.buildings.find((x) => x.key === "l_relai");
    return b ? b.cost.map(([it, n]) => `${n} ${d!.items[it].name.toLowerCase()} (${rateText(n, RELAI_SECS)}/s)`).join(", ") : "";
  });
  /** Anciens : tourelle de garde (prix, recherche faite) et avant-poste (recherche faite) */
  const guardCost = $derived.by(() => {
    const b = d?.buildings.find((x) => x.key === "l_garde");
    return b ? b.cost.map(([it, n]) => `${n} ${d!.items[it].name.toLowerCase()} (${rateText(n, GARDE_SECS)}/s)`).join(", ") : "";
  });
  const guardOk = $derived(!!d && hasTechUI(d.techs.findIndex((t) => t.key === "l_gardes")));
  /** Anciens : vaisseaux de la sélection qui emportent des drones (ils peuvent les retenir) */
  const carriers = $derived(d && ui.race === RACE_LEGAT ? droneCarriers(d.units, ui.selUnits) : null);
  const recall = $derived(d && hasTechUI(d.techs.findIndex((t) => t.key === "l_rappel")) ? recallList(d.units, ui.selUnits, Layer.Air) : null);
  // tourelle mobile déployable des Industriels : « Déployer » (4 s) double ses dégâts, « Replier » (2 s), voir sim/src/tourelle_mobile.rs
  const dturret = $derived(has("deploy_turret"));
  const dturretUp = $derived(dturret && !!ui.unitInfo?.deployed);
  const deployable = $derived(queen || sylvanSel || arkSel || citeSel || ringsSel || dturret || has("sonde") || has("heavy_artillery") || has("towed_gun") || chenillards);
  // Souche : organismes qui ont une forme supérieure (métamorphose, voir sim/src/metamorphose.rs)
  const morphs = $derived(!!d && kinds.some((k) => (d.units[k].evolves ?? -1) >= 0));
  /** Durée (ticks) lisible : « 1 min 30 », « 45 s ». */
  const dur = (ticks: number): string => {
    const s = Math.ceil(ticks / 20);
    return s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${String(s % 60).padStart(2, "0")}` : ""}` : `${s} s`;
  };
  /** Infobulle du bouton « Métamorphose » : forme supérieure, vétérance exigée et durée de chaque espèce sélectionnée. */
  const morphTitle = $derived.by(() => {
    if (!d || !morphs) return "";
    const lines = [...new Set(kinds)].filter((k) => (d.units[k].evolves ?? -1) >= 0).map((k) => {
      const u = d.units[k];
      const to = d.units[u.evolves!];
      return `${u.name} → ${to.name} : vétérance ${u.morphLevel ?? 1}, ${dur(u.morphTime ?? 0)}${to.tech && !hasTechUI(to.tech) ? ` (recherche ${d.techs[to.tech]?.name} manquante)` : ""}`;
    });
    return `Métamorphose : gratuite pour un organisme assez vétéran, en cocon sur votre terreau seulement, immobile et sans arme, garde sa vétérance\n${lines.join("\n")}`;
  });
  // Souche : fusion en Chimère de la sélection (trois à cinq organismes vétérans ; game/chimere.ts)
  const fuse = $derived(d ? fuseState(d, ui.selUnits, hasTechUI) : null);
  /** Raison d'un refus, pour un organisme seul (fiche de la simulation) ; "" : possible. */
  const morphWhy = $derived.by(() => {
    const m = ui.unitInfo?.morph;
    if (!d || !m || m.from !== undefined || total !== 1) return "";
    return m.why === 1 ? "Hors du terreau : il ne peut pas se mettre en cocon ici" : m.why === 2 ? `Il faut d'abord la recherche ${d.techs[d.units[m.to].tech]?.name}` : m.why === 3 ? `Pas assez vétéran : vétérance ${m.level} exigée (il l'acquiert en tuant)` : "";
  });
  /** toutes les unités de l'usine (atelier des Transhumants : chenillards compris) */
  // (avant-poste des Anciens : des collecteurs seulement)
  const factoryKinds = $derived(bdef && d && bdef.cls === BClass.Factory ? workshopUnitKinds(d, bdef.factory, bdef.race ?? 0).filter((i) => bdef.key !== "l_avant_poste" || d.units[i].key === "l_collector") : []);
  /** atelier des Transhumants : onglets d'unités non vides (combat, chariots ; aucun s'il n'y en a qu'un) et celui affiché */
  const unitTabList = $derived(d ? unitTabs(d, factoryKinds, bdef?.race ?? 0) : []);
  const unitTab = $derived(shownTab(unitTabList, ui.unitTab));
  /** usine des Industriels : onglets par palier (aucun s'il n'y en a qu'un), palier choisi pour ce type d'usine et celui affiché */
  const tierList = $derived(d ? tierTabs(d, factoryKinds, bdef?.race ?? 0) : []);
  const tierWant = $derived(bdef ? ui.tierTab[bdef.factory] : undefined);
  const tierTab = $derived(shownTier(tierList, tierWant));
  // unités affichées (celles de l'onglet), même ordre que la rangée de touches de l'usine (factory1, factory2…)
  const factoryUnits = $derived(d ? visibleKinds(d, factoryKinds, bdef?.race ?? 0, ui.unitTab, tierWant).map((i) => ({ u: d.units[i], i })) : []);
  // amélioration possible (extracteur : niveau suivant ; assembleur : modèle suivant)
  const upg = $derived.by(() => {
    if (!info || !bdef || !d) return null;
    // graine-mère de la Souche : plus de portées à la fois, payées par son réseau de racines
    // forage : on y construit un puits, payé par son réseau
    if (bdef.key === "borehole" && d.buildings.find((b) => b.key === "well")) {
      const wd = d.buildings.find((b) => b.key === "well")!;
      return { label: "Construire un puits", cost: wd.cost, tech: 0, time: 20, gain: info.souche?.well ? `≈ ${fmtX(info.souche.well.rate / 100)} eau par seconde` : "un puits", running: false, net: true };
    }
    if (layer && d.broodLevels) {
      const l = info.level ?? 0;
      const n = d.broodLevels[l + 1];
      if (!n) return null;
      return { label: `Agrandir : ${n.litters} portées à la fois`, cost: n.cost, tech: n.tech, time: n.time, gain: `${n.litters} portées à la fois`, running: true, net: true };
    }
    if ((bdef.race ?? 0) !== 0) return null;
    // usine d'unités : niveau suivant, plus rapide, qui ouvre les unités des paliers supérieurs
    if (factoryLevels.length) {
      const l = info.level ?? 0;
      const n = factoryLevels[l + 1];
      if (!n) return null;
      return { label: `Améliorer au niveau ${l + 2}`, cost: n.cost, tech: n.tech, time: n.time, gain: `production ×${fmtX(n.speed / 100)}, ${levelUnits(l + 1)}` };
    }
    if (bdef.cls === BClass.Depot) {
      const dp = d.depot;
      if (!dp || (info.level ?? 0) > 0) return null;
      return { label: "Agrandir le dépôt", cost: dp.upgradeCost, tech: dp.upgradeTech, time: dp.upgradeTime, gain: `${dp.cap[1]} de chaque objet au lieu de ${dp.cap[0]}, un étage de plus` };
    }
    if (bdef.cls === BClass.Power && d.generatorLevels && bdef.key === "generator") {
      const l = info.level ?? 0;
      const n = d.generatorLevels[l + 1];
      if (!n) return null;
      return { label: `Améliorer au niveau ${l + 2}`, cost: n.cost, tech: n.tech, time: n.time, gain: `production ${d.generatorLevels[l].prod} → ${n.prod} kW` };
    }
    // générateur principal : zone électrique agrandie, il reste en service pendant le chantier
    if (bdef.key === "main_generator" && d.mainGeneratorLevels) {
      const l = info.level ?? 0;
      const n = d.mainGeneratorLevels[l + 1];
      if (!n) return null;
      return { label: "Agrandir la zone électrique", cost: n.cost, tech: n.tech, time: n.time, gain: `zone ${d.mainGeneratorLevels[l].supply} → ${n.supply} cases`, running: true };
    }
    if (bdef.cls === BClass.Extractor) {
      const l = info.level ?? 0;
      const n = (d.extractorLevels ?? [])[l + 1];
      if (!n) return null;
      return { label: `Améliorer au niveau ${l + 2}`, cost: n.cost, tech: n.tech, time: n.time ?? 0, gain: info.recipe === GEYSER ? `gaz ×${(n.speed / 100).toFixed(1)}` : `vitesse ×${(n.speed / 100).toFixed(1)}, énergie ×${(n.power / 100).toFixed(1)}` };
    }
    if (bdef.key === "furnace" && d.furnaceLevels) {
      const l = info.level ?? 0;
      const n = d.furnaceLevels[l + 1];
      if (!n) return null;
      return { label: `Améliorer au niveau ${l + 2}`, cost: n.cost, tech: n.tech, time: n.time, gain: `vitesse ×${(n.speed / 100).toFixed(1)}, ${Math.round((bdef.powerUse * n.power) / 100)} kW` };
    }
    // assembleur, mur, portail, tourelle : modèle suivant (« <nom> niveau N »), au prix de la différence
    const ku = sb ? kindUpgradeOf(d, sb.kind) : null;
    if (!ku) return null;
    const to = d.buildings[ku[0]];
    return { label: `Améliorer en ${to.name}`, cost: ku[2], tech: to.tech, time: ku[1], gain: upgradeGain(d, sb!.kind, ku[0]) };
  });
  /** usine d'unités des Industriels : ses niveaux (vide pour les autres bâtiments) */
  const factoryLevels = $derived(bdef && d && bdef.cls === BClass.Factory && !bdef.race ? (d.factoryLevels?.[bdef.factory] ?? []) : []);
  /** unités que le niveau `l` de l'usine ouvre (0 : le premier), en clair : « 6 unités des paliers 3 et 4 » */
  const levelUnits = (l: number) => {
    const us = (d ? factoryKinds.map((i) => d.units[i]) : []).filter((u) => (u.flevel ?? 0) === l);
    const tiers = [...new Set(us.map((u) => u.tier))].sort((a, b) => a - b);
    const tt = tiers.length > 1 ? `des paliers ${tiers.slice(0, -1).join(", ")} et ${tiers[tiers.length - 1]}` : `du palier ${tiers[0] ?? "?"}`;
    return `${us.length} unité${us.length > 1 ? "s" : ""} ${tt}`;
  };
  /** disponible pour payer l'amélioration : dépôts à portée ; Souche : réserve du réseau de racines */
  const upgHave = $derived.by(() => {
    if (!info?.souche) return (info?.reach ?? null) as number[] | null;
    const have: number[] = [];
    have[SEVE] = info.souche.net ? info.souche.seve : 0;
    have[SELS] = info.souche.net ? info.souche.sels : 0;
    have[EAU] = info.souche.net ? (info.souche.eau ?? 0) : 0;
    return have;
  });
  /** graine-mère (ou couveuse d'une ancienne partie) : elle pond les organismes */
  const layer = $derived(bdef?.key === "seed_heart" || bdef?.key === "brood");
  /** graine-mère ou couveuse : portées qui couvent ([espèce, œufs, ticks avant l'éclosion, durée, en attente]) et limite de son niveau */
  const brood = $derived(info?.brood as { max: number; litters: [number, number, number, number, number][] } | undefined);
  const broodFull = $derived(!!brood && brood.litters.length >= brood.max);
  /** vitesse effective d'un fabricant : niveau de la fonderie compris (comme crafter_speed dans la simulation) */
  const cspeed = $derived(bdef ? (bdef.speed * (bdef.key === "furnace" ? (d?.furnaceLevels?.[info?.level ?? 0]?.speed ?? 100) : (info?.transh?.speed ?? 100))) / 100 : 100);
  const allRecipes = $derived(bdef && d && bdef.cls === BClass.Crafter ? d.recipes.map((r, i) => ({ r: recipeIn(d, sb!.kind, r), i })).filter(({ r }) => r.crafter === bdef.crafter && recipeOfRace(d, ui.race, r) && !(bdef.race === RACE_TRANSH && mixedReplaced(d, hasTechUI, r))) : []);
  // seulement les recettes débloquées par nos recherches (les autres apparaissent dans l'écran des recettes)
  const recipes = $derived(allRecipes.filter(({ r }) => hasTechUI(r.tech)));
  const lockedRecipes = $derived(allRecipes.length - recipes.length);
  const total = $derived(ui.selUnits.reduce((s, g) => s + g.count, 0));
  /** Transhumants : bouton « Fumigènes » (une unité : elle en porte ; plusieurs : un type qui peut en porter, recherche faite) */
  const smokeSel = $derived.by(() => {
    if (!d || ui.race !== 2 || ui.me < 0) return false;
    if (total === 1) return ui.unitInfo?.guerilla?.smoke !== undefined;
    const sm = d.mods.filter((m) => m.icon === "mod_smoke");
    return sm.some((m) => kinds.includes(m.host) && hasTechUI(m.tech));
  });
  /** bâtiments sélectionnés regroupés par type, dans l'ordre des types */
  const groupByKind = (list: { ref: number; kind: number; owner: number }[]) => {
    const m = new Map<number, { ref: number; kind: number; owner: number }[]>();
    for (const b of list) m.set(b.kind, [...(m.get(b.kind) ?? []), b]);
    return [...m].sort((a, b) => a[0] - b[0]);
  };
  /** atelier des Transhumants : type d'unité dont on règle les gabarits (-1 : aucun) */
  let kitKind = $state(-1);
  /** atelier des Transhumants : onglet ouvert (production, épaves ramenées par le mécano) */
  let shopTab = $state<"prod" | "hulks">("prod");
  const abbrev = (n: string) => n.split(/[\s-]/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  /** machine ou usine terminée qu'on peut mettre en pause, et son état (enabled faux : en pause) */
  const canPause = $derived(!!info && !!bdef && mine && info.build >= 65536 && pausableClass(bdef.cls));
  /** sélection de plusieurs bâtiments : nos machines et usines terminées, et leur état de pause */
  const pausables = $derived(client.pausableSelection());
  // murs et portails de la sélection à améliorer d'un coup
  const upPlan = $derived(ui.selBuildings.length > 1 ? client.upgradePlan() : null);
  // postures de combat (game/stances.ts) : unités armées ; nos défenses et nos usines parmi les bâtiments choisis
  const armedSel = $derived(!!d && kinds.some((k) => stanceUnit(d.units[k])));
  const stanceBs = $derived(d && ui.me >= 0 ? ui.selBuildings.filter((b) => b.owner === ui.me && !!d.buildings[b.kind] && stanceBuilding(d.buildings[b.kind])) : []);
  const stanceFactory = $derived(!!d && stanceBs.some((b) => d.buildings[b.kind].cls === BClass.Factory));
  const stanceOnlyFactories = $derived(!!d && stanceBs.length > 0 && stanceBs.every((b) => d.buildings[b.kind].cls === BClass.Factory && d.buildings[b.kind].weapon < 0));
  // Transhumants : nos modules sélectionnés qui se replient (dépend de ui.selBuildings)
  const foldables = $derived(ui.selBuildings.length ? client.foldableSelection() : []);
  const paused = $derived(!!info && !!bdef && pausableClass(bdef.cls) && info.enabled === false);
  /** bâtiment consommateur à nous qui prend une priorité (sim priorite::settable) */
  const canPrio = $derived(!!info && mine && !!info.prioOk);
  /** sélection de plusieurs bâtiments : nos bâtiments consommateurs et leur priorité */
  const prioritizable = $derived(client.prioritySelection());
  // nos bras sélectionnés, réglés ou non sur le surplus (dépend de ui.selBuildings)
  const surplusArms = $derived(ui.selBuildings.length ? client.surplusSelection() : []);
  // diagnostic : ce qui bloque le bâtiment, en clair
  const baseStatus = $derived.by(() => {
    // nid de la faune : son état (horde, risque d'attaque) a sa propre ligne
    if (!info || !bdef || !d || bdef.cls === BClass.Nest) return { text: "", kind: "" };
    if (info.build >= 65536 && info.souche?.soil?.spent) return { text: "Lente : l'herbe est loin, plantez-en au bord du terreau", kind: "warn" };
    if (info.build < 65536 && bdef.key === "borehole") return { text: `Creusage ${Math.floor((info.build / 65536) * 100)} % : un semeur ou la Reine doit y travailler`, kind: "build" };
    // chantier des Transhumants hors du camp : il se construit avec ce que les chariots lui apportent
    if (info.build < 65536 && info.transh?.outside) return { text: `En construction ${Math.floor((info.build / 65536) * 100)} % · hors du camp : les chariots lui apportent ses matériaux` + (info.stalled ? " (en attente)" : ""), kind: info.stalled ? "warn" : "build" };
    if (info.build < 65536) return { text: `En construction ${Math.floor((info.build / 65536) * 100)} %` + (info.stalled ? " · en attente de matériaux" : ""), kind: info.stalled ? "warn" : "build" };
    // touché il y a moins de 5 s : pas de réparation (sim buildings/pose.rs, REPAIR_LOCK)
    if ((info.repairIn ?? 0) > 0 && info.hp < bdef.hp) return { text: `Sous le feu : réparable ${Math.ceil(info.repairIn / 20)} s après le dernier coup reçu`, kind: "warn" };
    if (paused) return { text: "En pause : ni énergie, ni ingrédients, ni production ; il reprendra là où il en était", kind: "paused" };
    if (info.upgrade > 0) return { text: `Amélioration en cours ${Math.floor(info.upgrade / 10)} % (${bdef.key === "main_generator" ? "toujours en service" : layer ? "elle pond toujours" : "arrêté"} pendant le chantier)`, kind: "build" };
    // un extracteur sur un gisement d'hydrocarbure n'a pas besoin d'électricité
    const powered = bdef.powerUse > 0 && !(bdef.cls === BClass.Extractor && (info.recipe === HYDROCARBON || info.recipe === GEYSER));
    // appoint : il brûle le combustible reçu en trop (hydrocarbure, carburant, cellule d'énergie ; sim use_power_fueled)
    if (powered && info.fuelPower === 2) return { text: info.net ? "Réseau insuffisant : complété par le combustible qu'il reçoit en trop" : "Hors zone : alimenté par le combustible qu'il reçoit en trop", kind: "good" };
    if (powered && !info.net) return { text: "Hors zone électrique : rapprochez-le d'un générateur ou d'un relais" + (info.fuelPower === 1 ? ", ou livrez-lui plus de combustible qu'il n'en consomme" : ""), kind: "warn" };
    // priorité : la zone manque d'énergie et la sert d'abord aux bâtiments plus prioritaires
    if (powered && info.prioWhy === 1) return { text: priorityNote(info), kind: "warn" };
    if (powered && info.sat < 512) return { text: info.sat === 0 ? "Sans courant : plus de combustible dans la zone" : `Sous-alimenté (${Math.round((info.sat / 1024) * 100)} %) : pas assez d'énergie`, kind: "warn" };
    // module des Transhumants : amélioration en cours d'installation
    if (info.transh?.mods?.job) return { text: `Installation d'une amélioration${bdef.cls === BClass.Depot || bdef.cls === BClass.Power ? " (toujours en service)" : " : à l'arrêt jusqu'à la fin"}`, kind: "build" };
    if (bdef.cls === BClass.Power && !["geothermal", "eppz_socket", "ark_dock"].includes(bdef.key) && !info.transh?.steam && !info.transh?.lava && (info.fuel ?? 0) <= 0 && info.build >= 65536) return { text: "Sans combustible : il ne produit rien", kind: "warn" };
    // gaz des geysers (sim/src/gaz.rs) : centrale sans source, extracteur sans centrale
    if (bdef.key === "geothermal" && info.build >= 65536 && !gasOf(info)[2]) return { text: "Sans gaz : reliez-la par des tuyaux de gaz à un extracteur posé sur un geyser", kind: "warn" };
    if (bdef.cls === BClass.Extractor && info.recipe === GEYSER && info.build >= 65536) {
      const g = gasOf(info);
      if (!g[3]) return { text: "Aucune centrale géothermique reliée : posez des tuyaux de gaz jusqu'à une centrale", kind: "warn" };
      if (info.working) return { text: `En marche : ${g[5]} kW de gaz vers ${g[3] > 1 ? `${g[3]} centrales` : "la centrale"}`, kind: "good" };
    }
    if (bdef.cls === BClass.Crafter && info.recipe !== RECIPE_NONE && !info.working) {
      const r = recipeIn(d, sb!.kind, d.recipes[info.recipe]);
      if (info.out + r.output[1] > Math.max(4, r.output[1] * 3)) return { text: `Sortie bloquée : ${d.items[r.output[0]].name} n'est pas emporté`, kind: "warn" };
      const miss = r.inputs.filter(([, n], j) => info.inv[j] < n).map(([it]) => d.items[it].name);
      if (miss.length) return { text: `En attente de : ${miss.join(", ")}`, kind: "warn" };
    }
    if (bdef.cls === BClass.Extractor && info.out >= 5) return { text: "Sortie bloquée : le minerai n'est pas emporté", kind: "warn" };
    if (bdef.cls === BClass.Factory && info.queue.length && !info.working) {
      const u = d.units[info.queue[0][0]];
      // une entrée de file : une unité, ou la portée entière d'un organisme de la Souche
      const k = Math.max(1, u.litter ?? 0);
      // graine-mère : elle ne paie rien (ses œufs paient), elle attend de la place ou un réseau
      if (u.litter) return { text: !info.net ? "Hors de tout réseau : elle ne pond pas" : broodFull ? `Limite atteinte : ${brood!.max} portées couvent, elle pondra à la prochaine éclosion` : "En attente : limite d'unités atteinte", kind: "warn" };
      const lack = u.cost.filter(([it, n]) => (info.stash[it] ?? 0) < n * k);
      const miss = lack.map(([it, n]) => `${n * k - (info.stash[it] ?? 0)} ${d.items[it].name}`);
      // ce que les dépôts à portée des drones de l'usine ont encore (voir drones::site_missing)
      const near = new Map(((info.missing ?? []) as number[][]).map(([it, , n]) => [it, n]));
      const empty = lack.some(([it]) => (near.get(it) ?? 0) <= 0);
      const how = empty ? "absent des dépôts proches" : "ses drones les apportent";
      if (miss.length) return { text: `En attente de : ${miss.join(", ")} (${how})`, kind: "warn" };
    }
    if (bdef.cls === BClass.Lab && !info.working && ui.research) return { text: `En attente ${bdef.race === 1 ? "d'ADN" : bdef.race === 2 ? "de relevés" : "de lots de recherche"}`, kind: "warn" };
    const low = bdef.powerUse > 0 && !(bdef.cls === BClass.Extractor && (info.recipe === HYDROCARBON || info.recipe === GEYSER)) && info.sat < 900 ? ` · énergie ${Math.round((info.sat / 1024) * 100)} %` : "";
    // en marche : performance de la dernière minute (débit réel rapporté au maximum de la machine)
    const perf = info.flowMax > 0 && (bdef.cls === BClass.Crafter || bdef.cls === BClass.Extractor) ? Math.min(100, Math.round((info.flow / info.flowMax) * 100)) : null;
    const perfTxt = perf !== null ? ` · ${perf} % de performance sur la dernière minute` : "";
    return info.working ? { text: "En marche" + perfTxt + low, kind: low || (perf !== null && perf < 50) ? "warn" : "good" } : { text: "En attente" + low, kind: "idle" };
  });
  // diagnostic, avec ce que la priorité basse y change (drones, relais et voisins servent d'abord les autres)
  const status = $derived.by(() => {
    const st = baseStatus;
    if (!info || info.prioWhy !== 2 || st.kind !== "warn") return st;
    return { text: `${st.text} · ${priorityNote(info)}`, kind: st.kind };
  });
  /** Débit d'un fabricant : objets par minute à pleine vitesse, et au niveau d'énergie actuel. */
  const rate = $derived.by(() => {
    // extracteur : débit calculé par la simulation (dixièmes d'objet par minute) ; nul si la sortie est bloquée
    if (info && bdef && bdef.cls === BClass.Extractor && info.extractMax) {
      return { max: info.extractMax / 10, now: info.working && info.out < 5 ? info.extractNow / 10 : 0, item: info.recipe };
    }
    if (!info || !bdef || !d || bdef.cls !== BClass.Crafter || info.recipe === RECIPE_NONE) return null;
    const r = recipeIn(d, sb!.kind, d.recipes[info.recipe]);
    const ticks = (r.time * 100) / Math.max(1, cspeed);
    const max = (1200 / ticks) * r.output[1];
    return { max, now: info.working ? max * Math.min(1, (info.sat ?? 1024) / 1024) : 0, item: r.output[0] };
  });
  /** Débit moyen de la dernière minute, compté par la simulation (dixièmes par minute) : ce qui a vraiment été produit. */
  const FLOW_UNIT: Partial<Record<number, string>> = {
    [BClass.Extractor]: "objets",
    [BClass.Crafter]: "objets",
    [BClass.Factory]: "unités",
    [BClass.Lab]: "cycles de recherche",
    [BClass.Depot]: "objets reçus",
    [BClass.Inserter]: "objets déplacés",
  };
  const flow = $derived.by(() => {
    if (!info || !bdef || info.build < 65536 || info.flow === undefined) return null;
    const unit = FLOW_UNIT[bdef.cls];
    // rendement : débit réel de la dernière minute rapporté au débit maximal (pleine énergie), calculé par la simulation
    const pct = info.flowMax > 0 ? Math.min(100, Math.round((info.flow / info.flowMax) * 100)) : null;
    return unit ? { v: info.flow / 10, unit, item: rate?.item, pct, max: (info.flowMax ?? 0) / 10 } : null;
  });
  /** Caractéristiques d'une recette dans ce bâtiment, à son niveau et à sa cadence : durée d'un cycle (s), énergie par cycle (kJ), objets par minute. */
  const recipeSpec = (r: { time: number; output: [number, number] }) => {
    const secs = r.time / 20 / (Math.max(1, (cspeed * (info?.clock ?? 100)) / 100) / 100);
    return { secs, energy: (info?.kwMax || bdef?.powerUse || 0) * secs, perMin: (60 / secs) * r.output[1] };
  };
  const fmt1 = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  /** débit signé : « +45,0 », « −30,1 », « 0,0 » (pas de signe pour rien) */
  const signed = (v: number) => (Math.abs(v) < 0.05 ? fmt1(0) : (v > 0 ? "+" : "−") + fmt1(Math.abs(v)));
  const fmtX = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  /** Multiplicateurs d'une machine (vitesse et énergie) : niveau, pureté du gisement, cadence. */
  const machineMults = $derived.by(() => {
    if (!info || !bdef || !d) return null;
    const lv = info.level ?? 0;
    const lvl = bdef.key === "furnace" ? d.furnaceLevels?.[lv] : bdef.cls === BClass.Extractor ? d.extractorLevels?.[lv] : null;
    return { speed: (lvl?.speed ?? 100) / 100, power: (lvl?.power ?? 100) / 100, purity: (info.purity || 100) / 100, clock: (info.clock ?? 100) / 100, clockPower: (info.clockPower ?? 1000) / 1000, lv: lvl ? lv + 1 : 0 };
  });
  /** Nom affiché : « <nom> niveau N » pour un bâtiment qui garde son type en s'améliorant (le modèle suivant d'un
   * assembleur, d'un mur ou d'une tourelle a son propre nom). */
  const title = $derived.by(() => {
    if (!bdef) return "";
    const levelled = layer || factoryLevels.length > 0 || ((bdef.race ?? 0) === 0 && (bdef.cls === BClass.Extractor || bdef.cls === BClass.Depot || bdef.cls === BClass.Power || bdef.key === "furnace"));
    return levelled ? levelTitle(bdef.name, info?.level ?? 0) : bdef.name;
  });
  /** Niveau actuel, pour la carte d'amélioration. */
  const upgCur = $derived.by(() => {
    if (!info || !bdef || !d) return "";
    const lv = info.level ?? 0;
    if (bdef.key === "furnace" && d.furnaceLevels?.[lv]) return `niveau ${lv + 1} sur ${d.furnaceLevels.length} : vitesse ×${fmtX(d.furnaceLevels[lv].speed / 100)}, ${Math.round((bdef.powerUse * d.furnaceLevels[lv].power) / 100)} kW`;
    if (bdef.cls === BClass.Extractor && d.extractorLevels?.[lv]) return `niveau ${lv + 1} sur ${d.extractorLevels.length} : vitesse ×${fmtX(d.extractorLevels[lv].speed / 100)}, énergie ×${fmtX(d.extractorLevels[lv].power / 100)}`;
    if (layer && d.broodLevels?.[lv]) return `niveau ${lv + 1} sur ${d.broodLevels.length} : ${d.broodLevels[lv].litters} portées à la fois`;
    if (factoryLevels[lv]) return `niveau ${lv + 1} sur ${factoryLevels.length} : production ×${fmtX(factoryLevels[lv].speed / 100)}`;
    if (bdef.key === "generator" && d.generatorLevels?.[lv]) return `niveau ${lv + 1} sur ${d.generatorLevels.length} : ${d.generatorLevels[lv].prod} kW`;
    if (bdef.cls === BClass.Wall && sb && wallUpgradeOf(d, sb.kind)) return `${bdef.name}, ${bdef.hp} points de vie`;
    if (bdef.cls === BClass.Turret && sb && kindUpgradeOf(d, sb.kind)) return `${bdef.name}, ${bdef.hp} points de vie`;
    return "";
  });
  /** cadence possible : de 10 à 250 %, avec assez de fragments (ceux de la machine et ceux en réserve) */
  const clockOk = (c: number, installed: number) => c >= 10 && c <= 250 && Math.max(0, Math.ceil((c - 100) / 50)) <= installed + ui.shards;
  const fmtE = (kj: number) => (kj >= 1000 ? `${(kj / 1000).toFixed(1)} MJ` : `${Math.round(kj)} kJ`);
  const STATE = ["à quai", "en route vers la destination", "à quai à destination", "en retour"];
  /** trains blindés : recherche, type d'unité par clé, coût d'une composition (locomotive et wagons, objets cumulés) */
  const armoredTech = $derived(d ? d.techs.findIndex((t) => t.key === "armored_trains") : -1);
  const unitIndex = (key: string) => d!.units.findIndex((u) => u.key === key);
  const trainCost = (aa: number, gun: number): [number, number][] => {
    const sum = new Map<number, number>();
    const add = (key: string, k: number) => {
      for (const [it, n] of d!.units[unitIndex(key)]?.cost ?? []) sum.set(it, (sum.get(it) ?? 0) + n * k);
    };
    add("armored_loco", 1);
    add("flak_wagon", aa);
    add("gun_wagon", gun);
    return [...sum];
  };
  const setWagons = (key: string, n: number) => {
    if (key === "gun_wagon") ui.trainGun = n;
    else ui.trainAA = n;
  };
  const isStation = $derived(!!bdef && (bdef.cls === BClass.Station || bdef.cls === BClass.CargoPad));
  const NI = $derived(d?.items.length ?? 27);
  const stashList = (recv: boolean) => (info?.stash?.length ? (info.stash as number[]).slice(recv ? NI : 0, recv ? 2 * NI : NI).map((n, i) => ({ i, n })).filter((x) => x.i > 0 && x.n > 0) : []);
  const hpf = $derived(info && bdef ? info.hp / bdef.hp : 1);
  /** la faune est le propriétaire caché qui suit les vrais joueurs */
  const isFauna = (o: number) => ui.players.length > 0 && o >= ui.players.length;
  const ownerName = (o: number) => (isFauna(o) ? "Faune" : (ui.names[o] ?? ""));
  const hexOf = (o: number) => "#" + (isFauna(o) ? NATURE_COLOR : playerColorOf(o)).toString(16).padStart(6, "0");
  const foreignColor = $derived(ui.selForeign >= 0 ? hexOf(ui.selForeign) : "");
  const enemyTeam = $derived(ui.selForeign >= 0 && (ui.players[ui.selForeign]?.team ?? -1) !== (ui.players[ui.me]?.team ?? -2));
  const dep = $derived(ui.selDeposit);
  const depUser = $derived(dep ? (ui.tick, client.depositUser()) : null);
  const owner = $derived(sb ? hexOf(sb.owner) : "");
  /** nid de la faune : [bêtes au nid, plafond, seuil d'attaque, âge (s), évolution ‰, pression, chance ‰] */
  const nest = $derived(info?.nest as number[] | null | undefined);
  /** ruine des Anciens : [EPPZ présent, joueur qui capture (-1), avancement ‰] */
  const ruin = $derived(info?.ruin as number[] | null | undefined);
  /** tapis : objets sur la case (de l'avant vers l'arrière) et sur toute la file (objet, nombre) */
  const belt = $derived(info?.belt as { tile: number[]; line: [number, number][]; tiles: number; cap: number; jam: number; powered: boolean } | null | undefined);
  // choix de recette : la grille ne s'ouvre que par « Changer de recette » (ou si aucune n'est choisie) ;
  // elle se referme quand on sélectionne un autre bâtiment
  let picking = $state(false);
  let pickFor = -1;
  $effect(() => {
    const r = ui.selBuilding?.ref ?? -1;
    if (r !== pickFor) {
      pickFor = r;
      picking = false;
    }
  });
</script>

<!-- catégorie de l'unité et forces et faiblesses de ses armes (sim/src/familles.rs) -->
{#snippet matchup(k: number)}
  {@const m = d ? unitMatchup(d, k) : null}
  {#if m}<span class="matchup small"><b>{m.cat}</b>{#if m.good.length}{" · "}<span class="mg">efficace contre {m.good.join(", ")}</span>{/if}{#if m.bad.length}{" · "}<span class="mb">peu efficace contre {m.bad.join(", ")}</span>{/if}</span>{/if}
{/snippet}

<!-- postures de combat : un bouton allumé par posture présente dans la sélection ; Tenir la position pour les unités et
     les usines (unités neuves) -->
{#snippet stanceRow(hold: boolean, factory: boolean)}
  <div class="cmds stances" role="group" aria-label="Posture de combat">
    {#each STANCES as s (s.k)}
      {#if hold || s.k !== STANCE_HOLD}
        {@const lit = (ui.stances & (1 << s.k)) !== 0}
        <button class="cmd" class:on={lit} aria-pressed={lit} title={stanceTitle(s, factory)} onclick={() => client.setStanceSelected(s.k)}><Icon name={s.icon} size={17} /><span class="key">{keyOf(s.id)}</span></button>
      {/if}
    {/each}
  </div>
{/snippet}
{#if sb && bdef && d}
  <!-- taille fixe (usine, machine qui produit, barre de progression) : l'en-tête reste, le reste défile -->
  <div class="panel sel" class:fixed>
    <div class="head" style:--pc={owner}>
      <div class="thumb">{#if sprite("buildings", bdef.key)}<img src={sprite("buildings", bdef.key)} alt="" />{/if}</div>
      <div class="ht">
        <div class="kicker">{ownerName(sb.owner)}</div>
        <b class="title">{title}</b>
        {#if info}
          <div class="hpline"><span class="hp" class:mid={hpf < 0.6} class:low={hpf < 0.3}><span style:width={hpf * 100 + "%"}></span></span><span class="num small">{info.hp}/{bdef.hp}</span></div>
        {/if}
      </div>
    </div>
    <div class="selbody">
    {#if BUILDING_DESCS[bdef.key]}<p class="udesc small">{BUILDING_DESCS[bdef.key]}</p>{/if}
    {#if status.text || canPause}
      <div class="stline">
        {#if status.text}<div class="status {status.kind}" title={fixed ? status.text : null}><span class="led"></span><span class="sttext">{status.text}</span></div>{/if}
        {#if canPause}
          <button class="icon-btn pausebtn" class:resume={paused} title={paused ? "Relancer" : "Mettre en pause, contenu gardé"} onclick={() => client.togglePauseSelected()}><Icon name={paused ? "play" : "pause"} size={13} /> {paused ? "Reprendre" : "Pause"} {#if keyOf("pauseBuilding")}<span class="key">{keyOf("pauseBuilding")}</span>{/if}</button>
        {/if}
      </div>
    {/if}
    {#if canPrio}
      <div class="prioline small">
        <span class="dim">Priorité</span>
        {#each PRIO_BUTTONS as p (p.prio)}
          <button class="icon-btn priobtn" class:on={(info?.prio ?? 0) === p.prio} class:hi={p.prio === 1} class:lo={p.prio === 2} title={p.title} onclick={() => client.setPrioritySelected(p.prio)}>{p.prio === 1 ? "▲ " : p.prio === 2 ? "▼ " : ""}{p.label}</button>
        {/each}
      </div>
    {/if}
    {#if stanceBs.length}{@render stanceRow(stanceFactory, stanceOnlyFactories)}{/if}
    {#if nest && nest.length && nest[0] === -1}
      <!-- nid greffé (apprivoisé par une Reine de la Souche) -->
      {@const [, brood, cap, next, have, lim] = nest}
      <div class="sgrid small nest">
        <span class="dim">Mordeurs du nid</span><span class="num">{brood}</span>
        <span class="dim">Prochaine portée</span><span class="num">{brood >= cap ? `aucune (${cap} mordeurs au plus, œufs compris)` : `3 œufs dans ${next} s`}</span>
        <span class="dim">Nids greffés</span><span class="num">{have} / {lim}</span>
      </div>
      <div class="status good"><span class="led"></span>Nid greffé : pond des mordeurs. Clic droit au sol : ralliement</div>
    {:else if nest && nest.length}
      {@const [home, max, need, age, evo, press, chance, tamer = -1, tame = 0] = nest}
      {#if tamer >= 0}
        <div class="tamebar"><span style="width: {tame / 10}%"></span></div>
        <div class="status {tamer === ui.me ? 'good' : 'warn'}"><span class="led"></span>Apprivoisé par {tamer === ui.me ? "votre Reine" : `la Reine de ${ui.names[tamer] ?? "un adversaire"}`} : {Math.floor(tame / 10)} %</div>
      {/if}
      <div class="sgrid small nest">
        <span class="dim">Horde au nid</span><span class="num">{home} / {max}</span>
        <span class="dim">Attaque dès</span><span class="num">{need} bêtes</span>
        <span class="dim">Âge du nid</span><span class="num">{Math.floor(age / 60)} min</span>
        <span class="dim">Évolution</span><span class="num">{(evo / 10).toFixed(0)} %</span>
        <span class="dim">Bâtiments proches</span><span class="num">{press ? `pression ${press}` : "aucun"}</span>
        <span class="dim">Risque d'attaque</span><span class="num">{chance ? `${(chance / 10).toFixed(1)} % / 10 s` : "nul"}</span>
      </div>
      <div class="status {home >= need && chance ? 'warn' : 'build'}"><span class="led"></span>{home >= need ? (chance ? "Horde prête à attaquer" : "Horde prête, pas de cible proche") : `La horde grossit : ${need - home} bête${need - home > 1 ? "s" : ""} avant de pouvoir attaquer`}</div>
    {/if}
    {#if ruin && ruin.length}
      {@const [has, holder, prog] = ruin}
      {#if has}
        <div class="status {holder === ui.me ? 'good' : holder >= 0 ? 'warn' : 'idle'}"><span class="led"></span>{holder < 0 ? "EPPZ à capturer : 10 s seul, à 4 cases" : `Capture par ${holder === ui.me ? "vous" : (ui.names[holder] ?? "un adversaire")} : ${Math.floor(prog / 10)} %`}</div>
      {:else}
        <div class="status idle"><span class="led"></span>L'EPPZ a été emporté</div>
      {/if}
    {/if}
    {#if info && info.build < 65536 && (info.missing ?? []).length}
      <!-- chantier : ce qui manque encore, et ce que les dépôts proches en ont (drones des constructeurs) -->
      <div class="row wrap"><span class="kicker">Manque</span>
        {#each info.missing as [it, n, near]}<span class="miss tip"><Item id={it} n={n} size={18} /><span class="small num" class:bad={near < n} class:dim={near >= n}>{near} à portée</span><span class="tt"><b>{d.items[it]?.name}</b><br /><span class="num">{n}</span> encore à apporter<br /><span class="num">{near}</span> dans vos dépôts à moins de {d.depot?.near ?? 30} cases</span></span>{/each}
      </div>
      <span class="dim small"><Icon name="logistics" size={12} /> Les drones apportent les matériaux des dépôts proches et des tapis à l'arrêt.</span>
    {/if}
    {#if mine && info}
      {#if info.build < 65536}
        <button class="icon-btn danger" onclick={() => client.cancelBuilding()}><Icon name="close" size={14} /> Annuler le chantier {#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>
      {:else if bdef.key === "ark_dock"}
        <span class="dim small">L'Arche le rembarque en partant.</span>
      {:else if bdef.key === "sylvan_root"}
        <!-- Sylve errante enracinée : elle se déracine ; ce qu'elle laisse dépérit en 2 min -->
        {#if (info.souche?.sylvan?.wither ?? 0) > 0}
          {@const sy = info.souche.sylvan}
          <div class="status warn"><span class="led"></span>Déracinée : dépérit dans {Math.ceil(sy.wither / 20)} s, puis disparaît (le terreau que d'autres racines tiennent reste)</div>
          <div class="upbar"><span style="width: {100 - (sy.wither / sy.total) * 100}%"></span></div>
        {:else}
          <button class="icon-btn" title="La Sylve repart (4 s) ; ce qu'elle laisse ici dépérit en 2 min" onclick={() => client.packSelected()}><Icon name="deploy" size={14} /> Déraciner {#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>
          {#if info.souche?.sylvan}<span class="dim small">Graine-mère provisoire : ne compte pas dans la limite des graines-mères · Sylves {info.souche.sylvan.n} / {info.souche.sylvan.max}</span>{/if}
        {/if}
      {:else if (bdef.race ?? 0) === 2 && bdef.key !== "t_pole"}
        <button class="icon-btn" title="Redevient un chenillard en 10 s" onclick={() => client.packSelected()}><Icon name="fold" size={14} /> Replier {#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>
      {:else}
        <button class="icon-btn danger" title="Démonté par les constructeurs proches, matériaux rendus" onclick={() => client.demolishSelected()}><Icon name="reclaim" size={14} /> Démolir {#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>
      {/if}
      {#if info.souche}
        {@const sv = info.souche}
        <div class="row small" title="Réserve partagée par les organes du réseau">
          <span class="kicker">Réseau</span>
          {#if sv.net}
            <Item id={SEVE} size={16} /> <span class="num">{sv.seve}</span> <Item id={SELS} size={16} /> <span class="num">{sv.sels}</span> <Item id={EAU} size={16} /> <span class="num">{sv.eau ?? 0}</span> <span class="dim">/ <span class="num">{sv.store}</span></span>
          {:else if bdef.key === "borehole"}<b class="bad">hors du terreau : amenez-y une racine pour construire le puits</b>{:else if !sv.heart}<b class="bad">hors du terreau : rien ne pousse</b>{:else}<span class="dim">le sien, une fois poussée</span>{/if}
        </div>
        {#if sv.heart}
          <div class="row small" title="Pousse grâce aux organismes sacrifiés"><span class="kicker">Sacrifices</span> <Item id={SEVE} size={16} /> <b class="num">{sv.heart.fed.toLocaleString("fr-FR")}</b><span class="dim"> / <span class="num">{sv.heart.need.toLocaleString("fr-FR")}</span> sève</span></div>
          <div class="upbar"><span style="width: {(sv.heart.fed / sv.heart.need) * 100}%"></span></div>
          <span class="dim small">Clic droit avec des organismes : ils s'y sacrifient.</span>
        {/if}
        {#if sv.biome !== undefined}
          {@const bn = BIOMES[sv.biome] ?? "prairie"}
          <div class="row small" title="La Souche ne pousse ni dans le désert ni sur les terres volcaniques : la graine-mère et le terraformeur les changent en prairie"><span class="kicker">Biome</span> <span>{BIOME_NAMES[bn]}</span>{#if bn === "desert" || bn === "volcan"} <span class="bad">· la Souche n'y pousse pas</span>{/if}</div>
        {/if}
        {#if sv.terra}
          {@const tf = sv.terra}
          <div class="row small" title="Change en prairie, une à une, la plus proche d'abord, les cases de désert et de terres volcaniques de son rayon ; c'est définitif">
            <span class="kicker">Terraforme</span>
            {#if tf.left > 0}<span><b class="num">{tf.left.toLocaleString("fr-FR")}</b> case{tf.left > 1 ? "s" : ""} à changer dans <span class="num">{tf.r}</span> cases</span>{#if tf.seve}<span class="dim">· <Item id={SEVE} size={14} />{tf.seve} <Item id={EAU} size={14} />{tf.eau} par case</span>{/if}{#if !tf.working}<span class="bad"> · en attente de sève ou d'eau</span>{/if}
            {:else}<span class="good">fini : tout est prairie dans ses {tf.r} cases</span>{/if}
          </div>
        {/if}
        {#if sv.far}<div class="row small" title="Plus loin de la graine-mère, plus cher"><span class="kicker">Distance</span> <span class="num">{sv.far / 2}</span> cases de la graine-mère <span class="dim">· coût +{sv.far} %</span></div>{/if}
        {#if sv.soil}
          {@const so = sv.soil}
          {@const cell = so.cellSels > so.cellSeve ? so.cellSels : so.cellSeve}
          <div class="row small" title="Une case d'herbe donne toujours autant ; plus elle est loin, plus elle met de temps à devenir du terreau">
            <span class="kicker">Herbe</span>
            {#if so.near >= 0}<span>à <b class="num">{so.near}</b> cases · une toutes les <b class="num" class:bad={so.spent}>{so.tenths < 100 ? fmt1(so.tenths / 10) : Math.round(so.tenths / 10)}</b> s</span><span class="dim">·</span> <Item id={so.cellSels > so.cellSeve ? SELS : SEVE} size={14} /><span class="num">+{fmtX(cell / 100)}</span>
            {:else}<span class={bdef.key === "root" ? "dim" : "bad"}>{bdef.key === "root" ? "plus rien à sa portée" : "plus d'herbe"}</span>{/if}
          </div>
          {#if bdef.key === "root" && so.left}<div class="row small"><span class="kicker">À sa portée</span> <span class="num">{so.left}</span><span class="dim"> case{so.left > 1 ? "s" : ""}{so.share < 950 ? `, dont ${Math.max(1, Math.round((so.left * so.share) / 1000))} pour elle` : ""}</span></div>{/if}
          {#if so.near >= 0 && so.share < 950 && bdef.key !== "root"}<div class="row small"><span class="kicker">Part</span> <span class="num">{Math.round(so.share / 10)} %</span><span class="dim"> (herbe partagée)</span></div>{/if}
        {/if}
        {#if sv.well}
          {@const wl = sv.well}
          <div class="row small" title="L'eau vient des nappes cachées sous la carte et des étendues d'eau proches ; un puits les épuise peu à peu"><span class="kicker">{bdef.key === "well" ? "Eau" : "Nappe"}</span>{#if wl.rate > 0}<Item id={EAU} size={14} /> <b class="num">{fmtX(wl.rate / 100)}</b><span class="dim"> /s{bdef.key === "well" ? "" : " pour un puits"} · {wl.avail.toLocaleString("fr-FR")} alentour</span>{:else}<span class="bad">sèche</span>{/if}</div>
          {#if wl.rate > 0 && wl.share !== undefined && wl.share < 950}<div class="row small" title="Les zones de puits voisins se chevauchent : chaque partie commune est partagée entre eux ; un puits à l'écart garde tout son débit"><span class="kicker">Part</span> <span class="num">{Math.round(wl.share / 10)} %</span><span class="dim"> (zone partagée avec d'autres puits)</span></div>{/if}
          {#if wl.sea > 0}<div class="row small" title="Les mers (étendues d'eau qui touchent le bord de la carte, ou très grandes) sont salées : un puits n'en tire rien sans la recherche Désalinisation. Les lacs sont d'eau douce."><span class="kicker">Mer</span> <span class="num">{wl.sea.toLocaleString("fr-FR")}</span><span class="bad"> alentour, salée : il faut la Désalinisation</span></div>{/if}
          {#if bdef.key === "well"}<div class="upbar"><span style="width: {Math.min(100, (wl.rate / Math.max(1, wl.max)) * 100)}%"></span></div>{/if}
        {/if}
        {#if sv.water}
          {@const wa = sv.water}
          <div class="row small water" title="Eau bue par la frondaison : 0,2 eau par seconde à 100 %, pour 50 % de vitesse en plus ; sans eau dans le réseau, elle va à son rythme">
            <span class="kicker">Eau</span>
            <button class="icon-btn" disabled={wa.pct <= 0} onclick={() => client.setWater(Math.max(0, wa.pct - 25))}>−</button>
            <b class="num">{wa.pct} %</b>
            <button class="icon-btn" disabled={wa.pct >= 200} onclick={() => client.setWater(Math.min(200, wa.pct + 25))}>+</button>
            {#if wa.pct > 0}<span class="dim">−{fmtX(wa.use / 100)} /s · </span><span class:good={wa.ok} class:bad={!wa.ok}>{wa.ok ? `+${Math.round(wa.bonus / 10)} % de vitesse` : "plus d'eau dans le réseau"}</span>{/if}
          </div>
        {/if}
        {#if sv.aid}
          {@const ai = sv.aid}
          <div class="row small" title="Clic droit avec des semeurs : ils s'y postent et l'aident. Chacun ajoute un peu moins que le précédent (25 %, 20 %, 17 %, 14 %…), {ai.max} au plus"><span class="kicker">Semeurs</span> <b class="num" class:good={ai.n > 0}>{ai.n}</b><span class="dim"> / {ai.max}</span>{#if ai.n}<span class="good">· +{Math.round(ai.bonus / 10)} %</span>{/if}{#if ai.next}<span class="dim">· le suivant +{Math.round(ai.next / 10)} %</span>{/if}</div>
        {/if}
        {#if sv.hatch >= 0}
          <div class="row small"><span class="kicker">Éclosion</span> <b>Béhémoth</b> <span class="num">{sv.hatch > 0 ? `dans ${Math.ceil(sv.hatch / 20)} s` : "dès qu'il y a de la place sous la limite d'unités"}</span></div>
          <div class="upbar"><span style="width: {100 - sv.hatch / 4}%"></span></div>
        {/if}
        {#if info.adapt?.known}
          {@const ad = info.adapt}
          {@const got = [0, 1, 2, 3, 4].filter((k) => ad.bits & (1 << k)).length}
          {@const adn = ui.stock[ADN] ?? 0}
          <div class="adapt">
            <div class="row small" title="Résistance de l'espèce à une famille d'armes, trois au plus"><span class="kicker">Caractères acquis</span> <span class="num">{got} / {ad.max}</span>{#if got < ad.max}<span class="dim">· prochain : <Item id={ADN} n={ad.cost} size={14} /></span>{/if}</div>
            {#each ADAPT_FAMILIES as name, k}
              {@const own = (ad.bits & (1 << k)) !== 0}
              {@const pct = Math.min(100, Math.floor((ad.scars[k] / ad.min) * 100))}
              <div class="row small fam">
                <span class="fname" class:good={own}>{name}</span>
                {#if own}<span class="good">−{ad.pct} %</span>
                {:else if pct < 100}<span class="dim num" title="Dégâts de cette famille subis par vos organismes">{ad.scars[k].toLocaleString("fr-FR")} / {ad.min.toLocaleString("fr-FR")}</span>
                {:else}<button class="icon-btn" disabled={got >= ad.max || adn < ad.cost} title={got >= ad.max ? "Trois caractères acquis au plus" : adn < ad.cost ? `Il faut ${ad.cost} ADN` : "Fixer cette résistance dans l'espèce"} onclick={() => client.adapt(k)}>Fixer</button>{/if}
              </div>
            {/each}
          </div>
        {/if}
        {#if sv.rateSeve || sv.rateSels}
          <div class="row small"><span class="kicker">Production</span>{#if sv.rateSeve}<Item id={27} size={16} /> <span class="num">{(sv.rateSeve / 100).toLocaleString("fr-FR")}</span>/s{/if}{#if sv.rateSels} <Item id={28} size={16} /> <span class="num">{(sv.rateSels / 100).toLocaleString("fr-FR")}</span>/s{/if}</div>
        {:else if bdef.key === "leaves" || bdef.key === "taproot"}
          <div class="row small"><span class="kicker">Production</span><span class="dim">aucune pour l'instant</span></div>
        {/if}
        {#if bdef.key === "leaves" || bdef.key === "taproot"}<div class="prodbar" class:off={!info.working || prod < 0} title="Prochaine unité de {bdef.key === 'leaves' ? 'sève' : 'sève ou de sels'} : {Math.floor(Math.max(0, prod) * 100)} %"><span style:width={Math.max(0, prod) * 100 + "%"}></span></div>{/if}
      {/if}
      {#if info.transh?.mods}<Upgrades mi={info.transh.mods} refs={[sb.ref]} reserve={fixed} />{/if}
      {#if info.transh?.cartsMax}
        {@const tc = info.transh}
        <div class="row small" title="Avec un chariot, clic droit sur un module : rapporter sa production ; Maj+clic droit sur un fabricant : le ravitailler ; clic droit sur une autre soute : lui porter ce que celle-ci a de plus.">
          <span class="kicker">Chariots</span> <b class="num">{tc.carts}</b><span class="dim"> / <span class="num">{tc.cartsMax}</span></span>
          {#if tc.carts < tc.cartsMax}{@const poor = !!tc.mods && !canPay(tc.mods.reach, tc.cartCost)}<button class="icon-btn" disabled={!mine || poor} onclick={() => client.hitchCart()} title={poor ? "Il manque des composants dans les réserves à moins de 30 cases" : hitchTitle(tc.carts, tc.cartsMax, "cette soute")}>Atteler un chariot {#each tc.cartCost as [it, n]}<Item id={it} n={n} size={14} />{/each}</button>{:else}<span class="dim">· {cartsFullText(tc.carts, tc.cartsMax, (tc.cartsTech && d?.techs[tc.cartsTech]?.name) || "")}</span>{/if}
        </div>
      {/if}
      {#if info.transh?.poles}
        {@const tp = info.transh}
        <div class="row small" title="Chaque poteau agrandit la zone">
          <span class="kicker">Poteaux</span> <b class="num">{tp.poles.length}</b><span class="dim"> / <span class="num">{tp.polesMax}</span></span>
          {#if tp.poles.length < tp.polesMax}<button class="icon-btn" onclick={() => client.startPole()} title="Planter un poteau à {tp.poleReach} cases au plus ; Maj : plusieurs"><Icon name="power" size={14} /> Planter un poteau</button>{/if}
        </div>
      {/if}
      {#if info.transh?.geyser && !info.transh.steam}
        <span class="dim small">Posé sur un geyser : la turbine à vapeur (spécialité) l'y ferait tourner sans combustible.</span>
      {/if}
      {#if info.transh?.onLava && bdef.key === "t_drill"}
        <div class="row small" title="Écumoire de lave : ni gisement, ni usure, ni épuisement"><span class="kicker">Lave</span> <span>fer et cuivre en alternance</span><span class="dim"> · débit ×<span class="num">{((info.transh.drill ?? 0) / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}</span> un extracteur, sans usure</span></div>
      {/if}
      {#if info.transh?.net}
        <div class="row small" title="Les bâtiments qui se touchent se passent tous les objets, de proche en proche"><span class="kicker">Réseau</span> <b class="num">{info.transh.net}</b> <span class="dim">{info.transh.net > 1 ? "bâtiments" : "bâtiment"}</span></div>
      {/if}
      {#if info.transh && info.transh.wear >= 0}
        <div class="row small" title="L'usure baisse le débit ; le gisement se reconstitue seul"><span class="kicker">Usure du gisement</span> <b class="num" class:bad={info.transh.wear >= 500}>{Math.round(info.transh.wear / 10)} %</b><span class="dim"> · débit ×<span class="num">{((info.transh.drill ?? 0) / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}</span> un extracteur</span></div>
      {/if}
      {#if info.clockable && info.build >= 65536}
        {@const ck = info.clock ?? 100}
        {@const inst = info.shards ?? 0}
        <div class="row small clock" title="Plus vite, mais plus gourmand. Au-dessus de 100 % : un fragment d'énergie par 50 %, gagné sur les nids.">
          <span class="kicker">Cadence</span>
          <button class="icon-btn" disabled={!mine || !clockOk(ck - 10, inst)} aria-label="Ralentir" onclick={() => client.setClock(ck - 10)}>−</button>
          <b class="num">{ck} %</b>
          <button class="icon-btn" disabled={!mine || !clockOk(ck + 10, inst)} aria-label="Accélérer" title={ck < 250 && !clockOk(ck + 10, inst) ? `Il faut un fragment d'énergie : détruisez un nid` : "Accélérer"} onclick={() => client.setClock(ck + 10)}>+</button>
          <span class="dim">· énergie ×<span class="num">{((info.clockPower ?? 1000) / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}</span></span>
          <span class="dim nowrap">· fragments <span class="num">{inst}</span> installé{inst > 1 ? "s" : ""}, <span class="num">{ui.shards}</span> en réserve</span>
        </div>
      {/if}
      {#if info.build >= 65536 && info.kwMax > 0 && (bdef.cls === BClass.Crafter || bdef.cls === BClass.Extractor) && machineMults}
        {@const m = machineMults}
        <div class="row small" title={`${bdef.powerUse} kW de base${m.lv ? ` × ${fmtX(m.power)} (niveau ${m.lv})` : ""} × ${fmtX(m.clockPower)} (cadence ${Math.round(m.clock * 100)} %)`}><span class="kicker">Énergie</span> <b class="num">{info.kwMax}</b> kW à pleine marche</div>
      {/if}
      {#if info.purity}
        <div class="row small"><span class="kicker">Pureté</span> <b class="purity p{info.purity}">{info.purity >= 200 ? "Pur" : info.purity <= 50 ? "Impur" : "Normal"}</b><span class="dim num">· rendement ×{(info.purity / 100).toLocaleString("fr-FR")}</span></div>
      {/if}
      {#if info.well}
        {@const wl = info.well as number[]}
        <div class="row small" title="Puits d'hydrocarbure : chaque unité tirée entame la réserve ; le débit suit la réserve, de 100 % à 25 % (plancher, gardé pour toujours)"><span class="kicker">Réserve</span> <b class="num">{Math.round(wl[0] / 10)} %</b><span class="dim num">· débit {Math.round(wl[1] / 10)} %</span></div>
        {#if wl[0] <= 0}<div class="status warn"><span class="led"></span>Puits au plancher : 25 % du débit pour toujours. Un puits neuf rendrait quatre fois plus.</div>{/if}
      {/if}
      {#if info.ore}
        {@const or = info.ore as number[]}
        <div class="row small" title="Gisement de minerai : chaque unité extraite ou récoltée l'entame ; vide, l'extracteur s'arrête. Chaque recherche Forage profond (une par palier) l'agrandit, même entamé"><span class="kicker">Gisement</span> <b class="num" class:bad={or[0] <= 0}>{or[0].toLocaleString("fr-FR")}</b><span class="dim num"> sur {or[1].toLocaleString("fr-FR")} · {or[1] > 0 ? Math.round((or[0] / or[1]) * 100) : 0} %</span></div>
        <div class="upbar"><span style="width: {or[1] > 0 ? Math.min(100, (or[0] / or[1]) * 100) : 0}%"></span></div>
        {#if or[0] <= 0}<div class="status warn"><span class="led"></span>Gisement épuisé : l'extracteur est à l'arrêt. Ouvrez un autre gisement, ou creusez plus profond (Forage profond).</div>{/if}
      {/if}
      {#if bdef.key === "geothermal" && info.build >= 65536}
        {@const out = info.genOut ?? 0}
        {@const g = gasOf(info)}
        <div class="row small"><span class="kicker">Fournit</span> <span class="num">{out}</span> / <span class="num">{Math.round((bdef.powerProd * (info.clock ?? 100)) / 100)}</span> kW <span class="dim">· selon le gaz reçu, qui ondule avec les geysers</span></div>
        {#if g[2]}
          <div class="row small" title="Tuyaux, extracteurs posés sur un geyser et centrales géothermiques qui se touchent par un côté"><span class="kicker">Réseau de gaz</span> <span>{gasNetText(g)}</span></div>
          {#if gasLost(g)}<span class="dim small">Gaz perdu : <span class="num">{gasLost(g)}</span> kW de plus que ses centrales n'en brûlent. Une centrale de plus sur ce réseau le changerait en électricité.</span>{/if}
        {/if}
        <span class="dim small">Aucune combustion : brûle le gaz des geysers que lui portent les tuyaux, ou celui du geyser sous elle.</span>
      {:else if info.transh?.lava && info.build >= 65536}
        {@const out = info.genOut ?? 0}
        <div class="row small"><span class="kicker">Fournit</span> <span class="num">{out}</span> / <span class="num">{Math.round((info.transh.kw * 1.5 * (info.clock ?? 100)) / 100)}</span> kW</div>
        <span class="dim small">Échangeur de lave : aucune combustion, une fois et demie sa puissance, sans ondulation.</span>
      {:else if info.transh?.steam && info.build >= 65536}
        {@const out = info.genOut ?? 0}
        {@const purity = info.transh.geyser}
        {@const base = Math.round((info.transh.kw * purity * (info.clock ?? 100)) / 10000)}
        <div class="row small"><span class="kicker">Fournit</span> <span class="num">{out}</span> kW <span class="dim">· de <span class="num">{Math.round(base / 2)}</span> à <span class="num">{Math.round(base * 1.5)}</span> kW selon le geyser</span></div>
        <span class="dim small">Moyenne : <span class="num">{base}</span> kW · turbine à vapeur sur un geyser {purity >= 200 ? "pur" : purity <= 50 ? "impur" : "normal"} : aucune combustion</span>
      {:else if (bdef.key === "eppz_socket" || bdef.key === "ark_dock") && info.build >= 65536}
        {@const out = info.genOut ?? 0}
        <div class="row small"><span class="kicker">Fournit</span> <span class="num">{out}</span> / <span class="num">{Math.round((bdef.powerProd * (info.clock ?? 100)) / 100)}</span> kW</div>
        <span class="dim small">{bdef.key === "ark_dock" ? "Relié à l'Arche" : "EPPZ installé"} : aucune combustion, la production ne s'épuise pas.</span>
      {:else if bdef.cls === BClass.Power && info.build >= 65536}
        {@const gl = d.generatorLevels && bdef.key === "generator" ? d.generatorLevels : null}
        {@const main = bdef.key === "main_generator"}
        {@const ml = main ? d.mainGeneratorLevels : null}
        {@const kw = Math.round(((info.upgrade > 0 && !main ? 0 : gl ? gl[Math.min(info.level ?? 0, gl.length - 1)].prod : info.transh?.kw || bdef.powerProd) * (info.clock ?? 100)) / 100)}
        {@const fu = d.fuel}
        {@const cell = bdef.key === "crystal_reactor"}
        {@const unit = fu ? (cell ? fu.cell : fu.hydrocarbon) : 0}
        {@const tank = info.fuelTank ?? 0}
        {@const fuel = info.fuel ?? 0}
        {@const out = info.genOut ?? 0}
        <div class="row small"><span class="kicker">Combustible</span> <Item id={cell ? ENERGY_CELL : HYDROCARBON} size={16} />
          <span class="fuelbar" class:empty={fuel <= 0}><span style:width={tank ? (100 * fuel) / tank + "%" : "0"}></span></span>
          {#if unit}<span class="nowrap"><span class="num">{(fuel / unit).toFixed(1)}</span><span class="dim"> / {(tank / unit).toFixed(0)}</span></span>{/if}
          {#if fuel > 0 && out > 0}<span class="dim"> · encore <span class="num">{Math.ceil(fuel / out / 20)}</span> s à cette charge</span>{/if}
        </div>
        <div class="row small"><span class="kicker">Fournit</span> <span class="num">{out}</span> / <span class="num">{kw}</span> kW{#if gl} <span class="dim">· niveau {(info.level ?? 0) + 1}/{gl.length}</span>{/if}{#if info.upgrade > 0 && !main} <span class="dim">(arrêté pendant l'amélioration)</span>{/if}</div>
        {#if ml}
          {@const lv = Math.min(info.level ?? 0, ml.length - 1)}
          <div class="row small"><span class="kicker">Zone</span> <span class="num">{ml[lv].supply}</span> cases autour <span class="dim">· niveau {lv + 1}/{ml.length}</span></div>
        {/if}
        {#if bdef.key === "hydro_plant"}
          <span class="dim small">Centrale d'appoint : ne produit que ce que les autres sources de sa zone ne couvrent pas{out <= 0 ? " ; au repos, elle ne brûle rien" : ""}. Brûle de l'hydrocarbure, ou du carburant (5 fois plus d'énergie).</span>
        {:else}
          <span class="dim small">Brûle {cell ? "des cellules d'énergie" : "de l'hydrocarbure, ou du carburant (5 fois plus d'énergie)"}, d'autant plus vite que sa zone consomme.</span>
        {/if}
      {/if}
      {#if flow && bdef.cls !== BClass.Crafter && bdef.cls !== BClass.Extractor}
        <div class="row small" title="Produit sur la dernière minute"><span class="kicker">Dernière minute</span> {#if flow.item}<Item id={flow.item} size={16} />{/if} <span class="num">{flow.v.toFixed(1)}</span> {flow.unit}/min{#if flow.pct !== null} <span class="num pct" class:good={flow.pct >= 90} class:warn={flow.pct < 50}>{flow.pct} %</span> <span class="dim">du max ({flow.max.toFixed(1)}/min)</span>{/if}</div>
      {/if}
      {#if info.twins}
        <div class="row small twins" title="Les machines identiques collées se partagent leur contenu"><span class="kicker">Jumelée</span> {bdef.cls === BClass.Crafter ? "ingrédients et produits partagés" : bdef.key === "hydro_plant" ? "donne son combustible, sans en recevoir," : bdef.cls === BClass.Power ? "combustible partagé" : "ingrédients partagés"} avec {bdef.cls === BClass.Power ? (info.twins === 1 ? "le générateur collé" : `${info.twins} générateurs collés`) : info.twins === 1 ? "la machine collée" : `${info.twins} machines collées`}</div>
      {/if}
      {#if belt}
        {@const slots = belt.tiles ? belt.cap / belt.tiles : 4}
        {@const onLine = belt.line.reduce((s, [, n]) => s + n, 0)}
        <div class="belt">
          <div class="row small"><span class="kicker">Sur cette case</span>
            <span class="lane" title="Objets sur cette case, dans le sens de la marche">
              {#each Array(Math.max(0, slots - belt.tile.length)) as _}<span class="bslot"></span>{/each}
              {#each [...belt.tile].reverse() as it}<span class="bslot full"><Item id={it} size={18} /></span>{/each}
              <span class="arrow">▸</span>
            </span>
            <span class="num dim">{belt.tile.length}/{slots}</span>
          </div>
          <div class="row small wrap"><span class="kicker">Sur la file</span>
            {#each belt.line as [it, n]}<span class="tip"><Item id={it} {n} size={16} /><span class="tt">{d.items[it]?.name} : {n}</span></span>{:else}<span class="dim">vide</span>{/each}
            <span class="dim num">· {onLine}/{belt.cap} sur {belt.tiles} case{belt.tiles > 1 ? "s" : ""}</span>
          </div>
          {#if belt.jam >= slots}<div class="status warn"><span class="led"></span>Sortie bouchée : {belt.jam} objets à l'arrêt en bout de file</div>{/if}
        </div>
      {/if}
      {#if bdef.cls === BClass.Crafter}
        <div class="rhead">
          <span class="kicker">Recette</span>
          {#if info.recipe !== RECIPE_NONE && !picking}
            <button class="icon-btn small" onclick={() => (picking = true)}><Icon name="repeat" size={13} /> Changer de recette</button>
          {:else if picking}
            <button class="icon-btn small ghost" onclick={() => (picking = false)}><Icon name="close" size={13} /> Annuler</button>
          {/if}
        </div>
        {#if info.recipe === RECIPE_NONE || picking}
        <div class="recipes">
          <button class="rc none" class:on={info.recipe === RECIPE_NONE} onclick={() => { client.setRecipe(RECIPE_NONE); picking = false; }}>
            <span class="dim small">{bdef.crafter === 1 ? "Aucune" : "Automatique"}</span>
            {#if bdef.crafter !== 1}<span class="dim tiny">selon le minerai reçu</span>{/if}
          </button>
          {#each recipes as { r, i }}
            {@const ok = hasTechUI(r.tech)}
            {@const s = recipeSpec(r)}
            <div class="tip">
              <button class="rc" class:on={info.recipe === i} class:locked={!ok} disabled={!ok} onclick={() => { client.setRecipe(i); picking = false; }}>
                <span class="rflow">
                  <span class="rin">{#each r.inputs as [it, n]}<Item id={it} n={n} size={18} />{/each}</span>
                  <span class="arrow">▸</span>
                  <Item id={r.output[0]} n={r.output[1]} size={24} />
                </span>
                <span class="rname">{d.items[r.output[0]].name}</span>
                <span class="rmeta num"><span><Icon name="power" size={11} />{fmtE(s.energy)}</span><span><Icon name="clock" size={11} />{s.secs.toFixed(1)} s</span></span>
                {#if !ok}<span class="lk"><Icon name="lock" size={12} /></span>{/if}
              </button>
              <div class="tt">
                <b>{d.items[r.output[0]].name} ×{r.output[1]}</b>{#if !ok}<br /><span class="bad"><Icon name="lock" size={12} /> Recherche : {d.techs[r.tech]?.name}</span>{/if}<br />
                <span class="dim">Coût :</span> {r.inputs.map(([it, n]) => `${n} ${d.items[it].name}`).join(", ")}<br />
                <span class="dim">Durée :</span> <span class="num">{s.secs.toFixed(1)} s</span> · <span class="dim">énergie :</span> <span class="num">{fmtE(s.energy)}</span> ({bdef.powerUse} kW)<br />
                <span class="dim">Production :</span> <span class="num">{s.perMin.toFixed(1)}</span>/min · <span class="dim">consommation :</span> {r.inputs.map(([it, n]) => `${((n * 60) / s.secs).toFixed(1)} ${d.items[it].name}`).join(", ")} /min
              </div>
            </div>
          {/each}
        </div>
        {#if lockedRecipes}<button class="ghost rlock small" onclick={() => (ui.showRecipes = true)}><Icon name="lock" size={12} /> {lockedRecipes} recette{lockedRecipes > 1 ? "s" : ""} à débloquer par la recherche</button>{/if}
        {/if}
        {#if info.recipe !== RECIPE_NONE && d.recipes[info.recipe] && !picking}
          {@const r = recipeIn(d, sb!.kind, d.recipes[info.recipe])}
          {@const sh = recipeSheet(r, info as CrafterInfo)}
          {@const m = machineMults}
          {@const spec = recipeSpec(r)}
          <!-- recette en cours : ingrédients (tampon, besoin), produit ; par minute à pleine marche et sur la dernière minute -->
          <div class="sheet">
            <div class="srow shead dim"><span>Par fabrication <span class="num">({fmt1(spec.secs)} s)</span></span><span>Tampon</span><span title={m ? `${fmt1((1200 / r.time) * r.output[1] * ((bdef.speed ?? 100) / 100))} /min de base${m.lv ? ` × ${fmtX(m.speed)} (niveau ${m.lv})` : ""} × ${fmtX(m.clock)} (cadence)` : ""}>Pleine marche</span><span title="Dernière minute">Réel</span></div>
            {#each sh.inputs as row}
              <div class="srow {row.state}">
                <span class="sname"><Item id={row.item} n={row.need} size={18} /> {d.items[row.item].name}</span>
                <span class="num buf" title="Dans le tampon d'entrée / il en faut par fabrication"><b>{row.have}</b><span class="dim">{` / ${row.need}`}</span></span>
                <span class="num">{signed(-row.maxPerMin)}<span class="dim">/min</span></span>
                <span class="num" class:dim={row.nowPerMin === 0}>{signed(-row.nowPerMin)}<span class="dim">/min</span></span>
              </div>
              <!-- fiche de taille fixe : la ligne de la raison garde sa place -->
              {#if row.state !== "ok"}<div class="sreason {row.state}">{row.state === "missing" ? "Il manque" : "Bientôt à court"} : {row.reason}</div>{:else if fixed}<div class="sreason" aria-hidden="true">&nbsp;</div>{/if}
            {/each}
            <div class="srow out" class:blocked={sh.product.blocked}>
              <span class="sname"><span class="arrow">▸</span><Item id={sh.product.item} n={sh.product.perCraft} size={20} /> {d.items[sh.product.item].name}</span>
              <span class="num buf" title="Produits en attente de départ / plafond avant arrêt"><b>{sh.product.waiting}</b><span class="dim">{` / ${sh.product.cap}`}</span></span>
              <span class="num good">{signed(sh.product.maxPerMin)}<span class="dim">/min</span></span>
              <span class="num">{signed(sh.product.nowPerMin)}<span class="dim">/min</span> <span class="pct" class:good={sh.pct >= 90} class:warn={sh.pct < 50}>{sh.pct} %</span></span>
            </div>
            {#if sh.product.blocked}<div class="sreason missing">Sortie bloquée : rien n'emporte {d.items[sh.product.item].name.toLowerCase()} (bras, tapis ou voisin qui l'accepte)</div>{:else if sh.product.waiting > 0}<div class="sreason dim">{sh.product.waiting} en attente de départ</div>{:else if fixed}<div class="sreason" aria-hidden="true">&nbsp;</div>{/if}
          </div>
          <div class="prodbar" class:off={!info.working || prod < 0} title="Fabrication en cours : {Math.floor(Math.max(0, prod) * 100)} %"><span style:width={Math.max(0, prod) * 100 + "%"}></span></div>
          <div class="perfbar" title="Débit réel de la dernière minute, rapporté à la pleine marche"><span style:width={sh.pct + "%"}></span></div>
        {/if}
      {:else if bdef.cls === BClass.Factory && !(layer && info.build < 65536)}
        {#if info.outpost}<OutpostPanel o={info.outpost} ref={sb.ref} mine={sb.owner === ui.me} />{/if}
        {#if unitTabList.length || tierList.length || info.transh?.hulks}
          <!-- Industriels : un onglet par palier ; Transhumants : unités de combat, chariots (game/shopTabs.ts) ou épaves ramenées par le mécano -->
          <div class="shoptabs" role="tablist">
            {#each tierList as t (t)}
              {@const nq = queuedInTier(d, info.queue, t)}
              {@const open = factoryKinds.some((i) => d.units[i].tier === t && hasTechUI(d.units[i].tech) && (d.units[i].flevel ?? 0) <= (info.level ?? 0))}
              {@const pack = d.items[PACK1 + t - 1]}
              <button class="icon-btn small" class:on={tierTab === t} class:shut={!open} role="tab" aria-selected={tierTab === t} title={open ? `Unités du palier ${t}` : `Unités du palier ${t} : aucune encore ouverte (recherche, niveau d'usine ou dalles de hangars)`} onclick={() => (ui.tierTab[bdef.factory] = t)}>{#if pack && sprite("items", pack.key)}<img class="tico" src={sprite("items", pack.key)} alt="" width="14" height="14" />{/if} Palier {t}{#if nq}<span class="tq num" title="{nq} en file">{nq}</span>{/if}</button>
            {/each}
            {#each UNIT_TABS.filter((t) => unitTabList.includes(t.key)) as t (t.key)}
              {@const on = shopTab === "prod" && unitTab === t.key}
              {@const nq = queuedIn(d, info.queue, t.key)}
              <button class="icon-btn small" class:on role="tab" aria-selected={on} title={t.tip} onclick={() => { shopTab = "prod"; ui.unitTab = t.key; }}><Icon name={t.icon} size={13} /> {t.name}{#if nq}<span class="tq num" title="{nq} en file">{nq}</span>{/if}</button>
            {:else}
              {#if !tierList.length}<button class="icon-btn small" class:on={shopTab === "prod"} role="tab" aria-selected={shopTab === "prod"} onclick={() => (shopTab = "prod")}><Icon name="factory" size={13} /> Production</button>{/if}
            {/each}
            {#if info.transh?.hulks}<button class="icon-btn small" class:on={shopTab === "hulks"} role="tab" aria-selected={shopTab === "hulks"} onclick={() => (shopTab = "hulks")}><Icon name="mod_repair" size={13} /> Épaves{#if info.transh.hulks.length} <span class="num">({info.transh.hulks.length})</span>{/if}</button>{/if}
          </div>
        {/if}
        {#if info.transh?.hulks && shopTab === "hulks"}
          <Hulks shop={sb.ref} hulks={info.transh.hulks} max={info.transh.hulksMax} towing={info.transh.towing} tow={info.transh.tow} mecano={info.transh.mecano} stash={info.stash ?? []} />
        {:else}
        {#if brood}
          <!-- limite de portées : une place par portée, remplie à mesure qu'elle couve -->
          <div class="row brood" title="Une portée garde sa place jusqu'à l'éclosion de son dernier œuf"><span class="kicker">Portées en couvaison</span> <b class="num count" class:full={broodFull}>{brood.litters.length} / {brood.max}</b>{#if broodFull}<span class="full small">limite atteinte</span>{/if}</div>
          <div class="litters" class:full={broodFull}>
            {#each Array.from({ length: brood.max }, (_, k) => brood.litters[k]) as l}
              {#if l}
                {@const eu = d.units[l[0]]}
                <span class="place tip" class:wait={l[4]}>
                  {#if sprite("units", eu.key)}<img src={sprite("units", eu.key)} alt="" />{:else}<span class="ab">{abbrev(eu.name)}</span>{/if}
                  <span class="nb num">{l[1]}</span>
                  <span class="prog" style:width="{Math.min(100, Math.max(0, 100 - (l[2] / Math.max(1, l[3])) * 100))}%"></span>
                  <span class="tt"><b>{eu.name}</b><br /><span class="num">{l[1]}</span> œuf{l[1] > 1 ? "s" : ""}, éclosion dans <span class="num">{Math.ceil(l[2] / 20)}</span> s{#if l[4]}<br /><span class="bad">En attente de sève ou de sels</span>{/if}</span>
                </span>
              {:else}<span class="place empty" title="Place libre"></span>{/if}
            {/each}
          </div>
        {/if}
        <div class="units">
          {#each factoryUnits as { u, i }, slot}
            {@const arkFull = u.key === "ark" && !!info.transh?.arks && info.transh.arks[1] >= info.transh.arks[2]}
            {@const lock = queueLock(u, info)}
            {@const lowLevel = lock !== null}
            {@const ok = hasTechUI(u.tech) && !arkFull && !lowLevel}
            {@const q = info.queue.find((e: [number, number]) => e[0] === i)}
            {@const hk = keyOf(`factory${slot + 1}`)}
            <div class="tip">
              <button class="ub" class:locked={!ok} disabled={!hasTechUI(u.tech) || (lowLevel && !q) || (arkFull && !q)} onclick={(e) => client.queueUnit(i, e.shiftKey ? 5 : 1)} oncontextmenu={(e) => { e.preventDefault(); client.queueUnit(i, e.shiftKey ? -5 : -1); }}>
                {#if sprite("units", u.key)}<img src={sprite("units", u.key)} alt="" />{:else}<span class="ab">{abbrev(u.name)}</span>{/if}
                {#if q}<span class="qn num">{q[1]}</span>{/if}
                {#if prod >= 0 && info.queue[0]?.[0] === i}<span class="uprog" style:width={prod * 100 + "%"}></span>{/if}
                {#if u.litter}<span class="lit num">×{u.litter}</span>{/if}
                {#if info.transh?.mods?.kits && kitsOf(info.transh.mods.kits, i).active}<span class="lit num" title="Sort équipé selon ce gabarit">{["I", "II", "III"][kitsOf(info.transh.mods.kits, i).active - 1]}</span>{/if}
                {#if !ok}<span class="lk"><Icon name="lock" size={12} /></span>{/if}
                {#if hk}<span class="hk key">{hk}</span>{/if}
              </button>
              <div class="tt"><b>{u.name}</b><br />{#if UNIT_DESCS[u.key]}<span class="udesc">{UNIT_DESCS[u.key]}</span>{/if}{@render matchup(i)}{#if !hasTechUI(u.tech)}<span class="bad"><Icon name="lock" size={12} /> Recherche : {d.techs[u.tech].name}</span><br />{/if}{#if lock}<span class="bad"><Icon name="lock" size={12} /> {lock}</span><br />{/if}{#if hasTechUI(u.tech) && arkFull}<span class="bad"><Icon name="lock" size={12} /> {info.transh.arks[2]} Arches au plus : {info.transh.arks[0]} en jeu, {info.transh.arks[1] - info.transh.arks[0]} en file</span><br />{/if}
                <span class="num">PV {u.hp} · {(u.speed / 10).toFixed(1)} c/s · {u.litter ? `éclosion en ${10 + 2 * u.build} s` : `${u.build} s`}</span><br />
                {#if u.litter}<span class="good">Portée de {u.litter} œufs{brood ? `, ${brood.max} portées à la fois` : ""}</span><br /><span class="dim">La portée, en tout :</span> <Cost cost={u.cost.map(([it, n]): [number, number] => [it, n * u.litter])} have={info.souche ? upgHave : undefined} />{:else}<Cost cost={u.cost} have={(bdef.race ?? 0) === 0 ? info.reach : undefined} />{/if}</div>
            </div>
          {/each}
        </div>
        {#if info.transh?.mods?.kits}
          <!-- Transhumants : gabarits d'équipement des unités de l'atelier -->
          {@const kinds = factoryUnits.filter(({ i }) => hasKits(d, i))}
          <!-- onglet sans unité à gabarits (chariots) : pas de ligne -->
          {#if kinds.length}<div class="row wrap small"><span class="kicker">Équipement</span>{#each kinds as { u, i }}<button class="icon-btn small" class:on={kitKind === i} onclick={() => (kitKind = kitKind === i ? -1 : i)}>{u.name}</button>{/each}</div>{/if}
          {#if kitKind >= 0 && kinds.some(({ i }) => i === kitKind)}<KitPanel kind={kitKind} kits={info.transh.mods.kits} reach={info.transh.mods.reach} />{/if}
          {#if info.transh.mods.kit && info.working}<span class="dim small">L'unité en cours sortira équipée.</span>{/if}
        {/if}
        <div class="row">
          <label class="rep"><input type="checkbox" checked={info.repeat} onchange={(e) => client.toggleRepeat((e.target as HTMLInputElement).checked)} /> <Icon name="repeat" size={14} /> Répéter</label>
        </div>
        <!-- unité en cours, sa barre et ce qui manque : places gardées même file vide (la fiche ne bouge pas) -->
        {#if info.queue.length}
          {@const cur = d.units[info.queue[0][0]]}
          <div class="row cur"><span class="kicker">En cours · {cur.name}{cur.litter ? ` (portée de ${cur.litter})` : ""}</span>{#if !cur.litter}{#each cur.cost as [it, n]}<Item id={it} n={info.stash[it] ?? 0} need={n} size={16} />{/each}{/if}{#if prod >= 0}<span class="num small prodpct">{Math.floor(prod * 100)} %</span>{/if}</div>
        {:else}
          <div class="row cur"><span class="kicker">En cours</span><span class="dim small">File vide</span></div>
        {/if}
        <div class="prodbar" class:off={!info.working || prod < 0}><span style:width={(info.queue.length ? Math.max(0, prod) : 0) * 100 + "%"}></span></div>
        <div class="row wrap missrow">{#if (info.missing ?? []).length}<span class="kicker">Manque</span>{#each info.missing as [it, n, near]}<span class="miss"><Item id={it} n={n} size={16} /><span class="small num" class:bad={near < n} class:dim={near >= n}>{near} à portée</span></span>{/each}{/if}</div>
        {/if}
        <!-- ravitaillement et ralliement : sur une ligne quand la place le permet -->
        <div class="hints">
        {#if (bdef.race ?? 0) === 2}
          <!-- Transhumants : pas de drones (docs/spec/races.md) -->
          <span class="dim small"><Icon name="logistics" size={12} /> Servi par la soute de son réseau et par les chariots de convoi.</span>
        {:else if (bdef.race ?? 0) !== 1}
          <span class="dim small"><Icon name="logistics" size={12} /> Drones en vol : <span class="num">{info.drones ?? 0} / {d.depot?.factoryDrones ?? 4}</span></span>
        {:else if !layer}
          <span class="dim small"><Icon name="logistics" size={12} /> Payé par son réseau.</span>
        {/if}
        <span class="dim small"><Icon name="rally" size={12} /> Clic droit sur le terrain : point de ralliement.</span>
        </div>
      {:else if bdef.cls === BClass.Lab}
        <div class="row"><span class="kicker">Recherche</span> {ui.research ? d.techs[ui.research].name : "aucune"} <button class="icon-btn" onclick={() => (ui.showResearch = true)}><Icon name="research" size={14} /> Choisir {#if keyOf("research")}<span class="key">{keyOf("research")}</span>{/if}</button></div>
        {#if (bdef.race ?? 0) === 0}<div class="row">{#each [0, 1, 2, 3, 4, 5] as k}<Item id={PACK1 + k} n={info.inv[k]} size={20} />{/each}</div>{/if}
      {:else if bdef.cls === BClass.Silo}
        <div class="row">Missiles prêts : <b class="num">{info.ammo}</b> <button class="icon-btn primary" disabled={!info.ammo} onclick={() => client.setMode("launch")}><Icon name="target" size={14} /> Lancer</button></div>
        <div class="row"><span class="kicker">Composants</span>{#each d.missileCost as [it, n], j}<Item id={it} n={info.inv[j]} need={n} size={16} />{/each}</div>
      {:else if bdef.cls === BClass.AntiMissile}
        <div class="row">Intercepteurs : <b class="num">{info.ammo}/3</b></div>
        <div class="row"><span class="kicker">Composants</span>{#each d.interceptorCost as [it, n], j}<Item id={it} n={info.inv[j]} need={n} size={16} />{/each}</div>
      {:else if bdef.cls === BClass.TacLauncher && d.tacMissile}
        <!-- lanceur de missiles tactiques : stock, fabrication du suivant, cible désignée -->
        {@const tm = d.tacMissile}
        <div class="row">Missiles : <b class="num">{info.ammo}/{tm.stock}</b> <button class="icon-btn primary" disabled={!mine} onclick={() => client.setMode("launch")} title="Puis cliquez une unité, un bâtiment ennemi ou un point du sol (de {d.weapons[bdef.weapon]?.minRange ?? 0} à {d.weapons[bdef.weapon]?.range ?? 0} cases)"><Icon name="target" size={14} /> Désigner une cible</button>{#if info.link !== -1}<button class="icon-btn" disabled={!mine} onclick={() => client.tacFreeFire()}>Tir libre</button>{/if}</div>
        <div class="prodbar" class:off={!info.working} title="Missile en cours : {Math.floor(Math.min(1, info.progress / (tm.time * 100 * 1024)) * 100)} %"><span style:width={(info.working ? Math.min(1, info.progress / (tm.time * 100 * 1024)) : 0) * 100 + "%"}></span></div>
        <div class="row"><span class="kicker">Composants</span>{#each tm.cost as [it, n], j}<Item id={it} n={info.inv[j]} need={n} size={16} />{/each}</div>
        <span class="dim small">{info.link !== -1 ? "Cible désignée : tire dessus dès qu'elle est à portée." : "Tir libre : bâtiments ennemis d'abord."} Un missile par seconde au plus.</span>
      {:else if bdef.cls === BClass.TacDefense && d.tacMissile}
        <div class="status {!info.working ? 'warn' : info.cooldown > 0 ? 'idle' : 'good'}"><span class="led"></span>{!info.working ? "Sans énergie" : info.cooldown > 0 ? `Recharge : ${Math.ceil(info.cooldown / 20)} s` : "Prête"}</div>
        <span class="dim small">Abat un missile tactique ennemi à {d.tacMissile.defenseRange} cases, puis recharge {d.tacMissile.defenseCooldown / 20} s.</span>
      {:else if bdef.cls === BClass.Orbital}
        <div class="row">Charge : <b class="num">{Math.floor((info.charge / (60 * 20 * 1024)) * 100)} %</b> <button class="icon-btn primary" disabled={info.charge < 60 * 20 * 1024} onclick={() => client.setMode("fire")}><Icon name="target" size={14} /> Tirer</button></div>
      {:else if bdef.cls === BClass.Transfer}
        <div class="row"><button class="icon-btn" disabled={!mine || info.cooldown > 0} onclick={() => client.setMode("transfer")}><Icon name="teleport" size={14} /> Transférer les unités proches</button>{#if info.cooldown > 0}<span class="dim num">{Math.ceil(info.cooldown / 20)} s</span>{/if}</div>
      {:else if bdef.key === "burrow"}
        <!-- terrier de la Souche : sa sortie est un autre terrier du même réseau -->
        <div class="row"><button class="icon-btn" disabled={!mine} onclick={() => client.setMode("link")} title="Puis cliquez un terrier du même réseau"><Icon name="link" size={14} /> Choisir la sortie</button></div>
        <div class="status {info.working ? 'good' : info.link >= 0 ? 'warn' : 'idle'}"><span class="led"></span>{info.working ? "Ouvert : clic droit dessus pour y envoyer des organismes" : info.link >= 0 ? "Fermé : sortie hors du réseau" : "Sans sortie"}</div>
      {:else if bdef.cls === BClass.Gate}
        <div class="row"><button class="icon-btn" disabled={!mine} onclick={() => client.setMode("link")}><Icon name="link" size={14} /> Relier à une autre porte</button><button onclick={() => client.toggleBuilding()}>{info.enabled ? "Fermer" : "Ouvrir"}</button></div>
        <span class="dim small">{info.link >= 0 ? (info.working ? "Ouverte" : "Ouverture… (forte consommation)") : "Non reliée"}</span>
      {:else if bdef.cls === BClass.Shield}
        <div class="row">Bouclier : <b class="num">{info.shield}</b> <button onclick={() => client.toggleBuilding()}>{info.enabled ? "Couper" : "Activer"}</button></div>
      {:else if bdef.cls === BClass.Inserter}
        <div class="row turn">
          <span class="kicker">Rotation</span>
          {#each [[1, "¼ tour", "dépose à sa droite"], [2, "½ tour", "dépose devant"], [3, "¾ tour", "dépose à sa gauche"]] as [k, label, hint]}
            <button class="icon-btn" class:on={(info.turn ?? 2) === k} disabled={!mine} title={`${label} : prend derrière, ${hint}`} onclick={() => client.setTurn(k as number)}>{label}</button>
          {/each}
        </div>
        <span class="dim small">Le bras prend toujours derrière lui ; il {(info.turn ?? 2) === 1 ? "dépose à sa droite" : (info.turn ?? 2) === 3 ? "dépose à sa gauche" : "dépose devant lui"}.</span>
        <div class="share">
          <div class="row">
            <span class="kicker">Part de la sortie</span>
            <b class="num">{info.share ? info.share + " %" : "Auto"}</b>
            {#if info.takers > 1}<span class="dim small">effective : <span class="num">{(info.shareEff / 10).toFixed(1)} %</span> · {info.takers} sorties sur cette source (bras et tapis)</span>{/if}
          </div>
          <input type="range" min="0" max="100" step="5" value={info.share} title="0 : automatique (part égale du reste)" onchange={(e) => client.setShare(Number((e.target as HTMLInputElement).value))} />
          <span class="dim small">Automatique : parts égales entre les bras.</span>
        </div>
        <!-- prise : tout ce que la source a en sortie, ou seulement son surplus (ordre SET_SURPLUS) -->
        <div class="row turn">
          <span class="kicker">Prise</span>
          {#each SURPLUS_BUTTONS as sb (sb.on)}
            <button class="icon-btn" class:on={!!info.surplus === sb.on} disabled={!mine} title={sb.title} onclick={() => client.setSurplusSelected(sb.on)}>{sb.label}</button>
          {/each}
        </div>
        {#if info.surplus}
          <span class="dim small">{surplusRule(info.src ?? -1, info.keep ?? 100)}</span>
          {#if surplusKeepShown(info.src ?? -1)}
            <div class="row turn">
              <span class="kicker" title="Ce que le bras laisse de chaque objet à un dépôt, un entrepôt, une gare ou un héliport">Réserve</span>
              {#each SURPLUS_KEEPS as k (k)}
                <button class="icon-btn num" class:on={(info.keep ?? 100) === k} disabled={!mine} title={`Laisser ${k} de chaque objet au stock`} onclick={() => client.setSurplusSelected(true, k)}>{k}</button>
              {/each}
            </div>
          {/if}
        {/if}
      {:else if bdef.cls === BClass.Pipe}
        {@const g = gasOf(info)}
        {#if g[2] || g[3]}
          <div class="row small" title="Tuyaux, extracteurs posés sur un geyser et centrales géothermiques qui se touchent par un côté"><span class="kicker">Réseau de gaz</span> <span>{gasNetText(g)}</span></div>
          <div class="row small"><span class="kicker">Gaz</span> <b class="num">{g[0]}</b> kW <span class="dim">· les centrales en brûlent <span class="num">{g[1]}</span> kW au plus</span></div>
        {:else}
          <span class="dim small">Relié à aucun extracteur sur un geyser ni à aucune centrale géothermique.</span>
        {/if}
      {:else if bdef.cls === BClass.Extractor && info.recipe === GEYSER}
        {@const g = gasOf(info)}
        <div class="row"><span class="kicker">Extrait</span> du gaz du geyser <span class="dim small">· sans électricité</span></div>
        {#if info.build >= 65536}
          <div class="row small"><span class="kicker">Gaz</span> <b class="num">{g[5]}</b> kW <span class="dim">· ondule avec le geyser ; niveau, pureté et cadence le multiplient</span></div>
          {#if g[3]}
            <div class="row small" title="Tuyaux, extracteurs posés sur un geyser et centrales géothermiques qui se touchent par un côté"><span class="kicker">Réseau de gaz</span> <span>{gasNetText(g)}</span></div>
            {#if gasLost(g)}<span class="dim small">Gaz perdu : <span class="num">{gasLost(g)}</span> kW de plus que les centrales n'en brûlent.</span>{/if}
          {/if}
        {/if}
      {:else if bdef.cls === BClass.Extractor}
        {@const levels = d.extractorLevels ?? []}
        {@const lvl = info.level ?? 0}
        <div class="row"><span class="kicker">Extrait</span> <Item id={info.recipe} size={20} /> {d.items[info.recipe]?.name}</div>
        <div class="prodbar" class:off={!info.working || prod < 0} title="Objet en cours : {Math.floor(Math.max(0, prod) * 100)} %"><span style:width={Math.max(0, prod) * 100 + "%"}></span></div>
        {@const fmax = (info.flowMax ?? 0) / 10}
        {@const fnow = (info.flow ?? 0) / 10}
        {@const pct = fmax > 0 ? Math.min(100, Math.round((fnow / fmax) * 100)) : 0}
        {@const m = machineMults}
        {#if info.build >= 65536}
          <div class="row small" title="Dernière minute, par rapport au maximum"><span class="kicker">Débit</span> <Item id={info.recipe} size={16} /> <b class="num">{fmt1(fnow)}</b> /min sur la dernière minute · <span class="num pct" class:good={pct >= 90} class:warn={pct < 50}>{pct} %</span> <span class="dim">du max</span></div>
          <div class="perfbar"><span style:width={pct + "%"}></span></div>
          <div class="row small" title={m ? `Vitesse${m.lv ? ` × ${fmtX(m.speed)} (niveau ${m.lv})` : ""} × ${fmtX(m.purity)} (pureté) × ${fmtX(m.clock)} (cadence)${info.well ? ` × ${fmtX((info.well as number[])[1] / 1000)} (réserve du puits)` : ""}${info.ore ? ((info.ore as number[])[0] > 0 ? " × 1,2 (minerai)" : " × 0 (gisement épuisé)") : ""}` : ""}><span class="kicker">Au maximum</span> <span class="pm good"><Item id={info.recipe} size={14} />+{fmt1(fmax)}</span><span class="dim"> /min</span></div>
        {/if}
      {:else if bdef.cls === BClass.Belt && bdef.collect}
        <div class="row"><span class="kicker">Surplus mis en dépôt</span> <span class="num">{info.out ?? 0}</span></div>
      {:else if bdef.cls === BClass.Depot}
        {@const dp = d.depot}
        {@const filters = (info.filters ?? []) as number[]}
        {@const stash = (info.stash ?? []) as number[]}
        <span class="dim small"><span class="num">{info.storeCap}</span> de chaque objet au plus.</span>
        {#if ui.logiNet && ui.logiNet.sel === 2}
          <div class="row"><span class="kicker">Réseau logistique</span>
            {#if ui.logiNet.alone}<span class="bad small">aucun : hors de la zone de tout relais et de toute base de robots</span>
            {:else}<span class="small">{#if ui.logiNet.relays}<b class="num">{ui.logiNet.relays}</b> relais{/if}{#if ui.logiNet.relays && ui.logiNet.bases} · {/if}{#if ui.logiNet.bases}<b class="num">{ui.logiNet.bases}</b> {ui.logiNet.bases > 1 ? "bases" : "base"} de robots{/if} · <b class="num">{ui.logiNet.stores}</b> {ui.logiNet.stores > 1 ? "dépôts" : "dépôt"}</span>{/if}
          </div>
          {#if ui.logiNet?.bare}<span class="bad small"><b class="num">{ui.logiNet.bare}</b> {ui.logiNet.bare > 1 ? "bâtiments" : "bâtiment"} sans réseau logistique à portée (cadres rouges barrés)</span>{/if}
        {/if}
        <div class="row"><span class="kicker">Stock</span>{#if !stash.some((n) => n > 0)}<span class="dim small">vide</span>{/if}</div>
        <div class="row wrap">{#each stash as n, i}{#if i > 0 && n > 0}<span class="tip"><Item id={i} {n} size={20} /><span class="tt"><b>{d.items[i]?.name}</b><br /><span class="num">{n} / {info.storeCap}</span></span></span>{/if}{/each}</div>
        <!-- (une soute des Transhumants n'a ni sorties filtrées ni agrandissement) -->
        {#if !info.transh}
        <div class="row"><span class="kicker">Sorties</span><span class="dim small">{filters.length ? "seulement les objets choisis" : "tous les objets (par défaut)"}</span></div>
        <div class="row wrap">
          {#each Array(dp?.maxFilters ?? 4) as _, k}
            <select value={filters[k] ?? 0} disabled={!mine || (k > filters.length)} title="Objet sorti du dépôt (aucun filtre : tout sort)" onchange={(e) => {
              const v = Number((e.target as HTMLSelectElement).value);
              const next = filters.slice();
              if (v > 0) next[k] = v; else next.splice(k, 1);
              client.setFilters(next.filter((x) => x > 0));
            }}>
              <option value={0}>{k === 0 ? "— tout —" : "— aucun —"}</option>
              {#each d.items as it, i}{#if i > 0}<option value={i}>{it.name} ({stash[i] ?? 0})</option>{/if}{/each}
            </select>
          {/each}
        </div>
        {#if (info.level ?? 0) === 0}
          <span class="dim small">Amélioré : {dp?.cap[1] ?? 2000} de chaque objet.</span>
        {/if}
        {/if}
      {:else if bdef.cls === BClass.Warehouse}
        {@const stash = (info.stash ?? []) as number[]}
        <span class="dim small"><span class="num">{info.storeCap}</span> de chaque objet au plus.</span>
        {#if ui.logiNet && ui.logiNet.sel === 2}
          <div class="row"><span class="kicker">Réseau logistique</span>
            {#if ui.logiNet.alone}<span class="bad small">aucun : hors de la zone de tout relais et de toute base de robots</span>
            {:else}<span class="small">{#if ui.logiNet.relays}<b class="num">{ui.logiNet.relays}</b> relais{/if}{#if ui.logiNet.relays && ui.logiNet.bases} · {/if}{#if ui.logiNet.bases}<b class="num">{ui.logiNet.bases}</b> {ui.logiNet.bases > 1 ? "bases" : "base"} de robots{/if} · <b class="num">{ui.logiNet.stores}</b> {ui.logiNet.stores > 1 ? "dépôts" : "dépôt"}</span>{/if}
          </div>
          {#if ui.logiNet?.bare}<span class="bad small"><b class="num">{ui.logiNet.bare}</b> {ui.logiNet.bare > 1 ? "bâtiments" : "bâtiment"} sans réseau logistique à portée (cadres rouges barrés)</span>{/if}
        {/if}
        <div class="row"><span class="kicker">Sortie</span>
          <select value={info.recipe === 255 ? 0 : info.recipe} title="Objet qu'un bras peut prendre dans l'entrepôt" onchange={(e) => client.setRecipe(Number((e.target as HTMLSelectElement).value) || RECIPE_NONE)}>
            <option value={0}>— aucune —</option>
            {#each d.items as it, i}{#if i > 0}<option value={i}>{it.name} ({stash[i] ?? 0})</option>{/if}{/each}
          </select></div>
        <div class="row wrap">{#each stash as n, i}{#if i > 0 && n > 0}<Item id={i} {n} size={18} />{/if}{/each}</div>
      {:else if bdef.cls === BClass.Router}
        {#if bdef.key === "splitter"}
          {@const sp = info.split ?? 0}
          <div class="row turn">
            <span class="kicker">Sorties</span>
            {#each [[0, "Gauche, avant et droite"], [1, "Gauche et avant"], [2, "Droite et avant"]] as [m, label]}
              <button class="icon-btn split" class:on={sp === m} disabled={!mine} title={label as string} aria-label={label as string} onclick={() => client.setSplit(m as number)}><SplitIcon mode={m as number} /></button>
            {/each}
          </div>
          <span class="dim small">{sp === 1 ? "Gauche et devant" : sp === 2 ? "Droite et devant" : "Gauche, devant et droite"}</span>
        {:else if bdef.key !== "overflow"}
          <span class="dim small">L'objet choisi part à gauche, tout le reste continue devant.</span>
          <div class="row"><span class="kicker">Objet trié</span>
            <select value={info.recipe === 255 ? 0 : info.recipe} onchange={(e) => client.setRecipe(Number((e.target as HTMLSelectElement).value) || RECIPE_NONE)}>
              <option value={0}>— aucun —</option>
              {#each d.items as it, i}{#if i > 0}<option value={i}>{it.name}</option>{/if}{/each}
            </select></div>
        {/if}
      {:else if bdef.cls === BClass.Roboport}
        {@const flying = (info.carriers ?? []).filter((c: { state: number }) => c.state === 1 || c.state === 3).length}
        <div class="row"><span class="kicker">Robots en vol</span> <b class="num">{flying}</b> / 8</div>
        {#if ui.logiNet && ui.logiNet.sel === 3}
          <div class="row"><span class="kicker">Réseau</span> <b class="num" class:bad={ui.logiNet.stores === 0}>{ui.logiNet.stores}</b> {ui.logiNet.stores > 1 ? "dépôts" : "dépôt"} · <b class="num">{ui.logiNet.served}</b> {ui.logiNet.served > 1 ? "machines servies" : "machine servie"}</div>
          {#if ui.logiNet.stores === 0}<span class="bad small">Aucun dépôt à moins de 25 cases.</span>{/if}
          {#if ui.logiNet?.bare}<span class="bad small"><b class="num">{ui.logiNet.bare}</b> {ui.logiNet.bare > 1 ? "bâtiments" : "bâtiment"} sans réseau logistique à portée (cadres rouges barrés)</span>{/if}
        {/if}
      {:else if info.relai}
        <!-- relai des Anciens : il paie une fois son trait jusqu'à la Cité, quel que soit le nombre de collecteurs (sim legataires/relai.rs) -->
        {@const rl = relayLines(info.relai)}
        <div class="row small" title={`Par seconde où il relaie : 1 énergie tous les ${RELAI_STEP} cases entre le relai et la Cité, une seule fois, quel que soit le nombre de collecteurs qu'il sert. Les collecteurs ne paient que leur trait jusqu'à lui (gratuit sur 12 cases).`}><span class="kicker">Consommation</span> <b class="num">{rl.cost}</b> <span class="dim">· à</span> <span class="num">{rl.dist}</span> <span class="dim">de la Cité</span></div>
        <div class="row small"><span class="kicker">Sert</span> <span class="num">{rl.served}</span>{#if info.relai.last > 0}<span class="dim"> · seconde passée</span> <span class="num">−{milliEText(info.relai.last)}</span>{/if}</div>
        {#if rl.idle}<span class="dim small">{rl.idle}</span>{/if}
      {:else if bdef.cls === BClass.Relay && info.relayNet}
        {@const [nRel, nSt] = info.relayNet}
        <span class="dim small">Portée <span class="num">{d.depot?.relayRange ?? 20}</span> cases · relié jusqu'à <span class="num">{d.depot?.relayLink ?? 40}</span> cases</span>
        <div class="row"><span class="kicker">Drones en vol</span> <b class="num">{info.drones ?? 0}</b> / {d.depot?.relayDrones ?? 4}</div>
        <div class="row"><span class="kicker">Réseau</span> <b class="num">{nRel}</b> {nRel > 1 ? "relais reliés" : "relais"} · <b class="num" class:bad={nSt === 0}>{nSt}</b> {nSt > 1 ? "dépôts" : "dépôt"}</div>
        {#if nSt === 0}<span class="bad small">Aucun dépôt à moins de {d.depot?.relayRange ?? 20} cases.</span>{/if}
        {#if ui.logiNet?.bare}<span class="bad small"><b class="num">{ui.logiNet.bare}</b> {ui.logiNet.bare > 1 ? "bâtiments" : "bâtiment"} sans réseau logistique à portée (cadres rouges barrés)</span>{/if}
      {:else if isStation}
        {@const air = bdef.cls === BClass.CargoPad}
        {@const capa = d.carriers?.[air ? 1 : 0]?.capacity ?? (air ? 25 : 400)}
        {@const step = air ? 1 : 25}
        <span class="dim small">{air ? "Drones : vol direct, rapides, 25 objets par voyage au plus, d'une seule ressource." : "Trains : sur les rails de l'équipe, 400 objets par voyage au plus."}</span>
        <div class="share">
          <div class="row">
            <span class="kicker">Objets par voyage</span>
            <b class="num">{info.lot ? info.lot : "Auto"}</b>
            <span class="dim small">{info.lot ? `il attend d'en avoir ${info.lot} pour partir` : "il part dès qu'il a quelque chose"}</span>
          </div>
          <input type="range" min="0" max={capa} {step} value={info.lot ?? 0} disabled={!mine} title="0 : automatique" onchange={(e) => client.setLot(Number((e.target as HTMLInputElement).value))} />
        </div>
        {#if air}
          <!-- héliport : un stock par ressource, chacune plafonnée à part (une ressource pleine n'arrête qu'elle-même) -->
          {@const padCap = d.carriers?.[1]?.buffer ?? 0}
          {#each [false, true] as recv (recv)}
            <div class="row wrap padstock" title="Stock par ressource : {padCap} au plus pour chacune">
              <span class="kicker">{recv ? "Reçus" : "À envoyer"}</span>
              {#each padStock(info.stash ?? [], NI, recv, padCap) as x (x.item)}<span class="tip" class:full={x.full}><Item id={x.item} n={x.n} size={16} />{#if x.full}<span class="small">plein</span>{/if}<span class="tt"><b>{d.items[x.item]?.name}</b><br /><span class="num">{x.n} / {padCap}</span>{x.full ? (recv ? " : plein, les drones qui en apportent attendent" : " : plein, n'entre plus") : ""}</span></span>{:else}<span class="dim small">vide</span>{/each}
            </div>
          {/each}
        {:else}
        <div class="row wrap"><span class="kicker">À envoyer</span>{#each stashList(false) as x}<Item id={x.i} n={x.n} size={16} />{:else}<span class="dim small">vide</span>{/each}</div>
        <div class="row wrap"><span class="kicker">Reçus</span>{#each stashList(true) as x}<Item id={x.i} n={x.n} size={16} />{:else}<span class="dim small">vide</span>{/each}</div>
        {/if}
        {#if mine && (stashList(false).length > 0 || stashList(true).length > 0)}
          <div class="row">
            <button class="ghost icon-btn" title="« À envoyer » et « Reçus » retournent à votre stock" onclick={() => client.emptyStash()}><Icon name="unload" size={14} /> {air ? "Vider l'héliport" : "Vider la gare"}</button>
          </div>
        {/if}
        {#if air}
          <!-- drones qui partent d'ici : une ligne par place, avec la ressource livrée ; ceux qui arrivent : en puces -->
          {@const arriving = (info.carriers ?? []).filter((c: { out: number }) => !c.out)}
          <div class="row"><span class="kicker">Drones</span>{#if !(info.carriers ?? []).length && !(info.filters ?? []).some((x: number) => x > 0)}<span class="dim small">aucun</span>{/if}</div>
          <DronePlaces carriers={info.carriers ?? []} filters={info.filters ?? []} send={(info.stash ?? []).slice(0, NI)} {mine} states={STATE} />
          {#if arriving.length}<div class="row wrap"><span class="dim small">Arrivent ici</span>{#each arriving as c}<span class="chip small" title={ui.names[c.owner] ?? ""}>← {STATE[c.state] ?? ""} · <span class="num">{c.load}</span></span>{/each}</div>{/if}
        {:else}
        <div class="row wrap"><span class="kicker">Trains</span>
          {#each info.carriers ?? [] as c}<span class="chip small" title={ui.names[c.owner] ?? ""}>{c.out ? "→" : "←"} {#if c.carsMax}<b>blindé</b> <span class="num">{c.cars}/{c.carsMax}</span> · {/if}{STATE[c.state] ?? ""} · <span class="num">{c.load}</span></span>{:else}<span class="dim small">aucun</span>{/each}</div>
        {/if}
        <div class="row">
          <!-- seul le propriétaire relie sa gare (sinon la simulation ignore l'ordre) -->
          <button class="icon-btn" disabled={!mine} title={mine ? undefined : air ? "Seul le propriétaire de cet héliport peut y ajouter un drone" : "Seul le propriétaire de cette gare peut y ajouter un train"} onclick={() => client.setMode("link")}><Icon name="link" size={14} /> {air ? "Ajouter un drone vers…" : "Ajouter un train vers…"}</button>
          {#if mine && (info.carriers ?? []).some((c: { out: number }) => c.out)}<button class="ghost danger icon-btn" title="Retirer les véhicules partant d'ici" onclick={() => client.removeCarriers()}><Icon name="trash" size={14} /></button>{/if}
        </div>
        {#if d.carriers?.[air ? 1 : 0]}<span class="dim small">Coût d'un {air ? "drone" : "train"} : <Cost cost={d.carriers[air ? 1 : 0].cost} have={info.reach ?? null} /></span>{/if}
        {#if !air && mine && armoredTech >= 0 && hasTechUI(armoredTech)}
          <!-- train blindé : locomotive blindée et wagons armés (quatre au plus), achetés d'un coup ; il patrouille la ligne -->
          <div class="row wrap"><span class="kicker">Train blindé</span>
            {#each ["gun_wagon", "flak_wagon"] as key}
              {@const n = key === "gun_wagon" ? ui.trainGun : ui.trainAA}
              <span class="chip small">{d.units[unitIndex(key)]?.name ?? key}
                <button class="ghost" disabled={n <= 0} onclick={() => setWagons(key, n - 1)}>−</button><b class="num">{n}</b><button class="ghost" disabled={ui.trainAA + ui.trainGun >= 4} onclick={() => setWagons(key, n + 1)}>+</button></span>
            {/each}
          </div>
          <div class="row">
            <button class="icon-btn" title="Locomotive blindée et wagons armés : il fait la navette comme un train de fret, part même à vide et tire seul" onclick={() => client.setMode("armoredTrain")}><Icon name="link" size={14} /> Ajouter un train blindé vers…</button>
          </div>
          <span class="dim small">Coût : <Cost cost={trainCost(ui.trainAA, ui.trainGun)} have={info.reach ?? null} /></span>
        {/if}
      {/if}
      {#if upg && info.build >= 65536}
        <!-- amélioration : le bouton seul ; ce qu'elle apporte et coûte s'affiche au survol, dans une carte -->
        <div class="upgrade">
          {#if info.upgrade > 0}
            <div class="upbar"><span style="width: {info.upgrade / 10}%"></span></div>
            <button class="icon-btn danger" title="Rembourse le coût de l'amélioration" onclick={() => client.upgradeBuilding()}><Icon name="close" size={14} /> Annuler l'amélioration</button>
          {:else}
            {@const ok = hasTechUI(upg.tech)}
            <div class="tip upcard">
              <button class="icon-btn" disabled={!ok || !canPay(upgHave, upg.cost)} onclick={() => client.upgradeBuilding()}><Icon name={ok ? "plus" : "lock"} size={14} /> {upg.label}</button>
              <div class="tt">
                <b>{upg.label}</b><br />
                {#if upgCur}<span class="dim">Actuellement :</span> {upgCur}<br />{/if}
                <span class="dim">Après :</span> {upg.gain}<br />
                <span class="dim">Chantier :</span> <span class="num">{upg.time}</span> s, {"running" in upg ? "le bâtiment reste en service" : "le bâtiment s'arrête pendant ce temps"}<br />
                {#if ok}<span class="dim">{"net" in upg ? "Coût (pris dans son réseau) :" : "Coût (pris dans les dépôts à 30 cases, le réseau des relais et les bases de robots qui le couvrent) :"}</span> <Cost cost={upg.cost} have={upgHave} />{:else}<span class="bad"><Icon name="lock" size={12} /> Recherche requise : {d.techs[upg.tech]?.name}</span>{/if}
              </div>
            </div>
          {/if}
        </div>
      {/if}
    {/if}
    </div>
  </div>
{:else if ui.selBuildings.length > 1 && d}
  <!-- plusieurs bâtiments : un aperçu par type, pause, repli des modules des Transhumants et démolition -->
  {@const own = ui.selBuildings.filter((b) => b.owner === ui.me)}
  {@const bgroups = groupByKind(ui.selBuildings)}
  <div class="panel sel">
    <div class="uhead">
      <span class="kicker">Sélection</span>
      <b class="title num">{ui.selBuildings.length}</b>
      <span class="dim">bâtiments</span>
    </div>
    <div class="groups">
      {#each bgroups as [kind, list] (kind)}
        <button class="grp tip" onclick={() => client.selectIds(list.map((b) => b.ref))} oncontextmenu={(e) => { e.preventDefault(); client.deselectIds(list.map((b) => b.ref)); }}>
          {#if sprite("buildings", d.buildings[kind].key)}<img src={sprite("buildings", d.buildings[kind].key)} alt="" />{:else}<span class="ab">{abbrev(d.buildings[kind].name)}</span>{/if}
          <span class="cnt num">{list.length}</span>
          <span class="tt"><b>{d.buildings[kind].name}</b><br /><span class="dim">Clic : ne garder que ce type<br />Clic droit : le retirer de la sélection</span></span>
        </button>
      {/each}
    </div>
    {#if ui.groupMods}<Upgrades mi={ui.groupMods.info} refs={ui.groupMods.refs} />{/if}
    {#if upPlan}
      {@const wp = upPlan}
      {@const what = wp.walls ? ["le mur", "murs"] : ["le bâtiment", "bâtiments"]}
      <!-- tourelles, assembleurs, murs et portails : toute la sélection passe d'un coup au modèle suivant (ordre
           UPGRADE_ALL, jamais d'annulation) -->
      <div class="upgrade">
        <div class="tip upcard">
          <button class="icon-btn" disabled={!wp.refs.length} onclick={() => client.upgradeSelected()}><Icon name={wp.refs.length ? "plus" : "lock"} size={14} /> {wp.refs.length ? `Améliorer ${wp.refs.length > 1 ? `les ${wp.refs.length} ${what[1]}` : what[0]} (${wp.targets.join(", ")})` : `Améliorer les ${what[1]}`}</button>
          <div class="tt">
            <b>Amélioration des {what[1]} sélectionnés</b><br />
            {#if wp.refs.length}<span class="dim">En :</span> {wp.targets.join(", ")}<br /><span class="dim">Chantier :</span> <span class="num">{wp.time}</span> s chacun, {wp.walls ? "les murs restent debout" : "chacun reste à sa place, à l'arrêt"}<br /><span class="dim">Coût total, différence des prix (pris pour chacun dans les dépôts à 30 cases, le réseau des relais et les bases de robots qui le couvrent ; ceux qui ne trouvent pas de quoi payer restent tels quels) :</span> <Cost cost={wp.cost} have={ui.stock} /><br />{/if}
            {#if wp.busy}<span class="dim"><span class="num">{wp.busy}</span> déjà en amélioration</span><br />{/if}
            {#if wp.locked}<span class="bad"><Icon name="lock" size={12} /> <span class="num">{wp.locked}</span> en attente de la recherche {d.techs[wp.tech]?.name}</span>{/if}
          </div>
        </div>
      </div>
    {/if}
    {#if pausables.length}
      {@const pl = pausables}
      {@const all = pl.every((b) => b.paused)}
      {@const np = pl.filter((b) => b.paused).length}
      <div class="stline">
        <div class="status {np ? 'paused' : 'idle'}"><span class="led"></span>{np ? `${np} machine${np > 1 ? "s" : ""} sur ${pl.length} en pause` : `${pl.length} machine${pl.length > 1 ? "s" : ""} ou usine${pl.length > 1 ? "s" : ""} de production`}</div>
        <button class="icon-btn pausebtn" class:resume={all} title={all ? "Tout relancer" : "Tout mettre en pause, contenu gardé"} onclick={() => client.togglePauseSelected()}><Icon name={all ? "play" : "pause"} size={13} /> {all ? "Tout reprendre" : "Tout mettre en pause"} {#if keyOf("pauseBuilding")}<span class="key">{keyOf("pauseBuilding")}</span>{/if}</button>
      </div>
    {/if}
    {#if prioritizable.length}
      {@const pz = prioritizable}
      {@const same = pz.every((b) => b.prio === pz[0].prio) ? pz[0].prio : -1}
      <div class="prioline small">
        <span class="dim" title={prioritySummary(pz) || "toutes en priorité normale"}>Priorité ({pz.length})</span>
        {#each PRIO_BUTTONS as p (p.prio)}
          <button class="icon-btn priobtn" class:on={same === p.prio} class:hi={p.prio === 1} class:lo={p.prio === 2} title={p.title} onclick={() => client.setPrioritySelected(p.prio)}>{p.prio === 1 ? "▲ " : p.prio === 2 ? "▼ " : ""}{p.label}</button>
        {/each}
      </div>
    {/if}
    {#if surplusArms.length}
      {@const sa = surplusArms}
      {@const same = surplusSame(sa)}
      <!-- bras sélectionnés : tous réglés d'un coup sur la prise ordinaire ou sur le surplus -->
      <div class="prioline small">
        <span class="dim" title={surplusSummary(sa)}>Prise des bras ({sa.length})</span>
        {#each SURPLUS_BUTTONS as sb (sb.on)}
          <button class="icon-btn priobtn" class:on={same === sb.on} title={sb.title} onclick={() => client.setSurplusSelected(sb.on)}>{sb.label}</button>
        {/each}
        {#if same === null}<span class="dim">{surplusSummary(sa)}</span>{/if}
      </div>
      {#if same === true}
        <div class="prioline small">
          <span class="dim" title="Ce que chaque bras laisse de chaque objet à un dépôt, un entrepôt, une gare ou un héliport">Réserve</span>
          {#each SURPLUS_KEEPS as k (k)}
            <button class="icon-btn priobtn num" title={`Laisser ${k} de chaque objet au stock`} onclick={() => client.setSurplusSelected(true, k)}>{k}</button>
          {/each}
        </div>
      {/if}
    {/if}
    {#if stanceBs.length}{@render stanceRow(stanceFactory, stanceOnlyFactories)}{/if}
    {#if foldables.length || own.length > foldables.length}
      {@const nd = own.length - foldables.length}
      <div class="row">
        {#if foldables.length}
          <button class="icon-btn" title="Redeviennent des chenillards en 10 s" onclick={() => client.packSelected()}><Icon name="fold" size={14} /> Replier {foldables.length > 1 ? `les ${foldables.length} modules` : "le module"} {#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>
        {/if}
        {#if nd > 0}
          <button class="icon-btn danger" title="Démonter, matériaux rendus ; chantiers annulés" onclick={() => client.demolishSelected()}><Icon name="reclaim" size={14} /> Démolir {nd > 1 ? `les ${nd} bâtiments` : "le bâtiment"} {#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>
        {/if}
      </div>
    {/if}
  </div>
{:else if ui.selUnits.length && d && ui.selForeign >= 0}
  <!-- unités d'un autre joueur : statistiques seulement (ni ordres ni commandes) -->
  <div class="panel sel">
    <div class="uhead">
      <span class="kicker" style:color={foreignColor}>{isFauna(ui.selForeign) ? "Faune sauvage" : `${enemyTeam ? "Ennemi" : "Allié"} · ${ui.names[ui.selForeign] ?? ""}`}</span>
      <b class="title num">{total}</b>
      <span class="dim">unité{total > 1 ? "s" : ""}</span>
    </div>
    {#each ui.selUnits as g}
      {@const st = unitStats(d, g.kind, g.lvl ?? 0)}
      <div class="stats">
        <div class="sthumb">{#if sprite("units", st.u.key)}<img src={sprite("units", st.u.key)} alt="" />{:else}<span class="ab">{abbrev(st.u.name)}</span>{/if}</div>
        <div class="sbody">
          <b>{st.u.name}</b>{#if g.count > 1} <span class="dim">× <span class="num">{g.count}</span></span>{/if}{#if g.lvl} <span class="vet2">{"◆".repeat(g.lvl)}</span>{/if}
          {#if ui.selUnits.length === 1}
            <!-- un seul type : statistiques complètes (UnitStats.svelte) -->
            {#if UNIT_DESCS[st.u.key]}<p class="udesc small">{UNIT_DESCS[st.u.key]}</p>{/if}
            <UnitStats kind={g.kind} lvl={g.lvl ?? 0} count={g.count} hp={g.count === 1 && ui.unitInfo ? ui.unitInfo.hp : (g.hp ?? -1)} maxHp={g.count === 1 ? (ui.unitInfo?.maxHp ?? 0) : ui.groupMaxHp} shield={g.count === 1 ? (ui.unitInfo?.shield ?? 0) : 0} bubble={g.count === 1 ? citeBubble(ui.unitInfo?.cite) : null} />
          {:else}
            <div class="sgrid small">
              <span class="dim">PV</span><span class="num">{fmtStat(st.u.hp)}</span>
              <span class="dim">Dégâts/s</span><span class="num">{st.dps ? fmtStat(st.dps) : "—"}</span>
              <span class="dim">Portée</span><span class="num" title={st.minRange ? "Ne tire pas au sol à moins de " + st.minRange + " cases" : undefined}>{fmtRange(st.range, st.minRange)}</span>
              <span class="dim">Vitesse</span><span class="num">{st.speed ? fmtStat(st.speed) + " cases/s" : "immobile"}</span>
              <span class="dim">Milieu</span><span>{client.unitLayerName(st.u)}</span>
              <span class="dim">Vision</span><span class="num">{st.u.vision} cases</span>
            </div>
          {/if}
        </div>
      </div>
    {/each}
  </div>
{:else if ui.selUnits.length && d}
  <div class="panel sel">
    <div class="uhead">
      <span class="kicker">Sélection</span>
      <b class="title num">{total}</b>
      <span class="dim">unité{total > 1 ? "s" : ""}{#if ui.selUnits.length === 1} · {d.units[ui.selUnits[0].kind].name}{/if}</span>
    </div>
    {#if ui.selUnits.length === 1 && UNIT_DESCS[d.units[ui.selUnits[0].kind].key]}<p class="udesc small" title={UNIT_DESCS[d.units[ui.selUnits[0].kind].key]}>{UNIT_DESCS[d.units[ui.selUnits[0].kind].key]}</p>{/if}
    {#if ui.selUnits.length === 1}
      <!-- un seul type (une unité ou plusieurs) : ses statistiques ; sélection mélangée : aucune -->
      {@const g = ui.selUnits[0]}
      <UnitStats kind={g.kind} lvl={g.lvl ?? 0} count={g.count} hp={total === 1 && ui.unitInfo ? ui.unitInfo.hp : (g.hp ?? -1)} maxHp={total === 1 ? (ui.unitInfo?.maxHp ?? 0) : ui.groupMaxHp} shield={total === 1 ? (ui.unitInfo?.shield ?? 0) : 0} bubble={total === 1 ? citeBubble(ui.unitInfo?.cite) : null} />
    {/if}
    {#if ui.unitInfo && total === 1}
      {#if ui.unitInfo.cloaked}<span class="good small">Camouflé : invisible pour l'ennemi</span>{:else if d.units[ui.selUnits[0].kind].key === "commando"}<span class="bad small">Repérable : il vient de tirer</span>{/if}
      {#if ui.unitInfo.radarStealth && !ui.unitInfo.cloaked}<span class="good small">Absent des radars ennemis</span>{/if}
      <!-- chariot de convoi : mission qu'il a prise de lui-même (soute.ts ; sim chariots/missions.rs) -->
      {@const cartJob = cartJobText(ui.unitInfo.cartJob, (j, of) => (j === 3 ? d.items[of]?.name : d.buildings[of]?.name) ?? "")}
      {#if cartJob}<span class="dim small" title="Sans ordre du joueur, le chariot choisit lui-même : un chantier hors du camp à livrer, puis un module que rien ne sert à vider, puis un gisement à extraire, à 40 cases au plus de son foyer. Un ordre le reprend aussitôt">{cartJob}</span>{/if}
      {#if ui.unitInfo.thirst}
        {@const t = ui.unitInfo.thirst}
        {#if t.drying}
          <div class="status bad"><span class="led"></span>Se dessèche : plus d'eau dans vos réseaux, il ne guérit plus et perd ses PV (jusqu'à {t.floor} %)</div>
        {:else if t.dry > 0}
          <div class="status warn"><span class="led"></span>A soif : réseaux à sec depuis {t.dry} s (dessèchement au-delà de {t.grace} s)</div>
        {:else}
          <span class="dim small">Boit {(t.need / 100).toFixed(1).replace(".", ",").replace(/,0$/, "")} eau par minute</span>
        {/if}
      {/if}
      {#if queen && (ui.unitInfo.tame ?? -1) >= 0}
        <div class="tamebar"><span style="width: {(ui.unitInfo.tame ?? 0) / 10}%"></span></div>
        <div class="row small"><span class="kicker">Apprivoisement</span> <span class="num">{(ui.unitInfo.tame ?? 0) > 0 ? `${Math.floor((ui.unitInfo.tame ?? 0) / 10)} % · ${Math.ceil(((1000 - (ui.unitInfo.tame ?? 0)) * 30) / 1000)} s` : "en approche"}</span></div>
      {/if}
      {#if queen && (ui.unitInfo.pack === 3 || ui.unitInfo.pack === 4)}
        <div class="row small"><span class="kicker">{ui.unitInfo.pack === 3 ? "S'enracine" : "Se déracine"}</span> <span class="num">{Math.ceil((ui.unitInfo.packLeft ?? 0) / 20)} s</span></div>
        <div class="upbar"><span style="width: {100 - ((ui.unitInfo.packLeft ?? 0) / 60) * 100}%"></span></div>
      {:else if rooted}
        <div class="status {ui.unitInfo.soil ? 'good' : 'warn'}"><span class="led"></span>{ui.unitInfo.soil ? "Enracinée : +5 sève/s à son réseau, organes et ponte plus rapides, −40 % de dégâts subis, +50 % infligés" : "Enracinée hors de tout terreau : elle ne nourrit aucun réseau"}</div>
      {:else if queen}
        <span class="dim small">{ui.unitInfo.soil ? "Sur votre terreau : elle peut s'y enraciner" : "Hors du terreau : elle ne peut pas s'enraciner ici"}</span>
      {/if}
      {#if ui.unitInfo.battery}
        <!-- artillerie : elle ne tire qu'à l'arrêt, après sa mise en batterie (sim combat::battery_ticks) -->
        {@const done = ui.unitInfo.battery[0]}
        {@const need = ui.unitInfo.battery[1]}
        {#if done >= need}
          <div class="status good"><span class="led"></span>En batterie : elle tire ; elle se replie si elle repart</div>
        {:else if done > 0}
          <div class="row small"><span class="kicker">Mise en batterie</span> <span class="num">{((need - done) / 20).toFixed(1).replace(".", ",")} s</span></div>
          <div class="upbar"><span style="width: {(done / need) * 100}%"></span></div>
        {:else}
          <span class="dim small">Ne tire pas en se déplaçant : mise en batterie de {(need / 20).toFixed(1).replace(".", ",").replace(",0", "")} s à l'arrêt</span>
        {/if}
      {/if}
      {#if dturret && !ui.unitInfo.pack && d.units[ui.selUnits[0].kind].key === "deploy_turret"}
        <!-- tourelle mobile : repliée ou déployée (le déploiement et le repli en cours ont leur barre plus bas) -->
        {#if ui.unitInfo.deployed}
          <div class="status good"><span class="led"></span>Déployée : immobile, dégâts doublés, −30 % de dégâts subis · un ordre de déplacement la replie (2 s)</div>
        {:else}
          <span class="dim small">Repliée : elle roule et tire · « Déployer » (4 s, immobile et sans tirer) double ses dégâts</span>
        {/if}
      {/if}
      {#if sylvanSel && (ui.unitInfo.pack === 3 || ui.unitInfo.pack === 4)}
        <!-- Sylve errante : enracinement (5 s, un ordre l'annule) ou déracinement (4 s) -->
        <div class="row small"><span class="kicker">{ui.unitInfo.pack === 3 ? "S'enracine" : "Se déracine"}</span> <span class="num">{Math.ceil((ui.unitInfo.packLeft ?? 0) / 20)} s</span>{#if ui.unitInfo.pack === 3}<span class="dim"> · un ordre l'annule</span>{/if}</div>
        <div class="upbar"><span style="width: {100 - ((ui.unitInfo.packLeft ?? 0) / (ui.unitInfo.pack === 3 ? 100 : 80)) * 100}%"></span></div>
      {:else if ui.unitInfo.sylvan}
        <span class="dim small">{ui.unitInfo.sylvan.spot ? "Elle peut s'enraciner ici" : "Pas de place pour s'enraciner ici (désert, terres volcaniques, lave, eau, gisement ou bâtiment)"} · Sylves {ui.unitInfo.sylvan.n} / {ui.unitInfo.sylvan.max}</span>
      {/if}
      {#if ui.unitInfo.cite}
        <!-- Cité des Anciens : vol, énergie et curseurs (CitePanel.svelte) -->
        <CitePanel ct={ui.unitInfo.cite} mine={ui.me >= 0 && ui.unitInfo.owner === ui.me} mi={ui.unitInfo.mods ?? null} refs={ui.selUnits[0].ids} />
      {/if}
      {#if ui.unitInfo.leech}
        <!-- sangsue : fixée sur un générateur, un poteau ou un bouclier ennemi -->
        {#if ui.unitInfo.leech.what === 1}<div class="status good"><span class="led"></span>Fixée : la zone électrique ennemie perd un quart de sa puissance (la moitié au plus) ; vos réseaux gagnent de la sève · un ordre la détache</div>
        {:else if ui.unitInfo.leech.what === 2}<div class="status good"><span class="led"></span>Fixée : elle vide le bouclier ennemi · un ordre la détache</div>
        {:else}<span class="dim small">Clic droit sur un générateur, une centrale, un poteau ou un bouclier ennemi : elle s'y fixe</span>{/if}
      {/if}
      {#if ui.unitInfo.pack === 5 || ui.unitInfo.pack === 6}
        <!-- ver-gouffre qui plonge (1,5 s) ou remonte (1 s) -->
        <div class="row small"><span class="kicker">{ui.unitInfo.pack === 5 ? "Plonge" : "Remonte"}</span> <span class="num">{Math.ceil((ui.unitInfo.packLeft ?? 0) / 20)} s</span></div>
        <div class="upbar"><span style="width: {100 - ((ui.unitInfo.packLeft ?? 0) / (ui.unitInfo.pack === 5 ? 30 : 20)) * 100}%"></span></div>
      {:else if ui.unitInfo.pack && !queen && !sylvanSel}
        <!-- chenillard des Transhumants : déploiement (15 s) ou repli (10 s) en cours, deux fois moins avec des vérins rapides -->
        {@const quick = (ui.unitInfo.mods?.mods ?? []).some((m) => d.mods[m]?.quick)}
        {@const total = d.units[ui.selUnits[0].kind].key === "deploy_turret" ? (ui.unitInfo.pack === 1 ? TOURELLE_DEPLOY : TOURELLE_FOLD) : d.units[ui.selUnits[0].kind].turret ? (ui.unitInfo.pack === 1 ? 40 : 30) : (ui.unitInfo.pack === 1 ? 300 : 200) / (quick ? 2 : 1)}
        <div class="row small"><span class="kicker">{ui.unitInfo.pack === 1 ? "Déploiement" : "Repli"}</span> <span class="num">{Math.ceil((ui.unitInfo.packLeft ?? 0) / 20)} s</span>{#if ui.unitInfo.pack === 1}<span class="dim"> · un ordre de déplacement l'annule</span>{/if}</div>
        <div class="upbar"><span style="width: {100 - ((ui.unitInfo.packLeft ?? 0) / total) * 100}%"></span></div>
      {/if}
      {#if (ui.unitInfo.tow ?? 0) > 0}
        <!-- chenillard attelé au convoi de l'Arche (rang derrière ses remorques) -->
        <div class="status good"><span class="led"></span>Attelé à l'Arche (n° {ui.unitInfo.tow}) · un ordre de déplacement ou « Déployer » le dételle</div>
      {:else if ui.unitInfo.tow === -1}
        <div class="status build"><span class="led"></span>Rejoint la queue du convoi de l'Arche pour s'y atteler</div>
      {/if}
      <!-- l'Arche a son propre panneau (Game.svelte) -->
      <!-- (la Cité du joueur montre ses évolutions dans l'onglet Évolutions de sa fiche, CitePanel.svelte) -->
      {#if ui.unitInfo.mods && !ui.unitInfo.mods.ark && ui.me >= 0 && !(ui.unitInfo.cite && ui.unitInfo.owner === ui.me)}<Upgrades mi={ui.unitInfo.mods} refs={ui.selUnits[0].ids} />{/if}
      {#if ui.unitInfo.egg}
        <!-- œuf de la Souche : l'organisme qu'il porte, et le temps avant l'éclosion -->
        {@const eg = ui.unitInfo.egg}
        <div class="row small"><span class="kicker">Éclosion</span> <b>{d.units[eg.kind]?.name}</b> <span class="num">dans {Math.ceil(eg.left / 20)} s</span></div>
        {#if eg.paid?.length}<div class="row small"><span class="kicker">Puisé</span> {#each eg.paid as [it, got, n]}<Item id={it} n={got} need={n} size={16} />{/each}</div>{/if}
        {#if eg.wait}<div class="status warn"><span class="led"></span>En attente : pas de sève ou de sels à puiser dans le réseau</div>{/if}
        <div class="upbar"><span style="width: {100 - (eg.left / Math.max(1, eg.total)) * 100}%"></span></div>
      {/if}
      {#if ui.unitInfo.chimera?.traits}
        <!-- cocon ou Chimère de la Souche : nom composé, traits et niveaux, sacrifiés d'origine, puissance -->
        {@const ci = ui.unitInfo.chimera}
        {@const cl = chimeraLines(d, ci)}
        <div class="row"><b>{cl.name}</b></div>
        <div class="row small"><span class="kicker">Traits</span> {cl.traits || "aucun : une morsure"}</div>
        {#if cl.from}<div class="row small"><span class="kicker">Fusion de</span> {cl.from}</div>{/if}
        {#if cl.power}<div class="row small dim">{cl.power}</div>{/if}
        {#if ci.total}
          <div class="row small"><span class="kicker">Cocon</span> <span class="num">{ci.sleep ? "endormi" : `éclosion dans ${dur(ci.left ?? 0)}`}</span></div>
          {#if ci.sleep}<div class="status warn"><span class="led"></span>Endormi : plus de terreau sous lui. Il reprendra quand le terreau reviendra</div>{/if}
          <div class="upbar"><span style="width: {100 - ((ci.left ?? 0) / Math.max(1, ci.total)) * 100}%"></span></div>
        {/if}
      {:else if ui.unitInfo.chimera?.gather}
        <div class="row small"><span class="kicker">Fusion</span> en route vers le rendez-vous ({ui.unitInfo.chimera.gather} organismes)</div>
      {/if}
      {#if ui.unitInfo.morph?.from !== undefined}
        <!-- chrysalide de la Souche : la forme qui y mûrit, le temps avant l'éclosion -->
        {@const mo = ui.unitInfo.morph}
        <div class="row small"><span class="kicker">Métamorphose</span> <b>{d.units[mo.from]?.name} → {d.units[mo.to]?.name}</b> <span class="num">{mo.sleep ? "" : `dans ${dur(mo.left)}`}</span></div>
        {#if mo.sleep}<div class="status warn"><span class="led"></span>Endormie : plus de terreau sous elle. Elle reprendra quand le terreau reviendra</div>{/if}
        <div class="upbar"><span style="width: {100 - (mo.left / Math.max(1, mo.total)) * 100}%"></span></div>
      {:else if ui.unitInfo.morph && ui.me >= 0 && ui.unitInfo.owner === ui.me}
        <!-- organisme qui a une forme supérieure : ce qu'il deviendrait, et s'il le peut ici -->
        {@const mo = ui.unitInfo.morph}
        <div class="row small"><span class="kicker">Forme supérieure</span> <b>{d.units[mo.to]?.name}</b> <span class="dim num">· {dur(mo.total)}</span> <span class="vet2" title="Vétérance exigée ; la métamorphose est gratuite">{"◆".repeat(mo.level ?? 1)}</span></div>
        {#if morphWhy}<span class="bad small">{morphWhy}</span>{/if}
      {/if}
      {#if ui.unitInfo.collect}
        <!-- collecteur des Anciens posé : transfert par lévitation, même débit à toute distance, coût en énergie du trait -->
        {@const cl = collectLines(ui.unitInfo.collect)}
        <div class="harvest">
          <div class="row small"><span class="kicker">Transfert</span> <b class="num">{cl.flow}</b> <span class="dim">· trait de</span> <span class="num">{cl.beam}</span></div>
          <div class="row small" title="Le transfert coûte de l'énergie au-delà de 12 cases de trait : 1 E par masse (ou par 5 E) tous les 12 cases. Un relai raccourcit le trait : le collecteur ne paie plus que son trait jusqu'au relai, et le relai paie une fois le sien jusqu'à la Cité, pour tous les collecteurs qu'il sert"><span class="kicker">Coût du trait</span> <b class="num">{cl.cost}</b></div>
          {#if cl.waiting}<div class="status warn"><span class="led"></span>{cl.waiting}</div>{/if}
        </div>
      {/if}
      {#if ui.unitInfo.harvest}
        <!-- récolte du commandant : gisement -> fonderie intégrée -> stock ; d'un ingénieur : gisement -> soute (brut) -->
        {@const h = ui.unitInfo.harvest}
        {@const smelt = h.out !== h.raw}
        <div class="harvest">
          <div class="flow">
            <Item id={h.raw} size={22} /><span class="arrow">›››</span>{#if smelt}<Icon name="harvest" size={16} /><span class="arrow">›››</span><Item id={h.out} size={22} />{:else}<span class="small">soute</span>{/if}
            <span class="small">{d.items[h.out]?.name} · <span class="num">{(h.cycle / 20).toFixed(0)} s</span> par unité</span>
          </div>
          {#if h.state === 1}
            <div class="status good"><span class="led"></span>{smelt ? "Récolte et fonte" : "Récolte"} en cours · gisement {h.x}, {h.y}</div>
            <div class="upbar"><span style:width={h.progress / 10 + "%"}></span></div>
          {:else if h.state === 0}
            <div class="status build"><span class="led"></span>En route vers le gisement ({h.x}, {h.y})</div>
          {:else if h.state === 2}
            <div class="status warn"><span class="led"></span>Interrompue : le commandant combat</div>
          {:else}
            <div class="status warn"><span class="led"></span>{smelt ? "Soute pleine, pas de dépôt à portée" : "Soute pleine : ses drones la vident dans un dépôt"}</div>
          {/if}
        </div>
      {/if}
      {#if ui.unitInfo.pickup}
        <!-- ramassage de la sortie d'un extracteur ou d'un fabricant (ordre Pickup) -->
        {@const p = ui.unitInfo.pickup}
        {@const bname = d.buildings[p.kind]?.name ?? "bâtiment"}
        <div class="harvest">
          <div class="flow">
            <span class="small">{bname}</span><span class="arrow">›››</span>{#if p.item}<Item id={p.item} n={p.out} size={20} />{:else}<span class="dim small">rien</span>{/if}<span class="arrow">›››</span><span class="small">soute</span>
          </div>
          {#if p.state === 0}
            <div class="status build"><span class="led"></span>En route vers {bname.toLowerCase()} ({p.x}, {p.y})</div>
          {:else if p.state === 1}
            <div class="status good"><span class="led"></span>Ramasse ce qui sort, à mesure</div>
          {:else if p.state === 2}
            <div class="status warn"><span class="led"></span>Soute pleine : ses drones la vident dans un dépôt</div>
          {:else if d.units[ui.selUnits[0].kind].commander}
            <div class="status warn"><span class="led"></span>Soute pleine : cliquez l'objet pour le livrer</div>
          {:else}
            <div class="status warn"><span class="led"></span>Soute pleine : aucun de vos dépôts n'a de place</div>
          {/if}
        </div>
      {/if}
      {#if ui.unitInfo.deliver}
        {@const dv = ui.unitInfo.deliver}
        <div class="status build"><span class="led"></span>Livre {dv.item ? (d.items[dv.item]?.name.toLowerCase() ?? "un objet") : "sa soute"}{dv.x >= 0 ? ` au dépôt (${dv.x}, ${dv.y})` : ""}</div>
      {/if}
      {@const ud = d.units[ui.selUnits[0].kind]}
      {@const arkCarts = ui.unitInfo.mods?.ark?.cartsMax}
      {#if aboardCap(ud.key, carryOf(ud), arkCarts) > 0 && ui.unitInfo.cargoKinds && (ud.key !== "ark" || ui.unitInfo.cargoKinds.length > 0)}
        <!-- transport : unités à bord, par type (soute.ts) ; Arche : ses chariots, embarqués au repli du camp -->
        {@const aboard = cargoGroups(ui.unitInfo.cargoKinds)}
        <div class="row"><span class="kicker">{ud.key === "ark" ? "Chariots à bord" : "À bord"}</span><span class="num small">{ui.unitInfo.cargoKinds.length} / {aboardCap(ud.key, carryOf(ud), arkCarts)}</span>{#if !aboard.length}<span class="dim small">· soute vide</span>{/if}</div>
        {#if aboard.length}
          <div class="groups">
            {#each aboard as a}
              <span class="grp aboard tip">
                {#if sprite("units", d.units[a.kind].key)}<img src={sprite("units", d.units[a.kind].key)} alt="" />{:else}<span class="ab">{abbrev(d.units[a.kind].name)}</span>{/if}
                <span class="cnt num">{a.count}</span>
                <span class="tt"><b>{d.units[a.kind].name}</b> × <span class="num">{a.count}</span></span>
              </span>
            {/each}
          </div>
        {/if}
      {/if}
      {#if ud.drones > 0 && ui.unitInfo.hold}
        <!-- constructeur : soute, drones, ce qui est à portée (voir drones.rs) -->
        {@const hold = ui.unitInfo.hold as number[]}
        {@const reach = (ui.unitInfo.reach ?? []) as number[]}
        {@const inHold = hold.reduce((a: number, b: number) => a + b, 0)}
        <div class="row">{#if ud.commander}<span class="kicker tip">Soute (dépôt)<span class="tt">Compte comme un dépôt</span></span><span class="num small">{inHold}</span><span class="dim small">· {ui.unitInfo.mods?.ark?.cap ?? d.depot?.cap[0] ?? 600} par objet</span>{:else}<span class="kicker">Soute</span><span class="num small">{inHold} / {ud.hold}</span>{/if}<span class="dim small">· drones en vol <span class="num">{ui.unitInfo.drones ?? 0} / {ud.drones}</span></span></div>
        {#if inHold > 0}
          <!-- clic sur un objet : le porter au dépôt le plus proche qui a de la place (ordre Deliver) -->
          <div class="row wrap">
            {#each hold as n, i}{#if i > 0 && n > 0}<button class="hitem" title="Livrer : {d.items[i]?.name} au dépôt le plus proche (Maj : en file)" onclick={(ev) => client.deliverSelected(i, ev.shiftKey)}><Item id={i} {n} size={18} /></button>{/if}{/each}
            <button class="icon-btn hall" title="Vider au dépôt proche (Maj : en file)" onclick={(ev) => client.deliverSelected(0, ev.shiftKey)}>Tout livrer</button>
          </div>
          <span class="dim tiny">Clic sur un objet : le porter au dépôt le plus proche</span>
        {/if}
        {#if ui.unitInfo.loading}<div class="status build"><span class="led"></span>Charge sa soute : les environs du chantier n'ont pas tout</div>{/if}
        {#if ui.unitInfo.requests && ui.unitInfo.owner === ui.me}
          <!-- demandes et ressources à portée, cliquables (Requests.svelte) ; réglage remis à zéro au changement d'unité -->
          {#key ui.selUnits[0].ids[0]}<Requests {ud} flat={ui.unitInfo.requests} {hold} {reach} storeCap={d.depot?.cap[0] ?? 600} />{/key}
        {:else}
          <div class="row"><span class="kicker">À portée ({ud.supply} cases)</span>{#if !reach.some((n) => n > 0)}<span class="dim small">aucun dépôt garni</span>{/if}</div>
          {#if reach.some((n) => n > 0)}<div class="row wrap">{#each reach as n, i}{#if i > 0 && n > 0}<Item id={i} {n} size={16} />{/if}{/each}</div>{/if}
        {/if}
      {/if}
    {/if}
    {#if ui.ramps.n > 0 && ui.me >= 0}
      <!-- Porte-faix : se baisser, rampe ouverte, ou se relever (soute.ts ; sim rampe.rs) -->
      {@const rb = rampButton(ui.ramps.n, ui.ramps.down, ui.ramps.open)}
      <div class="row">
        <span class="kicker">Rampe</span><span class="small" class:good={ui.ramps.open === ui.ramps.n}>{rb.state}</span>
        <button class="icon-btn" title={rb.title} onclick={() => client.rampSelected()}><Icon name="deploy" size={14} /> {rb.label} {#if keyOf("deploy")}<span class="key">{keyOf("deploy")}</span>{/if}</button>
      </div>
    {/if}
    {#if (ui.modes.fly > 0 || ui.modes.skim > 0) && ui.me >= 0}
      <!-- Anciens : voler ou raser le sol ; les deux boutons quand la sélection mêle les deux modes (sim legataires/modes.rs) -->
      <div class="row">
        <span class="kicker">Vol</span><span class="small">{modeState(ui.modes.fly, ui.modes.skim)}</span>
        {#if ui.modes.skim > 0}<button class="icon-btn" title="Voler : les unités s'élèvent. Elles passent au-dessus du relief, des bâtiments et de l'eau, et seules les armes antiaériennes et les avions les touchent" onclick={() => client.unitModeSelected(true)}><Icon name="jump" size={14} /> Voler</button>{/if}
        {#if ui.modes.fly > 0}<button class="icon-btn" title="Raser le sol : les vaisseaux descendent au ras du sol et de l'eau, et les unités au sol se reposent. Elles contournent le relief et les bâtiments, et les armes au sol les touchent. Refusé là où rien ne peut se poser" onclick={() => client.unitModeSelected(false)}><Icon name="deploy" size={14} /> Raser le sol</button>{/if}
      </div>
    {/if}
    {#if (ui.autoExplore.on > 0 || ui.autoExplore.off > 0) && ui.me >= 0}
      <!-- Anciens : exploration automatique des navettes de recherche (sim legataires/artefacts.rs) -->
      <div class="row">
        <span class="kicker">Artefacts</span><span class="small">{ui.autoExplore.on > 0 && ui.autoExplore.off > 0 ? "exploration en partie" : ui.autoExplore.on > 0 ? "exploration automatique" : "à la main : clic droit sur un artefact"}</span>
        {#if ui.autoExplore.off > 0}<button class="icon-btn" disabled={!autoTech} title={autoTech ? "Exploration automatique : la navette va étudier l'artefact le plus proche qu'elle n'a pas étudié, puis le suivant. Touchée ou très abîmée, elle rentre à la Cité, et repart une fois réparée. Un ordre donné à la main l'arrête" : "Demande la recherche Exploration automatique"} onclick={() => client.autoExploreSelected(true)}><Icon name="mod_radar" size={14} /> Exploration auto</button>{/if}
        {#if ui.autoExplore.on > 0}<button class="icon-btn" title="Arrêter l'exploration automatique : la navette s'arrête où elle est" onclick={() => client.autoExploreSelected(false)}><Icon name="stop" size={14} /> Arrêter</button>{/if}
      </div>
    {/if}
    {#if ui.groupMods && total > 1}<Upgrades mi={ui.groupMods.info} refs={ui.groupMods.refs} />{/if}
    <div class="groups">
      {#each ui.selUnits as g}
        <button class="grp tip" onclick={() => client.selectIds(g.ids)} oncontextmenu={(e) => { e.preventDefault(); client.deselectIds(g.ids); }}>
          {#if sprite("units", d.units[g.kind].key)}<img src={sprite("units", d.units[g.kind].key)} alt="" />{:else}<span class="ab">{abbrev(d.units[g.kind].name)}</span>{/if}
          <span class="cnt num">{g.count}</span>
          {#if g.lvl}<span class="vet">{"◆".repeat(g.lvl)}</span>{/if}
          <span class="tt"><b>{d.units[g.kind].name}</b><br /><span class="num">PV {d.units[g.kind].hp}</span> · {client.unitLayerName(d.units[g.kind])}{#if g.lvl}<br /><span class="good">Vétérance {g.lvl} : +{g.lvl * 10} % de points de vie, +{g.lvl * 5} % de dégâts</span>{/if}<br /><span class="dim">Clic : ne garder que ce type<br />Clic droit : le retirer de la sélection</span></span>
        </button>
      {/each}
    </div>
    <!-- des œufs de la Souche ou des tourelles d'Arche seuls : ils ne reçoivent pas d'ordres -->
    {#if ui.me >= 0 && ui.selUnits.every((g) => d.units[g.kind].rail)}<span class="dim small">Fait la navette entre ses deux gares et tire seul.</span>{:else if ui.me >= 0 && ui.selUnits.every((g) => d.units[g.kind].car)}<span class="dim small">Suit l'Arche</span>{:else if ui.me >= 0 && ui.selUnits.every((g) => d.units[g.kind].turret)}<span class="dim small">Dirigées par l'Arche.</span>{/if}
    {#if ui.me >= 0 && ui.selUnits.every((g) => d.units[g.kind].chrysalis)}<span class="dim small">En cocon : elle ne reçoit pas d'ordres.</span>{/if}
    {#if ui.me >= 0 && !ui.selUnits.every((g) => d.units[g.kind].egg || d.units[g.kind].chrysalis || d.units[g.kind].turret || d.units[g.kind].car || d.units[g.kind].rail)}
      <div class="cmds">
        <button class="cmd" onclick={() => client.stopSelected()} title="Arrêt"><Icon name="stop" size={17} /><span class="key">{keyOf("stop")}</span></button>
        <button class="cmd" onclick={() => client.setMode("attackMove")} title="Attaque en mouvement"><Icon name="attack" size={17} /><span class="key">{keyOf("attackMove")}</span></button>
        <button class="cmd" onclick={() => client.setMode("patrol")} title="Patrouille"><Icon name="patrol" size={17} /><span class="key">{keyOf("patrol")}</span></button>
        <button class="cmd" onclick={() => client.setMode("assist")} title="Escorter / assister"><Icon name="assist" size={17} /><span class="key">{keyOf("assist")}</span></button>
        <button class="cmd" onclick={() => client.setMode("attackGround")} title="Tir au sol"><Icon name="ground" size={17} /></button>
        {#if anyEng}<button class="cmd" onclick={() => client.setMode("reclaim")} title="Recycler"><Icon name="reclaim" size={17} /><span class="key">{keyOf("reclaim")}</span></button>{/if}
        {#if anyMecano}<button class="cmd" onclick={() => client.setMode("mecanoRepair")} title="Réparer : cliquez une unité ou un bâtiment allié abîmé ; 2,5 % de ses PV par seconde, sans coût, pas sous le feu (5 s après le dernier coup). Aussi : clic droit sur l'allié. Sans ordre, le mécano répare de lui-même les alliés abîmés à 15 cases quand il n'a pas d'épave à ramener"><Icon name="mod_repair" size={17} /></button>{/if}
        {#if deployable}<button class="cmd" class:on={rooted || dturretUp || arkDeployed || citePhase === 1 || citePhase === 3} disabled={arkSel && arkDeployed && kinds.length === 1} onclick={() => client.deploySelected()} title={citeSel ? citeTitle : dturret ? (dturretUp ? "Replier (2 s, sans tirer) : elle peut rouler de nouveau, à sa puissance de base" : "Déployer (4 s, immobile et sans tirer) : dégâts doublés et −30 % de dégâts subis, immobile ; un ordre de déplacement la replie") : arkSel ? (arkDeployed ? "Camp déployé (Replier : il reprend la route)" : "Déployer le camp (15 s) : l'Arche devient un bâtiment, générateur, soute du camp, fonderie ou assembleur ; les modules se posent depuis sa fiche") : queen ? (rooted ? "Déraciner la Reine (3 s)" : "Enraciner (3 s) : immobile, nourrit son réseau, résiste et frappe mieux") : sylvanSel ? "S'enraciner (5 s) : elle devient une graine-mère provisoire, avec son terreau, son réseau et sa ponte (pas dans le désert, les terres volcaniques ni sur la lave)" : chenillards ? "Déployer : cliquez l'emplacement (R : tourner)" : ringsSel ? "Poser une plateforme d'anneaux sous l'éclaireur au sol (40 masse, 60 énergie) : reliée à la Cité, elle échange avec elle les unités au sol" : "Déployer"}><Icon name="deploy" size={17} /><span class="key">{keyOf("deploy")}</span></button>{/if}
        {#if arkSel && arkDeployed}<button class="cmd" onclick={() => client.arkAnchor(false)} title="Replier le camp (10 s) : tous les modules reliés à l'Arche se replient et la suivent en file, dans la même disposition au déploiement suivant"><Icon name="fold" size={17} />{#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>{/if}
        {#if chenillards && ui.race === 2}
          <!-- chenillards des Transhumants : s'atteler au convoi de l'Arche (aussi clic droit sur l'Arche), ou le quitter -->
          <button class="cmd" onclick={() => client.towSelected()} title="Atteler à l'Arche : derrière ses remorques, neuf au plus, −3 % de vitesse de l'Arche chacun (aussi : clic droit sur l'Arche)"><Icon name="link" size={17} /><span class="key">{keyOf("tow")}</span></button>
          {#if (ui.unitInfo?.tow ?? 0) !== 0 || total > 1}<button class="cmd" onclick={() => client.untowSelected()} title="Dételer : quitte le convoi et s'arrête (ceux qui suivaient remontent d'un cran)"><Icon name="unlink" size={17} /></button>{/if}
        {/if}
        {#if carts}<button class="cmd" class:on={ui.unitInfo?.orders?.[0] === 26} onclick={() => client.gatherSelected()} title="Collecte : tournée des bâtiments de production autour de sa soute ou de son Arche ; il rapporte ce qui attend en sortie (clic droit sur un module : navette)"><Icon name="harvest" size={17} /></button>{/if}
        {#if anyCarrier}<button class="cmd" onclick={() => client.setMode("unload")} title="Décharger"><Icon name="unload" size={17} /><span class="key">{keyOf("unload")}</span></button>{/if}
        {#if queen}
          {@const dens = client.denLimit()}
          <button class="cmd" class:off={dens.have >= dens.max} onclick={() => client.tameMode()} title="Apprivoiser un nid ({dens.have} / {dens.max}) : 30 s tout près, sans frapper"><Icon name="tame" size={17} /><span class="key">{keyOf("tame")}</span></button>
        {/if}
        {#if morphs}<button class="cmd" class:off={!!morphWhy} onclick={() => client.metamorphSelected()} title={morphWhy ? `${morphWhy}\n${morphTitle}` : morphTitle}><Icon name="dna" size={17} /></button>{/if}
        {#if fuse?.show}<button class="cmd" class:off={!fuse.ok} onclick={() => client.fuseSelected()} title={fuse.why ? `${fuse.why}\n${fuse.title}` : fuse.title}><Icon name="fuse" size={17} /></button>{/if}
        {#if has("t_mine_cart")}
          {@const gm = ui.unitInfo?.guerilla}
          <button class="cmd" class:off={total === 1 && (gm?.mines ?? 0) === 0} onclick={() => client.minesMode()} title={`Poser des mines : cliquez le début, puis la fin du tracé ; une mine à charge creuse toutes les trois cases, tant qu'il en a (Maj : en file)${total === 1 && gm ? `\nÀ bord : ${gm.mines} / ${gm.minesMax}` : ""}\nRecharge à l'arrêt près d'une soute, de l'Arche ou d'un atelier : une mine toutes les 5 s, payée sur place`}><Icon name="mine" size={17} /><span class="key">{keyOf("layMines")}</span></button>
        {/if}
        {#if has("tracker") && ui.race === 2}
          {@const gb = ui.unitInfo?.guerilla}
          {#if gb?.beaconsMax !== undefined || (total > 1 && hasTechUI(d.buildings.find((b) => b.key === "t_beacon")?.tech ?? 0))}<button class="cmd" class:off={!!gb && gb.beaconsMax !== undefined && (gb.beacons ?? 0) >= gb.beaconsMax} onclick={() => client.startBeacon()} title={`Planter une balise sismique : enfouie, elle détecte à 10 cases les unités camouflées et les mines ; gratuite${gb?.beaconsMax !== undefined ? ` (${gb.beacons} / ${gb.beaconsMax})` : ""}`}><Icon name="beacon" size={17} /><span class="key">{keyOf("plantBeacon")}</span></button>{/if}
        {/if}
        {#if smokeSel}
          {@const left = ui.unitInfo?.guerilla?.smoke ?? 0}
          <button class="cmd" class:off={total === 1 && left > 0} onclick={() => client.smokeSelected()} title={`Fumigènes : un nuage de 6 cases pendant 10 s ; tout ce qui s'y trouve n'est vu que de près ou par une vraie détection. Aussi de lui-même sous 40 % de points de vie (sauf en Halte au feu) ; recharge 40 s${total === 1 && left > 0 ? `\nPrêts dans ${Math.ceil(left / 20)} s` : ""}`}><Icon name="mod_smoke" size={17} /><span class="key">{keyOf("smoke")}</span></button>
        {/if}
        {#if anyFerry}<button class="cmd" class:on={!!ui.ferryInfo} onclick={() => client.setMode("ferryFrom")} title="Navette : allers-retours entre deux points"><Icon name="ferry" size={17} /><span class="key">{keyOf("ferry")}</span></button>{/if}
        {#if d && kinds.some((k) => isMiner(d.units[k]))}<button class="cmd" onclick={() => client.setMode("harvest")} title="Récolter un gisement (le commandant fond le minerai, un ingénieur le garde brut ; un chariot de convoi, lentement, le rapporte à sa soute)"><Icon name="harvest" size={17} /><span class="key">{keyOf("harvest")}</span></button>{/if}
        {#if has("commander") && hasTechUI(35)}<button class="cmd" onclick={() => client.setMode("teleport")} title="Téléportation"><Icon name="teleport" size={17} /></button>{/if}
        {#if has("hyper_cruiser")}<button class="cmd" onclick={() => client.setMode("jump")} title="Saut hyperespace"><Icon name="jump" size={17} /></button>{/if}
        {#if has("l_collector") && ui.race === RACE_LEGAT}<button class="cmd" onclick={() => client.startRelay()} title={`Poser un relai : le collecteur le plus proche va le poser, puis retourne à son gisement. Les collecteurs envoient au relai ou à la Cité, au plus près ; le relai renvoie tout à la Cité d'un coup, à toute distance. Chantier : ${relayCost}, payé au fil du chantier (${RELAI_SECS} s) ; en service : 1 énergie par seconde où il relaie tous les ${RELAI_STEP} cases entre lui et la Cité, une seule fois quel que soit le nombre de collecteurs`}><Icon name="mod_relay" size={17} /></button>
          {#if guardOk}<button class="cmd" onclick={() => client.startRelay("l_garde")} title={`Poser une tourelle de garde : le collecteur le plus proche va la poser, puis retourne à son gisement. Elle tire sur ce qui approche, sous une petite bulle rechargée par l'énergie de la Cité. Chantier : ${guardCost}, payé au fil du chantier (${GARDE_SECS} s)`}><Icon name="defense" size={17} /></button>{/if}
        {/if}
        {#if has("l_colon") && ui.race === RACE_LEGAT}<button class="cmd" onclick={() => client.startRelay("l_avant_poste")} title="Fonder un avant-poste : le vaisseau de colonisation va au point choisi, s'y pose et devient l'avant-poste (chantier de 60 s, trois avant-postes au plus). L'avant-poste partage le compte de la Cité et en relève le plafond ; il a ses drones, son lien, et s'améliore"><Icon name="flag" size={17} /></button>{/if}
        {#if recall?.n}<button class="cmd" onclick={() => client.recallSelected()} title={`Rappel : ${recall.n > 1 ? `les ${recall.n} vaisseaux reviennent` : "le vaisseau revient"} d'un coup auprès de la Cité, d'où qu'ils soient, et leurs ordres sont effacés. Coût : ${recall.cost} d'énergie`}><Icon name="teleport" size={17} /></button>{/if}
      </div>
      {#if armedSel}{@render stanceRow(true, false)}{/if}
    {/if}
    {#if anyEng}<span class="dim small">{ui.race === 2 ? "" : "Choisissez un bâtiment à droite. "}Clic droit sur une épave : recycler.</span>{/if}
    {#if has("t_mine_cart") && total === 1 && ui.unitInfo?.guerilla?.minesMax}
      {@const gm = ui.unitInfo.guerilla}
      <span class="small" title="Mines à charge creuse à bord ; à l'arrêt près d'une soute, de l'Arche ou d'un atelier, il en recharge une toutes les 5 s, payée sur place"><Icon name="mine" size={13} /> Mines à bord : <b class="num">{gm.mines} / {gm.minesMax}</b>{#if (gm.reload ?? -1) >= 0}<span class="dim"> · recharge {Math.min(100, gm.reload ?? 0)} % (5 s par mine)</span>{/if}</span>
    {/if}
    {#if total === 1 && ui.unitInfo?.rack && ui.unitInfo.droneForge}
      <!-- vaisseau amiral des Anciens : il fabrique ses drones à bord -->
      <FlagshipDrones rk={ui.unitInfo.rack} fg={ui.unitInfo.droneForge} />
    {:else if total === 1 && ui.unitInfo?.rack}
      {@const rk = ui.unitInfo.rack}
      {@const rs = rackState(rk)}
      <!-- vaisseau porteur des Anciens : drones à bord, recharge près de la Cité (game/citeDrones.ts) -->
      <div class="rack small" title="Drones guidés à bord : 1 200 PV chacun, 400 dégâts par contact ; un drone perd ce qu'il inflige et repart vers un autre ennemi tant qu'il a des PV. Tirés deux par seconde sur les ennemis à 30 cases. Le vaisseau les prend au stock de la Cité à sa sortie des hangars ; ensuite, il en reprend un par seconde quand il est à {rk[3] ?? 16} cases au plus du centre de la Cité.">
        <span>Drones à bord : <b class="num">{rk[0]} / {rk[1]}</b> <span class="rk-{rs.tone}">· {rs.text}</span></span>
        <div class="rackbar"><span style:width={(rk[0] / Math.max(1, rk[1])) * 100 + "%"}></span>{#if rs.reload !== null}<span class="next" style:width={(rs.reload / Math.max(1, rk[1])) * 100 + "%"}></span>{/if}</div>
        {#if carriers?.n}
          <label title="Retenus : ce vaisseau ne tire pas ses drones, il les garde pour le moment choisi. Il se recharge toujours près de la Cité.">
            <input type="checkbox" checked={rackHeld(rk)} onchange={(e) => client.rackHoldSelected((e.currentTarget as HTMLInputElement).checked)} /> Retenus
          </label>
        {/if}
      </div>
    {:else if total > 1 && carriers?.n}
      <!-- plusieurs vaisseaux : le même réglage pour tous -->
      <div class="racks small">
        <span title="Les vaisseaux de la sélection qui emportent des drones">Drones des {carriers.n > 1 ? `${carriers.n} vaisseaux` : "vaisseau"} :</span>
        <button class="icon-btn" title="Ces vaisseaux ne tirent plus leurs drones" onclick={() => client.rackHoldSelected(true)}>Retenir</button>
        <button class="icon-btn" title="Ces vaisseaux tirent leurs drones sur l'ennemi à portée" onclick={() => client.rackHoldSelected(false)}>Tirer</button>
      </div>
    {/if}
    {#if has(FLAGSHIP)}<HangarRow h={total === 1 ? (ui.unitInfo?.hangar ?? null) : null} aboard={ui.unitInfo?.cargoKinds?.length ?? 0} />{/if}
    {#if ui.ferryInfo && ui.me >= 0}<span class="dim small" title="Route au sol : cercle cyan d'embarquement (8 cases), carré ambre de débarquement, flèches dans le sens du trajet">{ferryText(ui.ferryInfo)}</span>{/if}
  </div>
{:else if ui.selPlan && d}
  <!-- construction prévue (fantôme), ou plusieurs : on peut les annuler ou les déplacer (Maj + glisser) -->
  {@const pd = d.buildings[ui.selPlan.kind]}
  {@const many = ui.selPlans.length > 1}
  <div class="panel sel">
    <div class="head" style:--pc="#58d8ff">
      <div class="thumb">{#if sprite("buildings", pd.key)}<img src={sprite("buildings", pd.key)} alt="" />{/if}</div>
      <div class="ht">
        <div class="kicker">{many ? "Constructions prévues" : "Construction prévue"}</div>
        <b class="title">{many ? `${ui.selPlans.length} bâtiments` : pd.name}</b>
        <span class="dim small">Pas encore commencée{many ? "s" : ` · case ${ui.selPlan.x}, ${ui.selPlan.y}`}</span>
      </div>
    </div>
    <span class="dim small">Maj + glisser : déplacer · Maj + clic : ajouter ou retirer un fantôme</span>
    <button class="icon-btn danger" title={many ? "Retire ces bâtiments des constructions prévues (rien n'est dépensé)" : "Retire ce bâtiment des constructions prévues (rien n'est dépensé)"} onclick={() => client.cancelPlan()}><Icon name="close" size={14} /> Annuler {#if keyOf("cancelBuilding")}<span class="key">{keyOf("cancelBuilding")}</span>{/if}</button>
  </div>
{:else if dep && d}
  <!-- gisement : ce qu'il contient, s'il est exploité -->
  <div class="panel sel">
    <div class="head" style:--pc="#3ef0ff">
      <div class="thumb">{#if dep.kind === GEYSER}<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><ellipse cx="22" cy="36" rx="14" ry="4" fill="#5d5046" /><path d="M16 34c-4-8 4-10 0-18m6 18c-3-9 5-12 1-24m6 24c-4-8 4-10 0-18" stroke="#e8f0f4" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.85" /></svg>{:else}<Item id={dep.kind} size={44} />{/if}</div>
      <div class="ht">
        <div class="kicker">{dep.kind === GEYSER ? "Source de vapeur" : "Gisement"}</div>
        <b class="title">{dep.kind === GEYSER ? "Geyser" : (d.items[dep.kind]?.name ?? "?")}</b>
        <span class="dim small">{ui.selWell ? "Puits : s'épuise jusqu'au quart de son débit" : ui.selOre ? (ui.selOre.left <= 0 ? "Épuisé" : "S'épuise") : "Inépuisable"} · case {dep.x}, {dep.y}</span>
      </div>
    </div>
    <div class="row"><span class="kicker">Pureté</span> <b class="purity p{dep.purity}">{dep.purity >= 200 ? "Pur" : dep.purity <= 50 ? "Impur" : "Normal"}</b><span class="dim small num">· rendement ×{(dep.purity / 100).toLocaleString("fr-FR")}</span></div>
    {#if ui.selWell}
      {@const wl = ui.selWell}
      <div class="row" title="Chaque unité tirée entame la réserve ; le débit suit la réserve, de 100 % à 25 % (plancher, gardé pour toujours)"><span class="kicker">Réserve</span> <b class="num">{Math.round(wl.left / 10)} %</b><span class="dim small num">· débit {Math.round(wl.rate / 10)} %</span></div>
      {#if wl.left <= 0}<div class="status warn"><span class="led"></span>Puits au plancher : 25 % de son débit, pour toujours. Cherchez des puits neufs, surtout en zone disputée.</div>{/if}
    {/if}
    {#if ui.selOre}
      {@const or = ui.selOre}
      <div class="row" title="Chaque unité extraite par un extracteur ou récoltée l'entame ; vide, l'extracteur s'arrête. Chaque recherche Forage profond (une par palier) l'agrandit, même entamé. La foreuse nomade des Transhumants ne l'entame pas"><span class="kicker">Reste</span> <b class="num" class:bad={or.left <= 0}>{or.left.toLocaleString("fr-FR")}</b><span class="dim small num"> sur {or.total.toLocaleString("fr-FR")} · {or.total > 0 ? Math.round((or.left / or.total) * 100) : 0} %</span></div>
      {#if or.left <= 0}<div class="status warn"><span class="led"></span>Gisement épuisé : un extracteur n'en tire plus rien. Forage profond le rouvrirait.</div>{/if}
    {/if}
    {#if depUser}
      <div class="status {depUser.owner === ui.me ? 'good' : 'warn'}"><span class="led"></span>Exploité par {depUser.owner === ui.me ? "vous" : (ui.names[depUser.owner] ?? "un autre joueur")} ({d.buildings[depUser.kind]?.name})</div>
    {:else}
      <div class="status idle"><span class="led"></span>{#if ui.race === RACE_TRANSH}{dep.kind === GEYSER ? "Libre : déployez un générateur nomade dessus ; avec la turbine à vapeur, il y produit sans combustible" : "Libre : déployez une foreuse dessus pour l'exploiter"}{:else}Libre : posez {dep.kind === GEYSER ? "une centrale géothermique" : "un extracteur"} dessus pour l'exploiter{/if}</div>
      {#if ui.race === 0 && dep.kind <= LAST_RAW}<span class="dim small">Ou clic droit avec {client.harvestRecipe(dep.kind) >= 0 ? "le commandant (fondu) ou un ingénieur (brut)" : "un ingénieur (brut)"}, plus lentement.</span>{/if}
    {/if}
  </div>
{/if}

<style>
  .rack {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .rack label { display: inline-flex; align-items: center; gap: 3px; }
  .racks { display: flex; align-items: center; gap: 4px 6px; }
  .rackbar {
    display: flex;
    height: 5px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }
  .rackbar span {
    height: 100%;
    background: #ffd65a;
  }
  .rackbar span.next {
    background: rgba(255, 214, 90, 0.45);
  }
  .rk-good {
    color: var(--good, #6fd08c);
  }
  .rk-warn {
    color: var(--warn, #e0a040);
  }
  .rk-bad {
    color: var(--bad, #e05050);
  }
  .rk-dim {
    color: var(--dim);
  }
  /* les infobulles sont recopiées au premier plan (ui/tooltips.ts) : un panneau qui défile ne les coupe pas */
  .sel { padding: 11px 13px; min-width: 280px; max-width: 520px; display: flex; flex-direction: column; gap: 8px; }
  .selbody { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
  /* taille fixe (game/selPanel.ts) : l'en-tête reste, le reste défile ; le défilement est dans .selbody, pas sur le
     panneau, dont le verre (::before, ::after) défilerait avec le contenu */
  .sel.fixed { width: var(--fixed-panel-w); max-width: calc(100vw - 260px); height: var(--fixed-panel-h); padding-right: 6px; }
  .sel.fixed .selbody { flex: 1; overflow-y: auto; scrollbar-gutter: stable; gap: 6px; padding-right: 3px; }
  /* un seul défilement, celui du panneau : aucun bloc ne rétrécit ni ne défile à l'intérieur (liste des recettes…) */
  .sel.fixed .selbody > :global(*) { flex-shrink: 0; }
  .sel.fixed .recipes { max-height: none; overflow: visible; padding-right: 0; }
  /* l'état tient sur deux lignes au plus, place gardée (texte entier au survol) */
  .sel.fixed .stline { min-height: 32px; }
  .sel.fixed .sttext { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .sel.fixed .missrow { min-height: 22px; }
  .row.cur { min-height: 22px; }
  .hints { display: flex; flex-wrap: wrap; gap: 2px 14px; }
  .adapt { display: flex; flex-direction: column; gap: 3px; }
  .adapt .fam { justify-content: space-between; min-height: 22px; }
  .head { display: flex; gap: 11px; align-items: center; }
  .thumb { width: 56px; height: 56px; flex-shrink: 0; display: grid; place-items: center; background: radial-gradient(circle at 50% 60%, color-mix(in srgb, var(--pc) 30%, transparent), transparent 70%); border: 1px solid var(--line); }
  .thumb img { width: 52px; height: 52px; object-fit: contain; }
  .ht { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
  .title { font-size: 15px; font-weight: 600; letter-spacing: 0.04em; }
  .hpline { display: flex; align-items: center; gap: 8px; }
  .hpline .hp { flex: 1; display: block; }
  .hpline .hp > span { display: block; height: 100%; background: linear-gradient(90deg, var(--good), #a8ffd8); box-shadow: 0 0 6px rgba(77, 255, 176, 0.5); }
  .hpline .hp.mid > span { background: linear-gradient(90deg, var(--amber), #ffd28a); }
  .hpline .hp.low > span { background: linear-gradient(90deg, var(--bad), #ff8a95); }
  .status { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dim); }
  .led { width: 7px; height: 7px; background: var(--dim); }
  .status.good { color: var(--good); }
  .status.good .led { background: var(--good); box-shadow: 0 0 8px var(--good); }
  .status.warn { color: var(--warn); }
  .vet { position: absolute; top: 1px; left: 3px; font-size: 8px; color: #ffd060; letter-spacing: -1px; text-shadow: 0 0 4px rgba(255, 200, 80, 0.8); }
  .status.warn .led { background: var(--warn); box-shadow: 0 0 8px var(--warn); animation: blink 1s infinite; }
  .status.bad { color: var(--bad); }
  .status.bad .led { background: var(--bad); box-shadow: 0 0 8px var(--bad); animation: blink 1s infinite; }
  .status.build { color: var(--accent); }
  .status.build .led { background: var(--accent); box-shadow: 0 0 8px var(--accent); }
  .status.paused { color: #9fc6ff; }
  .status.paused .led { background: #9fc6ff; box-shadow: 0 0 8px #9fc6ff; }
  .stline { display: flex; align-items: center; gap: 8px; }
  .stline .status { flex: 1; min-width: 0; }
  .prioline { display: flex; align-items: center; gap: 4px; margin: 4px 0; }
  .prioline .dim { margin-right: 4px; }
  .priobtn { font-size: 11px; padding: 2px 7px; opacity: 0.7; }
  .priobtn.on { opacity: 1; --b-line: rgba(255, 255, 255, 0.7); }
  .priobtn.on.hi { color: #ffd36b; --b-line: rgba(255, 211, 107, 0.8); }
  .priobtn.on.lo { color: #8fb3d9; --b-line: rgba(143, 179, 217, 0.8); }
  .pausebtn { flex-shrink: 0; font-size: 11px; padding: 3px 8px; white-space: nowrap; }
  .pausebtn.resume { color: #9fc6ff; --b-line: rgba(159, 198, 255, 0.6); }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .upgrade { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; }
  .brood { align-items: baseline; }
  .brood .count { font-size: 18px; color: var(--good); }
  .brood .full, .brood .count.full { color: var(--amber); }
  .padstock .full { color: var(--amber); }
  .litters { display: grid; grid-template-columns: repeat(6, 34px); gap: 4px; }
  .place { position: relative; width: 34px; height: 34px; border: 1px solid rgba(150, 230, 90, 0.55); background: rgba(120, 200, 60, 0.1); display: flex; align-items: center; justify-content: center; }
  .place.empty { border: 1px dashed rgba(255, 255, 255, 0.28); background: transparent; }
  .place img { width: 28px; height: 28px; object-fit: contain; }
  .place .nb { position: absolute; right: 2px; top: 0; font-size: 10px; line-height: 12px; padding: 0 2px; background: rgba(4, 7, 12, 0.75); }
  .place .prog { position: absolute; left: 0; bottom: 0; height: 4px; background: #9be34a; }
  .litters.full .place { border-color: rgba(245, 179, 66, 0.8); }
  .place.wait { border-color: var(--bad); }
  .place.wait .prog { background: var(--bad); }
  .upbar { height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
  .upbar span { display: block; height: 100%; background: #f5b342; }
  .rlock { margin-top: 6px; font-size: 11px; opacity: 0.75; }
  .rhead { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .rhead .icon-btn { font-size: 11px; padding: 3px 8px; }
  .share { display: flex; flex-direction: column; gap: 6px; }
  .stats { display: flex; gap: 10px; align-items: flex-start; padding: 6px 0; border-top: 1px solid var(--line); }
  .sthumb { width: 46px; height: 46px; flex-shrink: 0; display: grid; place-items: center; border: 1px solid var(--line); }
  .sthumb img { width: 42px; height: 42px; object-fit: contain; }
  .sbody { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }
  .sgrid { display: grid; grid-template-columns: auto 1fr auto 1fr; gap: 2px 10px; }
  .sgrid.nest { margin: 6px 0 4px; }
  .vet2 { font-size: 9px; color: #ffd060; }
  .share input[type="range"] { width: 100%; }
  .harvest { display: flex; flex-direction: column; gap: 5px; }
  .hitem { display: inline-flex; align-items: center; padding: 2px 5px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); cursor: pointer; }
  .hitem:hover { border-color: var(--accent); background: rgba(62, 240, 255, 0.08); }
  .hall { font-size: 11px; padding: 3px 8px; }
  .miss { display: inline-flex; align-items: center; gap: 3px; margin-right: 6px; }
  .sheet { display: flex; flex-direction: column; gap: 1px; padding: 5px 7px; background: rgba(62, 240, 255, 0.04); border: 1px solid var(--line); font-size: 11.5px; }
  .srow { display: grid; grid-template-columns: minmax(0, 1.6fr) 0.8fr 1fr 1.1fr; gap: 6px; align-items: center; padding: 2px 0; }
  .srow > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .srow > span:not(:first-child) { text-align: right; }
  .shead { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; border-bottom: 1px solid var(--line); padding-bottom: 3px; }
  .sname { display: inline-flex; align-items: center; gap: 5px; }
  .srow.missing .sname, .srow.missing .buf b { color: var(--bad); }
  .srow.low .buf b { color: var(--amber); }
  .srow.missing { background: rgba(255, 77, 94, 0.08); }
  .srow.out { border-top: 1px solid var(--line); margin-top: 2px; padding-top: 4px; }
  .srow.out.blocked .sname, .srow.out.blocked .buf b { color: var(--bad); }
  .srow .pct { font-size: 10.5px; }
  .srow > .good { color: var(--good); }
  .sreason { font-size: 11px; padding: 0 0 3px 23px; line-height: 1.3; }
  .sreason.missing { color: var(--bad); }
  .sreason.low { color: var(--amber); }
  .flow { display: flex; gap: 8px; align-items: center; padding: 6px 8px; background: rgba(62, 240, 255, 0.04); border: 1px solid var(--line); }
  .arrow { color: var(--accent); letter-spacing: -2px; }
  .recipes { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px; max-height: 236px; overflow-y: auto; padding-right: 2px; }
  .recipes > .tip { display: block; }
  .rc { position: relative; width: 100%; height: 100%; min-height: 70px; display: flex; flex-direction: column; align-items: stretch; gap: 3px; padding: 5px 6px; text-align: left; }
  .rc.none { justify-content: center; align-items: center; text-align: center; }
  .rc.on { border-color: var(--accent); background: rgba(62, 240, 255, 0.12); box-shadow: inset 0 0 0 1px var(--accent); }
  .rc.locked { opacity: 0.45; }
  .rc .lk { position: absolute; right: 4px; top: 3px; color: var(--amber); }
  .rflow { display: flex; align-items: center; gap: 4px; }
  .rin { display: flex; flex-wrap: wrap; gap: 2px; }
  .rflow .arrow { font-size: 11px; }
  .rname { font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rmeta { display: flex; gap: 8px; font-size: 10.5px; color: var(--dim); }
  .rmeta > span { display: inline-flex; align-items: center; gap: 2px; }
  .tiny { font-size: 10px; }
  .detail { display: flex; flex-direction: column; gap: 3px; padding: 6px 8px; border: 1px solid var(--line); }
  .pm { display: inline-flex; align-items: center; gap: 2px; margin-right: 8px; color: var(--warn); }
  .pm.good { color: var(--good); }
  .pct.good { color: var(--good); }
  .udesc { display: block; margin: 4px 0; line-height: 1.4; color: color-mix(in srgb, var(--text, #dfe8ee) 82%, transparent); max-width: 340px; }
  p.udesc { margin: 2px 0 6px; }
  /* fenêtre basse : la description d'une unité tient sur deux lignes (texte entier au survol), sinon la fiche du vaisseau
     amiral des Anciens, la plus haute, sortirait de l'écran */
  @media (max-height: 720px) { .sel > p.udesc { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } }
  .matchup { display: block; margin: 2px 0 6px; line-height: 1.4; max-width: 340px; }
  .matchup .mg { color: var(--good); }
  .matchup .mb { color: var(--bad); }
  .pct.warn { color: var(--warn); }
  .units { display: grid; grid-template-columns: repeat(auto-fill, 52px); gap: 4px; }
  .ub { position: relative; width: 52px; height: 52px; padding: 2px; display: grid; place-items: center; }
  .ub img { width: 44px; height: 44px; object-fit: contain; }
  .ub.locked img { filter: grayscale(1) brightness(0.5); }
  .qn { position: absolute; right: 3px; bottom: 2px; font-size: 11px; color: var(--accent-ink); background: var(--accent); padding: 0 3px; font-weight: 600; }
  .lk { position: absolute; left: 3px; top: 3px; color: var(--amber); }
  .lit { position: absolute; left: 3px; bottom: 2px; font-size: 10px; line-height: 12px; padding: 0 3px; color: var(--amber); background: rgba(4, 7, 12, 0.75); font-weight: 600; }
  .ub .hk { position: absolute; right: 2px; top: 2px; font-size: 8.5px; line-height: 11px; padding: 0 2px; background: rgba(4, 7, 12, 0.7); }
  .rep { display: inline-flex; align-items: center; gap: 6px; }
  .uhead { display: flex; align-items: baseline; gap: 8px; }
  .uhead .title { font-size: 20px; color: var(--accent); }
  .groups { display: flex; flex-wrap: wrap; gap: 4px; }
  .grp { position: relative; width: 50px; height: 50px; padding: 2px; display: grid; place-items: center; }
  .grp img { width: 42px; height: 42px; object-fit: contain; }
  .aboard { border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); }
  .ab { font-weight: 700; font-size: 12px; }
  .cnt { position: absolute; right: 3px; bottom: 1px; font-size: 11px; color: #fff; text-shadow: 0 0 4px #000, 0 0 2px #000; }
  .cmds { display: flex; flex-wrap: wrap; gap: 4px; }
  .cmd { position: relative; width: 40px; height: 36px; display: grid; place-items: center; padding: 0; color: var(--accent); }
  .cmd:hover:not(:disabled) { color: #fff; }
  .tamebar { height: 7px; background: rgba(217, 92, 255, 0.14); border: 1px solid rgba(217, 92, 255, 0.35); }
  .tamebar > span { display: block; height: 100%; background: linear-gradient(90deg, #8e3cff, #e07cff); box-shadow: 0 0 6px rgba(217, 92, 255, 0.6); transition: width 0.3s linear; }
  .shoptabs { display: flex; gap: 4px; margin-bottom: 6px; border-bottom: 1px solid var(--line); padding-bottom: 4px; }
  .shoptabs .on { color: var(--accent); border-color: var(--accent); background: rgba(62, 240, 255, 0.12); }
  .shoptabs .shut:not(.on) { opacity: 0.55; }
  .shoptabs .tico { object-fit: contain; }
  .shoptabs .tq { font-size: 10.5px; line-height: 1; color: var(--accent-ink); background: var(--accent); padding: 1px 3px; font-weight: 600; }
  .prodbar { height: 6px; background: rgba(62, 240, 255, 0.1); border: 1px solid rgba(62, 240, 255, 0.3); }
  .prodbar > span { display: block; height: 100%; background: linear-gradient(90deg, #1fa8d8, #63f0ff); box-shadow: 0 0 6px rgba(62, 240, 255, 0.45); }
  .prodbar.off > span { background: #6b7782; box-shadow: none; }
  .prodpct { margin-left: auto; color: var(--accent); }
  .uprog { position: absolute; left: 0; bottom: 0; height: 3px; background: #63f0ff; box-shadow: 0 0 5px rgba(62, 240, 255, 0.7); pointer-events: none; }
  .cmd.off { opacity: 0.45; }
  .cmd.on { color: var(--accent-ink, #04121a); }
  .cmd .key { position: absolute; right: 2px; top: 1px; font-size: 8.5px; border: none; padding: 0; opacity: 0.7; }
  .stances { margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--line); }
  .sel :global(.key:empty) { display: none; }
  @keyframes blink { 50% { opacity: 0.3; } }
  .turn .icon-btn { padding: 3px 9px; }
  .turn .icon-btn.on { color: var(--accent); border-color: var(--accent); background: rgba(62, 240, 255, 0.12); }
  .fuelbar { display: inline-block; width: 70px; height: 6px; background: rgba(255, 255, 255, 0.08); margin: 0 4px; vertical-align: middle; }
  .fuelbar > span { display: block; height: 100%; background: var(--amber); }
  .belt { display: flex; flex-direction: column; gap: 4px; }
  .lane { display: inline-flex; gap: 2px; align-items: center; padding: 2px 4px; background: rgba(62, 240, 255, 0.04); border: 1px solid var(--line); }
  .bslot { display: inline-flex; width: 22px; height: 22px; align-items: center; justify-content: center; border: 1px dashed rgba(255, 255, 255, 0.12); }
  .bslot.full { border-style: solid; border-color: rgba(62, 240, 255, 0.25); }
  .lane .arrow { margin-left: 2px; }
  .fuelbar.empty { outline: 1px solid var(--bad, #ff5a4f); }
  .nowrap { white-space: nowrap; }
  .turn .icon-btn.split { padding: 2px 6px; }
  .purity.p50 { color: #e08a5a; }
  .purity.p100 { color: var(--text, #d8e2ea); }
  .purity.p200 { color: #7fe08a; }
  .perfbar { height: 4px; border-radius: 2px; background: rgba(255, 255, 255, 0.08); overflow: hidden; margin: -2px 0 4px; }
  .perfbar span { display: block; height: 100%; background: var(--accent, #3ef0ff); }
  .upcard .tt { min-width: 240px; }
</style>

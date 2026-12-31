<script lang="ts">
  // Améliorations des Transhumants (Arche, modules, unités) : emplacements, choix, installation en cours ; pour
  // l'Arche, convoi, tourelles, surcharge, bouclier et atelier embarqué ; pour une unité, ses gabarits. Règles :
  // sim/src/ameliorations.rs, convoi.rs et gabarits.rs.
  import { ui, hasTechUI } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { canPay } from "../game/reach.ts";
  import { arkBuildKinds, arkRecipes, arkUnitKinds, moduleTech } from "../game/catalog.ts";
  import { mixedReplaced } from "../game/research.ts";
  import Item from "./Item.svelte";
  import { BUILDING_DESCS } from "../game/buildingDescs.ts";
  import { UNIT_DESCS } from "../game/unitDescs.ts";
  import { ANCHOR, CAR, RACE_TRANSH, RECIPE_NONE, TU, type ModInfo } from "@supreme/shared";
  import { keyOf } from "../game/keys.svelte.ts";
  import { cartsFullText, hitchTitle } from "../game/soute.ts";
  import { sprite } from "./sprites.ts";
  import Cost from "./Cost.svelte";
  import FlowCost from "./FlowCost.svelte";
  import Icon from "./Icon.svelte";
  import KitPanel from "./KitPanel.svelte";
  import PauseButton from "./PauseButton.svelte";
  import { hasKits, kitPending, kitsOf, slotsOf } from "../game/kits.ts";
  import { citeStep } from "../game/cite.ts";
  import { ARK_WORDS, arkWithShop } from "../game/pause.ts";
  import { UNIT_TABS, queuedIn, shownTab, unitTabs, visibleKinds } from "../game/shopTabs.ts";

  // `mi` : fiche du porteur ; `refs` : tous les porteurs sélectionnés du même type (ordres donnés à tous) ;
  // `reserve` : panneau de taille fixe, la ligne de l'installation en cours garde sa place quand il n'y en a pas
  let { mi, refs, reserve = false }: { mi: ModInfo; refs: number[]; reserve?: boolean } = $props();
  const d = $derived(ui.data);
  const mods = $derived(d?.mods ?? []);
  const isArk = $derived(!!d && d.units[mi.host]?.key === "ark");
  const isCite = $derived(!!d && d.units[mi.host]?.key === "cite");
  const slots = $derived(d ? slotsOf(d, mi.host) : []);
  const pending = $derived(kitPending(mi.want, mi.mods));
  /** atelier embarqué : type d'unité dont on règle les gabarits (-1 : aucun) */
  let kitKind = $state(-1);
  let showKits = $state(false);
  const carText = (c: [number, number, number, number, number]): string =>
    c[1] === CAR.LOST ? (c[2] ? `détruite, reconstruite dans ${secs(c[2])} s` : "détruite, attend ses composants (30 fer, 8 engrenages)") : c[1] === CAR.STOWED ? "à bord" : `attelée, ${Math.round(c[3] / 10)} % de ses points de vie`;
  const list = $derived(mods.map((m, i) => ({ m, i })).filter(({ m, i }) => i > 0 && m.host === mi.host));
  const job = $derived(mi.job ? mods[mi.job] : null);
  /** palier `id` installé, ou dépassé par un palier plus haut de sa branche */
  const reached = (id: number): boolean => {
    for (let k = mi.mods[mods[id].slot] ?? 0; k; k = mods[k].base) if (k === id) return true;
    return false;
  };
  const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];
  /** plus haut palier de la branche de `id` (1 : pas de paliers) */
  const branchRanks = (id: number): number => {
    let top = id;
    for (;;) {
      const n = mods.findIndex((m) => m.base === top);
      if (n < 0) return mods[top].rank;
      top = n;
    }
  };
  type St = "on" | "past" | "job" | "lock" | "base" | "busy" | "lava" | "poor" | "ok";
  const stateOf = (id: number): St => {
    const m = mods[id];
    if (mi.job === id) return "job";
    if (mi.mods[m.slot] === id) return "on";
    if (reached(id)) return "past";
    if (!hasTechUI(m.tech)) return "lock";
    if (m.base && mi.mods[m.slot] !== m.base) return "base";
    if (mi.job) return "busy";
    // module posé sur la lave : l'écumoire ou l'échangeur le tient (sim : ameliorations::blocked, 6)
    if (mi.lava && m.slot === 1) return "lava";
    // (Cité des Anciens : payée au fil de l'installation, sim legataires/debit.rs)
    return isCite || canPay(mi.reach, m.cost) ? "ok" : "poor";
  };
  const secs = (t: number) => Math.ceil(t / 20);
  const ark = $derived(mi.ark);
  /** nom du type de tourelle et son icône */
  const TUR = [
    { icon: "tur_gun", name: "Mitrailleuse", desc: "40 dégâts par seconde contre le sol, portée 18 cases." },
    { icon: "tur_aa", name: "Antiaérienne", desc: "60 dégâts par seconde en zone contre les avions, portée 28 cases." },
    { icon: "tur_mortar", name: "Mortier", desc: "110 dégâts en zone toutes les 4 s, de 7 à 32 cases." },
  ];
  const turText = (t: [number, number, number, number, number, number, number]): string => {
    const [kind, want, st, timer, hp, up] = t;
    const s =
      st === TU.ABOARD ? "à bord" + (hp < 1000 ? `, en réparation (${Math.round(hp / 10)} %)` : ", prête") :
      st === TU.OUT ? (up ? "déployée" : "se déploie") :
      st === TU.RETURN ? "rentre à bord" :
      st === TU.LOST ? (timer ? `détruite, reconstruite dans ${secs(timer)} s` : "détruite, attend ses composants") :
      `conversion, encore ${secs(timer)} s`;
    return `${TUR[kind]?.name ?? "?"} : ${s}${want !== kind ? ` ; deviendra ${TUR[want]?.name.toLowerCase()} à bord` : ""}`;
  };
  const outN = $derived(ark ? ark.turrets.filter((t) => t[2] === TU.OUT || t[2] === TU.RETURN).length : 0);
  /** atelier embarqué installé : l'Arche fabrique alors les unités de combat (jamais de chenillards : les ateliers) */
  const shopAboard = $derived(!!d && !!arkWithShop(d, mi));
  // unités de combat : avec l'atelier embarqué ; pas de chenillards (les ateliers les font, depuis le 20 décembre 2026)
  const workKinds = $derived(d && isArk && ark ? arkUnitKinds(d, shopAboard) : []);
  const anchored = $derived(ark?.anchor === ANCHOR.ANCHORED);
  /** durée de fabrication à l'Arche, en secondes : à 60 % avec l'atelier embarqué, rien sans lui */
  const arkSecs = (i: number): number => (shopAboard ? Math.ceil(d!.units[i].build / 0.6) : 0);
  /** recettes de l'Arche déployée (fonderie ou assembleur), celles que nos recherches ont débloquées */
  const craftRecipes = $derived(d && isArk ? arkRecipes(d).filter(({ r }) => hasTechUI(r.tech) && !mixedReplaced(d, hasTechUI, r)) : []);
  let craftPicking = $state(false);
  const ANCHOR_TEXT = ["en route", "se déploie", "camp déployé", "le camp part"];
  /** modules que l'Arche déployée fait poser (ils se construisent seuls sur sa soute) */
  const buildKinds = $derived(d && isArk ? arkBuildKinds(d) : []);
  /** onglets d'unités (combat, chariots), choix partagé avec les ateliers déployés (game/shopTabs.ts) */
  const workTabs = $derived(d ? unitTabs(d, workKinds, RACE_TRANSH) : []);
  const workTab = $derived(shownTab(workTabs, ui.unitTab));
  const workUnits = $derived(d ? visibleKinds(d, workKinds, RACE_TRANSH, ui.unitTab).map((i) => ({ u: d.units[i], i })) : []);
  const workKits = $derived(d ? workUnits.filter(({ i }) => hasKits(d, i)) : []);
  const abbrev = (n: string) => n.split(/[\s-]/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
</script>

{#if d && list.length}
  <div class="mods" class:wide={isArk}>
   <div class="col">
    <div class="mh"><span class="kicker">{isCite ? "Évolutions de la Cité" : `Améliorations${isArk ? " de l'Arche" : ""}`}</span>{#if refs.length > 1}<span class="dim small">appliquées aux <span class="num">{refs.length}</span> sélectionnés, payées une à une</span>{/if}</div>
    {#each slots as sl, si}
      {@const cur = mods[mi.mods[si] ?? 0]}
      <!-- Cité : ses dalles de croissance (emplacement 3) se lancent depuis CitePanel.svelte -->
      {#if !(isCite && si === 3)}
      <div class="slot">
        <div class="sn" title={isArk ? `Emplacement ${sl.name.toLowerCase()} : une seule branche à la fois` : "Un seul choix à la fois"}>
          <Icon name={sl.icon} size={15} />
          <span class="st"><b>{sl.name}</b><span class="dim tiny">{mi.mods[si] ? cur.name : "vide"}</span></span>
        </div>
        <div class="opts">
          {#each list.filter(({ m }) => m.slot === si) as { m, i } (i)}
            {@const s = stateOf(i)}
            <div class="tip">
              <button class="mb {s}" class:branch={m.rank > 1} data-mod={m.key} disabled={s !== "ok"} aria-label={m.name} onclick={() => client.installMod(i, refs)}>
                <Icon name={m.icon} size={19} />
                {#if branchRanks(i) > 1}<span class="rk">{ROMAN[m.rank]}</span>{/if}
                {#if s === "on" || s === "past"}<span class="mk good"><Icon name="check" size={10} stroke={2.4} /></span>{:else if s === "lock" || s === "base"}<span class="mk"><Icon name="lock" size={10} /></span>{/if}
                {#if s === "job"}<span class="jb"><span style:width={100 - (mi.left / Math.max(1, mi.total)) * 100 + "%"}></span></span>{/if}
              </button>
              <div class="tt">
                <b>{m.name}{branchRanks(i) > 1 ? ` (palier ${ROMAN[m.rank]} sur ${ROMAN[branchRanks(i)]})` : ""}</b><br />{m.desc}<br />
                {#if s === "on"}<span class="good">Installée</span>
                {:else if s === "past"}<span class="good">Comprise dans le palier installé</span>
                {:else if s === "job"}<span class="num">Installation : encore {secs(mi.left)} s</span>
                {:else}
                  {#if isCite}<FlowCost cost={m.cost} secs={m.time} have={mi.reach} />
                  {:else}<span class="num">{m.time} s d'installation</span>
                  <Cost cost={m.cost} have={mi.reach} />{/if}
                  {#if s === "lock"}<span class="bad">Recherche : {d.techs[m.tech].name}</span><br />{/if}
                  {#if s === "base"}<span class="bad">Demande d'abord : {mods[m.base].name}</span><br />{/if}
                  {#if s === "busy"}<span class="dim">Une installation est déjà en cours</span><br />{/if}
                  {#if s === "lava"}<span class="bad">Posé sur la lave : sa spécialité ne se change pas (repliez-le d'abord)</span><br />{/if}
                  {#if s === "poor"}<span class="bad">Il manque des composants à portée (30 cases)</span><br />{/if}
                  {#if m.base && mi.mods[si] === m.base}<span class="dim">Remplace {mods[m.base].name} (palier suivant)</span>
                  {:else if mi.mods[si] && !reached(i)}<span class="dim">Remplace {cur.name}, moitié rendue</span>{/if}
                {/if}
              </div>
            </div>
          {/each}
        </div>
        {#if isCite}
          {@const st = citeStep(mods, d.techs, hasTechUI, mi.host, si, mi.mods, mi.job, (ui.unitInfo?.cite?.phase ?? 0) !== 0)}
          <span class="nx">
            {#if st}<span>{st.name}</span><span class={st.missing === "en chantier" ? "num" : st.missing ? "warnt" : "good"}>{st.missing || "prête à construire"}</span>
            {:else}<span class="good">complet</span>{/if}
          </span>
        {/if}
      </div>
      {/if}
    {/each}
    {#if job}
      <div class="job">
        <span class="small"><Icon name={job.icon} size={13} /> Installation : <b>{job.name}</b> · <span class="num">{secs(mi.left)} s</span></span>
        <button class="icon-btn danger small" title="Annuler : les composants sont rendus en entier" onclick={() => client.cancelMod(refs)}><Icon name="close" size={12} /> Annuler</button>
        <div class="upbar"><span style:width={100 - (mi.left / Math.max(1, mi.total)) * 100 + "%"}></span></div>
      </div>
    {:else if reserve}
      <!-- même hauteur que la ligne d'une installation (bouton invisible) : rien ne bouge quand elle commence -->
      <div class="job idle">
        <span class="small dim">Aucune installation en cours</span>
        <button class="icon-btn small ghost" tabindex="-1" aria-hidden="true" disabled><Icon name="close" size={12} /> Annuler</button>
        <div class="upbar"></div>
      </div>
    {/if}
    {#if mi.bubble}
      {@const [br, bmax, bfull, bdown, bmirror] = mi.bubble}
      {@const sh = ui.unitInfo?.shield ?? 0}
      <div class="row small" title={`Arrête les tirs ennemis venus du dehors. Pleine en ${secs(bfull)} s ; brisée, revient au quart après ${secs(bdown)} s.${bmirror ? ` Renvoie ${bmirror} % des coups arrêtés au tireur.` : ""}`}><span class="kicker">Bulle</span><span class="shb"><span style:width={(sh / Math.max(1, bmax)) * 100 + "%"}></span></span><span class="num">{sh} / {bmax}</span><span class="dim">· {br} cases</span></div>
    {/if}
    {#if pending.length}
      <div class="row small"><Icon name="mod_fit" size={13} /><span class="dim">Gabarit : encore {pending.map((m) => mods[m].name).join(", ")}{mi.job ? "" : " (attend composants ou recherche)"}</span></div>
    {/if}
    {#if d && hasKits(d, mi.host) && refs.length}
      <button class="icon-btn small kits" class:on={showKits} onclick={() => (showKits = !showKits)}><Icon name="blueprint" size={13} /> Gabarits {showKits ? "▴" : "▾"}</button>
      {#if showKits}<KitPanel kind={mi.host} kits={mi.kits} reach={mi.reach} {refs} current={mi.mods} />{/if}
    {/if}

   </div>
   {#if ark}
   <div class="col side">
    <div class="sub">
      <div class="mh">
        <span class="kicker">Déploiement</span>
        <span class={anchored ? "good small" : "dim small"}>{ANCHOR_TEXT[ark.anchor] ?? ""}{#if ark.anchorLeft} <span class="num">{secs(ark.anchorLeft)} s</span>{/if}</span>
        <!-- deux boutons : « Déployer » déploie le camp (l'ordre standard, touche de déploiement), « Replier » le remet
             en route (l'Arche ne part jamais seule : tous les modules reliés à elle se replient et la suivent en file) -->
        <button class="icon-btn" class:on={ark.anchor === ANCHOR.ANCHORED || ark.anchor === ANCHOR.ANCHORING} disabled={ark.anchor !== ANCHOR.FREE} title={`Déployer le camp (15 s) : l'Arche s'arrête et devient un bâtiment, générateur (700 kW sans combustible), soute du camp, fonderie ou assembleur ; les modules se posent alors depuis elle. Le camp qui la suit en file se redéploie dans la même disposition${keyOf("deploy") ? ` (${keyOf("deploy")})` : ""}`} onclick={() => client.arkAnchor(true)}><Icon name="deploy" size={14} /> Déployer</button>
        <button class="icon-btn" class:on={ark.anchor === ANCHOR.LIFTING} disabled={ark.anchor !== ANCHOR.ANCHORED && ark.anchor !== ANCHOR.ANCHORING} title={`Replier le camp (10 s) : tous les modules reliés à l'Arche se replient et se mettent en file derrière elle en retenant leur place ; les chantiers reliés sont annulés, la soute du camp remonte à bord. Un ordre de déplacement ou d'attaque ne la fait pas partir${keyOf("cancelBuilding") ? ` (${keyOf("cancelBuilding")})` : ""}`} onclick={() => client.arkAnchor(false)}><Icon name="fold" size={14} /> Replier</button>
      </div>
    </div>
    {#if ark.cars.length}
      <div class="sub">
        <div class="mh"><span class="kicker">Convoi</span><span class="dim small">{ark.cars.length} remorque{ark.cars.length > 1 ? "s" : ""}</span></div>
        <div class="turs">
          {#each ark.cars as c}
            <span class="tip car s{c[1]}">
              <Icon name={mods[c[0]]?.icon ?? "mod_hold"} size={17} />
              <span class="thp"><span style:width={(c[1] === CAR.LOST ? (c[2] ? 100 - c[2] / 9 : 0) : c[3] / 10) + "%"}></span></span>
              <span class="tt"><b>{mods[c[0]]?.name}</b><br />Remorque {carText(c)}{#if c[1] === CAR.LOST}<br /><span class="bad">Amélioration hors service</span>{/if}</span>
            </span>
          {/each}
        </div>
      </div>
    {/if}
    {#if ark.turrets.length}
      <div class="sub">
        <div class="mh">
          <span class="kicker">Tourelles</span><span class="dim small"><span class="num">{outN}</span> dehors sur <span class="num">{ark.turrets.length}</span></span>
          <button class="icon-btn" class:on={ark.out} title={ark.out ? "Replier à bord" : "Déployer autour de l'Arche"} onclick={() => client.arkTurrets(ark.out ? 0 : 1)}><Icon name="deploy" size={14} /> {ark.out ? "Replier" : "Déployer"} {#if keyOf("deploy")}<span class="key">{keyOf("deploy")}</span>{/if}</button>
          <button class="icon-btn" class:on={ark.hold} title={ark.hold ? "Tiennent la place. Cliquer : suivre l'Arche" : "Suivent l'Arche. Cliquer : tenir la place"} onclick={() => client.arkTurrets(ark.hold ? 2 : 3)}><Icon name={ark.hold ? "defense" : "assist"} size={14} /> {ark.hold ? "Tiennent la place" : "Suivent l'Arche"}</button>
        </div>
        <div class="turs">
          {#each ark.turrets as t, k}
            <div class="tip">
              <button class="tb s{t[2]}" class:up={t[5] === 1} aria-label={turText(t)} onclick={() => client.arkTurretType(k, (t[1] + 1) % TUR.length)}>
                <Icon name={TUR[t[0]]?.icon ?? "tur_gun"} size={17} />
                {#if t[1] !== t[0]}<span class="mk"><Icon name={TUR[t[1]]?.icon ?? "tur_gun"} size={10} /></span>{/if}
                <span class="thp"><span style:width={(t[2] === TU.LOST ? (t[3] ? 100 - t[3] / 6 : 0) : t[4] / 10) + "%"}></span></span>
              </button>
              <div class="tt"><b>{turText(t)}</b><br />{TUR[t[0]]?.desc}<br /><span class="dim">Clic : choisir {TUR[(t[1] + 1) % TUR.length].name.toLowerCase()} (conversion à bord, 5 s, gratuite)</span>{#if t[2] === TU.LOST && d}<br /><span class="dim">Reconstruction : 30 s, une à la fois</span><Cost cost={d.units[d.turretKinds[t[1]]].cost} have={mi.reach} />{/if}</div>
            </div>
          {/each}
        </div>
        <div class="row small"><span class="dim">Toutes en :</span>
          {#each TUR as tt, k}<button class="icon-btn" class:on={ark.turrets.every((t) => t[1] === k)} title={`${tt.name} : ${tt.desc}`} onclick={() => client.arkTurretType(-1, k)}><Icon name={tt.icon} size={14} /></button>{/each}
        </div>
      </div>
    {/if}
    {#if mods[mi.mods[3]]?.key === "ark_boost"}
      <div class="row small">
        <button class="icon-btn" class:on={ark.boost > 0} disabled={ark.boostReady > 0} title="Surcharge : 12 s à vitesse +60 % et cadence de tir +50 %, puis 90 s de recharge" onclick={() => client.arkBoost()}><Icon name="mod_boost" size={14} /> Surcharge</button>
        {#if ark.boost > 0}<span class="good">en cours, {secs(ark.boost)} s</span>{:else if ark.boostReady > 0}<span class="dim num">prête dans {secs(ark.boostReady)} s</span>{:else}<span class="dim">prête</span>{/if}
      </div>
    {/if}
    {#if ark.shieldMax > 0}
      {@const sh = ui.unitInfo?.shield ?? 0}
      <div class="row small" title="Arrête les tirs du dehors. Brisé, revient après 10 s."><span class="kicker">Bouclier</span><span class="shb"><span style:width={(sh / ark.shieldMax) * 100 + "%"}></span></span><span class="num">{sh} / {ark.shieldMax}</span><span class="dim">· {ark.shieldR} cases</span></div>
    {/if}
    {#if ark.cartsMax}
      {@const poor = !canPay(mi.reach, ark.cartCost)}
      <div class="row small" title="À l'arrêt depuis 3 s, ses chariots font la navette avec les modules ; quand elle roule, ils la suivent">
        <span class="kicker">Chariots</span> <span class="num">{ark.carts} / {ark.cartsMax}</span>
        {#if ark.carts < ark.cartsMax}<button class="icon-btn" disabled={poor} onclick={() => client.hitchCart()} title={poor ? "Il manque des composants dans les réserves à moins de 30 cases" : hitchTitle(ark.carts, ark.cartsMax, "la soute de l'Arche")}>Atteler un chariot <Cost cost={ark.cartCost} /></button>{:else}<span class="dim">· {cartsFullText(ark.carts, ark.cartsMax, (ark.cartsTech && d?.techs[ark.cartsTech]?.name) || "")}</span>{/if}
      </div>
    {/if}
    {#if ark.dockRef}
      {@const cr = craftRecipes.find((e) => e.i === ark.craft)}
      <div class="sub">
        <div class="mh"><span class="kicker" title="Déployée, l'Arche fond ou assemble comme une fonderie ou un assembleur nomade, une recette à la fois : elle prend ses ingrédients dans la soute du camp (sans toucher à ce qu'elle garde pour les ateliers) et y met le produit">Fabrication</span>
          {#if cr && !craftPicking}<span class="small">{d.items[cr.r.output[0]].name}</span><button class="icon-btn small" onclick={() => (craftPicking = true)}><Icon name="repeat" size={13} /> Changer</button>
          {:else if craftPicking}<button class="icon-btn small ghost" onclick={() => (craftPicking = false)}><Icon name="close" size={13} /> Annuler</button>{/if}
        </div>
        {#if cr && !craftPicking}<div class="upbar"><span style:width={ark.craftPct / 10 + "%"}></span></div>{/if}
        {#if !cr || craftPicking}
          <div class="crafts">
            <button class="icon-btn small" class:on={ark.craft === RECIPE_NONE} onclick={() => { client.arkCraft(ark.dockRef, RECIPE_NONE); craftPicking = false; }}>Rien</button>
            {#each craftRecipes as { r, i }}
              <div class="tip">
                <button class="icon-btn small" class:on={ark.craft === i} onclick={() => { client.arkCraft(ark.dockRef, i); craftPicking = false; }}>
                  {#each r.inputs as [it, n]}<Item id={it} {n} size={16} />{/each}▸<Item id={r.output[0]} n={r.output[1]} size={18} />
                </button>
                <div class="tt"><b>{d.items[r.output[0]].name} ×{r.output[1]}</b><br /><span class="dim">Coût :</span> {r.inputs.map(([it, n]) => `${n} ${d.items[it].name}`).join(", ")}<br /><span class="dim">Durée :</span> <span class="num">{(r.time / 20).toFixed(1)} s</span></div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
    <div class="row small"><span class="kicker">Générateur</span><span class={ark.dock ? "good" : "dim"}>{ark.dock ? `${mods[mi.mods[4]]?.key === "ark_dynamo" ? 1200 : 700} kW sans combustible` : "en marche une fois l'Arche déployée"}</span></div>
    {#if buildKinds.length}
      <div class="sub">
        <div class="mh"><span class="kicker" title="Le module se pose tout de suite et se construit seul, petit à petit : relié au camp, il prend son prix dans la soute de l'Arche (et les soutes à moins de 30 cases) ; hors du camp, les chariots de convoi lui apportent ses matériaux (un chariot sans ordre s'en charge). Les modules de production se posent collés à l'Arche ou à un module relié à elle ; les autres, à moins de 30 cases d'elle">Construire</span>{#if !anchored}<span class="dim small">déployez l'Arche</span>{/if}</div>
        <div class="bgrid">
          {#each buildKinds as i}
            {@const b = d.buildings[i]}
            {@const src = sprite("buildings", b.key)}
            {@const tech = moduleTech(d, i) || b.tech}
            {@const ok = anchored && hasTechUI(tech)}
            <div class="tip">
              <button class="bcard" class:on={ui.mode === "build" && ui.buildKind === i} disabled={!ok} onclick={() => client.startBuild(i)}>
                {#if src}<img {src} alt="" />{:else}<Icon name="production" size={22} />{/if}
                <span class="bname">{b.name.replace(" nomade", "")}</span>
              </button>
              <div class="tt">
                <b>{b.name}</b> <span class="dim num">{b.w}×{b.h}</span><br />
                {#if BUILDING_DESCS[b.key]}<span class="bdesc">{BUILDING_DESCS[b.key]}</span><br />{/if}
                {#if !hasTechUI(tech)}<span class="bad">Recherche requise : {d.techs[tech].name}</span><br />{/if}
                <Cost cost={b.cost} have={mi.reach} />
                <span class="dim">Construit en {Math.ceil(b.build * 2)} s, payé au fur et à mesure</span>
              </div>
            </div>
          {/each}
        </div>
      </div>
    {/if}
    {#if workUnits.length}
      <div class="sub">
        <div class="mh"><span class="kicker" title="Avec l'atelier embarqué, l'Arche fabrique les unités de combat à 60 %, payées par sa soute ; les chenillards viennent des ateliers">Atelier</span>{#if ark.queue.length}<span class="small">{d.units[ark.queue[0][0]].name}{#if ark.paused}<span class="held"> · en pause</span>{:else if !ark.paid}<span class="bad"> · attend ses composants</span>{/if}</span>{:else}<span class="dim small">file vide{#if ark.paused}<span class="held"> · en pause</span>{/if}</span>{/if}{#if shopAboard}<PauseButton paused={ark.paused} {...ARK_WORDS} />{/if}</div>
        <!-- barre toujours là (vide file vide) : le panneau ne bouge pas quand une unité commence -->
        <div class="upbar" class:held={ark.paused}><span style:width={(ark.queue.length ? ark.prog / 10 : 0) + "%"}></span></div>
        {#if workTabs.length}
          <div class="shoptabs" role="tablist">
            {#each UNIT_TABS.filter((t) => workTabs.includes(t.key)) as t (t.key)}
              {@const nq = queuedIn(d, ark.queue, t.key)}
              <button class="icon-btn small" class:on={workTab === t.key} role="tab" aria-selected={workTab === t.key} title={t.tip} onclick={() => (ui.unitTab = t.key)}><Icon name={t.icon} size={13} /> {t.name}{#if nq}<span class="tq num" title="{nq} en file">{nq}</span>{/if}</button>
            {/each}
          </div>
        {/if}
        <div class="wus">
          {#each workUnits as { u, i }}
            {@const ok = hasTechUI(u.tech)}
            {@const q = ark.queue.find((e) => e[0] === i)}
            <div class="tip">
              <button class="wu" class:locked={!ok} disabled={!ok} aria-label={u.name} onclick={(e) => client.arkQueue(i, e.shiftKey ? 5 : 1)} oncontextmenu={(e) => { e.preventDefault(); client.arkQueue(i, e.shiftKey ? -5 : -1); }}>
                {#if sprite("units", u.key)}<img src={sprite("units", u.key)} alt="" />{:else}<span class="ab">{abbrev(u.name)}</span>{/if}
                {#if q}<span class="qn num">{q[1]}</span>{/if}
                {#if kitsOf(mi.kits, i).active}<span class="kk" title="Sort équipé">{["I", "II", "III"][kitsOf(mi.kits, i).active - 1]}</span>{/if}
              </button>
              <div class="tt"><b>{u.name}</b><br />{#if UNIT_DESCS[u.key]}{UNIT_DESCS[u.key]}<br />{/if}{#if !ok}<span class="bad">Recherche : {d.techs[u.tech].name}</span><br />{/if}{#if arkSecs(i)}<span class="num">{arkSecs(i)} s</span>{:else}<span class="dim">Attend le déploiement</span>{/if}<Cost cost={u.cost} have={mi.reach} /><span class="dim">Clic : +1 (Maj : +5) · clic droit : −1</span></div>
            </div>
          {/each}
        </div>
        {#if workKits.length}
          <div class="row small"><span class="dim">Gabarits :</span>{#each workKits as { u, i }}<button class="icon-btn small" class:on={kitKind === i} onclick={() => (kitKind = kitKind === i ? -1 : i)}>{u.name}</button>{/each}</div>
          {#if kitKind >= 0}<KitPanel kind={kitKind} kits={mi.kits} reach={mi.reach} />{/if}
        {/if}
      </div>
    {/if}
    {#if !ark.turrets.length && !shopAboard && ark.shieldMax <= 0 && !ark.cars.length}<span class="dim small">Convoi, tourelles, bouclier et atelier se commandent ici.</span>{/if}
   </div>
   {/if}
  </div>
{/if}

<style>
  .mods { padding: 6px 8px; border: 1px solid var(--line); background: rgba(255, 181, 71, 0.03); }
  .col { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  /* Arche : emplacements à gauche, tourelles, bouclier et atelier à droite */
  .mods.wide { display: flex; gap: 12px; align-items: flex-start; border: none; background: none; padding: 0; }
  .wide .side { flex: 1; min-width: 190px; padding-left: 10px; border-left: 1px solid var(--line); }
  .side .sub:first-child { border-top: none; padding-top: 0; }
  .mh { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .slot { display: flex; align-items: center; gap: 8px; }
  .sn { display: flex; align-items: center; gap: 6px; width: 112px; flex-shrink: 0; color: var(--amber); }
  .st { display: flex; flex-direction: column; line-height: 1.15; min-width: 0; color: var(--text, #dfe8ee); }
  .st b { font-size: 11.5px; font-weight: 600; }
  .st .tiny { font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 92px; }
  .opts { display: flex; gap: 4px; flex-wrap: wrap; }
  /* Cité : prochaine amélioration de l'emplacement, et ce qui manque pour la lancer */
  .nx .warnt { color: var(--amber); }
  .nx { display: flex; flex-direction: column; flex: 1; min-width: 0; font-size: 10.5px; line-height: 1.2; }
  .wide .opts { flex-wrap: nowrap; }
  .mb { position: relative; width: 34px; height: 32px; padding: 0; display: grid; place-items: center; color: var(--good); }
  .mb.branch { margin-left: -3px; border-left-style: dashed; }
  .mb:disabled { opacity: 1; }
  .mb.ok { --b-line: rgba(77, 255, 176, 0.45); }
  .mb.on { color: var(--accent-ink, #04121a); background: var(--accent); --b-line: var(--accent); }
  .mb.past { color: var(--accent); --b-line: rgba(62, 240, 255, 0.4); opacity: 0.75; }
  .mb.poor { color: var(--bad); --b-line: rgba(255, 90, 79, 0.4); }
  .mb.lock, .mb.base, .mb.busy, .mb.lava { color: var(--dim); opacity: 0.55; }
  .mb.job { color: var(--amber); --b-line: var(--amber); }
  .rk { position: absolute; left: 2px; bottom: 0; font-size: 8px; font-weight: 700; letter-spacing: 0; }
  .mk { position: absolute; right: 1px; top: 0; line-height: 1; }
  .mb.on .mk { color: inherit; }
  .jb { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255, 255, 255, 0.12); }
  .jb > span { display: block; height: 100%; background: var(--amber); }
  .job { display: grid; grid-template-columns: 1fr auto; gap: 4px 8px; align-items: center; padding-top: 3px; border-top: 1px solid var(--line); }
  .job .upbar { grid-column: 1 / -1; }
  .job.idle button { visibility: hidden; }
  .crafts { display: flex; flex-wrap: wrap; gap: 3px; }
  .upbar { height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
  .upbar span { display: block; height: 100%; background: #f5b342; }
  .upbar.held span { background: #6b7782; }
  .held { color: #9fc6ff; }
  .sub { display: flex; flex-direction: column; gap: 4px; padding-top: 5px; border-top: 1px solid var(--line); }
  .icon-btn.on { color: var(--accent); border-color: var(--accent); background: rgba(62, 240, 255, 0.12); }
  .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .turs { display: flex; gap: 4px; flex-wrap: wrap; }
  .bgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(62px, 1fr)); gap: 4px; }
  .bcard { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 2px; width: 100%; font-size: 10.5px; }
  .bcard img { width: 30px; height: 30px; object-fit: contain; }
  .bcard.on { border-color: var(--accent); }
  .bname { text-align: center; line-height: 1.1; }
  .tb { position: relative; width: 30px; height: 32px; padding: 0 0 3px; display: grid; place-items: center; color: var(--dim); }
  .tb.s1 { color: var(--amber); --b-line: rgba(255, 181, 71, 0.5); }
  .tb.up { color: var(--good); --b-line: rgba(77, 255, 176, 0.55); }
  .tb.s3 { color: var(--bad); --b-line: rgba(255, 90, 79, 0.5); }
  .tb.s4 { color: var(--accent); }
  .car { position: relative; width: 30px; height: 32px; padding-bottom: 3px; display: grid; place-items: center; border: 1px solid rgba(77, 255, 176, 0.45); color: var(--good); background: rgba(3, 8, 14, 0.6); }
  .car.s0 { color: var(--dim); border-color: var(--line); }
  .car.s2 { color: var(--bad); border-color: rgba(255, 90, 79, 0.5); }
  .kits { align-self: flex-start; }
  /* onglets d'unités de l'atelier embarqué : même allure que ceux de l'atelier déployé (Selection.svelte) */
  .shoptabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); padding-bottom: 4px; }
  .shoptabs .tq { font-size: 10.5px; line-height: 1; color: var(--accent-ink); background: var(--accent); padding: 1px 3px; font-weight: 600; }
  .kk { position: absolute; left: 2px; top: 0; font-size: 9px; font-weight: 700; color: var(--good); text-shadow: 0 0 3px #000; }
  .thp { position: absolute; left: 2px; right: 2px; bottom: 2px; height: 3px; background: rgba(255, 255, 255, 0.12); }
  .thp > span { display: block; height: 100%; background: currentColor; }
  .shb { width: 110px; height: 6px; background: rgba(255, 255, 255, 0.08); }
  .shb > span { display: block; height: 100%; background: linear-gradient(90deg, #3e9bff, var(--accent)); }
  .wus { display: flex; gap: 4px; flex-wrap: wrap; }
  .wu { position: relative; width: 36px; height: 36px; padding: 2px; display: grid; place-items: center; }
  .wu img { width: 30px; height: 30px; object-fit: contain; }
  .wu.locked { opacity: 0.4; }
  .ab { font-weight: 700; font-size: 11px; }
  .qn { position: absolute; right: 2px; bottom: 1px; font-size: 11px; color: var(--accent-ink); background: var(--accent); padding: 0 3px; font-weight: 600; }
</style>

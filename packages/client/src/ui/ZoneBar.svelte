<script lang="ts">
  // Barre des ressources : la zone électrique (Souche : le réseau de racines) au centre de l'écran, sur quatre
  // lignes : stock, production maximale, consommation maximale, solde (débits par minute). Données : requête
  // zoneEconomy (sim/src/zone_eco.rs), 4 fois par seconde au plus.
  import { ui, hasTechUI } from "../game/state.svelte.ts";
  import { SEVE, SELS, EAU, ADN, RELEVES, METAL_ORE, RACE_SOUCHE } from "@supreme/shared";
  import { showsMetalOre } from "../game/research.ts";
  import { readFavs, hasCustomFavs, toggleFav, resetFavs, barColumns } from "../game/zoneBarFav.ts";
  import Item from "./Item.svelte";
  import Icon from "./Icon.svelte";
  import { itemTip } from "../game/itemDescs.ts";

  // colonnes : barre réduite, les favoris de la race (choix par défaut sans favori enregistré, game/zoneBarFav.ts) ;
  // dépliée, tous les objets qui existent dans la zone, et un clic sur l'un d'eux l'ajoute aux favoris ou l'en retire
  const ALL_KEY = "supreme.zoneBarOpen";
  let all = $state(readAll());
  function readAll() {
    try { return localStorage.getItem(ALL_KEY) === "1"; } catch { return false; }
  }
  function toggleAll() {
    all = !all;
    try { localStorage.setItem(ALL_KEY, all ? "1" : "0"); } catch { /* sans stockage : réglage non retenu */ }
  }
  const z = $derived(ui.zone);
  const souche = $derived(ui.race === RACE_SOUCHE);
  const at = (v: number[] | undefined, id: number) => v?.[id] ?? 0;
  // relu du navigateur à chaque changement (favRev) ou de race
  let favRev = $state(0);
  const favs = $derived.by(() => {
    void favRev;
    return readFavs(ui.race);
  });
  const custom = $derived.by(() => {
    void favRev;
    return hasCustomFavs(ui.race);
  });
  function fav(id: number) {
    toggleFav(ui.race, id);
    favRev++;
  }
  function unfav() {
    resetFavs(ui.race);
    favRev++;
  }
  const present = (id: number) => !!z && (at(z.stock, id) > 0 || at(z.prod, id) > 0 || at(z.cons, id) > 0);
  const metal = $derived(!!ui.data && !!z && showsMetalOre(ui.data, ui.race, hasTechUI, present(METAL_ORE)));
  const cols = $derived.by(() => {
    if (!z || z.zone === 0) return [];
    if (souche) return [SEVE, SELS, EAU, ADN];
    return barColumns(ui.race, favs, present, metal, all);
  });
  /** Objets que la barre dépliée ajoute à la barre réduite (leur nombre est sur le bouton). */
  const extra = $derived(!z || z.zone === 0 || souche ? 0 : barColumns(ui.race, favs, present, metal, true).length - barColumns(ui.race, favs, present, metal, false).length);
  // zone vivante mais sans générateur qui brûle (relais seuls) : éteinte, comme dans la vue électrique
  const dead = $derived(z?.zone === 2 || (z?.zone === 1 && ui.powerNets.some((n) => n.id === z.net && n.dead)));
  const label = $derived(!z || z.zone === 0 ? "Hors zone" : souche ? "Réseau" : dead ? "Zone éteinte" : "Zone");
  const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
  /** Débit en centièmes par minute → texte (une décimale sous 10, k au-delà de 10 000). */
  const rate = (c: number) => {
    const v = Math.abs(c) / 100;
    if (v >= 10000) return Math.round(v / 1000) + "k";
    if (v >= 10 || Number.isInteger(v)) return String(Math.round(v));
    return v.toFixed(1).replace(".", ",").replace(/,0$/, "");
  };
  const rounded = (c: number) => Math.abs(c) < 5;
  /** Centièmes d'eau par minute → eau par seconde (deux décimales sous 1, une au-delà). */
  const perSec = (c: number) => {
    const v = c / 6000;
    return (v < 1 ? v.toFixed(2) : v.toFixed(1)).replace(".", ",");
  };
  // lignes des débits (production, consommation, solde) repliables ; le choix est gardé d'une partie à l'autre
  let open = $state(readOpen());
  function readOpen() {
    try {
      return localStorage.getItem("supreme.zoneRates") !== "0";
    } catch {
      return true;
    }
  }
  function toggle() {
    open = !open;
    try {
      localStorage.setItem("supreme.zoneRates", open ? "1" : "0");
    } catch {
      /* stockage indisponible : le choix vaut pour cette page */
    }
  }
</script>

<div class="zbar" class:off={!z || z.zone === 0} class:shut={!open}>
  <span class="head">
  <span class="tip lab zone">
    <i class="sw" class:dead style:background={z && z.zone !== 0 ? hex(dead ? 0xff4a3d : z.color) : "transparent"}></i>
    <span class="zn">{label}</span>
    <span class="tt">
      {#if !z || z.zone === 0}
        <b>Hors zone</b><br />Centrez la vue sur une de vos bases.
      {:else if souche}
        <b>Réseau de racines au centre de l'écran</b><br />Sa réserve et ses débits. Vue des racines : K.
      {:else}
        <b>{dead ? "Zone éteinte" : "Zone électrique"} au centre de l'écran</b><br />Vue électrique : K.{#if dead} Plus de combustible : machines à l'arrêt.{/if}<br /><span class="num">{z.machines ?? 0}</span> machine{(z.machines ?? 0) > 1 ? "s" : ""} comptée{(z.machines ?? 0) > 1 ? "s" : ""}.
      {/if}
    </span>
  </span>
  {#if z && z.zone !== 0}
    <button class="ghost fold" class:shut={!open} onclick={toggle} title={open ? "Replier les débits" : "Déplier les débits"} aria-expanded={open}><Icon name="chevron" size={12} /></button>
  {/if}
  </span>
  {#if z && z.zone !== 0}
    {#if open}
      <span class="lab">Prod. max<span class="faint">/min</span></span>
      <span class="lab">Conso. max<span class="faint">/min</span></span>
      <span class="lab">Solde<span class="faint">/min</span></span>
    {/if}
    {#each cols as id (id)}
      {@const n = at(z.stock, id)}
      {@const p = at(z.prod, id)}
      {@const c = at(z.cons, id)}
      {@const net = p - c}
      {@const capped = !souche || id !== ADN}
      {@const fill = capped && (z.cap ?? 0) > 0 ? Math.min(1, n / (z.cap ?? 1)) : 0}
      {@const team = !souche ? (ui.teamStock[id] ?? 0) : 0}
      {@const pick = all && !souche}
      {@const star = favs.includes(id)}
      {#snippet cell()}
        {#if pick}<span class="fav" aria-hidden="true">{star ? "★" : "☆"}</span>{/if}
        <Item {id} {n} size={18} />{#if capped}<span class="cap"><span style:width={fill * 100 + "%"}></span></span>{/if}{#if team > 0}<span class="team num">+{team >= 10000 ? Math.floor(team / 1000) + "k" : team}</span>{/if}
        <span class="tt full">
          <b>{ui.data?.items[id].name}</b><br />
          {#if ui.data}{@html itemTip(ui.data, id, ui.race, false)}<br /><br />{/if}
          {#if id === ADN || id === RELEVES}
            <span class="num">{n}</span> en réserve, partout<br />
          {:else if souche}
            <span class="num">{n}</span> dans la réserve de ce réseau (plafond <span class="num">{z.cap ?? 0}</span>)<br />
          {:else}
            <span class="num">{n}</span> dans cette zone<br />
            Capacité : <span class="num">{z.cap ?? 0}</span> de chaque objet{#if fill >= 1} <b class="bad">pleins</b>{/if}<br />
            {#if team > 0}<span class="num">{team}</span> dans les entrepôts de l'équipe<br />{/if}
          {/if}
          Production maximale : <span class="num">{rate(p)}</span> par minute<br />
          Consommation maximale : <span class="num">{rate(c)}</span> par minute<br />
          Solde : <span class="num" class:good={net > 0 && !rounded(net)} class:bad={net < 0 && !rounded(net)}>{net < 0 ? "−" : "+"}{rate(net)}</span> par minute<br />
          <span class="dim">Débits à pleine vitesse, sans pénurie.</span>
          {#if pick}<br /><b>Clic</b> : {star ? "retirer de la barre réduite" : "garder dans la barre réduite"}.{/if}
        </span>
      {/snippet}
      <!-- barre dépliée : un bouton, dont le clic ajoute la ressource aux favorites ou l'en retire -->
      {#if pick}
        <button class="tip res pick" class:full={fill >= 1} class:near={fill >= 0.85 && fill < 1} class:star aria-pressed={star} onclick={() => fav(id)}>{@render cell()}</button>
      {:else}
        <span class="tip res" class:full={fill >= 1} class:near={fill >= 0.85 && fill < 1}>{@render cell()}</span>
      {/if}
      {#if open}
      <span class="r num" class:z={p === 0}>{p === 0 ? "·" : "+" + rate(p)}</span>
      <span class="r num" class:z={c === 0}>{c === 0 ? "·" : "−" + rate(c)}</span>
      <span class="r num s" class:z={rounded(net)} class:good={net > 0 && !rounded(net)} class:bad={net < 0 && !rounded(net)}>{rounded(net) ? "0" : (net < 0 ? "−" : "+") + rate(net)}</span>
      {/if}
    {/each}
    {#if !souche}
      <button class="tip more" class:open={all} onclick={toggleAll} aria-expanded={all}>
        <span>{all ? "‹" : "›"}</span>{#if !all && extra > 0}<span class="n num">+{extra}</span>{/if}
        <span class="tt">
          {#if all}<b>Replier</b><br />Seulement les ressources favorites (★).<br />Un clic sur une ressource l'ajoute aux favorites ou l'en retire.
          {:else}<b>Déplier</b><br />Toutes les ressources de la zone, pour choisir les favorites de la barre réduite.{/if}
        </span>
      </button>
      {#if all && custom}
        <button class="tip more reset" onclick={unfav}>
          <span>↺</span>
          <span class="tt"><b>Choix par défaut</b><br />Oublie vos favorites : la barre réduite reprend les ressources choisies pour la race.</span>
        </button>
      {/if}
    {/if}
  {/if}
  {#if souche}
    {@const short = ui.eauNeed > ui.eauSupply}
    {@const drying = ui.eauDry > 30}
    <span class="tip thirst" class:short class:drying>
      <span class="lab">Eau<span class="faint">/s</span></span>
      <span class="num">besoin {perSec(ui.eauNeed)}</span>
      <span class="num">apport {perSec(ui.eauSupply)}</span>
      <span class="st">{drying ? "dessèchement" : ui.eauDry > 0 ? "à sec" : short ? "insuffisant" : ""}</span>
      <span class="tt full">
        <b>Entretien en eau</b> (tous vos réseaux)<br />
        Chaque organisme boit selon sa taille (un rongeur 4 par minute, une carapace 20, un Béhémoth 256) ; ni la Reine, ni les semeurs, ni les œufs, ni les chrysalides.<br />
        Besoin : <span class="num">{perSec(ui.eauNeed)}</span> eau par seconde<br />
        Apport : <span class="num">{perSec(ui.eauSupply)}</span> eau par seconde (puits, et une petite source par graine-mère)<br />
        {#if drying}<b class="bad">Vos organismes se dessèchent</b> : ils ne guérissent plus et perdent leurs points de vie, jusqu'à 30 %.
        {:else if ui.eauDry > 0}<b class="bad">Réseaux à sec</b> depuis <span class="num">{ui.eauDry}</span> s : dessèchement au-delà de 30 s.
        {:else if short}<b class="bad">Besoin au-dessus de l'apport</b> : la réserve d'eau baisse. Creusez des forages, construisez des puits, ou pondez moins.
        {:else}L'apport couvre le besoin.{/if}
      </span>
    </span>
  {/if}
</div>

<style>
  .zbar { display: grid; grid-template-rows: repeat(4, 17px); grid-auto-flow: column; column-gap: 11px; row-gap: 1px; align-items: center; }
  .zbar.off, .zbar.shut { grid-template-rows: 17px; }
  .head { display: flex; align-items: center; gap: 4px; }
  .fold { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; padding: 0; color: var(--dim); }
  .fold:hover { color: var(--accent); }
  .fold.shut :global(.ic) { transform: rotate(-90deg); }
  .lab { font-size: 10.5px; color: var(--dim); white-space: nowrap; letter-spacing: 0.02em; }
  .lab .faint { margin-left: 2px; }
  .zone { display: flex; align-items: center; gap: 5px; color: var(--text); font-size: 11.5px; }
  .zone .sw { width: 10px; height: 10px; border-radius: 2px; flex-shrink: 0; box-shadow: 0 0 5px currentColor; }
  .zone .sw.dead { background-image: repeating-linear-gradient(45deg, rgba(0, 0, 0, 0.45) 0 2px, transparent 2px 4px); }
  .off .zone .zn { color: var(--amber); }
  .r { font-size: 11px; text-align: right; color: var(--text); white-space: nowrap; }
  .r.z { color: var(--faint, rgba(255, 255, 255, 0.28)); }
  .r.s { font-weight: 600; }
  .good { color: var(--good, #45d483) !important; }
  .bad { color: var(--bad, #ff5a4f) !important; }
  .res { position: relative; display: flex; align-items: center; justify-content: flex-end; }
  .res :global(.num) { font-size: 12px; }
  /* remplissage des dépôts de la zone (capacité par objet) */
  .res .cap { position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: rgba(255, 255, 255, 0.1); pointer-events: none; }
  .res .cap > span { display: block; height: 100%; background: var(--accent); opacity: 0.7; }
  .res.near .cap > span { background: var(--amber); opacity: 1; }
  .res.full .cap > span { background: var(--bad, #ff5a4f); opacity: 1; }
  .res.full :global(.num) { color: var(--bad, #ff5a4f); }
  .more { grid-row: 1 / -1; align-self: stretch; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 18px; padding: 0 3px; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 4px; background: rgba(255, 255, 255, 0.04); color: var(--dim); font-size: 14px; line-height: 1; cursor: pointer; }
  .res.pick { cursor: pointer; border-radius: 3px; border: 0; padding: 0; margin: 0; background: none; color: inherit; font: inherit; text-align: inherit; }
  .res.pick:hover { background: rgba(255, 255, 255, 0.07); }
  .res.pick:not(.star) :global(.item) { opacity: 0.5; }
  .res .fav { position: absolute; left: -3px; top: -5px; font-size: 9px; line-height: 1; color: var(--dim); pointer-events: none; }
  .res.star .fav { color: var(--amber); }
  .more.reset { font-size: 12px; }
  .more:hover { color: var(--text); background: rgba(255, 255, 255, 0.09); }
  .more .n { font-size: 10px; color: var(--accent); }
  .shut .more { flex-direction: row; gap: 3px; padding: 0 5px; }
  .thirst { grid-row: 1 / -1; display: grid; grid-template-rows: subgrid; align-items: center; padding: 0 6px; border-left: 1px solid rgba(255, 255, 255, 0.1); white-space: nowrap; }
  .off .thirst, .shut .thirst { grid-template-rows: none; grid-auto-flow: column; column-gap: 6px; }
  .thirst .num { font-size: 11px; text-align: right; }
  .thirst .st { font-size: 10.5px; font-weight: 600; color: var(--amber); }
  .thirst.short .num:first-of-type, .thirst.drying .st { color: var(--bad, #ff5a4f); }
  .thirst.drying { background: rgba(255, 90, 79, 0.12); border-radius: 4px; }
  .res .team { font-size: 10px; color: var(--accent); margin-left: 1px; opacity: 0.9; }
</style>

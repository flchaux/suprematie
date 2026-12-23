<script lang="ts">
  // Fiche de la Cité des Anciens (sélection) : vol (décollage, le sol tremble 3 s ; vol payé en énergie ;
  // atterrissage), énergie (réserve, débit, revenu du cœur), quatre curseurs qui partagent le débit entre bouclier,
  // armes, production et recherche, réglages enregistrés, masse brûlée ou synthèse, pouvoirs (CitePowers.svelte), armes
  // du centre et des tourelles des dalles (CiteGuns.svelte),
  // recherche (CiteResearch.svelte), drones (CiteDrones.svelte), croissance, dalles et leurs bâtiments (CiteSlots.svelte), lien, artefacts. Production en tête
  // (CiteFactory.svelte) : la Cité fabrique ses unités elle-même.
  // Calculs : game/cite.ts.
  // Onglets (23 décembre 2026, demandé : « le détail de la Cité est trop haut, il faut des onglets ») : Production
  // (unités, croissance), Énergie (débit, curseurs, masse), Recherche (et artefacts), Combat (armes, pouvoirs, drones),
  // Dalles (bâtiments des dalles, lien). L'onglet choisi est gardé d'une sélection à l'autre (CITE_TABS, game/cite.ts).
  import { ui, hasTechUI } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { ARTEFACT_WORDS, CITE_ACT } from "@supreme/shared";
  import type { ModInfo } from "@supreme/shared";
  import FlowCost from "./FlowCost.svelte";
  import Icon from "./Icon.svelte";
  import CitePowers from "./CitePowers.svelte";
  import CiteSlots from "./CiteSlots.svelte";
  import CiteFactory from "./CiteFactory.svelte";
  import CiteResearch from "./CiteResearch.svelte";
  import CiteGuns from "./CiteGuns.svelte";
  import CiteDrones from "./CiteDrones.svelte";
  import { CITE_TABS, POSTES, POSTE_TIPS, PRESETS, MODE_BURN, MODE_SYNTH, divePhase, moveCursor, presetOf, pct, served, stageMod, type CiteInfo } from "../game/cite.ts";

  /** `mi` : fiche des évolutions de la Cité (chantier en cours, compte) ; `refs` : la Cité sélectionnée */
  let { ct, mine, mi = null, refs = [] }: { ct: CiteInfo; mine: boolean; mi?: ModInfo | null; refs?: number[] } = $props();
  const d = $derived(ui.data!);
  const techId = (key: string) => d.techs.findIndex((t) => t.key === key);
  const synth = $derived(hasTechUI(techId("l_synthese")));
  const preset = $derived(presetOf(ct.cursors));
  const setCursors = (v: number[]) => client.citeOrder(CITE_ACT.CURSORS, v);
  const setMode = (m: number) => client.citeOrder(CITE_ACT.MODE, [m]);
  // croissance : la dalle suivante, et le chantier en cours s'il s'agit d'une dalle
  const nextId = $derived(ct.stage < ct.stages ? stageMod(d.mods, ct.stage + 1) : -1);
  const nextMod = $derived(nextId >= 0 ? d.mods[nextId] : null);
  const growing = $derived(!!mi && mi.job > 0 && d.mods[mi.job]?.key.startsWith("cite_ext"));
  const nextLock = $derived(nextMod && !hasTechUI(nextMod.tech) ? d.techs[nextMod.tech].name : "");
  /** artefacts de la carte, et ceux repérés pas encore étudiés (état 1, voir render/artefacts.ts) */
  const allArts = $derived(Math.floor(ui.artefacts.length / ARTEFACT_WORDS));
  const seenArts = $derived(ui.artefacts.filter((v, i) => i % ARTEFACT_WORDS === 2 && v === 1).length);
  /** la dalle suivante peut se lancer (payée au fil du chantier : pas besoin d'avoir tout le prix) */
  const growReady = $derived(!!nextMod && !nextLock && ct.phase === 0 && (mi?.job ?? 0) === 0);
  let tab = $state(lastTab);
  $effect(() => {
    lastTab = tab;
  });
  /** postes de la Cité qui ne reçoivent pas l'énergie demandée (marque sur l'onglet Énergie) */
  const short = $derived(POSTES.some((_, k) => !served(ct, k)));
</script>

<script lang="ts" module>
  import type { CiteTab } from "../game/cite.ts";
  let lastTab: CiteTab = "prod";
</script>

{#if ct.phase === 1 || ct.phase === 3}
  <div class="row small"><span class="kicker">{ct.phase === 1 ? "Décolle, le sol tremble" : "Se pose"}</span> <span class="num">{Math.ceil(ct.left / 20)} s</span><span class="dim"> · « Déployer » l'annule</span></div>
  <div class="upbar"><span style="width: {100 - (ct.left / 200) * 100}%"></span></div>
{:else if divePhase(ct)}
  <div class="status {ct.phase === 5 ? 'warn' : 'good'}"><span class="led"></span>{divePhase(ct)}</div>
{:else if ct.phase === 2}
  <div class="status {ct.energie >= ct.flyE ? 'good' : 'warn'}"><span class="led"></span>{ct.energie >= ct.flyE ? `En vol : ${ct.flyE} énergie par seconde, aire de pose repliée` : "Réserve d'énergie vide : la Cité va se poser à la place libre la plus proche"}</div>
{/if}
{#if mine}
  <div class="tabs" role="tablist">
    {#each CITE_TABS as t (t.id)}
      <button role="tab" class="tab" class:on={tab === t.id} aria-selected={tab === t.id} title={t.tip} onclick={() => (tab = t.id)}>
        <Icon name={t.icon} size={13} />{t.name}{#if t.id === "energie" && short}<i class="dot warn" title="Un poste ne reçoit pas toute l'énergie qu'il demande"></i>{:else if t.id === "prod" && growReady}<i class="dot" title="La Cité peut croître"></i>{:else if t.id === "recherche" && ct.labs > 0 && !ui.research}<i class="dot warn" title="Aucune recherche en cours"></i>{/if}
      </button>
    {/each}
  </div>
  <div class="cite">
  {#if tab === "prod"}
    <CiteFactory have={mi?.reach ?? ui.stock} />
    <!-- croissance : bloc mis en avant (21 décembre 2026, demandé : « le bouton pour faire croître la Cité doit être
         bien plus en évidence ») -->
    <div class="growcard" class:ready={growReady} class:busy={growing}>
      <div class="row small">
        <Icon name="mod_dalle" size={16} />
        <span class="kicker">Croissance</span>
        <span class="num">{ct.stage}<span class="dim"> / {ct.stages} dalles</span></span>
        <label class="loop" title="En boucle : la Cité lance la dalle suivante dès qu'elle est posée et sans chantier">
          <input type="checkbox" checked={ct.grow} onchange={(e) => client.citeOrder(CITE_ACT.GROW, [(e.currentTarget as HTMLInputElement).checked ? 1 : 0])} /> En boucle
        </label>
      </div>
      {#if growing && mi}
        <div class="row small"><span>Dalle en chantier : <b>{d.mods[mi.job].name}</b> · <span class="num">{Math.ceil(mi.left / 20)} s</span></span></div>
        <div class="upbar big"><span style:width={100 - (mi.left / Math.max(1, mi.total)) * 100 + "%"}></span></div>
      {:else if nextMod}
        <button class="growbtn" disabled={!growReady} title={nextMod.desc} onclick={() => client.installMod(nextId, refs)}>
          <Icon name="mod_dalle" size={20} />
          <span class="gl">Croître</span>
          <span class="gs">dalle {ct.stage + 1} · {nextMod.time} s</span>
        </button>
        <FlowCost cost={nextMod.cost} secs={nextMod.time} have={mi?.reach ?? ui.stock} />
        {#if nextLock}<span class="bad small">Demande la recherche {nextLock}</span>
        {:else if ct.phase !== 0}<span class="dim small">La Cité ne grandit que posée</span>
        {:else if (mi?.job ?? 0) > 0}<span class="dim small">Une évolution est en chantier</span>{/if}
      {:else}
        <span class="good small">La Cité a toutes ses dalles</span>
      {/if}
    </div>
  {:else if tab === "energie"}
    <div class="row small">
      <span class="kicker">Énergie</span>
      <span class="num">{ct.energie}<span class="dim"> / {ct.capEnergie}</span></span>
      <span class="dim" title="Le cœur produit ce revenu. La Cité dépense au plus son débit chaque seconde.">· cœur <span class="num">+{ct.core}/s</span> · débit <span class="num">{ct.debit}/s</span></span>
      <span class="dim" title="Chaque seconde, avant tout le reste : 1 énergie pour 500 de prix de chaque unité en vie, 0,5 par dalle. La bulle levée coûte en plus 1 énergie par seconde pour 1 000 points (poste Bouclier).">· entretien <span class="num">−{((ct.upkeep ?? 0) / 1000).toFixed(1)}/s</span>{#if ct.bubbleUpkeep}<span class="num"> + bulle {ct.bubbleUpkeep}/s</span>{/if}</span>
    </div>
    <div class="presets">
      {#each PRESETS as p, i (p.name)}
        <button class="icon-btn" class:on={preset === i} title={p.tip} onclick={() => setCursors([...p.v])}>{p.name}</button>
      {/each}
    </div>
    {#each POSTES as name, k (name)}
      <label class="poste" title={POSTE_TIPS[k]}>
        <span class="nm">{name}</span>
        <input type="range" min="0" max="1000" step="50" value={ct.cursors[k] ?? 0} onchange={(e) => setCursors(moveCursor(ct.cursors, k, +(e.currentTarget as HTMLInputElement).value))} />
        <span class="num pc">{pct(ct.cursors[k] ?? 0)} %</span>
        <span class="num use" class:short={!served(ct, k)} title="Énergie reçue et demandée la seconde passée">{ct.got[k] ?? 0}/{ct.dem[k] ?? 0}</span>
      </label>
    {/each}
    <div class="row small toggles">
      <label title="Les collecteurs remplissent la réserve de masse : la Cité peut en brûler 4 par seconde, qui donnent chacune 5 énergie.">
        <input type="checkbox" checked={(ct.mode & MODE_BURN) !== 0} onchange={(e) => setMode(((e.currentTarget as HTMLInputElement).checked ? MODE_BURN : 0) | (ct.mode & MODE_SYNTH))} />
        Brûler la masse
      </label>
      {#if synth}
        <label title="20 énergie font 1 masse, jusqu'à 2 masse par seconde.">
          <input type="checkbox" checked={(ct.mode & MODE_SYNTH) !== 0} onchange={(e) => setMode(((e.currentTarget as HTMLInputElement).checked ? MODE_SYNTH : 0) | (ct.mode & MODE_BURN))} />
          Synthèse de masse
        </label>
      {/if}
    </div>
  {:else if tab === "recherche"}
    <CiteResearch {ct} />
    <div class="row small dim">
      <span title="Grands vestiges posés sur la carte. Une navette de recherche les étudie : clic droit sur l'artefact. Chacun donne de l'avance à la recherche et 3 % de production au cœur.">Artefacts étudiés <span class="num">{ct.relics}</span> sur {allArts}{#if seenArts}, <span class="num">{seenArts}</span> repérés à étudier{/if}</span>
    </div>
  {:else if tab === "combat"}
    <CiteGuns {ct} />
    <CitePowers {ct} />
    <CiteDrones {ct} />
  {:else}
    <div class="grow">
      <div class="row small">
        <span class="kicker">Dalles</span>
        <span>stade <span class="num">{ct.stage}</span> sur {ct.stages}</span>
      </div>
      <CiteSlots {ct} host={refs[0] ?? -1} />
    </div>
    <div class="row small dim">
      <span title="Autour de la Cité, vos unités rechargent leur bouclier et se réparent.">Lien <span class="num">{ct.lien}</span> cases</span>
    </div>
  {/if}
  </div>
{/if}

<style>
  .tabs {
    display: flex;
    gap: 2px;
    margin-top: 6px;
    border-bottom: 1px solid rgba(127, 216, 255, 0.25);
  }
  .tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    justify-content: center;
    padding: 4px 6px;
    font-size: 11.5px;
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
    white-space: nowrap;
  }
  .tab.on {
    color: var(--accent);
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #7fd8ff;
    box-shadow: 0 0 5px rgba(127, 216, 255, 0.9);
  }
  .dot.warn {
    background: var(--warn, #e0a040);
    box-shadow: 0 0 5px rgba(224, 160, 64, 0.9);
  }
  .cite {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 4px;
  }
  .presets {
    display: flex;
    gap: 3px;
    flex-wrap: wrap;
  }
  .presets button {
    font-size: 11px;
    padding: 1px 6px;
  }
  .poste {
    display: grid;
    grid-template-columns: 70px 1fr 34px 52px;
    align-items: center;
    gap: 4px;
    font-size: 11px;
  }
  .poste input {
    width: 100%;
    margin: 0;
  }
  .pc,
  .use {
    text-align: right;
  }
  .use.short {
    color: var(--warn, #e0a040);
  }
  .growcard {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 4px 0 2px;
    padding: 6px 8px;
    border: 1px solid rgba(127, 216, 255, 0.35);
    border-radius: 6px;
    background: linear-gradient(180deg, rgba(127, 216, 255, 0.1), rgba(127, 216, 255, 0.03));
  }
  .growcard.ready {
    border-color: rgba(127, 216, 255, 0.85);
    box-shadow: 0 0 10px rgba(127, 216, 255, 0.35);
  }
  .growcard .row {
    align-items: center;
    gap: 6px;
  }
  .growbtn {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 10px;
    border: 1px solid #7fd8ff;
    border-radius: 5px;
    background: linear-gradient(180deg, #2f7fa3, #1b5470);
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .growbtn:hover:not(:disabled) {
    background: linear-gradient(180deg, #3a95bd, #216482);
  }
  .growbtn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .growcard.ready .growbtn {
    animation: growpulse 1.6s ease-in-out infinite;
  }
  @keyframes growpulse {
    0%,
    100% {
      box-shadow: 0 0 0 rgba(127, 216, 255, 0);
    }
    50% {
      box-shadow: 0 0 12px rgba(127, 216, 255, 0.8);
    }
  }
  .gl {
    letter-spacing: 0.04em;
  }
  .gs {
    margin-left: auto;
    font-size: 11px;
    font-weight: 400;
    opacity: 0.85;
  }
  .upbar {
    height: 6px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }
  .upbar span {
    display: block;
    height: 100%;
    background: #7fd8ff;
  }
  .upbar.big {
    height: 8px;
  }
  .grow {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: 2px;
  }
  .loop {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .toggles {
    gap: 10px;
  }
  .toggles label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
</style>

<script lang="ts">
  // Fiche de la Cité des Anciens (sélection) : vol (décollage, le sol tremble 3 s ; vol payé en énergie ;
  // atterrissage), énergie (réserve, débit, revenu du cœur), quatre curseurs qui partagent le débit entre bouclier,
  // armes, production et recherche, réglages enregistrés, masse brûlée ou synthèse, pouvoirs (CitePowers.svelte),
  // recherche (CiteResearch.svelte), croissance, dalles et leurs bâtiments (CiteSlots.svelte), lien, artefacts. Production en tête
  // (CiteFactory.svelte) : la Cité fabrique ses unités elle-même.
  // Calculs : game/cite.ts.
  import { ui, hasTechUI } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { ARTEFACT_WORDS, CITE_ACT } from "@supreme/shared";
  import type { ModInfo } from "@supreme/shared";
  import Cost from "./Cost.svelte";
  import Icon from "./Icon.svelte";
  import CitePowers from "./CitePowers.svelte";
  import CiteSlots from "./CiteSlots.svelte";
  import CiteFactory from "./CiteFactory.svelte";
  import CiteResearch from "./CiteResearch.svelte";
  import { canPay } from "../game/reach.ts";
  import { POSTES, POSTE_TIPS, PRESETS, MODE_BURN, MODE_SYNTH, divePhase, moveCursor, presetOf, pct, served, stageMod, type CiteInfo } from "../game/cite.ts";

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
  const nextPoor = $derived(!!nextMod && !!mi && !canPay(mi.reach, nextMod.cost));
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
  <div class="cite">
    <CiteFactory have={mi?.reach ?? ui.stock} />
    <div class="row small">
      <span class="kicker">Énergie</span>
      <span class="num">{ct.energie}<span class="dim"> / {ct.capEnergie}</span></span>
      <span class="dim" title="Le cœur produit ce revenu. La Cité dépense au plus son débit chaque seconde.">· cœur <span class="num">+{ct.core}/s</span> · débit <span class="num">{ct.debit}/s</span></span>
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
        <label title="10 énergie font 1 masse, jusqu'à 5 masse par seconde.">
          <input type="checkbox" checked={(ct.mode & MODE_SYNTH) !== 0} onchange={(e) => setMode(((e.currentTarget as HTMLInputElement).checked ? MODE_SYNTH : 0) | (ct.mode & MODE_BURN))} />
          Synthèse de masse
        </label>
      {/if}
    </div>
    <CiteResearch {ct} />
    <CitePowers {ct} />
    <div class="grow">
      <div class="row small">
        <span class="kicker">Croissance</span>
        <span>stade <span class="num">{ct.stage}</span> sur {ct.stages}</span>
        <label class="loop" title="En boucle : la Cité lance la dalle suivante dès qu'elle est posée, sans chantier, et qu'elle peut la payer">
          <input type="checkbox" checked={ct.grow} onchange={(e) => client.citeOrder(CITE_ACT.GROW, [(e.currentTarget as HTMLInputElement).checked ? 1 : 0])} /> En boucle
        </label>
      </div>
      {#if growing && mi}
        <div class="row small"><span class="dim">Dalle en chantier : <b>{d.mods[mi.job].name}</b> · <span class="num">{Math.ceil(mi.left / 20)} s</span></span></div>
        <div class="upbar"><span style:width={100 - (mi.left / Math.max(1, mi.total)) * 100 + "%"}></span></div>
      {:else if nextMod}
        <div class="row small next">
          <button class="icon-btn" disabled={!!nextLock || nextPoor || ct.phase !== 0 || (mi?.job ?? 0) > 0} title={nextMod.desc} onclick={() => client.installMod(nextId, refs)}><Icon name="mod_dalle" size={14} /> Croître</button>
          <span class="dim">dalle vide, {nextMod.time} s</span>
          <Cost cost={nextMod.cost} have={mi?.reach ?? []} />
        </div>
        {#if nextLock}<span class="bad small">Demande la recherche {nextLock}</span>
        {:else if ct.phase !== 0}<span class="dim small">La Cité ne grandit que posée</span>
        {:else if (mi?.job ?? 0) > 0}<span class="dim small">Une évolution est en chantier</span>{/if}
      {:else}
        <span class="good small">La Cité a toutes ses dalles</span>
      {/if}
      <CiteSlots {ct} host={refs[0] ?? -1} />
    </div>
    <div class="row small dim">
      <span title="Autour de la Cité, vos unités rechargent leur bouclier et se réparent.">Lien <span class="num">{ct.lien}</span> cases</span>
      · <span title="Grands vestiges posés sur la carte. Une navette de recherche les étudie : clic droit sur l'artefact. Chacun donne de l'avance à la recherche et 5 % de production au cœur.">artefacts étudiés <span class="num">{ct.relics}</span> sur {allArts}{#if seenArts}, <span class="num">{seenArts}</span> repérés à étudier{/if}</span>
    </div>
  </div>
{/if}

<style>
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
  .next {
    gap: 6px;
    align-items: center;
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

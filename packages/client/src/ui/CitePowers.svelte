<script lang="ts">
  // Pouvoirs de la Cité des Anciens (fiche de la Cité), chacun ouvert par sa recherche : surcharge, décharge (visée
  // au clic), camouflage (voile), plongée, échange par anneaux (CiteRings.svelte), satellite de veille et frappe orbitale (visés au clic sur la carte). Simulation : sim/src/legataires/pouvoirs.rs ; calculs : game/cite.ts.
  import { hasTechUI, ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import Icon from "./Icon.svelte";
  import CiteRings from "./CiteRings.svelte";
  import { partsOf, roleLost } from "../game/composants.ts";
  import { DISCHARGE_PER_E, DISCHARGE_RANGE, PH_IMMERSED, PH_RISING, SAT_E, SAT_R, STRIKE_E, SURGE_PER_E, diveAction, type CiteInfo } from "../game/cite.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const d = $derived(ui.data!);
  const has = (key: string) => hasTechUI(d.techs.findIndex((t) => t.key === key));
  const under = $derived(ct.phase === PH_IMMERSED || ct.phase === PH_RISING);
  const wait = $derived(Math.ceil(ct.surgeCd / 20));
  const parts = $derived(ui.selUnits.length === 1 ? partsOf(d, ui.selUnits[0].kind) : null);
  const noEmitter = $derived(!!parts && roleLost(parts, ui.unitInfo?.parts, "shield"));
  const dive = $derived(has("l_immersion") ? diveAction(ct) : null);
  const any = $derived(has("l_surcharge") || has("l_decharge") || has("l_voile") || has("l_satellite") || has("l_orbite") || has("l_anneaux") || !!dive);
</script>

{#if any}
  <div class="powers">
    <span class="kicker">Pouvoirs</span>
    {#if has("l_surcharge")}
      <button class="icon-btn" disabled={ct.surgeCd > 0 || ct.energie <= 0 || under || noEmitter} title={noEmitter ? "L'émetteur de la bulle est hors service : pas de surcharge avant sa réparation." : `Toute la réserve d'énergie passe dans la bulle : ${SURGE_PER_E} points par énergie, au-delà du maximum, pendant 20 s. Recharge de 90 s, partagée avec la décharge.`} onclick={() => client.citeOrder(CITE_ACT.SURGE)}><Icon name="mod_shield" size={13} /> Surcharge <span class="num dim">+{ct.energie * SURGE_PER_E}</span></button>
    {/if}
    {#if has("l_decharge")}
      <button class="icon-btn" class:on={ui.mode === "citeDischarge"} disabled={ct.surgeCd > 0 || ct.energie <= 0 || under} title="Cliquez un point à {DISCHARGE_RANGE} cases au plus : toute la réserve d'énergie part dans un rayon, {DISCHARGE_PER_E} dégâts par énergie sur 3 cases. Recharge de 90 s, partagée avec la surcharge." onclick={() => client.setMode("citeDischarge")}><Icon name="target" size={13} /> Décharge <span class="num dim">{ct.energie * DISCHARGE_PER_E}</span></button>
    {/if}
    {#if (has("l_surcharge") || has("l_decharge")) && ct.surgeCd > 0}<span class="dim num" title="Recharge de la surcharge et de la décharge">{wait} s</span>{/if}
    {#if ct.surgeLeft > 0}<span class="good small">bulle surchargée, <span class="num">{Math.ceil(ct.surgeLeft / 20)}</span> s</span>{/if}
    {#if has("l_voile")}
      <label title="La Cité et ses hangars ne se voient que de près ou par une détection ; la bulle ne tient que la moitié de ses points. Un tir de la Cité la montre 10 s.">
        <input type="checkbox" checked={ct.veil} onchange={(e) => client.citeOrder(CITE_ACT.VEIL, [(e.currentTarget as HTMLInputElement).checked ? 1 : 0])} /> Camouflage{#if ct.veil && ct.revealed > 0}<span class="warn"> (vue {Math.ceil(ct.revealed / 20)} s)</span>{/if}
      </label>
    {/if}
    {#if dive}
      <button class="icon-btn" title={dive.tip} onclick={() => client.citeOrder(CITE_ACT.DIVE)}><Icon name="deploy" size={13} /> {dive.label}</button>
    {/if}
    {#if has("l_satellite")}
      <button class="icon-btn" class:on={ui.mode === "citeSat"} disabled={ct.satCd > 0 || ct.energie < SAT_E} title="Cliquez un point de la carte : pendant 30 s, votre équipe y voit tout sur {SAT_R} cases, camouflés et sous-marins compris. {SAT_E} énergie, recharge de 60 s." onclick={() => client.setMode("citeSat")}><Icon name="target" size={13} /> Satellite{#if ct.satLeft > 0} <span class="good num">{Math.ceil(ct.satLeft / 20)} s</span>{:else if ct.satCd > 0} <span class="dim num">{Math.ceil(ct.satCd / 20)} s</span>{/if}</button>
    {/if}
    {#if has("l_orbite")}
      <button class="icon-btn" class:on={ui.mode === "citeStrike"} disabled={ct.strikeCd > 0 || ct.energie < STRIKE_E} title="Cliquez un point que votre équipe voit : un tir depuis l'orbite y tombe 5 s plus tard, annoncé à tous. 6 000 dégâts sur 6 cases, alliés compris. {STRIKE_E} énergie, recharge de 3 min." onclick={() => client.setMode("citeStrike")}><Icon name="target" size={13} /> Frappe orbitale{#if ct.strikeCd > 0} <span class="dim num">{Math.ceil(ct.strikeCd / 20)} s</span>{/if}</button>
    {/if}
    {#if has("l_anneaux")}<CiteRings {ct} />{/if}
  </div>
{/if}

<style>
  .powers {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    font-size: 11px;
    margin-top: 2px;
  }
  .powers button {
    font-size: 11px;
    padding: 1px 6px;
  }
  .powers label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .warn {
    color: var(--warn, #e0a040);
  }
</style>

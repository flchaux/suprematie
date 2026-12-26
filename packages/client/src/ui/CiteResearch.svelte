<script lang="ts">
  // Recherche des Anciens (fiche de la Cité, et fiche d'une dalle de laboratoire) : recherche en cours, son
  // avancement, l'avance gagnée par les artefacts et le bouton qui ouvre l'arbre (Research.svelte). La recherche est
  // payée en énergie par le poste « Recherche » de la Cité ; ses laboratoires la rendent possible. Artefacts étudiés
  // et repérés (venus de l'onglet Recherche de la fiche de la Cité, retiré le 26 décembre 2026).
  import { ui } from "../game/state.svelte.ts";
  import Icon from "./Icon.svelte";
  import { keyOf } from "../game/keys.svelte.ts";
  import { LAB_E, type CiteInfo } from "../game/cite.ts";
  import { ARTEFACT_WORDS } from "@supreme/shared";

  let { ct }: { ct: CiteInfo } = $props();
  const tech = $derived(ui.data && ui.research > 0 ? ui.data.techs[ui.research] : null);
  /** artefacts de la carte, et ceux repérés pas encore étudiés (état 1, voir render/artefacts.ts) */
  const allArts = $derived(Math.floor(ui.artefacts.length / ARTEFACT_WORDS));
  const seenArts = $derived(ui.artefacts.filter((v, i) => i % ARTEFACT_WORDS === 2 && v === 1).length);
</script>

<div class="row small res">
  <span class="kicker">Recherche</span>
  {#if ct.labs <= 0}
    <span class="bad">Aucun laboratoire, aucune recherche : bâtissez-en un sur une dalle vide</span>
  {:else}
    <span class="name">{tech ? tech.name : "aucune"}</span>
    {#if tech}<span class="bar amber"><span style:width={Math.min(100, (ui.researchProgress / Math.max(1, tech.count)) * 100) + "%"}></span></span>{/if}
    <button class="icon-btn" disabled={ui.me < 0} onclick={() => (ui.showResearch = true)} title="Choisir la recherche suivante"><Icon name="research" size={13} /> Choisir {#if keyOf("research")}<span class="key">{keyOf("research")}</span>{/if}</button>
  {/if}
</div>
{#if ct.labs > 0}
  {#if tech}
    <!-- coût total et débit (les laboratoires versent au plus LAB_E énergie par seconde chacun) -->
    <div class="row small dim" title="La recherche se paie en énergie, au fil de son avancement, par le poste Recherche">
      <span>coût <span class="num">{tech.count}</span> énergie · <span class="num">{ct.labs * LAB_E}</span>/s · {Math.ceil(Math.max(0, tech.count - ui.researchProgress) / (ct.labs * LAB_E))} s restantes</span>
    </div>
  {/if}
  <div class="row small dim">
    <span>{ct.labs} laboratoire{ct.labs > 1 ? "s" : ""}</span>
    {#if ui.researchQueue.length}· <span>{ui.researchQueue.length} en file</span>{/if}
    {#if ct.bank > 0}· <span title="Énergie de recherche gagnée par les artefacts, versée d'abord à la recherche en cours">avance <span class="num">{ct.bank}</span></span>{/if}
  </div>
{/if}

<div class="row small dim">
  <span title="Grands vestiges posés sur la carte. Une navette de recherche les étudie : clic droit sur l'artefact. Chacun donne de l'avance à la recherche et 3 % de production au cœur.">Artefacts étudiés <span class="num">{ct.relics}</span> sur {allArts}{#if seenArts}, <span class="num">{seenArts}</span> repérés à étudier{/if}</span>
</div>

<style>
  .res {
    align-items: center;
    gap: 6px;
  }
  .name {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bar {
    flex: 1;
    min-width: 30px;
    height: 5px;
    background: rgba(255, 190, 80, 0.12);
  }
  .bar > span {
    display: block;
    height: 100%;
    background: var(--amber, #ffb84d);
  }
  .res button {
    font-size: 11px;
    padding: 1px 6px;
    margin-left: auto;
  }
</style>

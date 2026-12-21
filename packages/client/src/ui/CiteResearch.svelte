<script lang="ts">
  // Recherche des Anciens (fiche de la Cité, et fiche d'une dalle de laboratoire) : recherche en cours, son
  // avancement, l'avance gagnée par les artefacts et le bouton qui ouvre l'arbre (Research.svelte). La recherche est
  // payée en énergie par le poste « Recherche » de la Cité ; ses laboratoires la rendent possible.
  import { ui } from "../game/state.svelte.ts";
  import Icon from "./Icon.svelte";
  import { keyOf } from "../game/keys.svelte.ts";
  import type { CiteInfo } from "../game/cite.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const tech = $derived(ui.data && ui.research > 0 ? ui.data.techs[ui.research] : null);
</script>

<div class="row small res">
  <span class="kicker">Recherche</span>
  {#if ct.labs <= 0}
    <span class="dim">Aucun laboratoire : bâtissez-en un sur une dalle vide</span>
  {:else}
    <span class="name">{tech ? tech.name : "aucune"}</span>
    {#if tech}<span class="bar amber"><span style:width={Math.min(100, (ui.researchProgress / Math.max(1, tech.count)) * 100) + "%"}></span></span>{/if}
    <button class="icon-btn" disabled={ui.me < 0} onclick={() => (ui.showResearch = true)} title="Choisir la recherche suivante"><Icon name="research" size={13} /> Choisir {#if keyOf("research")}<span class="key">{keyOf("research")}</span>{/if}</button>
  {/if}
</div>
{#if ct.labs > 0}
  <div class="row small dim">
    <span>{ct.labs} laboratoire{ct.labs > 1 ? "s" : ""}</span>
    {#if ui.researchQueue.length}· <span>{ui.researchQueue.length} en file</span>{/if}
    {#if ct.bank > 0}· <span title="Énergie de recherche gagnée par les artefacts, versée d'abord à la recherche en cours">avance <span class="num">{ct.bank}</span></span>{/if}
  </div>
{/if}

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

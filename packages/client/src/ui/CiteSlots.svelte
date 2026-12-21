<script lang="ts">
  // Dalles de la Cité des Anciens (fiche de la Cité) : une case par dalle poussée, vide, en chantier ou bâtie. Un clic
  // choisit la dalle en sous-sélection (ui.sub, game/subSelect.ts) : la Cité reste sélectionnée et la fiche de la
  // dalle s'ouvre à droite (CiteSlotPanel.svelte), d'où l'on bâtit, annule ou démolit.
  import Icon from "./Icon.svelte";
  import { ui } from "../game/state.svelte.ts";
  import { SLOT_KINDS, slotPlace, slotState, type CiteInfo } from "../game/cite.ts";

  /** `host` : identifiant de la Cité */
  let { ct, host }: { ct: CiteInfo; host: number } = $props();
  const states = $derived(ct.slots.map((_, i) => slotState(ct, i)));
  const picked = $derived(ui.sub && ui.sub.host === host && ui.sub.kind === "dalle" ? ui.sub.index : -1);
  const kindOf = (k: number) => SLOT_KINDS[k - 1];
  const empty = $derived(states.filter((s) => s.state === "vide").length);
  const pick = (i: number) => (ui.sub = picked === i ? null : { host, kind: "dalle", index: i });
</script>

{#if ct.slots.length > 0}
  <div class="slots">
    <div class="row small">
      <span class="kicker">Dalles</span>
      <span class="dim">{empty} vide{empty > 1 ? "s" : ""} sur {ct.slots.length} · cliquez une dalle, ici ou sur la Cité</span>
    </div>
    <div class="grid">
      {#each states as s, i (i)}
        <button class="tile {s.state}" class:on={i === picked} title="Dalle {i + 1} ({slotPlace(i + 1)}) : {s.state === 'vide' ? 'vide' : kindOf(s.kind).name + (s.state === 'chantier' ? ', en chantier' : '')}" onclick={() => pick(i)}>
          {#if s.state === "vide"}<span class="n">{i + 1}</span>{:else}<Icon name={kindOf(s.kind).icon} size={12} />{/if}
          {#if s.state === "chantier"}<span class="bar" style:width={s.done * 100 + "%"}></span>{/if}
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .slots {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 2px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    gap: 2px;
  }
  .tile {
    position: relative;
    height: 20px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    overflow: hidden;
  }
  .tile.vide {
    opacity: 0.7;
    border-style: dashed;
  }
  .tile.on {
    outline: 1px solid var(--accent, #9cf);
  }
  .tile .bar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    background: var(--good, #6c6);
  }
</style>

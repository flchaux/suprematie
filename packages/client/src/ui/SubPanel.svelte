<script lang="ts">
  // Fiche d'un composant de l'entité sélectionnée (sous-sélection, game/subSelect.ts), à droite de la fiche de son
  // hôte : l'hôte reste sélectionné et sa fiche garde ses statistiques. Une sorte de composant, une fiche : dalle de la
  // Cité des Anciens (CiteSlotPanel.svelte). Pour une sorte nouvelle : son nom dans `SubKind` et sa branche ici.
  import Icon from "./Icon.svelte";
  import CiteSlotPanel from "./CiteSlotPanel.svelte";
  import { ui } from "../game/state.svelte.ts";

  const sub = $derived(ui.sub);
  const host = $derived(ui.selUnits.length === 1 && ui.selUnits[0].count === 1 ? ui.selUnits[0].ids[0] : -1);
  const ct = $derived(ui.unitInfo?.cite ?? null);
  const mine = $derived(ui.me >= 0 && ui.unitInfo?.owner === ui.me);
  const hostName = $derived(host >= 0 && ui.data ? ui.data.units[ui.selUnits[0].kind]?.name ?? "" : "");
</script>

{#if sub && sub.host === host && sub.kind === "dalle" && ct && sub.index < ct.slots.length}
  <div class="panel subpanel">
    <div class="top">
      <span class="kicker">{hostName}</span>
      <button class="close" title="Fermer la fiche de la dalle (Échap)" onclick={() => (ui.sub = null)}><Icon name="close" size={13} /></button>
    </div>
    <div class="body">
      <CiteSlotPanel {ct} index={sub.index} {mine} />
    </div>
  </div>
{/if}

<style>
  .subpanel {
    width: 250px;
    height: var(--fixed-panel-h);
    padding: 9px 6px 9px 11px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex-shrink: 0;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .close {
    padding: 1px 4px;
    line-height: 0;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-right: 4px;
  }
</style>

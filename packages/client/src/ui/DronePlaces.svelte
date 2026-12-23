<script lang="ts">
  // Fiche de l'héliport : liste des drones qui en partent, chacun avec la ressource qu'il livre. Le bouton d'une ligne
  // montre l'icône de la ressource (ou « Auto ») ; un clic ouvre une grille d'icônes : « Auto » puis les ressources,
  // avec le nombre qui attend dans « à envoyer ». Règles : sim/src/fret.rs.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { dronePlaces, droneChoices, type PadCarrier } from "../game/droneItems.ts";
  import Item from "./Item.svelte";

  let { carriers, filters, send, mine, states }: { carriers: PadCarrier[]; filters: number[]; send: number[]; mine: boolean; states: string[] } = $props();
  const d = $derived(ui.data);
  const rows = $derived(dronePlaces(carriers, filters, send));
  const choices = $derived(d ? droneChoices(d, ui.race, send, filters) : []);
  /** place dont la grille est ouverte (-1 : aucune) */
  let open = $state(-1);

  function choose(slot: number, item: number): void {
    client.setDroneItem(slot, item);
    open = -1;
  }
</script>

{#if d}
  {#each rows as r (r.slot)}
    <div class="row place">
      <span class="dim small num">{r.slot + 1}</span>
      <button class="pick" class:on={open === r.slot} disabled={!mine} title={mine ? "Ressource livrée par ce drone, une seule par voyage (clic : choisir)" : "Ressource livrée par ce drone"} onclick={() => (open = open === r.slot ? -1 : r.slot)}>
        {#if r.item > 0}<Item id={r.item} size={18} />{:else}<span class="auto small">Auto</span>{/if}
      </button>
      {#if r.drone}
        <span class="small">{states[r.drone.state] ?? ""} · {#if r.drone.item > 0}<Item id={r.drone.item} n={r.drone.load} size={14} />{:else}<span class="num">0</span>{/if}</span>
        {#if r.waiting}<span class="warn small">attend : aucun « {d.items[r.item]?.name} » à envoyer</span>{/if}
      {:else}
        <span class="dim small">place libre : le prochain drone la reprend</span>
      {/if}
    </div>
    {#if open === r.slot && mine}
      <div class="grid">
        <button class="cell" class:sel={r.item === 0} title="Automatique : la ressource la plus abondante de « à envoyer », une seule par voyage" onclick={() => choose(r.slot, 0)}><span class="auto small">Auto</span></button>
        {#each choices as it}
          <button class="cell" class:sel={r.item === it} class:none={(send[it] ?? 0) === 0} title="{d.items[it]?.name} : {send[it] ?? 0} à envoyer" onclick={() => choose(r.slot, it)}><Item id={it} n={send[it] ?? 0} size={18} /></button>
        {/each}
      </div>
    {/if}
  {/each}
{/if}

<style>
  .place { gap: 6px; align-items: center; }
  .pick { display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 24px; padding: 0 4px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); cursor: pointer; color: inherit; }
  .pick:hover:not(:disabled), .pick.on { border-color: var(--accent); background: rgba(62, 240, 255, 0.08); }
  .auto { color: var(--dim); }
  .warn { color: var(--warn); }
  .grid { display: flex; flex-wrap: wrap; gap: 3px; margin: 2px 0 4px; }
  .cell { display: inline-flex; align-items: center; padding: 2px 5px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); cursor: pointer; color: inherit; }
  .cell:hover, .cell.sel { border-color: var(--accent); background: rgba(62, 240, 255, 0.08); }
  .cell.none { opacity: 0.55; }
</style>

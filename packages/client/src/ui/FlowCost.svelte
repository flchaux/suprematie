<script lang="ts">
  // Prix d'un chantier des Anciens, à la manière de Supreme Commander : pour chaque ressource, le total et le débit
  // par seconde (sim legataires/debit.rs : le chantier prend son débit sur le compte chaque seconde et s'arrête quand
  // le compte est vide). Un débit que le compte ne tient pas une seconde est en rouge. `upkeep` : coût de marche en
  // énergie par seconde (relai), montré à la suite.
  import { ui } from "../game/state.svelte.ts";
  import Item from "./Item.svelte";
  import { flowCost } from "../game/cite.ts";

  let { cost, secs, have = undefined, upkeep = 0 }: { cost: [number, number][]; secs: number; have?: number[] | null; upkeep?: number } = $props();
  const list = $derived(have === undefined ? ui.stock : have);
  const rows = $derived(flowCost(cost, secs));
  const short = (it: number, n: number) => !!list && (list[it] ?? 0) < n / Math.max(1, secs);
</script>

<span class="cost">
  {#each rows as [it, n, r] (it)}
    <span class="row" class:bad={short(it, n)}><Item id={it} size={16} /><span class="num">{n}</span><span class="rate num">{r}/s</span><span class="name">{ui.data?.items[it].name}</span></span>
  {/each}
  {#if upkeep > 0}<span class="row dim">en service : <span class="num">{upkeep}</span> énergie/s</span>{/if}
  {#if secs > 0}<span class="row dim tiny">sur {Math.round(secs)} s, payé au fil du chantier</span>{/if}
</span>

<style>
  .cost { display: flex; flex-direction: column; gap: 2px; margin: 4px 0; }
  .row { display: flex; align-items: center; gap: 6px; }
  .num { min-width: 22px; text-align: right; }
  .rate { color: var(--accent, #7fd8ff); min-width: 38px; }
  .name { color: var(--dim); }
  .tiny { font-size: 10px; }
  .bad .num,
  .bad .rate,
  .bad .name { color: var(--bad); }
</style>

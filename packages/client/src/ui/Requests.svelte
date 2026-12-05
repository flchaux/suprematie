<script lang="ts">
  // Rubrique « Demandes » de la fiche d'un constructeur à soute (commandant, ingénieurs) : quantités d'objets à garder
  // dans sa soute, apportées par ses drones et les relais (ordre Request ; règles : sim/src/ravitaillement.rs).
  import type { UnitDef } from "@supreme/shared";
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { requestLines, requestCap, clampRequest, requestableItems, lineState, MAX_REQUESTS } from "../game/requests.ts";
  import Item from "./Item.svelte";

  let { ud, flat, hold, storeCap }: { ud: UnitDef; flat: number[]; hold: number[]; storeCap: number } = $props();
  const d = $derived(ui.data);
  const lines = $derived(requestLines(flat, hold));
  const choices = $derived(d ? requestableItems(d, ui.race, lines) : []);
  let pick = $state(0);
  let qty = $state(40);
  const item = $derived(choices.includes(pick) ? pick : (choices[0] ?? 0));
  const cap = $derived(requestCap(ud, lines, item, storeCap));

  function send(it: number, n: number, c: number): void {
    client.requestSelected(it, clampRequest(n, c));
  }
</script>

{#if d}
  <div class="req">
    <div class="row"><span class="kicker tip">Demandes<span class="tt">Objets à garder dans la soute : ses drones, et les relais qui le couvrent, les apportent depuis les dépôts. Il ne les reverse pas au dépôt et ses chantiers les paient, même hors de portée.</span></span>{#if !lines.length}<span class="dim small">aucune</span>{/if}</div>
    {#each lines as l (l.item)}
      {@const st = lineState(l)}
      {@const c = requestCap(ud, lines, l.item, storeCap)}
      <div class="line" data-req={l.item}>
        <Item id={l.item} size={18} />
        <span class="name small">{d.items[l.item]?.name}</span>
        <span class="num small have {st}" title="Dans la soute / demandé">{l.have} / {l.want}</span>
        <input class="num" type="number" min="0" max={c} step="5" value={l.want} title="Quantité demandée (au plus {c})" onchange={(e) => send(l.item, Number((e.target as HTMLInputElement).value), c)} />
        <button class="icon-btn x" title="Retirer la demande" onclick={() => send(l.item, 0, c)}>×</button>
      </div>
    {/each}
    {#if choices.length && lines.length < MAX_REQUESTS && cap > 0}
      <div class="line add">
        <select value={item} title="Objet à demander" onchange={(e) => (pick = Number((e.target as HTMLSelectElement).value))}>
          {#each choices as it}<option value={it}>{d.items[it]?.name}</option>{/each}
        </select>
        <input class="num" type="number" min="1" max={cap} step="5" bind:value={qty} title="Quantité (au plus {cap})" />
        <button class="icon-btn" title="Demander cette quantité dans la soute" onclick={() => send(item, qty, cap)}>Demander</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .req { display: flex; flex-direction: column; gap: 4px; }
  .row { display: flex; gap: 8px; align-items: center; }
  .line { display: flex; gap: 6px; align-items: center; }
  .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .have.full { color: var(--good, #6fdc8c); }
  .have.partial { color: var(--warn, #f0c040); }
  .have.empty { color: var(--dim); }
  input { width: 52px; padding: 2px 4px; background: rgba(255, 255, 255, 0.04); border: 1px solid var(--line); color: inherit; }
  select { flex: 1; min-width: 0; padding: 2px 4px; background: rgba(0, 0, 0, 0.4); border: 1px solid var(--line); color: inherit; }
  .icon-btn { font-size: 11px; padding: 3px 8px; }
  .x { padding: 2px 7px; }
</style>

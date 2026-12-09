<script lang="ts">
  // Sélecteur des calques de surimpression : une rangée de boutons en tête de la minicarte (game/layers.ts).
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { keyOf } from "../game/keys.svelte.ts";
  import { LAYERS, layerAvailable, layerOn } from "../game/layers.ts";
  import Icon from "./Icon.svelte";

  const shown = $derived(LAYERS.filter((l) => layerAvailable(l.id, ui.me >= 0, ui.race)));
  function title(l: (typeof LAYERS)[number]): string {
    const name = l.id === "power" && ui.race === 1 ? "Racines" : l.name;
    const key = keyOf(l.action);
    const held = l.id === "power" && keyOf("powerView") ? ` ; ${keyOf("powerView")} maintenu : le temps de l'appui` : "";
    const combo = l.id === "bottleneck" ? " Se combine avec l'électricité." : "";
    return `${name} : ${l.tip} (afficher / masquer${key ? ` : ${key}` : ""}${held}).${combo}`;
  }
</script>

<div class="layerbar">
  {#each shown as l (l.id)}
    <button class="lb {l.id}" class:on={layerOn({ layer: ui.layer, bottleneck: ui.bottleneckView }, l.id)} title={title(l)} onclick={() => client.toggleLayer(l.id)}><Icon name={l.icon} size={15} /></button>
  {/each}
</div>

<style>
  .layerbar { display: flex; gap: 4px; margin-bottom: 5px; line-height: 0; }
  .lb { width: 27px; height: 25px; display: grid; place-items: center; padding: 0; background: rgba(5, 10, 16, 0.75); border: 1px solid var(--line); color: var(--accent); cursor: pointer; }
  .lb:hover { color: var(--amber); border-color: var(--amber); }
  .lb.on { color: var(--amber); border-color: var(--amber); background: rgba(255, 180, 60, 0.12); }
  .lb.power.on { color: #3ef0ff; border-color: #3ef0ff; background: rgba(62, 240, 255, 0.12); }
  .lb.bottleneck.on { color: #3fd25a; border-color: #3fd25a; background: rgba(63, 210, 90, 0.12); }
</style>

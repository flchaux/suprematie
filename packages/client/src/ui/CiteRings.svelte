<script lang="ts">
  // Anneaux de la Cité des Anciens (fiche de la Cité, et fiche de la dalle des anneaux) : la Cité posée échange les
  // unités au sol de son aire de pose avec celles d'une plateforme d'anneaux, choisie au clic (mode « citeRings »,
  // game/clientOrders.ts ; sim/src/liaisons.rs, start_rings). Avec la chambre d'anneaux, à toute distance.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import Icon from "./Icon.svelte";
  import type { CiteInfo } from "../game/cite.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const chamber = $derived(ct.slots.includes(8));
</script>

<span class="rings">
  <button class="icon-btn" class:on={ui.mode === "citeRings"} disabled={ct.phase !== 0 || !ui.citeDock} title="Cliquez une de vos plateformes d'anneaux : ses unités au sol et celles de l'aire de pose de la Cité s'échangent. {chamber ? 'Avec la chambre d\'anneaux : à toute distance, recharge de 10 s.' : 'À 60 cases au plus ; la chambre d\'anneaux, bâtie sur une dalle, relie toute la carte.'}" onclick={() => client.setMode("citeRings")}><Icon name="teleport" size={13} /> Anneaux</button>
  {#if ct.phase !== 0}<span class="dim">la Cité doit être posée</span>{/if}
</span>

<style>
  .rings {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
  }
  .rings button {
    font-size: 11px;
    padding: 1px 6px;
  }
</style>

<script lang="ts">
  // Cadre « Drones » de la fiche du vaisseau amiral des Anciens : il fabrique ses drones à bord, comme la Cité
  // (DroneCard.svelte), et peut les retenir. Calculs : game/citeDrones.ts ; simulation : sim/src/legataires/munitions.rs.
  import { client } from "../game/client.ts";
  import { ENERGIE, MASSE } from "@supreme/shared";
  import { ui } from "../game/state.svelte.ts";
  import DroneCard from "./DroneCard.svelte";
  import { rackHeld, shipForge, shipForgeText, type Rack, type ShipForge } from "../game/citeDrones.ts";
  import { FLAGSHIP } from "../game/hangar.ts";

  /** `rk` : soute (munitions::info) ; `fg` : fabrication à bord (munitions::forge_info) */
  let { rk, fg }: { rk: Rack; fg: ShipForge } = $props();
  const f = $derived(shipForge(rk, fg, ui.stock[MASSE] ?? 0, ui.stock[ENERGIE] ?? 0));
  /** distance (cases) où il les tire */
  const range = $derived(ui.data?.units.find((u) => u.key === FLAGSHIP)?.droneBay?.[2] ?? 0);
</script>

<DroneCard {f} tip={`Drones à bord, sur ce que la soute peut en ranger : 24, et 48 avec Production de drones doublée. Drones guidés : 1 200 PV chacun, 400 dégâts par contact ; un drone perd ce qu'il inflige et repart vers un autre ennemi tant qu'il a des PV. Tirés deux par seconde sur les ennemis à ${range} cases.`} onpause={(on) => client.rackPauseSelected(on)}>
  <div class="row small">
    <span class="dim">{shipForgeText(rk, range)}</span>
    <label title="Retenus : le vaisseau amiral ne tire pas ses drones, il les garde pour le moment choisi. La fabrication continue jusqu'à ce que la soute soit pleine.">
      <input type="checkbox" checked={rackHeld(rk)} onchange={(e) => client.rackHoldSelected((e.currentTarget as HTMLInputElement).checked)} /> Retenus
    </label>
  </div>
</DroneCard>

<style>
  .row { display: flex; align-items: center; gap: 4px 6px; }
  .row label { display: inline-flex; align-items: center; gap: 3px; margin-left: auto; white-space: nowrap; }
</style>

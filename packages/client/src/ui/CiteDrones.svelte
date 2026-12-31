<script lang="ts">
  // Cadre « Drones » de la Cité des Anciens (fiche de la Cité, et fiche d'une dalle de forge) : la fabrication
  // (DroneCard.svelte), l'usage du stock (partagé, gardé pour la Cité, laissé aux vaisseaux), les drones retenus, ceux en
  // vol et à bord des vaisseaux. Calculs : game/citeDrones.ts ; simulation : sim/src/legataires/munitions.rs.
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import Icon from "./Icon.svelte";
  import DroneCard from "./DroneCard.svelte";
  import type { CiteInfo } from "../game/cite.ts";
  import { BLOCK, USE_CHOICES, droneUseText } from "../game/citeDrones.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const locked = $derived(ct.droneBlock === BLOCK.TECH);
  const order = (a: number, v: number) => client.citeOrder(a, [v]);
</script>

{#if locked}
  <div class="row small dim"><Icon name="lock" size={12} /> Drones : demande la recherche Drones</div>
{:else}
  <DroneCard f={ct} tip="Drones rangés dans la Cité, sur ce qu'elle peut en ranger : 8 (16 avec Soute à drones agrandie), plus 2 par tourelle et 6 par forge bâties sur les dalles" onpause={(on) => order(CITE_ACT.DRONE_PAUSE, on ? 1 : 0)}>
    <div class="row small use">
      <span class="dim">Stock :</span>
      {#each USE_CHOICES as u (u.v)}
        <button class="icon-btn" class:on={ct.droneUse === u.v} title={u.tip} onclick={() => order(CITE_ACT.DRONE_USE, u.v)}>{u.label}</button>
      {/each}
      <label title="Retenus : la Cité et ses avant-postes ne tirent pas de drone. Le stock se garde pour le moment choisi. Chaque vaisseau a son propre réglage, sur sa fiche.">
        <input type="checkbox" checked={ct.droneHold} onchange={(e) => order(CITE_ACT.DRONE_HOLD, (e.currentTarget as HTMLInputElement).checked ? 1 : 0)} /> Retenus
      </label>
    </div>
    <div class="row small dim">{droneUseText(ct)}</div>
    <div class="row small dim" title="Drones guidés : 1 200 PV chacun, 400 dégâts par contact ; un drone perd ce qu'il inflige et repart vers un autre ennemi tant qu'il a des PV. Deux par seconde, sur les ennemis à 45 cases de la Cité, à 52 du vaisseau amiral, à 30 d'un vaisseau d'attaque ou d'un croiseur.">
      en vol <span class="num">{ct.droneFlying}</span>
      · à bord des vaisseaux <span class="num">{ct.droneAboard}</span>{#if ct.droneShips > 0} ({ct.droneShips} {ct.droneShips > 1 ? "porteurs" : "porteur"}){/if}
      {#if ct.forges > 0}· forges <span class="num">{ct.forges}</span>{/if}
    </div>
  </DroneCard>
{/if}

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
  }
  .use button {
    font-size: 11px;
    padding: 1px 6px;
  }
  .use label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    margin-left: auto;
  }
</style>

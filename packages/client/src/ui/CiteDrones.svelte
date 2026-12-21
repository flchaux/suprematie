<script lang="ts">
  // Drones de la Cité des Anciens (pouvoirs de la fiche de la Cité, et fiche d'une dalle de forge) : stock, drone en
  // fabrication, drones retenus et forges qui comptent. Simulation : sim/src/legataires/munitions.rs.
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import { DRONE_E, DRONE_M, droneSeconds, type CiteInfo } from "../game/cite.ts";

  let { ct }: { ct: CiteInfo } = $props();
</script>

<span class="drones">
  <span title="Drones guidés : 1 200 PV chacun, 400 dégâts par contact ; un drone perd ce qu'il inflige et repart vers un autre ennemi tant qu'il a des PV. La Cité en fabrique un toutes les {droneSeconds(ct.droneRate)} s ({DRONE_M} masse et {DRONE_E} énergie pièce) et en lance deux par seconde sur les ennemis à 45 cases. Les vaisseaux d'attaque, les croiseurs et le vaisseau amiral en prennent à leur sortie des hangars et près de la Cité, et les lancent aussi deux par seconde. Stock : 8 (16 avec Soute à drones agrandie), plus 2 par tourelle et 6 par forge bâties sur les dalles.">drones <span class="num">{ct.drones}</span><span class="dim"> / {ct.droneCap}</span>{#if ct.drones < ct.droneCap}<span class="dim num"> · {Math.min(100, ct.droneWork)} %</span>{/if}<span class="dim"> · un toutes les {droneSeconds(ct.droneRate)} s</span></span>
  <label title="Retenus : ni la Cité ni ses vaisseaux ne tirent de drone. Le stock se garde pour le moment choisi.">
    <input type="checkbox" checked={ct.droneHold} onchange={(e) => client.citeOrder(CITE_ACT.DRONE_HOLD, [(e.currentTarget as HTMLInputElement).checked ? 1 : 0])} /> Retenus
  </label>
  {#if ct.forges > 0}<span class="dim" title="Forges à drones bâties sur les dalles de la Cité (trois au plus comptent)">forges <span class="num">{ct.forges}</span></span>{/if}
</span>

<style>
  .drones {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    font-size: 11px;
  }
  .drones label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
</style>

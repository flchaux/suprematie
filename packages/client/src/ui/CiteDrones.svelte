<script lang="ts">
  // Cadre « Drones » de la Cité des Anciens (fiche de la Cité, et fiche d'une dalle de forge) : stock et plafond,
  // drone en fabrication (barre, temps restant), cadence et prix (débit en rouge quand le compte n'a pas le prix d'un
  // drone), ce qui arrête la fabrication, pause, usage du stock (partagé, gardé pour la Cité, laissé aux vaisseaux),
  // drones retenus, drones en vol et à bord des vaisseaux. Calculs : game/citeDrones.ts ; simulation :
  // sim/src/legataires/munitions.rs.
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import { ui } from "../game/state.svelte.ts";
  import Icon from "./Icon.svelte";
  import Item from "./Item.svelte";
  import { droneSeconds, type CiteInfo } from "../game/cite.ts";
  import { BLOCK, USE_CHOICES, droneFlow, droneProgress, droneStatus, droneUseText } from "../game/citeDrones.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const st = $derived(droneStatus(ct));
  const flow = $derived(droneFlow(ct));
  const locked = $derived(ct.droneBlock === BLOCK.TECH);
  const cells = $derived(Array.from({ length: Math.max(0, ct.droneCap) }, (_, i) => i < ct.drones));
  const order = (a: number, v: number) => client.citeOrder(a, [v]);
</script>

{#if locked}
  <div class="row small dim"><Icon name="lock" size={12} /> Drones : demande la recherche Drones</div>
{:else}
  <div class="dronecard" class:paused={ct.dronePause}>
    <div class="row small head">
      <Icon name="target" size={15} />
      <span class="kicker">Drones</span>
      <span class="num" title="Drones rangés dans la Cité, sur ce qu'elle peut en ranger : 8 (16 avec Soute à drones agrandie), plus 2 par tourelle et 6 par forge bâties sur les dalles"><b>{ct.drones}</b><span class="dim"> / {ct.droneCap}</span></span>
      <button class="icon-btn pause" class:on={ct.dronePause} title={ct.dronePause ? "Relancer la fabrication : le drone en cours reprend où il en était" : "Mettre la fabrication en pause : le drone en cours garde son avancement, rien n'est payé"} onclick={() => order(CITE_ACT.DRONE_PAUSE, ct.dronePause ? 0 : 1)}>
        <Icon name={ct.dronePause ? "play" : "pause"} size={12} />
        {ct.dronePause ? "Relancer" : "Pause"}
      </button>
    </div>
    <div class="stock" title="Stock de la Cité">
      {#each cells as full, i (i)}<span class:full></span>{/each}
    </div>
    <div class="row small"><span class="led {st.tone}"></span><span class={st.tone}>{st.text}</span></div>
    {#if ct.drones < ct.droneCap}
      <div class="upbar" class:stall={ct.droneBlock !== BLOCK.NONE}><span style:width={droneProgress(ct) * 100 + "%"}></span></div>
    {/if}
    <div class="row small cost" title="Un drone se paie d'un coup quand il est prêt. En rouge : le compte n'a pas de quoi le payer.">
      <span class="dim">un toutes les <span class="num">{droneSeconds(ct.droneRate)}</span> s</span>
      {#each flow as [it, n, r, short] (it)}
        <span class="res" class:bad={short}><Item id={it} size={14} /><span class="num">{n}</span><span class="rate num">{r}/s</span><span class="nm">{ui.data?.items[it]?.name}</span></span>
      {/each}
    </div>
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
    <div class="row small dim" title="Drones guidés : 1 200 PV chacun, 400 dégâts par contact ; un drone perd ce qu'il inflige et repart vers un autre ennemi tant qu'il a des PV. La Cité en lance deux par seconde sur les ennemis à 45 cases ; les vaisseaux d'attaque, les croiseurs et le vaisseau amiral, deux par seconde à 30 cases.">
      en vol <span class="num">{ct.droneFlying}</span>
      · à bord des vaisseaux <span class="num">{ct.droneAboard}</span>{#if ct.droneShips > 0} ({ct.droneShips} {ct.droneShips > 1 ? "porteurs" : "porteur"}){/if}
      {#if ct.forges > 0}· forges <span class="num">{ct.forges}</span>{/if}
    </div>
  </div>
{/if}

<style>
  .dronecard {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 4px 0 2px;
    padding: 6px 8px;
    border: 1px solid rgba(255, 214, 90, 0.35);
    border-radius: 6px;
    background: linear-gradient(180deg, rgba(255, 214, 90, 0.08), rgba(255, 214, 90, 0.02));
    font-size: 11px;
  }
  .dronecard.paused {
    border-style: dashed;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
  }
  .head .pause {
    margin-left: auto;
    font-size: 11px;
    padding: 1px 6px;
  }
  .stock {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
  }
  .stock span {
    width: 7px;
    height: 7px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.1);
  }
  .stock span.full {
    background: #ffd65a;
    box-shadow: 0 0 3px rgba(255, 214, 90, 0.7);
  }
  .upbar {
    height: 6px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }
  .upbar span {
    display: block;
    height: 100%;
    background: #ffd65a;
  }
  .upbar.stall span {
    background: rgba(255, 214, 90, 0.4);
  }
  .led {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--good, #6fd08c);
  }
  .led.warn {
    background: var(--warn, #e0a040);
  }
  .led.bad {
    background: var(--bad, #e05050);
  }
  .good {
    color: var(--good, #6fd08c);
  }
  .warn {
    color: var(--warn, #e0a040);
  }
  .bad {
    color: var(--bad, #e05050);
  }
  .res {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .rate {
    color: var(--accent, #7fd8ff);
  }
  .nm {
    color: var(--dim);
  }
  .res.bad .num,
  .res.bad .rate,
  .res.bad .nm {
    color: var(--bad, #e05050);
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

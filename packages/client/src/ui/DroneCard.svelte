<script lang="ts">
  // Cadre « Drones » de ce qui fabrique des drones des Anciens : la Cité (ui/CiteDrones.svelte) et le vaisseau amiral
  // (ui/Selection.svelte). Stock et plafond, drone en fabrication (barre, temps restant), cadence et prix (débit en rouge
  // quand le compte n'a pas le prix d'un drone), ce qui arrête la fabrication, pause ; dessous, ce que la fiche ajoute
  // (`children`). Calculs : game/citeDrones.ts ; simulation : sim/src/legataires/munitions.rs.
  import type { Snippet } from "svelte";
  import { ui } from "../game/state.svelte.ts";
  import Icon from "./Icon.svelte";
  import Item from "./Item.svelte";
  import { droneSeconds } from "../game/cite.ts";
  import { BLOCK, droneFlow, droneProgress, droneStatus, type DroneForge } from "../game/citeDrones.ts";

  /** `f` : la fabrication ; `tip` : bulle du stock ; `onpause` : mettre en pause (vrai) ou relancer */
  let { f, tip, onpause, children }: { f: DroneForge; tip: string; onpause: (on: boolean) => void; children?: Snippet } = $props();
  const st = $derived(droneStatus(f));
  const flow = $derived(droneFlow(f));
  const cells = $derived(Array.from({ length: Math.max(0, f.droneCap) }, (_, i) => i < f.drones));
</script>

<div class="dronecard" class:paused={f.dronePause}>
  <div class="row small head">
    <Icon name="target" size={15} />
    <span class="kicker">Drones</span>
    <span class="num" title={tip}><b>{f.drones}</b><span class="dim"> / {f.droneCap}</span></span>
    <button class="icon-btn pause" class:on={f.dronePause} title={f.dronePause ? "Relancer la fabrication : le drone en cours reprend où il en était" : "Mettre la fabrication en pause : le drone en cours garde son avancement, rien n'est payé"} onclick={() => onpause(!f.dronePause)}>
      <Icon name={f.dronePause ? "play" : "pause"} size={12} />
      {f.dronePause ? "Relancer" : "Pause"}
    </button>
  </div>
  <div class="stock" title={tip}>
    {#each cells as full, i (i)}<span class:full></span>{/each}
  </div>
  <div class="row small"><span class="led {st.tone}"></span><span class={st.tone}>{st.text}</span></div>
  {#if f.drones < f.droneCap}
    <div class="upbar" class:stall={f.droneBlock !== BLOCK.NONE}><span style:width={droneProgress(f) * 100 + "%"}></span></div>
  {/if}
  <div class="row small cost" title="Un drone se paie d'un coup quand il est prêt. En rouge : le compte n'a pas de quoi le payer.">
    <span class="dim">un toutes les <span class="num">{droneSeconds(f.droneRate)}</span> s</span>
    {#each flow as [it, n, r, short] (it)}
      <span class="res" class:bad={short}><Item id={it} size={14} /><span class="num">{n}</span><span class="rate num">{r}/s</span><span class="nm">{ui.data?.items[it]?.name}</span></span>
    {/each}
  </div>
  {@render children?.()}
</div>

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
</style>

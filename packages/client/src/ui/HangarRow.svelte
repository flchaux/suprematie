<script lang="ts">
  // Ligne « Hangars » de la fiche du vaisseau amiral des Anciens : une case par place (vaisseau d'attaque à bord, en vol,
  // place vide), ce qu'ils font, et le réglage des hangars. Plusieurs unités sélectionnées : le réglage seul. Calculs :
  // game/hangar.ts ; simulation : sim/src/legataires/porteur.rs.
  import { client } from "../game/client.ts";
  import { HANGAR_CHOICES, WING, hangarCells, hangarState, type HangarInfo } from "../game/hangar.ts";
  import { sprite } from "./sprites.ts";

  /** `h` : fiche du vaisseau amiral seul sélectionné ; `aboard` : vaisseaux à bord */
  let { h = null, aboard = 0 }: { h?: HangarInfo | null; aboard?: number } = $props();
  const st = $derived(h ? hangarState(h, aboard) : null);
  const img = sprite("units", WING);
</script>

<div class="hangar small">
  {#if h && st}
    <div class="row">
      <span class="kicker">Hangars</span>
      <span class="num" title="Vaisseaux d'attaque à bord, sur les places des hangars"><b>{aboard}</b>{" "}<span class="dim">/ {h.places} à bord</span></span>
      {#if h.out}<span class="num" title="Vaisseaux d'attaque en vol, dans l'escorte du vaisseau amiral"><span class="dim">·</span>{" "}<b>{h.out}</b>{" "}<span class="dim">en vol</span></span>{/if}
      <span class={st.tone}>· {st.text}</span>
    </div>
    <div class="places">
      {#each hangarCells(h, aboard) as c, i (i)}<span class={c} title={c === "in" ? "Vaisseau d'attaque à bord" : c === "out" ? "Vaisseau d'attaque en vol" : "Place libre"}>{#if c && img}<img src={img} alt="" />{/if}</span>{/each}
    </div>
  {/if}
  <div class="row">
    <span class="dim">{h ? "Vaisseaux d'attaque :" : "Hangars du vaisseau amiral :"}</span>
    {#each HANGAR_CHOICES as k (k.v)}
      <button class="icon-btn" class:on={h?.mode === k.v} aria-pressed={h?.mode === k.v} title={k.tip} onclick={() => client.hangarSelected(k.v)}>{k.label}</button>
    {/each}
  </div>
</div>

<style>
  .hangar { display: flex; flex-direction: column; gap: 4px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
  .row button { font-size: 11px; padding: 1px 6px; }
  .places { display: flex; flex-wrap: wrap; gap: 3px; }
  .places span { width: 26px; height: 22px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 3px; background: rgba(255, 255, 255, 0.03); }
  .places span.in { border-color: color-mix(in srgb, var(--accent) 60%, var(--line)); background: color-mix(in srgb, var(--accent) 22%, transparent); }
  .places span.out { border-style: dashed; border-color: var(--warn, #e0a040); }
  .places img { width: 20px; height: 20px; object-fit: contain; }
  .places span.out img { opacity: 0.35; }
  .good { color: var(--good, #6fd08c); }
  .warn { color: var(--warn, #e0a040); }
</style>

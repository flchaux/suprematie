<script lang="ts">
  // Missions d'une campagne (celle de l'adresse, voir game/route.ts) : une mission s'ouvre quand la précédente est gagnée.
  import { CAMPAIGNS, MISSION_DEFS } from "@supreme/shared";
  import { keptFor, loadProgress, unlocked } from "../game/campaignProgress.ts";
  import { client } from "../game/client.ts";
  import { routeCampaign } from "../game/route.ts";
  import { ui } from "../game/state.svelte.ts";
  import Icon from "./Icon.svelte";
  import { sprite } from "./sprites.ts";

  const camp = $derived(routeCampaign(ui.route) ?? CAMPAIGNS[0]);
  const progress = loadProgress(localStorage);
  const keyart = sprite("art", "keyart");
  const emblem = sprite("art", "emblem");
</script>

<div class="screen" style={keyart ? `--keyart: url(${keyart})` : ""}>
  <div class="wrap">
    <header class="brand">
      {#if emblem}<img src={emblem} alt="" />{/if}
      <div>
        <h1>Campagne</h1>
        <div class="kicker">Les {camp.faction} · {camp.name}</div>
      </div>
    </header>
    <div class="panel list">
      <p class="dim">{camp.keeps}</p>
      {#each MISSION_DEFS.slice(camp.first - 1, camp.first - 1 + camp.count) as m, i}
        {@const id = camp.first + i}
        {@const open = unlocked(progress, id)}
        <div class="row" class:locked={!open}>
          <Icon name={progress[id] ? "check" : open ? "flag" : "lock"} size={16} />
          <div class="grow"><b>{i + 1}. {m.name}</b><div class="dim">{m.learn}</div></div>
          <button class="icon-btn" class:primary={open && !progress[id]} disabled={!open || ui.launching > 0} title={open ? "" : "Il faut d'abord gagner la mission précédente"} onclick={() => client.playMission(id, keptFor(progress, id))}><Icon name="play" size={12} /> {ui.launching === id ? "Lancement…" : progress[id] ? "Rejouer" : "Jouer"}</button>
        </div>
      {/each}
      <p class="dim">Une mission sauvegardée se reprend depuis l'escarmouche, bouton Sauvegardes.</p>
    </div>
    <footer><button class="icon-btn" onclick={() => client.go("factions")}><Icon name="exit" size={14} /> Choix de la faction</button></footer>
  </div>
</div>

<style>
  .wrap { position: relative; z-index: 1; width: min(720px, calc(100vw - 32px)); display: flex; flex-direction: column; gap: 14px; padding: 24px 0; animation: rise 0.35s ease-out; }
  .list { padding: 16px 18px; display: flex; flex-direction: column; gap: 6px; }
  p { margin: 0; }
  .row { display: flex; gap: 12px; align-items: center; padding: 8px 10px; border: 1px solid rgba(255, 255, 255, 0.05); }
  .row.locked { opacity: 0.5; }
  .grow { flex: 1; }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
</style>

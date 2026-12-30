<script lang="ts">
  // Salon : les missions de la campagne des Transhumants ; une mission s'ouvre quand la précédente est gagnée.
  import { CAMPAIGN_NAME, MISSION_DEFS } from "@supreme/shared";
  import { keptFor, loadProgress, unlocked } from "../game/campaignProgress.ts";
  import { client } from "../game/client.ts";
  import Icon from "./Icon.svelte";

  let { isHost }: { isHost: boolean } = $props();
  const progress = loadProgress(localStorage);
</script>

<div class="panel list"><div class="in">
  <div class="kicker">Campagne des Transhumants · {CAMPAIGN_NAME}</div>
  <p class="dim">L'Arche garde ses améliorations d'une mission à l'autre, et les six meilleures unités la suivent.</p>
  {#each MISSION_DEFS as m, i}
    {@const open = unlocked(progress, i + 1)}
    <div class="row" class:locked={!open}>
      <Icon name={progress[i + 1] ? "check" : open ? "flag" : "lock"} size={15} />
      <div class="grow"><b>{i + 1}. {m.name}</b><div class="dim">{m.learn}</div></div>
      {#if isHost}<button class="icon-btn" disabled={!open} title={open ? "" : "Il faut d'abord gagner la mission précédente"} onclick={() => client.lobbyAction("mission", { mission: i + 1, kept: keptFor(progress, i + 1) })}><Icon name="play" size={12} /> {progress[i + 1] ? "Rejouer" : "Jouer"}</button>{/if}
    </div>
  {/each}
  <p class="dim">La campagne se joue seul. {isHost ? "" : "Seul l'hôte peut lancer une mission."}</p>
</div></div>

<style>
  .list { padding: 12px; font-size: 12px; }
  .in { display: flex; flex-direction: column; gap: 6px; max-height: 420px; overflow: auto; }
  p { margin: 0; }
  .row { display: flex; gap: 10px; align-items: center; padding: 6px 8px; border: 1px solid rgba(255, 255, 255, 0.05); }
  .row.locked { opacity: 0.5; }
  .grow { flex: 1; }
</style>

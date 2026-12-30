<script lang="ts">
  // Choix de la faction, avant la liste des missions : une campagne par faction, chacune avec son avancement.
  import { CAMPAIGNS } from "@supreme/shared";
  import { loadProgress, wonIn } from "../game/campaignProgress.ts";
  import { client } from "../game/client.ts";
  import Icon from "./Icon.svelte";
  import { sprite } from "./sprites.ts";

  const progress = loadProgress(localStorage);
  const keyart = sprite("art", "keyart");
  const emblem = sprite("art", "emblem");
  const COMMANDER = { industriels: "commander", transhumants: "ark" };
</script>

<div class="screen" style={keyart ? `--keyart: url(${keyart})` : ""}>
  <div class="wrap">
    <header class="brand">
      {#if emblem}<img src={emblem} alt="" />{/if}
      <div>
        <h1>Campagne</h1>
        <div class="kicker">Choisissez votre faction</div>
      </div>
    </header>
    <nav class="choices">
      {#each CAMPAIGNS as c}
        {@const won = wonIn(progress, c)}
        {@const pic = sprite("units", COMMANDER[c.key])}
        <button class="choice panel" onclick={() => client.go(c.key)}>
          {#if pic}<img src={pic} alt="" />{:else}<Icon name="flag" size={30} />{/if}
          <b>{c.faction}</b>
          <span class="name">{c.name}</span>
          <span>{c.pitch}</span>
          <span class="kicker">{won ? `${won} mission${won > 1 ? "s" : ""} gagnée${won > 1 ? "s" : ""} sur ${c.count}` : `${c.count} missions`}</span>
        </button>
      {/each}
    </nav>
    <footer><button class="icon-btn" onclick={() => client.go("menu")}><Icon name="exit" size={14} /> Menu principal</button></footer>
  </div>
</div>

<style>
  .wrap { position: relative; z-index: 1; width: min(720px, calc(100vw - 32px)); display: flex; flex-direction: column; gap: 18px; padding: 24px 0; animation: rise 0.35s ease-out; }
  .choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
  .choice { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 22px 24px; text-align: left; white-space: normal; text-transform: none; letter-spacing: 0; line-height: 1.45; cursor: pointer; }
  .choice img { width: 84px; height: 84px; object-fit: contain; }
  .choice b { font-size: 21px; }
  .choice .name { color: var(--accent); }
  .choice .kicker { margin-top: auto; padding-top: 6px; }
  .choice:hover, .choice:focus-visible { filter: brightness(1.25) drop-shadow(0 0 10px rgba(62, 240, 255, 0.35)); }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
</style>

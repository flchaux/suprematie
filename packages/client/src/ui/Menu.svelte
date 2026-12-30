<script lang="ts">
  // Menu principal, à la racine du site : pseudo, puis campagne ou escarmouche.
  import { CAMPAIGNS, MISSION_DEFS } from "@supreme/shared";
  import { loadProgress } from "../game/campaignProgress.ts";
  import { client } from "../game/client.ts";
  import { serverStatus } from "../game/clientNav.ts";
  import { gameRunning } from "../game/route.ts";
  import { ui } from "../game/state.svelte.ts";
  import Icon from "./Icon.svelte";
  import { sprite } from "./sprites.ts";

  const keyart = sprite("art", "keyart");
  const emblem = sprite("art", "emblem");
  let editing = $state(!ui.name);
  let name = $state(ui.name);
  let running = $state(false);
  void serverStatus().then((s) => (running = gameRunning(s)));
  const won = Object.keys(loadProgress(localStorage)).length;

  function submit(e: Event) {
    e.preventDefault();
    if (!name.trim()) return;
    editing = false;
    client.setName(name);
  }
</script>

<div class="screen" style={keyart ? `--keyart: url(${keyart})` : ""}>
  <div class="menu">
    <header class="brand">
      {#if emblem}<img src={emblem} alt="" />{/if}
      <div>
        <h1>Suprématie</h1>
        <div class="kicker">Stratégie en temps réel · usines et armées</div>
      </div>
    </header>
    {#if editing}
      <form class="panel card" onsubmit={submit}>
        <label class="field">
          <span class="kicker">Indicatif du commandant</span>
          <!-- svelte-ignore a11y_autofocus -->
          <input bind:value={name} maxlength="20" autofocus placeholder="Votre pseudo" />
        </label>
        <button type="submit" class="primary" disabled={!name.trim()}>Valider</button>
      </form>
    {:else}
      <nav class="choices">
        <button class="choice panel" onclick={() => client.go("factions")}>
          <Icon name="flag" size={30} />
          <b>Campagne</b>
          <span>{CAMPAIGNS.length} campagnes en solo, une par faction, de huit missions chacune.</span>
          <span class="kicker">{won ? `${won} mission${won > 1 ? "s" : ""} gagnée${won > 1 ? "s" : ""} sur ${MISSION_DEFS.length}` : "Commencer la campagne"}</span>
        </button>
        <button class="choice panel" onclick={() => client.go("lobby")}>
          <Icon name="team" size={30} />
          <b>Escarmouche</b>
          <span>Une partie contre l'IA ou entre joueurs, jusqu'à 8, sur la carte de votre choix.</span>
          <span class="kicker">{running ? "Une partie est en cours : la rejoindre" : "Sauvegardes et replays"}</span>
        </button>
      </nav>
      <footer>
        <span class="dim"><Icon name="user" size={13} /> {ui.name}</span>
        <button class="ghost" onclick={() => { name = ui.name; editing = true; }}>Changer de pseudo</button>
        <span class="grow"></span>
        <span class="dim small">Chrome recommandé</span>
      </footer>
    {/if}
  </div>
</div>

<style>
  .menu { position: relative; z-index: 1; width: min(720px, calc(100vw - 32px)); display: flex; flex-direction: column; gap: 18px; padding: 24px 0; animation: rise 0.35s ease-out; }
  .card { padding: 24px 28px; display: flex; flex-direction: column; gap: 18px; }
  .field { display: flex; flex-direction: column; gap: 6px; }
  .field input { font-size: 16px; padding: 9px 12px; }
  .card .primary { font-size: 14px; padding: 11px; }
  .choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
  .choice { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 24px; text-align: left; white-space: normal; text-transform: none; letter-spacing: 0; line-height: 1.45; cursor: pointer; }
  .choice b { font-size: 21px; }
  .choice .kicker { margin-top: auto; padding-top: 6px; }
  .choice:hover, .choice:focus-visible { filter: brightness(1.25) drop-shadow(0 0 10px rgba(62, 240, 255, 0.35)); }
  footer { display: flex; align-items: center; gap: 10px; }
  .grow { flex: 1; }
  @keyframes rise { from { opacity: 0; transform: translateY(10px); } }
</style>

<script lang="ts">
  // Menu d'administration (F6) : faire apparaître des unités au dernier point cliqué sur la carte, pour n'importe quel
  // joueur ou la faune ; détruire la sélection ; couper ou rétablir les invasions de tripodes ; pause et sauvegarde.
  // Réservé à l'hôte d'une partie en réseau (le serveur refuse les autres et annonce chaque action à tous) ; libre
  // dans une démo. Logique : game/admin.ts.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { keyOf } from "../game/keys.svelte.ts";
  import { adminGroups, adminOwners, invasionSwitch } from "../game/admin.ts";
  import { sprite } from "./sprites.ts";
  import Icon from "./Icon.svelte";

  const COUNTS = [1, 5, 10, 20];
  const key = $derived(keyOf("adminMenu"));
  const refused = $derived.by(() => {
    void ui.tick;
    void ui.lobby;
    return client.adminRefused();
  });
  const groups = $derived(ui.data ? adminGroups(ui.data) : []);
  const owners = $derived(adminOwners(ui.players, ui.faunaSlot));
  let tab = $state("race0");
  let owner = $state(Math.max(0, ui.me));
  let count = $state(1);
  const shown = $derived(groups.find((g) => g.id === tab) ?? groups[0]);
  const at = $derived(ui.adminAt);
  const abbrev = (n: string) => n.split(/[\s-]/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  const tripods = $derived(invasionSwitch(ui.invasionsOff, ui.faunaSlot));
  const ownerName = $derived(owners.find((o) => o.slot === owner)?.name ?? "?");
</script>

<div class="admin panel">
  <div class="head">
    <span class="kicker"><Icon name="settings" size={13} /> Administration {#if key}<span class="key">{key}</span>{/if}</span>
    <button class="ghost icon-btn x" onclick={() => (ui.showAdmin = false)} title={key ? `Fermer (${key})` : "Fermer"}><Icon name="close" size={14} /></button>
  </div>
  {#if refused}
    <div class="dim small">{refused}.</div>
  {:else}
    <div class="row">
      <Icon name="target" size={13} />
      {#if at}<span>Apparition à la case <b class="num">{Math.floor(at.x)}, {Math.floor(at.z)}</b> (dernier clic)</span>{:else}<span class="warn">Cliquez sur la carte : les unités apparaissent au dernier point cliqué</span>{/if}
    </div>
    <div class="row">
      <span class="dim">Pour</span>
      <select bind:value={owner} title="Joueur à qui appartiennent les unités apparues">
        {#each owners as o (o.slot)}<option value={o.slot}>{o.name}</option>{/each}
      </select>
      <span class="dim">nombre</span>
      {#each COUNTS as n}<button class="chip" class:sel={count === n} onclick={() => (count = n)}>{n}</button>{/each}
    </div>
    <div class="tabs">
      {#each groups as g (g.id)}<button class="chip" class:sel={shown?.id === g.id} onclick={() => (tab = g.id)}>{g.label}</button>{/each}
    </div>
    <div class="grid">
      {#each shown?.kinds ?? [] as k (k)}
        {@const u = ui.data!.units[k]}
        <button class="unit" disabled={!at} title={`${u.name} : en faire apparaître ${count} pour ${ownerName}`} onclick={() => client.adminSpawnAt(k, owner, count)}>
          {#if sprite("units", u.key)}<img src={sprite("units", u.key)} alt="" />{:else}<span class="ab">{abbrev(u.name)}</span>{/if}
          <span class="nm">{u.name}</span>
        </button>
      {/each}
    </div>
    <div class="row actions">
      <button class:off={ui.invasionsOff} disabled={tripods.disabled} title={tripods.title} onclick={() => client.adminToggleInvasions()}><Icon name="alert" size={13} /> {tripods.label}</button>
      <button onclick={() => client.adminDestroySelection()} title="Détruit les unités et bâtiments sélectionnés, de n'importe quel joueur"><Icon name="trash" size={13} /> Détruire la sélection</button>
      {#if client.canPause()}
        <button onclick={() => client.togglePause()}>{#if client.paused()}<Icon name="play" size={13} /> Reprendre{:else}<Icon name="pause" size={13} /> Pause{/if}</button>
      {/if}
      {#if !ui.demo}<button onclick={() => client.saveGame()} title="Sauvegarde la partie sur le serveur"><Icon name="save" size={13} /> Sauvegarder</button>{/if}
    </div>
  {/if}
</div>

<style>
  .admin { position: absolute; left: 10px; top: calc(var(--topbar-h, 48px) + 12px); width: 440px; max-width: calc(100vw - 20px); max-height: calc(100vh - 300px - var(--topbar-h, 48px)); display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; z-index: 9; font-size: 12px; }
  .head { display: flex; align-items: center; }
  .head .kicker { display: inline-flex; align-items: center; gap: 6px; }
  .x { margin-left: auto; padding: 3px 5px; }
  .row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .warn { color: var(--warn, #f0a020); }
  .tabs { display: flex; gap: 3px; flex-wrap: wrap; }
  .chip { padding: 2px 8px; font-size: 11px; }
  .chip.sel { color: var(--accent); --b-line: var(--accent); --b-bg: rgba(62, 240, 255, 0.16); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 4px; overflow: auto; min-height: 80px; }
  .unit { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 2px; }
  .unit img { width: 44px; height: 44px; object-fit: contain; }
  .unit .ab { width: 44px; height: 44px; display: grid; place-items: center; font-weight: 700; font-size: 12px; }
  .unit .nm { font-size: 10px; line-height: 1.15; text-align: center; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .actions .off { color: var(--warn, #f0a020); --b-line: var(--warn, #f0a020); }
  .actions { border-top: 1px solid var(--line); padding-top: 6px; }
</style>

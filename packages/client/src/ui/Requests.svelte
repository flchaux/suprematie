<script lang="ts">
  // Rubrique « Demandes » de la fiche d'un constructeur à soute (commandant, ingénieurs) : objets à garder dans sa
  // soute, apportés par ses drones et les relais (ordre Request ; règles : sim/src/ravitaillement.rs). Les demandes
  // sont des tuiles à jauge ; les objets à portée sont des icônes : un clic sur l'une ou l'autre ouvre le réglage de
  // la quantité (curseur et champ).
  import type { UnitDef } from "@supreme/shared";
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { requestLines, requestCap, clampRequest, requestableItems, lineState, defaultQty, fill, reachTiles, MAX_REQUESTS } from "../game/requests.ts";
  import Item from "./Item.svelte";

  let { ud, flat, hold, reach, storeCap }: { ud: UnitDef; flat: number[]; hold: number[]; reach: number[]; storeCap: number } = $props();
  const d = $derived(ui.data);
  const lines = $derived(requestLines(flat, hold));
  const choices = $derived(d ? requestableItems(d, ui.race, lines) : []);
  let all = $state(false);
  const tiles = $derived(reachTiles(reach, choices, lines, all));
  /** objet dont on règle la quantité (-1 : aucun) */
  let editing = $state(-1);
  let qty = $state(40);
  const line = $derived(lines.find((l) => l.item === editing));
  const cap = $derived(editing >= 0 ? requestCap(ud, lines, editing, storeCap) : 0);
  const full = $derived(!line && lines.length >= MAX_REQUESTS);

  function open(it: number): void {
    if (editing === it) { editing = -1; return; }
    editing = it;
    const l = lines.find((x) => x.item === it);
    qty = defaultQty(l?.want ?? 0, reach[it] ?? 0, requestCap(ud, lines, it, storeCap));
  }
  function send(n: number): void {
    client.requestSelected(editing, clampRequest(n, cap));
    editing = -1;
  }
</script>

{#if d}
  <div class="req">
    <div class="row"><span class="kicker tip">Demandes<span class="tt">Objets à garder dans la soute : ses drones, et les relais qui le couvrent, les apportent depuis les dépôts. Il ne les reverse pas au dépôt et ses chantiers les paient, même hors de portée.</span></span>{#if !lines.length}<span class="dim small">aucune : clic sur une ressource à portée</span>{/if}</div>
    {#if lines.length}
      <div class="tiles">
        {#each lines as l (l.item)}
          {@const st = lineState(l)}
          <button class="tile {st}" class:on={editing === l.item} data-req={l.item} title="{d.items[l.item]?.name} : {l.have} dans la soute sur {l.want} demandés (clic : régler)" onclick={() => open(l.item)}>
            <Item id={l.item} size={26} />
            <span class="gauge"><span style:width="{fill(l) * 100}%"></span></span>
            <span class="num cnt">{l.have}<span class="faint">/{l.want}</span></span>
          </button>
        {/each}
      </div>
    {/if}

    {#if editing >= 0}
      <div class="editor" data-edit={editing}>
        <div class="head">
          <Item id={editing} size={30} />
          <div class="what">
            <span class="name">{d.items[editing]?.name}</span>
            <span class="dim tiny">soute <span class="num">{hold[editing] ?? 0}</span> · à portée <span class="num">{reach[editing] ?? 0}</span></span>
          </div>
          <button class="icon-btn x" title="Fermer" onclick={() => (editing = -1)}>×</button>
        </div>
        {#if full}
          <span class="warn small">{MAX_REQUESTS} demandes au plus : en retirer une d'abord</span>
        {:else if cap <= 0}
          <span class="warn small">La soute est déjà prise par les autres demandes</span>
        {:else}
          <div class="qty">
            <input class="slider" type="range" min="0" max={cap} step="1" bind:value={qty} title="Quantité à garder dans la soute" />
            <input class="num field" type="number" min="0" max={cap} step="5" bind:value={qty} title="Quantité (au plus {cap})" />
          </div>
          <div class="scale dim tiny"><span>0</span><span>{cap}</span></div>
          <div class="acts">
            <button class="icon-btn go" disabled={clampRequest(qty, cap) <= 0 || clampRequest(qty, cap) === line?.want} onclick={() => send(qty)}>{line ? "Modifier" : "Demander"} <span class="num">{clampRequest(qty, cap)}</span></button>
            {#if line}<button class="icon-btn" title="Retirer la demande : ses drones ne lui en apportent plus" onclick={() => send(0)}>Retirer</button>{/if}
          </div>
        {/if}
      </div>
    {/if}

    <div class="row"><span class="kicker">À portée ({ud.supply} cases)</span>{#if !tiles.length}<span class="dim small">aucun dépôt garni</span>{/if}<span class="grow"></span>{#if choices.length}<button class="icon-btn more" class:on={all} title={all ? "Seulement ce qui est à portée" : "Montrer aussi les objets absents des dépôts proches, pour les demander quand même"} onclick={() => (all = !all)}>{all ? "−" : "+"}</button>{/if}</div>
    {#if tiles.length}
      <div class="row wrap">
        {#each tiles as t (t.item)}
          <button class="hitem" class:asked={t.asked} class:none={t.n === 0} class:on={editing === t.item} data-reach={t.item} title="{d.items[t.item]?.name} : {t.n} à portée (clic : en demander dans la soute)" onclick={() => open(t.item)}><Item id={t.item} n={t.n} size={18} /></button>
        {/each}
      </div>
      <span class="dim tiny">Clic sur une ressource : la demander dans la soute</span>
    {/if}
  </div>
{/if}

<style>
  .req { display: flex; flex-direction: column; gap: 5px; }
  .row { display: flex; gap: 8px; align-items: center; }
  .row.wrap { flex-wrap: wrap; gap: 4px; }
  .grow { flex: 1; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(54px, 1fr)); gap: 4px; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 5px 3px 4px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); cursor: pointer; color: inherit; }
  .tile:hover, .tile.on { border-color: var(--accent); background: rgba(62, 240, 255, 0.08); }
  .gauge { width: 100%; height: 3px; background: rgba(255, 255, 255, 0.08); }
  .gauge > span { display: block; height: 100%; background: var(--warn); transition: width 0.3s; }
  .tile.full .gauge > span { background: var(--good); }
  .cnt { font-size: 10.5px; }
  .tile.full .cnt { color: var(--good); }
  .tile.partial .cnt { color: var(--warn); }
  .tile.empty .cnt { color: var(--dim); }
  .editor { display: flex; flex-direction: column; gap: 5px; padding: 7px 8px; border: 1px solid var(--accent-2); background: rgba(25, 167, 216, 0.07); }
  .head { display: flex; gap: 8px; align-items: center; }
  .what { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .name { font-size: 12.5px; }
  .qty { display: flex; gap: 8px; align-items: center; }
  .slider { flex: 1; min-width: 0; }
  .field { width: 54px; padding: 2px 4px; background: rgba(255, 255, 255, 0.04); border: 1px solid var(--line); color: inherit; }
  .scale { display: flex; justify-content: space-between; margin-top: -4px; padding-right: 62px; }
  .acts { display: flex; gap: 6px; }
  .go { flex: 1; }
  .icon-btn { font-size: 11px; padding: 3px 8px; }
  .x, .more { padding: 1px 7px; }
  .more.on { border-color: var(--accent); }
  .hitem { display: inline-flex; align-items: center; padding: 2px 5px; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.03); cursor: pointer; color: inherit; }
  .hitem:hover, .hitem.on { border-color: var(--accent); background: rgba(62, 240, 255, 0.08); }
  .hitem.asked { box-shadow: inset 0 -2px 0 var(--accent-2); }
  .hitem.none { opacity: 0.5; }
</style>

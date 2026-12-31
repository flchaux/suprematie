<script lang="ts">
  // Production de la Cité des Anciens (fiche de la Cité) : les unités qu'elle fabrique, leur file, l'unité en cours,
  // la répétition et la pause. L'aire de pose (cite_dock) est l'emprise cachée de la Cité posée : jamais sélectionnée, elle
  // reçoit les ordres de cette fiche (game/clientBuildings.ts : queueUnit, toggleRepeat ; clic droit sur le
  // terrain : ralliement, game/clientOrders.ts). Fiche de l'aire de pose : ui.citeDock (game/clientUiSync.ts).
  import { ui, hasTechUI } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { RACE_LEGAT } from "@supreme/shared";
  import FlowCost from "./FlowCost.svelte";
  import Icon from "./Icon.svelte";
  import PauseButton from "./PauseButton.svelte";
  import { sprite } from "./sprites.ts";
  import { UNIT_DESCS } from "../game/unitDescs.ts";
  import { workshopUnitKinds } from "../game/catalog.ts";
  import { hangarSecs, queueLock } from "../game/cite.ts";
  import { CITE_WORDS } from "../game/pause.ts";

  /** `only` : clé de la seule unité montrée (fiche du dock amiral : le vaisseau amiral) */
  let { have, only = "" }: { have: number[]; only?: string } = $props();
  const d = $derived(ui.data!);
  const dock = $derived(ui.citeDock);
  const info = $derived((dock?.info ?? null) as { queue?: [number, number][]; repeat?: boolean; working?: boolean; enabled?: boolean; level?: number; legat?: { dockAmiral?: boolean } } | null);
  const queue = $derived(info?.queue ?? []);
  const paused = $derived(info?.enabled === false);
  const kinds = $derived.by(() => {
    const def = d.buildings.find((b) => b.key === "cite_dock");
    const all = def ? workshopUnitKinds(d, def.factory, RACE_LEGAT) : [];
    return only ? all.filter((i) => d.units[i].key === only) : all;
  });
  const prod = $derived(dock?.prod ?? -1);
  const abbrev = (n: string) => n.split(/[\s-]/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
</script>

{#if dock && info}
  <div class="fab">
    <div class="row small">
      <span class="kicker">Production</span>
      <span class="dim hint">Clic : en file, clic droit : retirer, Maj : par 5</span>
      <PauseButton {paused} {...CITE_WORDS} />
    </div>
    <div class="units">
      {#each kinds as i (i)}
        {@const u = d.units[i]}
        {@const lock = queueLock(u, info)}
        {@const ok = hasTechUI(u.tech) && !lock}
        {@const q = queue.find((e) => e[0] === i)}
        {@const secs = hangarSecs(u.build, info?.level ?? 0)}
        <div class="tip">
          <button class="ub" class:locked={!ok} disabled={!hasTechUI(u.tech) || (!!lock && !q)} onclick={(e) => client.queueUnit(i, e.shiftKey ? 5 : 1)} oncontextmenu={(e) => { e.preventDefault(); client.queueUnit(i, e.shiftKey ? -5 : -1); }}>
            {#if sprite("units", u.key)}<img src={sprite("units", u.key)} alt="" />{:else}<span class="ab">{abbrev(u.name)}</span>{/if}
            {#if q}<span class="qn num">{q[1]}</span>{/if}
            {#if prod >= 0 && queue[0]?.[0] === i}<span class="uprog" style:width={prod * 100 + "%"}></span>{/if}
            {#if !ok}<span class="lk"><Icon name="lock" size={11} /></span>{/if}
          </button>
          <div class="tt">
            <b>{u.name}</b><br />
            {#if UNIT_DESCS[u.key]}<span class="udesc">{UNIT_DESCS[u.key]}</span><br />{/if}
            {#if !hasTechUI(u.tech)}<span class="bad"><Icon name="lock" size={12} /> Recherche : {d.techs[u.tech].name}</span><br />{/if}
            {#if lock}<span class="bad"><Icon name="lock" size={12} /> {lock}</span><br />{/if}
            <span class="num">PV {u.hp} · {Math.round(secs)} s</span><br />
            <FlowCost cost={u.cost} {secs} {have} />
          </div>
        </div>
      {/each}
    </div>
    <div class="row small">
      {#if queue.length}
        <span class="kicker">En cours · {d.units[queue[0][0]].name}</span>{#if prod >= 0}<span class="num">{Math.floor(prod * 100)} %</span>{/if}
      {:else}
        <span class="kicker">En cours</span><span class="dim">File vide</span>
      {/if}
      {#if paused}<span class="held">en pause</span>{/if}
      <label class="rep"><input type="checkbox" checked={!!info.repeat} onchange={(e) => client.toggleRepeat((e.target as HTMLInputElement).checked)} /> <Icon name="repeat" size={13} /> Répéter</label>
    </div>
    <div class="prodbar" class:off={paused || !info.working || prod < 0}><span style:width={(queue.length ? Math.max(0, prod) : 0) * 100 + "%"}></span></div>
    <span class="dim small"><Icon name="rally" size={12} /> Clic droit sur le terrain : point de ralliement des unités.</span>
  </div>
{/if}

<style>
  .fab { display: flex; flex-direction: column; gap: 3px; margin-top: 2px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; }
  .hint { flex: 1; min-width: 0; }
  .held { color: #9fc6ff; }
  .units { display: grid; grid-template-columns: repeat(auto-fill, 40px); gap: 3px; }
  .ub { position: relative; width: 40px; height: 40px; padding: 2px; display: grid; place-items: center; }
  .ub img { width: 34px; height: 34px; object-fit: contain; }
  .ub.locked img { filter: grayscale(1) brightness(0.5); }
  .ab { font-weight: 700; font-size: 11px; }
  .qn { position: absolute; right: 2px; bottom: 1px; font-size: 10px; color: var(--accent-ink); background: var(--accent); padding: 0 3px; font-weight: 600; }
  .lk { position: absolute; left: 2px; top: 2px; color: var(--amber); }
  .uprog { position: absolute; left: 0; bottom: 0; height: 3px; background: #63f0ff; pointer-events: none; }
  .rep { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
  .prodbar { height: 5px; background: rgba(62, 240, 255, 0.1); border: 1px solid rgba(62, 240, 255, 0.3); }
  .prodbar > span { display: block; height: 100%; background: linear-gradient(90deg, #1fa8d8, #63f0ff); }
  .prodbar.off > span { background: #6b7782; }
</style>

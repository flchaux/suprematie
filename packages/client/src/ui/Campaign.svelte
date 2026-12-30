<script lang="ts">
  // Panneau de la mission de campagne : consigne, objectifs, jauge, échéance et lieux (game/clientCampaign.ts).
  import { MISSION_DEFS, missionRank } from "@supreme/shared";
  import { client } from "../game/client.ts";
  import { ui } from "../game/state.svelte.ts";
  import Icon from "./Icon.svelte";

  const info = $derived(ui.campaign!);
  const def = $derived(MISSION_DEFS[info.mission - 1]);
  let open = $state(true);
  let help = $state(true);
  const clock = (ticks: number) => {
    const s = Math.ceil(ticks / 20);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  const STATE = ["todo", "now", "done", "lost"];
</script>

<div class="camp panel">
  <button class="head ghost" onclick={() => (open = !open)} title={open ? "Replier" : "Déplier"}>
    <Icon name="flag" size={14} /><b>{missionRank(info.mission)}. {def.name}</b><span class="turn" class:open><Icon name="chevron" size={13} /></span>
  </button>
  {#if open}
    <ul>
      {#each info.goals as g, i}
        <li class:done={g.done} class:lost={g.failed}>
          <span class="box">{#if g.done}<Icon name="check" size={12} />{:else if g.failed}<Icon name="close" size={12} />{/if}</span>
          <span class="txt">{def.goals[i]}{#if g.optional}<span class="dim">{" "}(facultatif)</span>{/if}</span>
          {#if g.need > 1}<span class="num">{g.have} / {g.need}</span>{/if}
        </li>
      {/each}
    </ul>
    {#if def.gauge && info.gauge >= 0}
      <div class="gauge" class:good={def.gaugeGood}>
        <span>{def.gauge}</span><span class="num">{Math.round(info.gauge / 10)} %</span>
        <div class="bar"><i style:width={`${info.gauge / 10}%`}></i></div>
      </div>
    {/if}
    {#if def.timer && info.left >= 0 && info.state === 0}<div class="line"><span>{def.timer}</span><b class="num">{clock(info.left)}</b></div>{/if}
    <div class="places">
      {#each info.marks as m, i}
        <button class="ghost {STATE[m.state]}" title="Montrer ce lieu" onclick={() => client.lookAt(m.x, m.y)}><i></i>{def.places[i]}</button>
      {/each}
    </div>
    <button class="ghost more" onclick={() => (help = !help)}>{help ? "Masquer les consignes" : "Consignes"}</button>
    {#if help}
      <p>{def.brief}</p>
      <ol>{#each def.tips as t}<li>{t}</li>{/each}</ol>
    {/if}
  {/if}
</div>

<style>
  .camp { position: absolute; left: 10px; top: calc(var(--topbar-h, 48px) + 12px); width: 300px; max-width: calc(100vw - 20px); max-height: calc(100vh - 360px - var(--topbar-h, 48px)); overflow-y: auto; padding: 8px 11px; font-size: 12px; line-height: 1.4; z-index: 5; display: flex; flex-direction: column; gap: 6px; }
  button { text-transform: none; letter-spacing: 0; }
  .head { display: flex; align-items: center; gap: 7px; padding: 2px 0; color: var(--accent); font-size: 13px; text-align: left; }
  .turn { margin-left: auto; transform: rotate(-90deg); }
  .turn.open { transform: none; }
  ul, ol { margin: 0; padding: 0; }
  ul { list-style: none; display: flex; flex-direction: column; gap: 4px; }
  ol { padding-left: 17px; color: var(--dim); }
  p { margin: 0; }
  ul li { display: flex; gap: 7px; align-items: flex-start; }
  .txt { flex: 1; }
  .box { width: 14px; height: 14px; flex-shrink: 0; margin-top: 1px; border: 1px solid var(--line-hi); display: grid; place-items: center; }
  li.done { color: var(--good); }
  li.lost { color: var(--bad); }
  .gauge { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; }
  .bar { grid-column: 1 / -1; height: 6px; background: rgba(255, 255, 255, 0.08); }
  .bar i { display: block; height: 100%; background: var(--warn); }
  .gauge.good .bar i { background: var(--good); }
  .line { display: flex; justify-content: space-between; }
  .places { display: flex; flex-wrap: wrap; gap: 2px 8px; }
  .places button { padding: 1px 0; font-size: 11.5px; display: inline-flex; align-items: center; gap: 5px; color: #ffd24a; }
  .places button.now { color: #58d8ff; }
  .places button.done { color: #5be37d; }
  .places button.lost { color: #ff4d4d; }
  .places i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .more { align-self: flex-start; padding: 1px 0; font-size: 11.5px; color: var(--accent); }
</style>

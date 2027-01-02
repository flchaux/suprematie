<script lang="ts" module>
  /** cadre replié : gardé d'une sélection à l'autre */
  let lastFolded = false;
</script>

<script lang="ts">
  // Composants de la grande unité sélectionnée seule, la nôtre comme une autre : points de vie de la coque et des composants, puis une
  // case par composant, sorte par sorte, côté par côté, de l'avant à l'arrière. Cité des Anciens : ses bâtiments de dalle aussi, sauf
  // quand la fiche d'une dalle est ouverte (ui/SubPanel.svelte). Unité ennemie : une case, une sorte, toutes les armes ou la coque se
  // cliquent, et nos tirs vont là. Calculs : game/composants.ts ; simulation : sim/src/composants.rs.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { AIM_NONE, WISH_MS, aimOf, aimText, partsOf, partsView, shownAim, type AimWish, type PartCell } from "../game/composants.ts";
  import { fmtHp } from "../game/unitStats.ts";
  import Icon from "./Icon.svelte";

  const one = $derived(ui.selUnits.length === 1 && ui.selUnits[0].count === 1 ? ui.selUnits[0] : null);
  const id = $derived(one ? one.ids[0] : -1);
  const t = $derived(ui.data && one ? partsOf(ui.data, one.kind) : null);
  const info = $derived(ui.unitInfo?.parts ?? null);
  const cite = $derived(ui.unitInfo?.cite ?? null);
  const team = (p: number) => ui.players[p]?.team ?? p;
  /** unité ennemie, et nous jouons : ses composants se visent */
  const enemy = $derived(ui.me >= 0 && ((!ui.spectator && !ui.replay) || client.demoOrders) && team(ui.unitInfo?.owner ?? ui.me) !== team(ui.me));
  let wish = $state<AimWish | null>(null);
  const aim = $derived(info ? shownAim(aimOf(info, ui.me), wish, id, performance.now()) : AIM_NONE);
  const v = $derived(t && info && info.max.length === t.parts.length && ui.unitInfo ? partsView(t, info, { hp: ui.unitInfo.hp, max: ui.unitInfo.maxHp }, aim, enemy, cite) : null);
  let folded = $state(lastFolded);
  $effect(() => {
    lastFolded = folded;
  });

  /** Vise `code`, ou plus rien en particulier s'il l'était déjà. */
  function pick(code: number) {
    const to = code === aim ? AIM_NONE : code;
    wish = { id, code: to, until: performance.now() + WISH_MS };
    client.aimPart(id, to);
  }
</script>

{#snippet cell(c: PartCell)}
  {#if enemy}
    <button class="cell {c.state}" class:aimed={c.aimed} disabled={c.state === "down"} aria-label={c.tip} title={c.tip} onclick={() => pick(c.code)}><i style:width={c.frac * 100 + "%"}></i></button>
  {:else}<span class="cell {c.state}" title={c.tip}><i style:width={c.frac * 100 + "%"}></i></span>{/if}
{/snippet}

{#if t && v && !(ui.sub && ui.sub.host === id)}
  <div class="panel parts small">
    <div class="group">
      <button class="kicker fold" aria-expanded={!folded} title={folded ? "Montrer les composants" : "Replier ce cadre"} onclick={() => (folded = !folded)}><span class="arrow" class:folded><Icon name="chevron" size={11} /></span>Composants</button>
      <span class="num dim">{v.up} / {v.n} en service</span>
    </div>
    {#if !folded}
      {#each v.bars as b (b.label)}
        {@const f = Math.max(0, Math.min(1, b.hp / Math.max(1, b.max)))}
        <div class="life" title={b.tip}>
          <span>{b.label}</span>
          <span class="hp" class:mid={f < 0.6} class:low={f < 0.3}><i style:width={f * 100 + "%"}></i></span>
          <span class="num">{fmtHp(b.hp, b.max)}</span>
        </div>
      {/each}
      <div class="list">
        {#each v.groups as g (g.label)}
          <div class="group">
            {#if enemy && g.code !== AIM_NONE}
              <button class="kicker" class:aimed={aim === g.code} disabled={!g.up} aria-pressed={aim === g.code} title="Vos tirs visent les armes, la plus proche d'abord, jusqu'à la dernière ; un nouveau clic les répartit à nouveau." onclick={() => pick(g.code)}>{g.label}</button>
            {:else}<span class="kicker">{g.label}</span>{/if}
            <span class="num dim">{g.up === g.n ? g.n : `${g.up} / ${g.n}`}</span>
          </div>
          {#each g.rows as r (r.code)}
            <div class="row" class:lost={!r.up}>
              {#if enemy}
                <button class="name" class:aimed={aim === r.code} disabled={!r.up} aria-pressed={aim === r.code} title={r.tip} onclick={() => pick(r.code)}>{r.name}</button>
              {:else}<span class="name" title={r.tip}>{r.name}</span>{/if}
              <div class="sides">
                {#each r.sides as s, i (i)}
                  <div class="side">
                    {#if r.sides.length > 1}<span class="tag" title={s.title}>{s.tag}</span>{/if}
                    <div class="cells">{#each s.cells as c (c.code)}{@render cell(c)}{/each}</div>
                  </div>
                {/each}
              </div>
              <span class="num count" class:bad={!r.up} class:dim={r.up === r.n}>{r.slab ? r.n : `${r.up} / ${r.n}`}</span>
            </div>
          {/each}
        {/each}
      </div>
    {/if}
    {#if enemy && (!folded || aim !== AIM_NONE)}
      <div class="aim">
        {#if aim === AIM_NONE}
          <span class="dim">Cliquez ce que vos tirs doivent viser.</span>
          <button class="icon-btn" title="Vos tirs ne visent que {t.bio ? 'le corps' : 'la coque'} : les composants ne prennent rien" onclick={() => pick(t.aimHull)}>{t.bio ? "Corps seul" : "Coque seule"}</button>
        {:else}
          <span>Vos tirs visent : <b>{aimText(t, aim, cite?.slots)}</b></span>
          <button class="icon-btn" title="Vos tirs se répartissent à nouveau sur le côté qui leur fait face" onclick={() => pick(aim)}>Répartir</button>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .parts { width: 348px; max-height: var(--fixed-panel-h); padding: 9px 6px 9px 11px; display: flex; flex-direction: column; gap: 5px; flex-shrink: 0; }
  .list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; padding-right: 4px; }
  .group { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding-right: 4px; }
  .list .group { margin-top: 4px; padding: 3px 0 1px; border-top: 1px solid var(--line); }
  .life { display: grid; grid-template-columns: 76px 1fr auto; align-items: center; gap: 7px; padding-right: 4px; }
  .life .hp { height: 5px; }
  .life .hp > i { display: block; height: 100%; background: linear-gradient(90deg, var(--good), #a8ffd8); }
  .life .hp.mid > i { background: linear-gradient(90deg, var(--amber), #ffd28a); }
  .life .hp.low > i { background: linear-gradient(90deg, var(--bad), #ff8a95); }
  .row { display: grid; grid-template-columns: 138px 1fr 40px; align-items: center; gap: 6px; }
  .row.lost .name { color: var(--dim); text-decoration: line-through; }
  .count { text-align: right; }
  .sides { display: flex; flex-direction: column; gap: 2px; }
  .side { display: flex; align-items: center; gap: 2px; }
  .cells { display: flex; flex-wrap: wrap; gap: 2px; }
  .tag { width: 9px; flex-shrink: 0; color: var(--faint); font-size: 9.5px; line-height: 1; }
  /* (les boutons du jeu ont un fond et une découpe : ici, du texte et des cases) */
  button.kicker, button.name { padding: 1px 4px; margin-left: -5px; text-align: left; letter-spacing: inherit; background: none; clip-path: none; border: 1px solid transparent; }
  button.kicker { letter-spacing: 0.18em; color: var(--accent); }
  button.fold { display: inline-flex; align-items: center; gap: 5px; }
  .arrow { display: inline-flex; }
  .arrow.folded { transform: rotate(-90deg); }
  button.name:hover:not(:disabled), button.kicker:hover:not(:disabled) { border-color: var(--line-hi); filter: none; }
  button.aimed, button.aimed:hover:not(:disabled) { border-color: #ffc850; color: #ffc850; }
  button:disabled { opacity: 1; }
  .cell { position: relative; display: block; width: 18px; height: 11px; padding: 0; overflow: hidden; clip-path: none; border: 1px solid var(--line); background: rgba(255, 255, 255, 0.05); }
  .cell i { position: absolute; inset: 0 auto 0 0; background: color-mix(in srgb, var(--good) 62%, transparent); }
  .cell.mid i { background: color-mix(in srgb, var(--amber) 75%, transparent); }
  .cell.low i { background: color-mix(in srgb, var(--bad) 85%, transparent); }
  .cell.down { border-color: color-mix(in srgb, var(--bad) 55%, transparent); background: linear-gradient(to top right, transparent 46%, var(--bad) 46% 54%, transparent 54%); }
  .cell.down i { top: auto; height: 2px; background: var(--good); }
  button.cell:hover:not(:disabled) { border-color: #fff; background: rgba(255, 255, 255, 0.16); filter: none; }
  .cell.aimed { border-color: #ffc850; box-shadow: 0 0 5px rgba(255, 200, 80, 0.75); }
  .aim { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 4px 0 0; border-top: 1px solid var(--line); }
  .aim b { color: #ffc850; }
  .aim button { padding: 1px 7px; font-size: 11px; flex-shrink: 0; }
</style>

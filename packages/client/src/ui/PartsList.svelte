<script lang="ts">
  // Liste des composants d'une grande unité (partsView, game/composants.ts) : points de vie de la coque et des composants, puis une case par
  // composant, sorte par sorte, côté par côté, de l'avant à l'arrière. Dans la fiche d'une unité (ui/UnitParts.svelte) et au visualiseur
  // (visualiseur/Composants.svelte), qui la posent dans une colonne (display: flex) : la liste y défile si la hauteur manque.
  import { AIM_NONE, type PartCell, type PartsView } from "../game/composants.ts";
  import { fmtHp } from "../game/unitStats.ts";
  import Icon from "./Icon.svelte";

  interface Props {
    v: PartsView;
    /** désignation montrée en doré */
    aim: number;
    /** case éclairée : le composant que la souris montre sur le modèle */
    lit?: number;
    /** clic sur une case, une sorte ou un groupe ; null : rien ne se clique */
    pick?: ((code: number) => void) | null;
    /** ce qui est détruit se clique aussi */
    downToo?: boolean;
    /** la souris est sur une case, une sorte ou un groupe (AIM_NONE : sur rien) */
    hover?: (code: number) => void;
    /** bulle du nom d'un groupe qui se clique */
    groupTip?: string;
    folded?: boolean;
  }
  let { v, aim, lit = AIM_NONE, pick = null, downToo = false, hover, groupTip = "", folded = $bindable(false) }: Props = $props();

  /** (un doigt ne survole pas : il clique) */
  function over(e: PointerEvent): void {
    const code = (e.target as Element).closest<HTMLElement>("[data-code]")?.dataset.code;
    if (e.pointerType === "mouse") hover?.(code === undefined ? AIM_NONE : Number(code));
  }
</script>

{#snippet cell(c: PartCell)}
  {#if pick}
    <button class="cell {c.state}" class:aimed={c.aimed || (downToo && aim === c.code)} class:lit={lit === c.code} data-code={c.code} disabled={c.state === "down" && !downToo} aria-label={c.tip} title={c.tip} onclick={() => pick(c.code)}><i style:width={c.frac * 100 + "%"}></i></button>
  {:else}<span class="cell {c.state}" title={c.tip}><i style:width={c.frac * 100 + "%"}></i></span>{/if}
{/snippet}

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
  <div class="list" role="group" aria-label="Composants" onpointerover={over} onpointerleave={() => hover?.(AIM_NONE)}>
    {#each v.groups as g (g.label)}
      {@const whole = pick && g.code !== AIM_NONE}
      <div class="group" data-code={whole ? g.code : undefined}>
        {#if whole}
          <button class="kicker" class:aimed={aim === g.code} disabled={!g.up && !downToo} aria-pressed={aim === g.code} title={groupTip} onclick={() => pick(g.code)}>{g.label}</button>
        {:else}<span class="kicker">{g.label}</span>{/if}
        <span class="num dim">{g.up === g.n ? g.n : `${g.up} / ${g.n}`}</span>
      </div>
      {#each g.rows as r (r.code)}
        <div class="row" class:lost={!r.up} data-code={r.code}>
          {#if pick}
            <button class="name" class:aimed={aim === r.code} disabled={!r.up && !downToo} aria-pressed={aim === r.code} title={r.tip} onclick={() => pick(r.code)}>{r.name}</button>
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

<style>
  /* (5 px à gauche : le cadre d'un nom désigné y déborde) */
  .list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; margin-left: -5px; padding: 0 4px 0 5px; }
  .group { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding-right: 4px; }
  .list .group { margin-top: 4px; padding: 3px 0 1px; border-top: 1px solid var(--line); }
  .life { display: grid; grid-template-columns: 76px 1fr auto; align-items: center; gap: 7px; padding-right: 4px; }
  .life .hp { height: 5px; background: rgba(255, 255, 255, 0.06); }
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
  button.cell:hover:not(:disabled), button.cell.lit { border-color: #fff; filter: none; }
  button.cell:hover:not(:disabled, .down), button.cell.lit:not(.down) { background: rgba(255, 255, 255, 0.16); }
  .cell.aimed { border-color: #ffc850; box-shadow: 0 0 5px rgba(255, 200, 80, 0.75); }
</style>

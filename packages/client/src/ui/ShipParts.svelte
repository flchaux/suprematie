<script lang="ts">
  // Composants du vaisseau amiral des Anciens sélectionné seul, le nôtre comme un autre : points de vie de la coque et des
  // composants, puis une case par composant, sorte par sorte (bâbord au-dessus, tribord au-dessous, de la proue à la poupe).
  // Vaisseau ennemi : une case, une sorte, toutes les armes ou la coque se cliquent, et nos tirs vont là. Calculs :
  // game/composants.ts ; simulation : sim/src/legataires/composants.rs.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { AIM_NONE, WISH_MS, aimOf, aimText, covers, partsView, shownAim, type AimWish, type PartRow } from "../game/composants.ts";
  import { fmtHp } from "../game/unitStats.ts";

  const t = $derived(ui.data?.shipParts);
  const info = $derived(ui.unitInfo?.parts ?? null);
  const id = $derived(ui.selUnits.length === 1 && ui.selUnits[0].count === 1 ? ui.selUnits[0].ids[0] : -1);
  const team = (p: number) => ui.players[p]?.team ?? p;
  /** vaisseau ennemi, et nous jouons : ses composants se visent */
  const enemy = $derived(ui.me >= 0 && ((!ui.spectator && !ui.replay) || client.demoOrders) && team(ui.unitInfo?.owner ?? ui.me) !== team(ui.me));
  const v = $derived(t && info ? partsView(t, info, enemy) : null);
  let wish = $state<AimWish | null>(null);
  const aim = $derived(info ? shownAim(aimOf(info, ui.me), wish, id, performance.now()) : AIM_NONE);
  const hull = $derived(ui.unitInfo ? Math.max(0, Math.min(1, ui.unitInfo.hp / Math.max(1, ui.unitInfo.maxHp))) : 0);
  const SIDES = ["bâbord", "tribord"];

  /** Vise `code`, ou plus rien en particulier s'il l'était déjà. */
  function pick(code: number) {
    const to = code === aim ? AIM_NONE : code;
    wish = { id, code: to, until: performance.now() + WISH_MS };
    client.aimShipPart(id, to);
  }
</script>

{#snippet life(label: string, f: number, hp: number, max: number, tip: string)}
  <div class="life" title={tip}>
    <span>{label}</span>
    <span class="hp" class:mid={f < 0.6} class:low={f < 0.3}><i style:width={f * 100 + "%"}></i></span>
    <span class="num">{fmtHp(hp, max)}</span>
  </div>
{/snippet}

{#snippet group(label: string, up: number, rows: PartRow[], code: number)}
  <div class="group">
    {#if enemy && code >= 0}
      <button class="kicker" class:aimed={aim === code} disabled={!up} aria-pressed={aim === code} title="Vos tirs visent les armes, la plus proche d'abord, jusqu'à la dernière ; un nouveau clic les répartit à nouveau." onclick={() => pick(code)}>{label}</button>
    {:else}<span class="kicker">{label}</span>{/if}
    <span class="num dim">{up} / {rows.reduce((n, r) => n + r.n, 0)}</span>
  </div>
  {#each rows as r (r.code)}
    <div class="row" class:lost={!r.up}>
      {#if enemy}
        <button class="name" class:aimed={aim === r.code} disabled={!r.up} aria-pressed={aim === r.code} title={r.tip} onclick={() => pick(r.code)}>{r.name}</button>
      {:else}<span class="name" title={r.tip}>{r.name}</span>{/if}
      <div class="sides">
        {#each r.sides as side, s (s)}
          <div class="side">
            {#if r.sides.length > 1}<span class="tag" title={SIDES[s]}>{SIDES[s][0]}</span>{/if}
            {#each side as c (c.k)}
              {#if enemy}
                <button class="cell {c.state}" class:aimed={!!t && c.state !== "down" && covers(t, aim, c.k)} disabled={c.state === "down"} aria-label={c.tip} title={c.tip} onclick={() => pick(c.code)}><i style:width={c.frac * 100 + "%"}></i></button>
              {:else}<span class="cell {c.state}" title={c.tip}><i style:width={c.frac * 100 + "%"}></i></span>{/if}
            {/each}
          </div>
        {/each}
      </div>
      <span class="num count" class:bad={!r.up} class:dim={r.up === r.n}>{r.up} / {r.n}</span>
    </div>
  {/each}
{/snippet}

{#if t && v && ui.unitInfo}
  <div class="panel parts small">
    <div class="group">
      <span class="kicker">Composants</span>
      <span class="num dim">{v.armsUp + v.systemsUp} / {t.parts.length} en service</span>
    </div>
    {@render life("Coque", hull, ui.unitInfo.hp, ui.unitInfo.maxHp, "À zéro, le vaisseau est détruit, quel que soit l'état de ses composants. Un coup se partage : la moitié pour le composant touché, l'autre pour la coque.")}
    {@render life("Composants", v.hp / Math.max(1, v.max), v.hp, v.max, "Points de vie de tous les composants en service. Ils se réparent, comme la coque, dans le lien de la Cité.")}
    <div class="list">
      {@render group("Armes", v.armsUp, v.arms, t.aimArms)}
      {@render group("Systèmes", v.systemsUp, v.systems, -1)}
    </div>
    {#if enemy}
      <div class="aim">
        {#if aim === AIM_NONE}<span class="dim">Cliquez ce que vos tirs doivent viser.</span>
        {:else}<span>Vos tirs visent : <b>{aimText(t, aim)}</b></span>{/if}
        {#if aim === AIM_NONE}<button class="icon-btn" title="Vos tirs ne visent que la coque : ses composants ne prennent rien" onclick={() => pick(t.aimHull)}>Coque seule</button>
        {:else}<button class="icon-btn" title="Vos tirs se répartissent à nouveau sur le côté du vaisseau qui leur fait face" onclick={() => pick(aim)}>Répartir</button>{/if}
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
  .row { display: grid; grid-template-columns: 128px 1fr 44px; align-items: center; gap: 6px; }
  .row.lost .name { color: var(--dim); text-decoration: line-through; }
  .count { text-align: right; }
  .sides { display: flex; flex-direction: column; gap: 2px; }
  .side { display: flex; align-items: center; gap: 2px; }
  .tag { width: 9px; color: var(--faint); font-size: 9.5px; line-height: 1; }
  /* (les boutons du jeu ont un fond et une découpe : ici, du texte et des cases) */
  button.kicker, button.name { padding: 1px 4px; margin-left: -5px; text-align: left; letter-spacing: inherit; background: none; clip-path: none; border: 1px solid transparent; }
  button.kicker { letter-spacing: 0.18em; color: var(--accent); }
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

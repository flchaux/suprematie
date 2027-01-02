<script lang="ts">
  // Armes de la Cité des Anciens (fiche de la Cité) : le canon et l'antiaérien du centre, puis chaque tourelle et
  // batterie de ses dalles, qui visent et tirent seules depuis leur dalle (sim/src/legataires/batiments.rs, `fire`) ;
  // dégâts par seconde (améliorations d'armes de la Cité comprises), portée, cibles, et celles qui tirent. Calcul :
  // game/cite.ts, `citeGuns`.
  import { ui } from "../game/state.svelte.ts";
  import { citeGuns, type CiteInfo } from "../game/cite.ts";
  import { fmtStat, fmtTiles } from "../game/unitStats.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const g = $derived(ui.data ? citeGuns(ct, ui.data, ui.unitInfo?.parts?.down) : null);
  const up = $derived((ct.gunPct?.[0] ?? 100) !== 100 || (ct.gunPct?.[1] ?? 100) !== 100);
</script>

{#if g && g.rows.length}
  <div class="guns small">
    <div class="row">
      <span class="kicker">Armes</span>
      <span class="dim" title="Dégâts par seconde de toutes les armes de la Cité, contre le sol et contre les avions{up ? ' (améliorations d\'armes de la Cité comprises)' : ''}">sol <b class="num">{fmtStat(g.ground)}</b>/s · air <b class="num">{fmtStat(g.air)}</b>/s</span>
    </div>
    {#each g.rows as r}
      <div class="gun" class:busy={r.busy} class:lost={r.down} title={r.down ? "Hors service : la Cité la répare avec son énergie" : r.slot < 0 ? "Arme du centre de la Cité" : "Arme à part entière : elle choisit sa cible et tire depuis sa dalle. Détruite, elle ne tire plus."}>
        <span class="gname">{r.name}{#if r.n > 1} <span class="num dim">× {r.n}</span>{/if}</span>
        <span class="dim">{r.ground && r.air ? "sol et air" : r.air ? "air" : "sol"}</span>
        <span class="num">{fmtStat(r.dps)}/s</span>
        <span class="num dim">{fmtTiles(r.range)}</span>
        {#if r.busy}<span class="fire">tire</span>{:else if r.down}<span class="bad">détruit</span>{/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .guns {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-top: 2px;
  }
  .gun {
    display: grid;
    grid-template-columns: 1fr auto 54px 54px 38px;
    gap: 6px;
    align-items: baseline;
    padding: 0 2px;
  }
  .gun.busy {
    background: rgba(255, 140, 90, 0.08);
  }
  .gname {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .gun.lost .gname {
    color: var(--dim);
    text-decoration: line-through;
  }
  .fire {
    color: var(--amber);
  }
</style>

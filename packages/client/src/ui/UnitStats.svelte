<script lang="ts">
  // Statistiques d'un seul type d'unité sélectionné (une unité ou plusieurs du même type) : points de vie, armes une
  // par une (dégâts, cadence, dégâts par seconde, portée, zone, cibles), vitesse, vision, radar, bouclier, catégorie
  // de cible, forces et faiblesses. Calcul et arrondis : game/unitStats.ts.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { unitStats, fmtStat, fmtSecs, fmtTiles, fmtRange, fmtShot, fmtHp } from "../game/unitStats.ts";
  import type { CiteBubble } from "../game/cite.ts";
  import Icon from "./Icon.svelte";

  let {
    kind,
    lvl = 0,
    count = 1,
    hp = -1,
    maxHp = 0,
    shield = 0,
    bubble = null,
  }: {
    kind: number;
    /** vétérance (la plus haute du groupe) : l'arme principale peut en dépendre */
    lvl?: number;
    count?: number;
    /** points de vie actuels (somme pour un groupe ; -1 : inconnus) et maximaux (0 : inconnus, ceux de la fiche) */
    hp?: number;
    maxHp?: number;
    /** bouclier personnel restant (une seule unité) */
    shield?: number;
    /** bulle de la Cité des Anciens (une seule Cité) : barre bleue sous sa barre de vie, un losange par niveau */
    bubble?: CiteBubble | null;
  } = $props();

  const d = $derived(ui.data);
  const st = $derived(d ? unitStats(d, kind, lvl) : null);
  const max = $derived(st ? Math.max(maxHp || st.hp * count, hp) : 0);
  const f = $derived(max > 0 && hp >= 0 ? Math.min(1, hp / max) : 1);
</script>

{#if st}
  <div class="ustats">
    <div class="hprow" title={count > 1 ? `Points de vie des ${count} unités, en tout · ${fmtStat(Math.max(0, hp) / count)} en moyenne par unité` : "Points de vie"}>
      <Icon name="hp" size={14} />
      <span class="hp" class:mid={f < 0.6} class:low={f < 0.3}><span style:width={f * 100 + "%"}></span></span>
      <span class="num">{hp >= 0 ? fmtHp(hp, max) : `${fmtStat(max)} PV`}</span>
      {#if count > 1}<span class="dim">en tout</span>{/if}
    </div>
    {#if bubble}
      <div class="hprow" title={`Bulle de la Cité, niveau ${bubble.level} sur 3 : elle couvre ${bubble.level === 1 ? "le premier rang" : bubble.level === 2 ? "les deux premiers rangs" : "les trois rangs"} de dalles et arrête les tirs venus du dehors.`}>
        <span class="lv">{#each [1, 2, 3] as k (k)}<i class:on={k <= bubble.level}></i>{/each}</span>
        <span class="hp sh"><span style:width={Math.min(1, bubble.hp / bubble.max) * 100 + "%"}></span></span>
        <span class="num">{bubble.hp > 0 ? fmtHp(bubble.hp, bubble.max) : "percée"}</span>
      </div>
    {/if}

    <div class="chips small">
      <span class="chip" title="Vitesse de déplacement"><Icon name="mod_fast" size={13} /><span class="num">{st.speed ? `${fmtStat(st.speed)} cases/s` : "immobile"}</span></span>
      <span class="chip" title="Vision"><Icon name="eye" size={13} /><span class="num">{fmtTiles(st.vision)}</span></span>
      {#if st.radar}<span class="chip" title="Radar : repère les unités ennemies, même dans le brouillard"><Icon name="mod_radar" size={13} /><span class="num">{fmtTiles(st.radar)}</span></span>{/if}
      {#if st.shieldR}<span class="chip" title="Bulle de bouclier : arrête les tirs venus de l'extérieur"><Icon name="mod_shield" size={13} /><span class="num">bulle {fmtTiles(st.shieldR)}</span></span>{/if}
      {#if shield > 0 && !bubble}<span class="chip" title="Bouclier restant : il encaisse les dégâts avant les points de vie"><Icon name="defense" size={13} /><span class="num">{fmtStat(shield)}</span></span>{/if}
      {#if st.cat}<span class="chip" title="Catégorie de cible : les armes ennemies y sont plus ou moins efficaces"><Icon name="mod_plate" size={13} />{st.cat}</span>{/if}
      <span class="chip" title="Milieu">{client.unitLayerName(st.u)}</span>
    </div>

    {#if st.weapons.length}
      <div class="weapons small">
        {#each st.weapons as w}
          <div class="weapon">
            <span class="wname">{w.name || w.fam || "Arme"}{#if w.count > 1}{" "}<span class="num dim">× {w.count}</span>{/if}{" "}<span class="dim">· {w.name && w.fam ? `${w.fam.toLowerCase()}, ` : ""}{w.targets}</span></span>
            <span class="wstats">
              <span class="chip" title={w.salvo > 1 ? `Salve de ${w.salvo} projectiles` : "Dégâts d'un tir"}><Icon name="attack" size={12} /><span class="num">{fmtShot(w)}</span></span>
              {#if w.spin}<span class="chip" title={`Temps entre deux tirs : lente au départ, elle accélère tant qu'elle tire (pleine cadence après ${fmtSecs(w.spin.secs)} de tir)`}><Icon name="clock" size={12} /><span class="num">{fmtSecs(w.spin.from)} → {fmtSecs(w.every)}</span></span>{:else}<span class="chip" title="Temps entre deux tirs"><Icon name="clock" size={12} /><span class="num">{fmtSecs(w.every)}</span></span>{/if}
              <span class="chip strong" title="Dégâts par seconde{w.spin ? ' une fois lancée' : ''}{w.count > 1 ? ` (les ${w.count} armes)` : ''}"><Icon name="dps" size={12} /><span class="num">{fmtStat(w.dps)}/s</span></span>
              <span class="chip" title={w.minRange ? `Portée ; ne tire pas au sol à moins de ${fmtTiles(w.minRange)}` : "Portée"}><Icon name="target" size={12} /><span class="num">{fmtRange(w.range, w.minRange)}</span></span>
              {#if w.aoe >= 0.25}<span class="chip" title="Rayon des dégâts de zone"><Icon name="ping" size={12} /><span class="num">zone {fmtTiles(w.aoe)}</span></span>{/if}
            </span>
          </div>
        {/each}
        {#if st.weapons.length > 1}<div class="total dim">Toutes armes : <b class="num">{fmtStat(st.dps)}</b> dégâts/s{#if count > 1}, <b class="num">{fmtStat(st.dps * count)}</b> pour le groupe{/if}</div>{:else if count > 1}<div class="total dim">Groupe : <b class="num">{fmtStat(st.dps * count)}</b> dégâts/s</div>{/if}
      </div>
    {:else}
      <span class="dim small">Sans arme</span>
    {/if}

    {#if st.good.length || st.bad.length}
      <div class="matchup small">
        {#if st.good.length}<span class="mg">Efficace contre {st.good.join(", ")}</span>{/if}
        {#if st.bad.length}<span class="mb">Peu efficace contre {st.bad.join(", ")}</span>{/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .ustats { display: flex; flex-direction: column; gap: 6px; min-width: 0; max-width: 440px; }
  .hprow { display: flex; align-items: center; gap: 7px; }
  .hprow .hp { flex: 1; min-width: 60px; height: 5px; display: block; background: rgba(255, 255, 255, 0.06); }
  .hprow .hp > span { display: block; height: 100%; background: linear-gradient(90deg, var(--good), #a8ffd8); box-shadow: 0 0 6px rgba(77, 255, 176, 0.5); }
  .hprow .hp.mid > span { background: linear-gradient(90deg, var(--amber), #ffd28a); }
  .hprow .hp.low > span { background: linear-gradient(90deg, var(--bad), #ff8a95); }
  .hprow .num { white-space: nowrap; }
  /* bulle de la Cité : barre bleue, un losange par niveau (à la place de l'icône de vie) */
  .hprow .hp.sh > span { background: linear-gradient(90deg, #4fb8ff, #b8e6ff); box-shadow: 0 0 6px rgba(80, 180, 255, 0.55); }
  .lv { display: flex; gap: 2px; width: 14px; justify-content: center; }
  .lv i { width: 4px; height: 4px; transform: rotate(45deg); background: rgba(120, 190, 255, 0.18); }
  .lv i.on { background: #8fd4ff; box-shadow: 0 0 4px rgba(120, 200, 255, 0.8); }
  .chips, .wstats { display: flex; flex-wrap: wrap; gap: 4px 6px; }
  .chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 6px 1px 4px; border: 1px solid var(--line); white-space: nowrap; }
  .chip :global(.ic) { color: var(--accent); opacity: 0.85; }
  .chip.strong { border-color: color-mix(in srgb, var(--accent) 45%, var(--line)); }
  .weapons { display: flex; flex-direction: column; gap: 5px; padding-top: 5px; border-top: 1px solid var(--line); }
  .weapon { display: flex; flex-direction: column; gap: 3px; }
  .wname { font-weight: 600; }
  .total b { color: var(--text, #dfe8ee); }
  .matchup { display: flex; flex-direction: column; gap: 1px; line-height: 1.4; }
  .matchup .mg { color: var(--good); }
  .matchup .mb { color: var(--bad); }
</style>

<script lang="ts">
  // Onglet « Épaves » de l'atelier des Transhumants : unités ramenées par le mécano, à réparer (moitié du coût, moitié
  // du temps, une amélioration perdue une fois sur deux) ou à supprimer. Règles : sim/src/mecano.rs.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { sprite } from "./sprites.ts";
  import Cost from "./Cost.svelte";
  import Icon from "./Icon.svelte";

  /** épave : numéro, type, vétérance, état (0 en attente, 1 demandée, 2 en réparation), avancement ‰, améliorations, coût */
  type Hulk = [number, number, number, number, number, number[], [number, number][]];
  let { shop, hulks, max, towing, tow, mecano, stash }: { shop: number; hulks: Hulk[]; max: number; towing: number; tow: number; mecano: number; stash: number[] } = $props();
  const d = $derived(ui.data);
  const stateText = ["", "attend ses composants dans la réserve", "en réparation"];
</script>

{#if d}
  <div class="hulks">
    <div class="row small"><span class="kicker">Épaves ramenées</span> <b class="num">{hulks.length} / {max}</b></div>
    <div class="row small dim">
      {#if mecano >= 0}<Icon name="close" size={12} /> Mécano détruit : l'atelier en refait un dans <span class="num">{mecano}</span> s.
      {:else}<Icon name="mod_hook" size={12} /> Le mécano tracte <span class="num">{towing} / {tow}</span> épave{tow > 1 ? "s" : ""} à la fois.{/if}
    </div>
    {#if !hulks.length}
      <div class="dim small empty">Aucune épave. Le mécano ramène celles de vos unités de combat et de vos chariots détruits.</div>
    {/if}
    {#each hulks as h (h[0])}
      {@const u = d.units[h[1]]}
      {@const fitted = h[5].filter((m) => m > 0)}
      <div class="hulk" class:busy={h[3] === 2}>
        <div class="head">
          {#if sprite("units", u.key)}<img src={sprite("units", u.key)} alt="" />{/if}
          <div class="who">
            <b>{u.name}</b>{#if h[2] > 0}<span class="vet" title="Vétérance {h[2]}">{"★".repeat(h[2])}</span>{/if}
            <div class="mods small">{#if fitted.length}{#each fitted as m}<span class="mod" title={d.mods[m]?.desc}><Icon name={d.mods[m]?.icon ?? "mod_fit"} size={11} /> {d.mods[m]?.name}</span>{/each}{:else}<span class="dim">sans amélioration</span>{/if}</div>
            {#if h[3]}<div class="small" class:dim={h[3] === 1}>{stateText[h[3]]}{#if h[3] === 2} · <span class="num">{Math.floor(h[4] / 10)} %</span>{/if}</div>{/if}
          </div>
        </div>
        {#if h[3] === 2}<div class="bar"><span style:width={h[4] / 10 + "%"}></span></div>{/if}
        <div class="acts">
          {#if h[3] === 0}
            <span class="tip">
              <button class="icon-btn small go" onclick={() => client.hulk(shop, h[0], 0)}><Icon name="mod_repair" size={13} /> Réparer</button>
              <span class="tt"><b>Réparer {u.name}</b><br />La moitié de son coût, payée par la réserve de l'atelier, en {Math.max(5, Math.round(u.build / 2))} s :<Cost cost={h[6]} have={stash} />Il ressort avec son expérience et ses améliorations{#if fitted.length}, mais une fois sur deux il en perd une{/if}.</span>
            </span>
          {:else}
            <button class="icon-btn small" title="Annuler la réparation (ce qui est payé revient à la réserve)" onclick={() => client.hulk(shop, h[0], 1)}><Icon name="close" size={13} /> Annuler</button>
          {/if}
          <button class="icon-btn small danger" title="Supprimer l'épave, sans rien récupérer" onclick={() => client.hulk(shop, h[0], 2)}><Icon name="trash" size={13} /> Supprimer</button>
        </div>
      </div>
    {/each}
  </div>
{/if}

<style>
  .hulks { display: flex; flex-direction: column; gap: 6px; }
  .empty { padding: 4px 0; }
  .hulk { border: 1px solid var(--line); padding: 6px; display: flex; flex-direction: column; gap: 5px; background: rgba(255, 255, 255, 0.02); }
  .hulk.busy { border-color: rgba(62, 240, 255, 0.45); }
  .head { display: flex; gap: 8px; align-items: flex-start; }
  .head img { width: 38px; height: 38px; object-fit: contain; }
  .who { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .vet { color: #ffc65a; margin-left: 6px; font-size: 11px; letter-spacing: 1px; }
  .mods { display: flex; flex-wrap: wrap; gap: 3px 8px; }
  .mod { display: inline-flex; align-items: center; gap: 3px; color: var(--accent); }
  .acts { display: flex; gap: 6px; flex-wrap: wrap; }
  .bar { height: 5px; background: rgba(62, 240, 255, 0.1); border: 1px solid rgba(62, 240, 255, 0.3); }
  .bar > span { display: block; height: 100%; background: linear-gradient(90deg, #1fa8d8, #63f0ff); }
  .danger { color: var(--bad); }
</style>

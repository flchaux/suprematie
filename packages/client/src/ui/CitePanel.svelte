<script lang="ts">
  // Fiche de la Cité des Anciens (sélection) : vol (décollage, le sol tremble 10 s ; vol payé en énergie ;
  // atterrissage), énergie (réserve, débit, revenu du cœur), quatre curseurs qui partagent le débit entre bouclier,
  // armes, production et recherche, réglages enregistrés, masse brûlée ou synthèse, lien, laboratoires, artefacts.
  // Calculs : game/cite.ts.
  import { ui, hasTechUI } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import { POSTES, POSTE_TIPS, PRESETS, MODE_BURN, MODE_SYNTH, moveCursor, presetOf, pct, served, type CiteInfo } from "../game/cite.ts";

  let { ct, mine }: { ct: CiteInfo; mine: boolean } = $props();
  const d = $derived(ui.data!);
  const techId = (key: string) => d.techs.findIndex((t) => t.key === key);
  const synth = $derived(hasTechUI(techId("l_synthese")));
  const preset = $derived(presetOf(ct.cursors));
  const setCursors = (v: number[]) => client.citeOrder(CITE_ACT.CURSORS, v);
  const setMode = (m: number) => client.citeOrder(CITE_ACT.MODE, [m]);
</script>

{#if ct.phase === 1 || ct.phase === 3}
  <div class="row small"><span class="kicker">{ct.phase === 1 ? "Décolle, le sol tremble" : "Se pose"}</span> <span class="num">{Math.ceil(ct.left / 20)} s</span><span class="dim"> · « Déployer » l'annule</span></div>
  <div class="upbar"><span style="width: {100 - (ct.left / 200) * 100}%"></span></div>
{:else if ct.phase === 2}
  <div class="status {ct.energie >= ct.flyE ? 'good' : 'warn'}"><span class="led"></span>{ct.energie >= ct.flyE ? `En vol : ${ct.flyE} énergie par seconde, hangars repliés` : "En vol, réserve d'énergie vide : elle va deux fois moins vite"}</div>
{/if}
{#if mine}
  <div class="cite">
    <div class="row small">
      <span class="kicker">Énergie</span>
      <span class="num">{ct.energie}<span class="dim"> / {ct.capEnergie}</span></span>
      <span class="dim" title="Le cœur produit ce revenu. La Cité dépense au plus son débit chaque seconde.">· cœur <span class="num">+{ct.core}/s</span> · débit <span class="num">{ct.debit}/s</span></span>
    </div>
    <div class="presets">
      {#each PRESETS as p, i (p.name)}
        <button class="icon-btn" class:on={preset === i} title={p.tip} onclick={() => setCursors([...p.v])}>{p.name}</button>
      {/each}
    </div>
    {#each POSTES as name, k (name)}
      <label class="poste" title={POSTE_TIPS[k]}>
        <span class="nm">{name}</span>
        <input type="range" min="0" max="1000" step="50" value={ct.cursors[k] ?? 0} onchange={(e) => setCursors(moveCursor(ct.cursors, k, +(e.currentTarget as HTMLInputElement).value))} />
        <span class="num pc">{pct(ct.cursors[k] ?? 0)} %</span>
        <span class="num use" class:short={!served(ct, k)} title="Énergie reçue et demandée la seconde passée">{ct.got[k] ?? 0}/{ct.dem[k] ?? 0}</span>
      </label>
    {/each}
    <div class="row small toggles">
      <label title="Les collecteurs remplissent la réserve de masse : la Cité peut en brûler 4 par seconde, qui donnent chacune 5 énergie.">
        <input type="checkbox" checked={(ct.mode & MODE_BURN) !== 0} onchange={(e) => setMode(((e.currentTarget as HTMLInputElement).checked ? MODE_BURN : 0) | (ct.mode & MODE_SYNTH))} />
        Brûler la masse
      </label>
      {#if synth}
        <label title="10 énergie font 1 masse, jusqu'à 5 masse par seconde.">
          <input type="checkbox" checked={(ct.mode & MODE_SYNTH) !== 0} onchange={(e) => setMode(((e.currentTarget as HTMLInputElement).checked ? MODE_SYNTH : 0) | (ct.mode & MODE_BURN))} />
          Synthèse
        </label>
      {/if}
    </div>
    <div class="row small dim">
      <span title="Autour de la Cité, vos unités rechargent leur bouclier et se réparent.">Lien <span class="num">{ct.lien}</span> cases</span>
      · <span>{ct.labs} laboratoire{ct.labs > 1 ? "s" : ""}</span>
      · <span title="Artefacts enfouis sur la carte, que seuls vos vaisseaux voient. Chacun donne de l'avance à la recherche et 5 % de production au cœur.">artefacts <span class="num">{ct.relics}</span> sur 8</span>
      {#if ct.bank > 0}· <span title="Énergie de recherche gagnée par les artefacts, versée d'abord à la recherche en cours">avance <span class="num">{ct.bank}</span></span>{/if}
    </div>
  </div>
{/if}

<style>
  .cite {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 4px;
  }
  .presets {
    display: flex;
    gap: 3px;
    flex-wrap: wrap;
  }
  .presets button {
    font-size: 11px;
    padding: 1px 6px;
  }
  .poste {
    display: grid;
    grid-template-columns: 70px 1fr 34px 52px;
    align-items: center;
    gap: 4px;
    font-size: 11px;
  }
  .poste input {
    width: 100%;
    margin: 0;
  }
  .pc,
  .use {
    text-align: right;
  }
  .use.short {
    color: var(--warn, #e0a040);
  }
  .toggles {
    gap: 10px;
  }
  .toggles label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
</style>

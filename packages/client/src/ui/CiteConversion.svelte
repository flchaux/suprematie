<script lang="ts">
  // Conversion de la Cité des Anciens (onglet Énergie de la fiche de la Cité, et fiche d'une dalle de brûleur ou de
  // synthétiseur) : un seul curseur, de « Synthèse 100 % » à gauche à « Brûlage 100 % » à droite, rien au milieu
  // (ordre CITE_ACT.CONV, de -10 à 10 dixièmes). Le côté brûlage demande un brûleur de masse, le côté synthèse un
  // synthétiseur de masse ; sans aucun des deux, le curseur est grisé. Débit : coût et gain par seconde au réglage, et
  // à chaque bout. Règle : sim/src/legataires/energie.rs (`convert`) ; calculs : convFlow, convRange (game/cite.ts).
  import { client } from "../game/client.ts";
  import { CITE_ACT, MASSE } from "@supreme/shared";
  import Icon from "./Icon.svelte";
  import { convFlow, convRange, rateNum, type CiteInfo, type ConvFlow } from "../game/cite.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const nb = $derived(ct.burners ?? 0);
  const ns = $derived(ct.synths ?? 0);
  const range = $derived(convRange(ct));
  const level = $derived(Math.max(-10, Math.min(10, ct.conv ?? 0)));
  const now = $derived(convFlow(ct, level));
  const burnMax = $derived(convFlow(ct, 10));
  const synthMax = $derived(convFlow(ct, -10));
  const name = (it: number) => (it === MASSE ? "masse" : "énergie");
  const text = (f: ConvFlow) => `−${rateNum(f.cost)} ${name(f.costItem)}/s, +${rateNum(f.gain)} ${name(f.gainItem)}/s`;
  /** curseur lâché : ramené à la moitié permise (l'autre moitié reste grisée) */
  const set = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const v = Math.max(range?.min ?? 0, Math.min(range?.max ?? 0, Math.round(+input.value)));
    input.value = String(v);
    client.citeOrder(CITE_ACT.CONV, [v]);
  };
  const state = $derived(level > 0 ? `Brûlage ${level * 10} %` : level < 0 ? `Synthèse ${-level * 10} %` : "Arrêt");
</script>

<div class="conv">
  <div class="row small">
    <Icon name="mod_flame" size={14} />
    <span class="kicker">Conversion</span>
    <span class="dim">brûleurs <span class="num">{nb}</span> · synthétiseurs <span class="num">{ns}</span></span>
  </div>
  <div class="set" class:off={!range} title={range ? "Vers la gauche : l'énergie fait de la masse (synthétiseurs). Vers la droite : la masse brûle en énergie (brûleurs). Au milieu : rien." : "Bâtissez un brûleur ou un synthétiseur de masse sur une dalle vide"}>
    <span class="end" class:dim={!ns}>Synthèse</span>
    <input type="range" min="-10" max="10" step="1" value={level} disabled={!range} onchange={set} />
    <span class="end" class:dim={!nb}>Brûlage</span>
  </div>
  {#if range}
    <div class="row small" title="Débit au réglage choisi : ce qui quitte le compte et ce qui y entre">
      <span class="kicker">{state}</span>
      {#if level !== 0}
        <span>coût <span class="num bad">−{rateNum(now.cost)}</span> {name(now.costItem)}/s</span>
        <span>· gain <span class="num good">+{rateNum(now.gain)}</span> {name(now.gainItem)}/s</span>
      {/if}
    </div>
    {#if nb}<div class="row small dim"><span>Brûlage 100 % : {text(burnMax)}</span></div>{/if}
    {#if ns}<div class="row small dim"><span>Synthèse 100 % : {text(synthMax)}</span></div>{/if}
    {#if level > 0 && ct.masse <= 0}
      <span class="warn small">Compte de masse vide : rien ne brûle</span>
    {:else if level > 0 && ct.energie >= ct.capEnergie}
      <span class="dim small">Réserve d'énergie pleine : les brûleurs attendent qu'elle baisse</span>
    {:else if level < 0 && ct.energie < (ct.synthRate?.[1] ?? 20)}
      <span class="warn small">Pas assez d'énergie : rien n'est synthétisé</span>
    {:else if level < 0 && ct.masse >= ct.capMasse}
      <span class="dim small">Réserve de masse pleine : les synthétiseurs attendent qu'elle baisse</span>
    {/if}
  {:else}
    <span class="dim small">Bâtissez un brûleur de masse (masse en énergie) ou un synthétiseur de masse (énergie en masse) sur une dalle vide pour régler la conversion.</span>
  {/if}
</div>

<style>
  .conv {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: 4px;
  }
  .conv .row {
    align-items: center;
    gap: 5px;
  }
  .set {
    display: grid;
    grid-template-columns: 54px 1fr 54px;
    align-items: center;
    gap: 4px;
    font-size: 11px;
  }
  .set.off {
    opacity: 0.45;
  }
  .set input {
    width: 100%;
    margin: 0;
  }
  .end:last-child {
    text-align: right;
  }
  .warn {
    color: var(--warn, #e0a040);
  }
</style>

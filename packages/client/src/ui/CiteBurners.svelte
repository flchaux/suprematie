<script lang="ts">
  // Brûleurs de masse de la Cité des Anciens (onglet Énergie de la fiche de la Cité, et fiche d'une dalle de brûleur) :
  // un réglage commun à tous les brûleurs, de 0 à 100 % de leur capacité par dixièmes (ordre CITE_ACT.BURN), et le
  // débit : masse brûlée et énergie produite par seconde, au réglage et à 100 %. Règle : sim/src/legataires/energie.rs
  // (`burn`) ; calcul : burnFlow (game/cite.ts).
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import Icon from "./Icon.svelte";
  import { burnFlow, rateNum, type CiteInfo } from "../game/cite.ts";

  let { ct }: { ct: CiteInfo } = $props();
  const n = $derived(ct.burners ?? 0);
  const level = $derived(ct.burn ?? 10);
  const now = $derived(burnFlow(ct, level));
  const full = $derived(burnFlow(ct, 10));
  const setBurn = (v: number) => client.citeOrder(CITE_ACT.BURN, [v]);
</script>

<div class="burn">
  <div class="row small">
    <Icon name="mod_flame" size={14} />
    <span class="kicker">Brûleurs de masse</span>
    <span class="num">{n}</span>
  </div>
  {#if n > 0}
    <label class="set" title="Part de la capacité des brûleurs utilisée, pour tous ensemble : 0 % n'en brûle rien">
      <span class="nm">Brûlage</span>
      <input type="range" min="0" max="10" step="1" value={level} onchange={(e) => setBurn(+(e.currentTarget as HTMLInputElement).value)} />
      <span class="num pc">{level * 10} %</span>
    </label>
    <div class="row small" title="Débit au réglage choisi : la masse quitte le compte, l'énergie y entre">
      <span>Coût <span class="num bad">−{rateNum(now.mass)}</span> masse/s</span>
      <span>· gain <span class="num good">+{rateNum(now.energy)}</span> énergie/s</span>
    </div>
    <div class="row small dim">
      <span>À 100 % : −{rateNum(full.mass)} masse/s, +{rateNum(full.energy)} énergie/s</span>
    </div>
    {#if level > 0 && ct.masse <= 0}
      <span class="warn small">Compte de masse vide : rien ne brûle</span>
    {:else if level > 0 && ct.energie >= ct.capEnergie}
      <span class="dim small">Réserve d'énergie pleine : les brûleurs attendent qu'elle baisse</span>
    {/if}
  {:else}
    <span class="dim small">Aucun brûleur : bâtissez-en un sur une dalle vide. Chacun brûle jusqu'à {ct.burnRate?.[0] ?? 3} masse par seconde, qui donnent chacune {ct.burnRate?.[1] ?? 4} énergie.</span>
  {/if}
</div>

<style>
  .burn {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: 4px;
  }
  .burn .row {
    align-items: center;
    gap: 5px;
  }
  .set {
    display: grid;
    grid-template-columns: 70px 1fr 40px;
    align-items: center;
    gap: 4px;
    font-size: 11px;
  }
  .set input {
    width: 100%;
    margin: 0;
  }
  .pc {
    text-align: right;
  }
  .warn {
    color: var(--warn, #e0a040);
  }
</style>

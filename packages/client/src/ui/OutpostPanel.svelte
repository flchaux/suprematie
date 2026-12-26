<script lang="ts">
  // Avant-poste des Anciens (fiche du bâtiment, au-dessus de sa production de collecteurs) : le compte de la Cité, qu'il
  // partage, ce qu'il y ajoute (plafond, revenu de son cœur), ses drones, sa bulle et ses améliorations (une à la fois,
  // payées au fil du chantier, annulables). Simulation : sim/src/legataires/avant_postes.rs ; calculs : game/cite.ts.
  import * as Ord from "@supreme/shared/orders.ts";
  import { client } from "../game/client.ts";
  import { ui } from "../game/state.svelte.ts";
  import FlowCost from "./FlowCost.svelte";
  import Icon from "./Icon.svelte";
  import Item from "./Item.svelte";
  import { ENERGIE, MASSE } from "@supreme/shared";
  import { DRONE_WORK, OUTPOST_UPS, droneSeconds, outpostHas, outpostUpLock, type OutpostInfo } from "../game/cite.ts";

  /** `ref` : référence du bâtiment ; `mine` : il est au joueur */
  let { o, ref, mine }: { o: OutpostInfo; ref: number; mine: boolean } = $props();
  /** compte commun, par objet (pour la couleur des prix) */
  const have = $derived.by(() => {
    const a: number[] = [];
    a[MASSE] = ui.stock[MASSE] ?? 0;
    a[ENERGIE] = ui.stock[ENERGIE] ?? 0;
    return a;
  });
  const send = (act: number, up = 0) => client.cmd(Ord.outpostOrder(act, ref, up));
  const cur = $derived(o.job ? OUTPOST_UPS[o.job - 1] : null);
</script>

<div class="outpost">
  <div class="row small">
    <span class="kicker">Compte de la Cité</span>
    <span class="dim" title="L'avant-poste et la Cité ont le même compte de masse et d'énergie. Les collecteurs plus près de lui que de la Cité et de ses relais y versent leur récolte par lui, même quand la Cité vole.">partagé par l'avant-poste</span>
  </div>
  <div class="acct">
    <span class="res"><Item id={MASSE} size={15} /><span class="good num" title="Masse de plus que le compte peut contenir grâce à lui">+{o.capMasse} de réserve</span></span>
    <span class="res"><Item id={ENERGIE} size={15} /><span class="good num" title="Énergie de plus que le compte peut contenir grâce à lui">+{o.capEnergie} de réserve</span><span class="good num" title="Énergie produite par son cœur">+{o.core}/s</span></span>
  </div>
  <span class="small" title="Drones guidés tirés seuls sur l'ennemi à 45 cases, sans la recherche Drones ; payés sur le compte de la Cité. Retenus avec les siens.">drones <span class="num">{o.drones}</span><span class="dim"> / {o.droneCap}</span>{#if o.drones < o.droneCap}<span class="dim num"> · {Math.min(100, Math.floor((o.droneWork * 100) / DRONE_WORK))} % · un toutes les {droneSeconds(o.droneRate)} s</span>{/if}</span>
  <span class="small dim" title="Les unités du joueur à cette distance sont dans le lien : leur bulle se recharge et elles se réparent.">lien : {o.lien} cases{#if o.bubbleMax > 0} · bulle {o.bubbleR} cases, <span class="num">{o.bubbleHp}/{o.bubbleMax}</span>{/if}</span>
  <div class="row small"><span class="kicker">Améliorations</span></div>
  {#if cur}
    <div class="row small"><Icon name={cur.icon} size={13} /> {cur.name} · <span class="num">{Math.ceil(Math.max(0, o.jobTicks - o.work) / 20)} s</span>
      {#if mine}<button class="icon-btn small" title="Le chantier s'arrête, ce qui en est payé revient au compte" onclick={() => send(Ord.OUTPOST_ACT.CANCEL)}><Icon name="close" size={12} /></button>{/if}
    </div>
    <div class="upbar"><span style:width={(o.jobTicks > 0 ? Math.min(1, o.work / o.jobTicks) : 0) * 100 + "%"}></span></div>
  {/if}
  <div class="ups">
    {#each OUTPOST_UPS as u (u.up)}
      {@const lock = outpostUpLock(o, u)}
      {@const done = outpostHas(o, u.up)}
      <div class="tip">
        <button class="ub" class:done class:locked={!!lock && !done} disabled={!mine || !!lock} onclick={() => send(Ord.OUTPOST_ACT.UPGRADE, u.up)}>
          <Icon name={u.icon} size={18} />
          <span class="nm">{u.name}</span>
          {#if done}<span class="ok"><Icon name="check" size={11} /></span>{/if}
        </button>
        <div class="tt">
          <b>{u.name}</b><br />
          <span class="udesc">{u.desc}</span><br />
          {#if done}<span class="good">Faite</span>{:else}{#if lock}<span class="bad">{lock}</span><br />{/if}<FlowCost cost={u.cost} secs={u.secs} have={have} />{/if}
        </div>
      </div>
    {/each}
  </div>
  {#if !outpostHas(o, 3)}<span class="dim small">Collecteurs : avec l'amélioration Hangar à collecteurs.</span>{/if}
</div>

<style>
  .outpost { display: flex; flex-direction: column; gap: 3px; margin: 4px 0; }
  .acct { display: flex; gap: 12px; font-size: 12px; }
  .res { display: inline-flex; align-items: center; gap: 4px; }
  .ups { display: grid; grid-template-columns: repeat(5, 62px); gap: 3px; }
  .ub { position: relative; width: 62px; height: 52px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 2px; }
  .nm { font-size: 9.5px; line-height: 1.05; text-align: center; }
  .ub.done { border-color: var(--good); }
  .ub.locked { opacity: 0.6; }
  .ok { position: absolute; top: 2px; right: 3px; color: var(--good); }
  .udesc { display: block; max-width: 300px; line-height: 1.4; }
</style>

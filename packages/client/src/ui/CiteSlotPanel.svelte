<script lang="ts">
  // Fiche d'une dalle de la Cité des Anciens (sous-sélection, ouverte à gauche de la fiche de la Cité par
  // SubPanel.svelte). Dalle vide : les bâtiments à choisir (SLOT_KINDS ; ceux dont la recherche manque ou qui sont déjà
  // au nombre permis restent grisés, avec la raison). En chantier : l'avancement et l'annulation. Bâtie : son
  // bâtiment et la démolition. Calculs : game/cite.ts. Ordres : CITE_ACT.BUILD et CITE_ACT.RAZE.
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import Cost from "./Cost.svelte";
  import Icon from "./Icon.svelte";
  import { canPay } from "../game/reach.ts";
  import { hasTechUI, ui } from "../game/state.svelte.ts";
  import { RAZE_SHARE, SLOT_KINDS, slotLock, slotPlace, slotState, type CiteInfo } from "../game/cite.ts";

  let { ct, index, mine }: { ct: CiteInfo; index: number; mine: boolean } = $props();
  const st = $derived(slotState(ct, index));
  const busy = $derived(ct.jobSlot >= 0);
  const have = $derived(ui.unitInfo?.mods?.reach ?? ui.stock);
  const kindOf = (k: number) => SLOT_KINDS[k - 1];
  const has = (key: string) => hasTechUI((ui.data?.techs ?? []).findIndex((t) => t.key === key));
  const techName = (key: string) => ui.data?.techs.find((t) => t.key === key)?.name ?? key;
  const build = (k: number) => client.citeOrder(CITE_ACT.BUILD, [index, k]);
  const raze = () => client.citeOrder(CITE_ACT.RAZE, [index]);
</script>

<div class="head">
  {#if st.state === "vide"}<span class="title">Dalle vide</span>{:else}<Icon name={kindOf(st.kind).icon} size={16} /> <span class="title">{kindOf(st.kind).name}</span>{/if}
</div>
<div class="row small dim">Dalle {index + 1} · {slotPlace(index + 1)}</div>
{#if st.state === "vide"}
  {#if mine}
    <span class="dim small">Choisissez le bâtiment de cette dalle.</span>
    {#each SLOT_KINDS as k (k.kind)}
      {@const lock = slotLock(ct, k, has)}
      <div class="choice">
        <button class="icon-btn" disabled={busy || !!lock || !canPay(have, k.cost) || ct.phase !== 0} title={k.desc + (k.tech && lock === "recherche manquante" ? ` Demande la recherche ${techName(k.tech)}.` : "")} onclick={() => build(k.kind)}><Icon name={k.icon} size={13} /> {k.name}</button>
        {#if lock}<span class="dim small">{lock === "recherche manquante" && k.tech ? techName(k.tech) : lock}</span>{:else}<span class="dim small">{k.secs} s</span>
          <Cost cost={k.cost} {have} />{/if}
      </div>
    {/each}
    {#if busy}<span class="dim small">Un bâtiment est déjà en chantier : un seul à la fois.</span>
    {:else if ct.phase !== 0}<span class="dim small">La Cité ne bâtit que posée.</span>{/if}
  {:else}
    <span class="dim small">Aucun bâtiment.</span>
  {/if}
{:else if st.state === "chantier"}
  <div class="row small">En chantier · <span class="num">{Math.ceil(((1 - st.done) * ct.jobTicks) / 20)} s</span></div>
  <div class="upbar"><span style:width={st.done * 100 + "%"}></span></div>
  <span class="dim small">{kindOf(st.kind).desc}</span>
  {#if mine}<button class="icon-btn" title="Le chantier s'arrête, tout son prix revient au compte" onclick={raze}><Icon name="close" size={13} /> Annuler</button>{/if}
{:else}
  <span class="dim small">{kindOf(st.kind).desc}</span>
  {#if mine}<button class="icon-btn" title="La dalle redevient vide, la moitié du prix du bâtiment revient au compte" onclick={raze}><Icon name="trash" size={13} /> Démolir <span class="dim num">+{Math.round(kindOf(st.kind).cost[0][1] * RAZE_SHARE)} masse</span></button>{/if}
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .title {
    font-size: 16px;
    color: var(--accent);
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 6px;
  }
</style>

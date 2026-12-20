<script lang="ts">
  // Dalles de la Cité des Anciens (fiche de la Cité) : une case par dalle poussée, vide, en chantier ou bâtie. La case
  // choisie montre son détail : sur une dalle vide, les bâtiments à choisir (SLOT_KINDS ; ceux dont la recherche
  // manque ou qui sont déjà au nombre permis restent grisés, avec la raison) ;
  // en chantier, l'avancement et l'annulation ; bâtie, son bâtiment et la démolition.
  // Calculs : game/cite.ts (`slotState`, `SLOT_KINDS`). Ordres : CITE_ACT.BUILD et CITE_ACT.RAZE.
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import Cost from "./Cost.svelte";
  import Icon from "./Icon.svelte";
  import { canPay } from "../game/reach.ts";
  import { hasTechUI, ui } from "../game/state.svelte.ts";
  import { RAZE_SHARE, SLOT_KINDS, slotLock, slotPlace, slotState, type CiteInfo } from "../game/cite.ts";

  let { ct, have }: { ct: CiteInfo; have: number[] } = $props();
  let picked = $state(-1);
  const states = $derived(ct.slots.map((_, i) => slotState(ct, i)));
  // dalle montrée : celle choisie, sinon la première vide
  const shown = $derived(picked >= 0 && picked < ct.slots.length ? picked : states.findIndex((s) => s.state === "vide"));
  const st = $derived(shown >= 0 ? states[shown] : null);
  const busy = $derived(ct.jobSlot >= 0);
  const kindOf = (k: number) => SLOT_KINDS[k - 1];
  const has = (key: string) => hasTechUI((ui.data?.techs ?? []).findIndex((t) => t.key === key));
  const techName = (key: string) => ui.data?.techs.find((t) => t.key === key)?.name ?? key;
  const build = (i: number, k: number) => client.citeOrder(CITE_ACT.BUILD, [i, k]);
  const raze = (i: number) => client.citeOrder(CITE_ACT.RAZE, [i]);
</script>

{#if ct.slots.length > 0}
  <div class="slots">
    <div class="row small">
      <span class="kicker">Dalles</span>
      <span class="dim">{states.filter((s) => s.state === "vide").length} vide{states.filter((s) => s.state === "vide").length > 1 ? "s" : ""} sur {ct.slots.length}</span>
    </div>
    <div class="grid">
      {#each states as s, i (i)}
        <button class="tile {s.state}" class:on={i === shown} title="Dalle {i + 1} ({slotPlace(i + 1)}) : {s.state === 'vide' ? 'vide' : kindOf(s.kind).name + (s.state === 'chantier' ? ', en chantier' : '')}" onclick={() => (picked = i)}>
          {#if s.state === "vide"}<span class="n">{i + 1}</span>{:else}<Icon name={kindOf(s.kind).icon} size={12} />{/if}
          {#if s.state === "chantier"}<span class="bar" style:width={s.done * 100 + "%"}></span>{/if}
        </button>
      {/each}
    </div>
    {#if st}
      <div class="detail">
        <div class="row small"><b>Dalle {shown + 1}</b> <span class="dim">{slotPlace(shown + 1)}</span></div>
        {#if st.state === "vide"}
          <span class="dim small">Dalle vide : choisissez ce qu'on y bâtit.</span>
          {#each SLOT_KINDS as k (k.kind)}
            {@const lock = slotLock(ct, k, has)}
            <div class="choice">
              <button class="icon-btn" disabled={busy || !!lock || !canPay(have, k.cost) || ct.phase !== 0} title={k.desc + (k.tech && lock === "recherche manquante" ? ` Demande la recherche ${techName(k.tech)}.` : "")} onclick={() => build(shown, k.kind)}><Icon name={k.icon} size={13} /> {k.name}</button>
              {#if lock}<span class="dim small">{lock === "recherche manquante" && k.tech ? techName(k.tech) : lock}</span>{:else}<span class="dim small">{k.secs} s</span>
                <Cost cost={k.cost} {have} />{/if}
            </div>
          {/each}
          {#if busy}<span class="dim small">Un bâtiment est déjà en chantier : un seul à la fois.</span>
          {:else if ct.phase !== 0}<span class="dim small">La Cité ne bâtit que posée.</span>{/if}
        {:else if st.state === "chantier"}
          <div class="row small"><Icon name={kindOf(st.kind).icon} size={13} /> {kindOf(st.kind).name} en chantier · <span class="num">{Math.ceil(((1 - st.done) * ct.jobTicks) / 20)} s</span></div>
          <div class="upbar"><span style:width={st.done * 100 + "%"}></span></div>
          <button class="icon-btn" title="Le chantier s'arrête, tout son prix revient au compte" onclick={() => raze(shown)}><Icon name="close" size={13} /> Annuler</button>
        {:else}
          <div class="row small"><Icon name={kindOf(st.kind).icon} size={13} /> <b>{kindOf(st.kind).name}</b></div>
          <span class="dim small">{kindOf(st.kind).desc}</span>
          <button class="icon-btn" title="La dalle redevient vide, la moitié du prix du bâtiment revient au compte" onclick={() => raze(shown)}><Icon name="trash" size={13} /> Démolir <span class="dim num">+{Math.round(kindOf(st.kind).cost[0][1] * RAZE_SHARE)} masse</span></button>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .slots {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 2px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    gap: 2px;
  }
  .tile {
    position: relative;
    height: 20px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10px;
    overflow: hidden;
  }
  .tile.vide {
    opacity: 0.7;
    border-style: dashed;
  }
  .tile.on {
    outline: 1px solid var(--accent, #9cf);
  }
  .tile .bar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    background: var(--good, #6c6);
  }
  .detail {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 6px;
  }
</style>

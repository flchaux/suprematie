<script lang="ts">
  // Fiche d'une dalle de la Cité des Anciens (sous-sélection, ouverte à droite de la fiche de la Cité par
  // SubPanel.svelte). Dalle vide : les bâtiments à choisir, en grille d'icônes comme la barre de construction d'un
  // ingénieur (BuildBar.svelte), prix et description en bulle (SLOT_KINDS ; ceux dont la recherche manque ou qui sont
  // déjà au nombre permis restent grisés, avec un cadenas et la raison). Plusieurs dalles peuvent être en chantier à la
  // fois : elles se partagent le poste « Production ». En chantier : l'avancement et l'annulation. Bâtie : son
  // bâtiment, ce qu'il permet (production, recherche, drones, vaisseau amiral, ou ses chiffres) et la démolition. Calculs : game/cite.ts. Ordres : CITE_ACT.BUILD et CITE_ACT.RAZE.
  import { client } from "../game/client.ts";
  import { CITE_ACT } from "@supreme/shared";
  import FlowCost from "./FlowCost.svelte";
  import Icon from "./Icon.svelte";
  import { sprite } from "./sprites.ts";
  import CiteFactory from "./CiteFactory.svelte";
  import CiteResearch from "./CiteResearch.svelte";
  import CiteDrones from "./CiteDrones.svelte";
  import CiteRings from "./CiteRings.svelte";
  import { hasTechUI, ui } from "../game/state.svelte.ts";
  import { RAZE_SHARE, SLOT_KINDS, slotHealth, slotLock, slotPlace, slotState, type CiteInfo } from "../game/cite.ts";

  let { ct, index, mine }: { ct: CiteInfo; index: number; mine: boolean } = $props();
  const st = $derived(slotState(ct, index));
  const life = $derived(slotHealth(ct, index));
  /** autres chantiers en cours sur la Cité */
  const others = $derived(ct.jobs.filter((j) => j[0] !== index).length);
  const have = $derived(ui.unitInfo?.mods?.reach ?? ui.stock);
  const kindOf = (k: number) => SLOT_KINDS[k - 1];
  const has = (key: string) => hasTechUI((ui.data?.techs ?? []).findIndex((t) => t.key === key));
  const techName = (key: string) => ui.data?.techs.find((t) => t.key === key)?.name ?? key;
  const build = (k: number) => client.citeOrder(CITE_ACT.BUILD, [index, k]);
  const raze = () => client.citeOrder(CITE_ACT.RAZE, [index]);
  /** dalles bâties de ce bâtiment sur la Cité */
  const count = (k: number) => ct.slots.filter((x) => x === k).length;
</script>

<div class="head">
  {#if st.state === "vide"}<span class="title">Dalle vide</span>{:else}<Icon name={kindOf(st.kind).icon} size={16} /> <span class="title">{kindOf(st.kind).name}</span>{/if}
</div>
<div class="row small dim">Dalle {index + 1} · {slotPlace(index + 1)}</div>
{#if st.state === "vide"}
  {#if mine}
    <span class="dim small">Choisissez le bâtiment de cette dalle.</span>
    <div class="grid">
      {#each SLOT_KINDS as k (k.kind)}
        {@const lock = slotLock(ct, k, has)}
        {@const src = sprite("buildings", k.sprite)}
        <div class="tip">
          <button class="card" class:locked={!!lock} disabled={!!lock || ct.phase !== 0} onclick={() => build(k.kind)}>
            {#if src}<img {src} alt="" />{:else}<span class="ph"><Icon name={k.icon} size={24} /></span>{/if}
            <span class="name">{k.name}</span>
            {#if lock}<span class="lock"><Icon name="lock" size={13} /></span>{/if}
          </button>
          <div class="tt">
            <b>{k.name}</b>{#if k.max}<span class="dim"> · {k.max === 1 ? "un seul" : `${k.max} au plus`}</span>{/if}<br />
            <span class="bdesc">{k.desc}</span>
            {#if lock === "recherche manquante" && k.tech}<span class="bad"><Icon name="lock" size={12} /> Recherche requise : {techName(k.tech)}</span><br />
            {:else if lock}<span class="bad"><Icon name="lock" size={12} /> {lock}</span><br />{/if}
            <FlowCost cost={k.cost} secs={k.secs} {have} />
          </div>
        </div>
      {/each}
    </div>
    {#if ct.phase !== 0}<span class="dim small">La Cité ne bâtit que posée.</span>
    {:else if others > 0}<span class="dim small">{others} autre{others > 1 ? "s" : ""} chantier{others > 1 ? "s" : ""} en cours : les chantiers se partagent le poste « Production ».</span>{/if}
  {:else}
    <span class="dim small">Aucun bâtiment.</span>
  {/if}
{:else if st.state === "chantier"}
  <div class="row small">En chantier · <span class="num">{st.left} s</span>{#if others > 0}<span class="dim"> · {others} autre{others > 1 ? "s" : ""} chantier{others > 1 ? "s" : ""}</span>{/if}</div>
  <div class="upbar"><span style:width={st.done * 100 + "%"}></span></div>
  <span class="dim small">{kindOf(st.kind).desc}</span>
  {#if mine}<button class="icon-btn" title="Le chantier s'arrête, ce qui en est payé revient au compte" onclick={raze}><Icon name="close" size={13} /> Annuler</button>{/if}
{:else}
  {#if life}
    {@const f = life.hp / life.max}
    <!-- points de vie du bâtiment (on peut le détruire), et la bulle de la Cité quand la dalle est dans son rayon -->
    <div class="hpline" title="Points de vie du bâtiment. Détruit, la dalle redevient vide."><span class="hp" class:mid={f < 0.6} class:low={f < 0.3}><span style:width={f * 100 + "%"}></span></span><span class="num small">{life.hp}/{life.max}</span></div>
    {#if life.bubble}
      {@const b = life.bubble}
      <div class="hpline" title={`Bulle de la Cité, niveau ${b.level} sur 3 : elle couvre ${b.level === 1 ? "le premier rang" : b.level === 2 ? "les deux premiers rangs" : "les trois rangs"} de dalles et arrête les tirs venus du dehors.`}>
        <span class="lv">{#each [1, 2, 3] as k (k)}<i class:on={k <= b.level}></i>{/each}</span>
        <span class="hp sh"><span style:width={(b.hp / b.max) * 100 + "%"}></span></span><span class="num small">{b.hp > 0 ? `${b.hp}/${b.max}` : "percée"}</span>
      </div>
    {:else}
      <span class="dim small">Hors de la bulle (niveau {ct.bubbleLevel ?? 1} : {(ct.bubbleLevel ?? 1) === 1 ? "premier rang de dalles seulement" : "deux premiers rangs seulement"}).</span>
    {/if}
  {/if}
  <span class="dim small">{kindOf(st.kind).desc}</span>
  {#if mine}
    <!-- ce que le bâtiment permet, commandé d'ici comme depuis la fiche de la Cité -->
    <div class="does">
      {#if st.kind === 1}<CiteFactory {have} />
      {:else if st.kind === 3}<CiteResearch {ct} />
      {:else if st.kind === 7}<CiteDrones {ct} />
      {:else if st.kind === 9}<CiteFactory {have} only="l_amiral" />
      {:else if st.kind === 2 || st.kind === 6}<span class="small">Sur la Cité : <span class="num">{count(2)}</span> tourelle{count(2) > 1 ? "s" : ""} et <span class="num">{count(6)}</span> batterie{count(6) > 1 ? "s" : ""} antiaérienne{count(6) > 1 ? "s" : ""} bâties. Elles tirent seules sur ce qui entre à portée, payées par le poste « Armes ».</span>
      {:else if st.kind === 4}<span class="small">Le cœur produit <span class="num">+{ct.core}</span> énergie par seconde ({count(4)} réacteur{count(4) > 1 ? "s" : ""}).</span>
      {:else if st.kind === 5}<span class="small">Masse <span class="num">{ct.masse}</span><span class="dim"> / {ct.capMasse}</span> ({count(5)} silo{count(5) > 1 ? "s" : ""}).</span>
      {:else if st.kind === 8}<CiteRings {ct} />
      {:else if st.kind === 10}<span class="small">Sur la Cité : <span class="num">{count(10)}</span> canon{count(10) > 1 ? "s" : ""} à longue portée. Il tire seul sur ce qui est au sol entre 12 et 55 cases, payé par le poste « Armes ».</span>{/if}
    </div>
  {/if}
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
  .does {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin: 4px 0;
  }
  /* grille de bâtiments, comme la barre de construction d'un ingénieur */
  /* les colonnes suivent la largeur de la fiche (250 px) : retour à la ligne, jamais de défilement horizontal */
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(66px, 1fr)); gap: 4px; margin: 4px 0; min-width: 0; }
  .grid > .tip { min-width: 0; }
  .card { position: relative; width: 100%; height: 70px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding: 3px 3px 4px; overflow: hidden; }
  .card img { position: absolute; top: 3px; left: 50%; transform: translateX(-50%); width: 42px; height: 42px; object-fit: contain; filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.6)); transition: transform 0.15s; }
  .card:hover:not(:disabled) img { transform: translateX(-50%) scale(1.08) translateY(-2px); }
  .ph { position: absolute; top: 12px; color: var(--accent); opacity: 0.6; }
  .name { position: relative; max-width: 100%; font-size: 10px; line-height: 1.1; text-align: center; overflow-wrap: break-word; }
  .lock { position: absolute; top: 4px; left: 4px; color: var(--amber); }
  .card.locked img { filter: grayscale(1) brightness(0.55); }
  .card:disabled { opacity: 0.62; }
  .bdesc { display: block; margin: 3px 0; line-height: 1.4; max-width: 320px; }
  .hpline { display: flex; align-items: center; gap: 6px; }
  .hpline .hp { flex: 1; display: block; height: 5px; }
  .hpline .hp > span { display: block; height: 100%; background: linear-gradient(90deg, var(--good), #a8ffd8); box-shadow: 0 0 6px rgba(77, 255, 176, 0.5); }
  .hpline .hp.mid > span { background: linear-gradient(90deg, var(--amber), #ffd28a); }
  .hpline .hp.low > span { background: linear-gradient(90deg, var(--bad), #ff8a95); }
  /* bulle de la Cité : barre bleue, un losange par niveau */
  .hpline .hp.sh > span { background: linear-gradient(90deg, #4fb8ff, #b8e6ff); box-shadow: 0 0 6px rgba(80, 180, 255, 0.55); }
  .lv { display: flex; gap: 2px; }
  .lv i { width: 6px; height: 6px; transform: rotate(45deg); background: rgba(120, 190, 255, 0.18); }
  .lv i.on { background: #8fd4ff; box-shadow: 0 0 4px rgba(120, 200, 255, 0.8); }
</style>

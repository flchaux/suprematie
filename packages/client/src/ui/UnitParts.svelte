<script lang="ts" module>
  /** cadre replié : gardé d'une sélection à l'autre */
  let lastFolded = false;
</script>

<script lang="ts">
  // Composants de la grande unité sélectionnée seule, la nôtre comme une autre (liste : ui/PartsList.svelte). Cité des Anciens : ses
  // bâtiments de dalle aussi, sauf quand la fiche d'une dalle est ouverte (ui/SubPanel.svelte). Unité ennemie : une case, une sorte, toutes
  // les armes ou la coque se cliquent, et nos tirs vont là. Calculs : game/composants.ts ; simulation : sim/src/composants.rs.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { AIM_NONE, WISH_MS, aimOf, aimText, partsOf, partsView, shownAim, type AimWish } from "../game/composants.ts";
  import PartsList from "./PartsList.svelte";

  const one = $derived(ui.selUnits.length === 1 && ui.selUnits[0].count === 1 ? ui.selUnits[0] : null);
  const id = $derived(one ? one.ids[0] : -1);
  const t = $derived(ui.data && one ? partsOf(ui.data, one.kind) : null);
  const info = $derived(ui.unitInfo?.parts ?? null);
  const cite = $derived(ui.unitInfo?.cite ?? null);
  const team = (p: number) => ui.players[p]?.team ?? p;
  /** unité ennemie, et nous jouons : ses composants se visent */
  const enemy = $derived(ui.me >= 0 && ((!ui.spectator && !ui.replay) || client.demoOrders) && team(ui.unitInfo?.owner ?? ui.me) !== team(ui.me));
  let wish = $state<AimWish | null>(null);
  const aim = $derived(info ? shownAim(aimOf(info, ui.me), wish, id, performance.now()) : AIM_NONE);
  const v = $derived(t && info && info.max.length === t.parts.length && ui.unitInfo ? partsView(t, info, { hp: ui.unitInfo.hp, max: ui.unitInfo.maxHp }, aim, enemy, cite) : null);
  let folded = $state(lastFolded);
  $effect(() => {
    lastFolded = folded;
  });

  /** Vise `code`, ou plus rien en particulier s'il l'était déjà. */
  function pick(code: number) {
    const to = code === aim ? AIM_NONE : code;
    wish = { id, code: to, until: performance.now() + WISH_MS };
    client.aimPart(id, to);
  }
</script>

{#if t && v && !(ui.sub && ui.sub.host === id)}
  <div class="panel parts small">
    <PartsList {v} {aim} pick={enemy ? pick : null} groupTip="Vos tirs visent les armes, la plus proche d'abord, jusqu'à la dernière ; un nouveau clic les répartit à nouveau." bind:folded />
    {#if enemy && (!folded || aim !== AIM_NONE)}
      <div class="aim">
        {#if aim === AIM_NONE}
          <span class="dim">Cliquez ce que vos tirs doivent viser.</span>
          <button class="icon-btn" title="Vos tirs ne visent que {t.bio ? 'le corps' : 'la coque'} : les composants ne prennent rien" onclick={() => pick(t.aimHull)}>{t.bio ? "Corps seul" : "Coque seule"}</button>
        {:else}
          <span>Vos tirs visent : <b>{aimText(t, aim, cite?.slots)}</b></span>
          <button class="icon-btn" title="Vos tirs se répartissent à nouveau sur le côté qui leur fait face" onclick={() => pick(aim)}>Répartir</button>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .parts { width: 348px; max-height: var(--fixed-panel-h); padding: 9px 6px 9px 11px; display: flex; flex-direction: column; gap: 5px; flex-shrink: 0; }
  .aim { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 4px 0 0; border-top: 1px solid var(--line); }
  .aim b { color: #ffc850; }
  .aim button { padding: 1px 7px; font-size: 11px; flex-shrink: 0; }
</style>

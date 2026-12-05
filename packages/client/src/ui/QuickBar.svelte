<script lang="ts">
  // Barre de sélection rapide, sous le panneau de droite de la barre du haut : ouvriers, commandant, usines
  // (game/quickSelect.ts). Les boutons suivent la race du joueur ; un compteur par bouton, les inactifs en ambre.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { quickButtons, type QuickButton } from "../game/quickSelect.ts";
  import { keysOf } from "../game/keys.svelte.ts";
  import { sprite } from "./sprites.ts";
  import Icon from "./Icon.svelte";

  const buttons = $derived(ui.data ? quickButtons(ui.data, ui.race) : []);
  const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  function tip(b: QuickButton, n: number, idle: number): string {
    const keys = keysOf(b.action);
    const key = keys === "—" ? "" : keys;
    if (b.id === "workers")
      return `${b.label} : ${n}${n ? `, ${plural(idle, "inactif", "inactifs")}` : ""}\nClic : les inactifs, ou tous s'il n'y en a aucun d'inactif.\nDeuxième clic : centrer la caméra sur eux.${key ? `\nRaccourci : ${key}` : ""}`;
    if (b.id === "commander")
      return `${b.label}${n > 1 ? ` (${n})` : ""}\nClic : le sélectionner.\nDeuxième clic ou double clic : centrer la caméra sur lui.${key ? `\n${key} : centrer la caméra sans changer la sélection` : ""}`;
    return `${b.label} : ${n}${n ? `, ${plural(idle, "inactive", "inactives")} (file vide)` : ""}\nClic : toutes.\nClic suivant : l'usine suivante seule, caméra centrée ; parmi les inactives s'il y en a.${key ? `\nRaccourci : ${key}` : ""}`;
  }
</script>

{#if buttons.length && ui.quick}
  <div class="quick panel" role="toolbar" aria-label="Sélection rapide">
    {#each buttons as b (b.id)}
      {@const q = ui.quick[b.id]}
      {@const src = sprite(b.cat, b.sprite)}
      <!-- mousedown sans prise de focus : Espace et Entrée restent au jeu (alerte, discussion) -->
      <button class="ghost qb" class:none={!q.n} disabled={!q.n} data-quick={b.id} title={tip(b, q.n, q.idle)} aria-label={b.label} onmousedown={(e) => e.preventDefault()} onclick={() => void client.quickSelect(b.id)}>
        {#if src}<img {src} alt="" width="24" height="24" />{:else}<Icon name={b.icon} size={18} />{/if}
        <span class="num n">{q.n}</span>
        {#if b.id !== "commander" && q.idle > 0}<span class="num idle">{q.idle}</span>{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .quick { display: flex; gap: 2px; padding: 3px 4px; }
  .qb { position: relative; display: flex; align-items: center; gap: 4px; height: 30px; padding: 0 7px 0 4px; }
  .qb img { object-fit: contain; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.7)); }
  .qb .n { font-size: 12.5px; color: var(--text); min-width: 8px; }
  .qb .idle { position: absolute; top: -3px; right: -3px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 7px; background: var(--amber); color: #120c02; font-size: 9.5px; line-height: 14px; text-align: center; font-weight: 600; pointer-events: none; }
  .qb.none { opacity: 0.45; }
</style>

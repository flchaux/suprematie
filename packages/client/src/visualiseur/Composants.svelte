<script lang="ts">
  // Cadre « Composants » du visualiseur : la liste du jeu (ui/PartsList.svelte). La souris sur une case montre le composant sur le modèle ;
  // un clic le choisit, dans la liste ou sur le modèle : le pied du cadre dit ce qu'on perd avec lui, le détruit ou le répare. Logique :
  // composants.ts ; état : cadre.svelte.ts, tenu par main.ts.
  import PartsList from "../ui/PartsList.svelte";
  import { cadre } from "./cadre.svelte.ts";
  import { EVERYTHING } from "./composants.ts";

  interface Props {
    /** choisit ce que désigne le code, ou ne choisit plus rien s'il l'était déjà */
    pick: (code: number) => void;
    hover: (code: number) => void;
    /** détruit (`lost`) ou remet en service ce que désigne le code */
    set: (code: number, lost: boolean) => void;
  }
  let { pick, hover, set }: Props = $props();
  let folded = $state(false);
</script>

{#if cadre.v}
  <section>
    <PartsList v={cadre.v} aim={cadre.aim} lit={cadre.lit} {pick} {hover} downToo bind:folded />
    {#if !folded || cadre.text}
      <footer>
        <p class:dim={!cadre.text}>{cadre.text || "Cliquez un composant, dans la liste ou sur le modèle, puis détruisez-le."}</p>
        <div class="acts">
          {#if cadre.text}<button class="nav" onclick={() => set(cadre.aim, cadre.stands)}>{cadre.stands ? "Détruire" : "Réparer"}</button>{/if}
          <button class="nav" onclick={() => set(EVERYTHING, !cadre.broken)}>{cadre.broken ? "Tout réparer" : "Tout détruire"}</button>
        </div>
      </footer>
    {/if}
  </section>
{/if}

<style>
  section { display: flex; flex-direction: column; gap: 5px; margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--line); font-size: 12px; }
  /* (reste en vue au bas de l'écran quand la liste dépasse) */
  footer { position: sticky; bottom: 0; padding: 7px 0 8px; border-top: 1px solid var(--line); background: var(--panel); }
  p { margin: 0 0 7px; min-height: 2.8em; }
  .acts { display: flex; gap: 6px; }
  .acts button { flex: 1; }
</style>

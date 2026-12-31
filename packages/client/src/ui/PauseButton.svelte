<script lang="ts">
  // Bouton de pause d'une production : une icône seule, sans texte (31 décembre 2026, demandé : « met un bouton icon, sans
  // texte »). Deux barres : mettre en pause ; triangle bleu : relancer. Le même pour tout ce qui se met en pause : machines,
  // usines, hangars de la Cité, atelier embarqué de l'Arche, nid greffé, cocon, drones des Anciens. Textes de la bulle :
  // game/pause.ts.
  import { client } from "../game/client.ts";
  import { keyOf } from "../game/keys.svelte.ts";
  import { pauseLabel, pauseTip } from "../game/pause.ts";
  import Icon from "./Icon.svelte";

  /** `what` : ce qui s'arrête ; `kept` : ce qui est gardé ; `onclick` : par défaut, la pause de la sélection, comme le
   * raccourci clavier (que la bulle donne alors) */
  let { paused, what, kept, onclick }: { paused: boolean; what: string; kept: string; onclick?: () => void } = $props();
  const tip = $derived(pauseTip(paused, what, kept, onclick ? "" : keyOf("pauseBuilding")));
</script>

<button class="icon-btn pausebtn" class:resume={paused} aria-label={pauseLabel(paused, what)} title={tip} onclick={onclick ?? (() => client.togglePauseSelected())}><Icon name={paused ? "play" : "pause"} size={14} /></button>

<style>
  /* (poussé au bout de sa ligne) */
  .pausebtn { flex-shrink: 0; margin-left: auto; padding: 3px 6px; }
  .pausebtn.resume { color: #9fc6ff; --b-line: rgba(159, 198, 255, 0.6); }
</style>

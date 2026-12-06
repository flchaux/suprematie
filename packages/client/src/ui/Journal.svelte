<script lang="ts">
  // Journal des événements : panneau à droite, sous la barre du haut ; une ligne par événement ou groupe
  // d'événements (journal.ts), la plus récente en haut. Clic sur une ligne : la caméra y va.
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import { keyOf } from "../game/keys.svelte.ts";
  import { entryText, familyOf, gameTime, placeText, type Family, type JNames } from "../game/journal.ts";
  import Icon from "./Icon.svelte";

  let filter = $state<"all" | Family>("all");
  const FILTERS: [typeof filter, string][] = [["all", "Tout"], ["combat", "Combat"], ["eco", "Économie"]];
  const ICON = { alert: "alert", warn: "alert", good: "check", info: "flag" } as const;

  const names = $derived.by((): JNames | null => {
    const d = ui.data;
    if (!d) return null;
    return {
      unit: (k) => d.units[k]?.name ?? "unité",
      building: (k) => d.buildings[k]?.name ?? "Bâtiment",
      item: (i) => d.items[i]?.name ?? "?",
      tech: (t) => d.techs[t]?.name ?? "?",
      mod: (m) => d.mods?.[m]?.name ?? "amélioration",
      player: (p) => ui.names[p] ?? "Un joueur",
      me: ui.me,
    };
  });
  /** lignes à afficher, recalculées quand le journal change (ses lignes ne sont pas réactives) */
  const rows = $derived.by(() => {
    void ui.journalVersion;
    const nm = names;
    if (!nm) return [];
    const base = client.map?.starts[Math.max(0, ui.me)] as [number, number] | undefined;
    return client.journal.entries
      .filter((e) => filter === "all" || familyOf(e.kind) === filter)
      .map((e) => ({
        id: e.id,
        sev: e.sev,
        text: entryText(e, nm),
        place: placeText(e.x, e.z, base),
        time: gameTime(e.last),
        since: e.count > 1 && e.last - e.first >= 100 ? gameTime(e.first) : "",
        x: e.x,
        z: e.z,
        go: Number.isFinite(e.x) && Number.isFinite(e.z),
      }));
  });
  function close() {
    ui.showJournal = false;
  }
</script>

<div class="journal panel" class:replay={ui.replay}>
  <div class="head">
    <span class="kicker"><Icon name="journal" size={14} /> Journal</span>
    <span class="filters">
      {#each FILTERS as [f, label]}<button class="chip" class:sel={filter === f} onclick={() => (filter = f)}>{label}</button>{/each}
    </span>
    <button class="jclose ghost icon-btn" onclick={close} title={keyOf("journal") ? `Fermer (${keyOf("journal")})` : "Fermer"}><Icon name="close" size={14} /></button>
  </div>
  <div class="list">
    {#each rows as r (r.id)}
      <button class="row {r.sev}" class:go={r.go} disabled={!r.go} onclick={() => client.lookAt(r.x, r.z)} title={r.go ? "Clic : y aller" : ""}>
        <span class="time num">{r.time}</span>
        <Icon name={ICON[r.sev]} size={13} />
        <span class="txt">{r.text}{#if r.place}<span class="place">{` · ${r.place}`}</span>{/if}{#if r.since}<span class="place">{` · depuis ${r.since}`}</span>{/if}</span>
      </button>
    {:else}
      <div class="empty dim">Rien à signaler pour l'instant.</div>
    {/each}
  </div>
</div>

<style>
  .journal { position: absolute; right: 10px; top: calc(var(--topright-h, 48px) + 8px); width: 380px; max-width: calc(100vw - 20px); max-height: calc(100vh - 292px - var(--topright-h, 48px)); min-height: 120px; display: flex; flex-direction: column; padding: 8px 8px 6px 10px; z-index: 8; font-size: 12px; }
  .journal.replay { top: calc(var(--topright-h, 48px) + 52px); max-height: calc(100vh - 336px - var(--topright-h, 48px)); }
  .head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
  .head .kicker { display: inline-flex; align-items: center; gap: 6px; }
  .filters { display: flex; gap: 3px; margin-left: auto; }
  .chip { padding: 2px 8px; font-size: 11px; }
  .chip.sel { color: var(--accent); --b-line: var(--accent); --b-bg: rgba(62, 240, 255, 0.16); }
  .jclose { padding: 3px 5px; }
  .list { overflow-y: auto; scrollbar-width: thin; display: flex; flex-direction: column; gap: 2px; padding-right: 2px; }
  .row { display: flex; align-items: flex-start; gap: 7px; width: 100%; text-align: left; padding: 4px 6px; background: rgba(255, 255, 255, 0.025); border: none; border-left: 2px solid var(--line); clip-path: none; color: var(--text); font-size: 12px; line-height: 1.35; cursor: default; }
  .row.go { cursor: pointer; }
  .row.go:hover { background: rgba(62, 240, 255, 0.09); }
  .row:disabled { opacity: 1; }
  .row :global(.ic) { flex-shrink: 0; margin-top: 2px; color: var(--accent); }
  .row.alert { border-left-color: var(--bad); }
  .row.alert :global(.ic) { color: var(--bad); }
  .row.warn { border-left-color: var(--amber); }
  .row.warn :global(.ic) { color: var(--amber); }
  .row.good { border-left-color: var(--good); }
  .row.good :global(.ic) { color: var(--good); }
  .time { flex-shrink: 0; width: 38px; color: var(--dim); font-size: 11px; margin-top: 1px; }
  .txt { min-width: 0; }
  .place { color: var(--dim); }
  .empty { padding: 10px 4px; }
</style>

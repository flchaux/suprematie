<script lang="ts">
  // Aperçu de la carte dans le salon : la carte que la simulation générera au lancement (même graine, taille, eau et
  // joueurs ; simParams), calculée dans un Worker (game/previewWorker.ts) et dessinée comme la minicarte, relief
  // ombré, avec les emplacements de départ numérotés, chacun à la couleur du joueur qui y part (startOrder, colorOrder). Un clic
  // sur un emplacement le choisit pour soi.
  import { untrack } from "svelte";
  import { simParams, startOrder, colorOrder, PLAYER_COLORS, PLAYER_COLOR_NAMES, type LobbyState } from "@supreme/shared";
  import { client } from "../game/client.ts";
  import { ui } from "../game/state.svelte.ts";
  import { parseMapInfo, type MapData } from "../render/terrain.ts";
  import { paintMap } from "../render/mapImage.ts";

  // editable : le joueur peut choisir son emplacement (partie ni lancée ni chargée)
  let { lobby, editable = false }: { lobby: LobbyState; editable?: boolean } = $props();
  /** côté de l'image (pixels) */
  const S = 320;
  let canvas = $state<HTMLCanvasElement | null>(null);
  let map = $state.raw<MapData | null>(null);
  let base: ImageData | null = null;
  let busy = $state(false);
  let failed = $state(false);
  let worker: Worker | null = null;
  let reqId = 0;
  // la carte ne dépend que de la graine, de la taille, de l'eau, de la carte dessinée et du nombre de joueurs : les équipes, les
  // emplacements choisis, les réglages des bots, la faune et le brouillard ne la changent pas
  const key = $derived(JSON.stringify([lobby.seed | 0, lobby.mapSize, lobby.water, lobby.mapId ?? 0, lobby.players.length]));

  $effect(() => {
    void key;
    busy = true;
    failed = false;
    // départs dans l'ordre de l'anneau (sans les emplacements choisis : ils sont placés au dessin)
    const params = untrack(() => simParams({ ...lobby, players: lobby.players.map((p) => ({ ...p, start: undefined })) }));
    // court délai : une graine tapée chiffre par chiffre ne relance qu'un calcul
    const t = setTimeout(() => {
      worker ??= new Worker(new URL("../game/previewWorker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e) => {
        const r = e.data as { id: number; mapInfo?: Int32Array; heights?: Uint8Array; biomes?: Uint8Array; error?: string };
        if (r.id !== reqId) return;
        busy = false;
        failed = !r.mapInfo;
        if (!r.mapInfo) return;
        const m = parseMapInfo(r.mapInfo, r.heights!, r.biomes);
        base = paintMap(m, S, true);
        map = m;
      };
      worker.postMessage({ id: ++reqId, wasmUrl: new URL("/sim.wasm", location.href).href, params });
    }, 250);
    return () => clearTimeout(t);
  });
  $effect(() => () => worker?.terminate());

  const hex = (color: number) => "#" + PLAYER_COLORS[color].toString(16).padStart(6, "0");
  const order = $derived(startOrder(lobby.players));
  /** couleur de chaque place (choisie, ou celle de son numéro) */
  const colors = $derived(colorOrder(lobby.players));
  // dessin : le fond, puis les emplacements (couleurs et choix suivent le salon sans recalculer la carte)
  $effect(() => {
    const c = canvas;
    const m = map;
    const players = lobby.players;
    const ord = order;
    const col = colors;
    if (!c || !m || !base) return;
    const g = c.getContext("2d")!;
    g.putImageData(base, 0, 0);
    g.font = "bold 11px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    players.forEach((p, i) => {
      const k = ord[i];
      const s = m.starts[k];
      if (!s) return;
      const x = (s[0] / m.w) * S;
      const y = (s[1] / m.h) * S;
      g.beginPath();
      g.arc(x, y, 9, 0, Math.PI * 2);
      g.fillStyle = hex(col[i]);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = p.slot === ui.slot ? "#fff" : "rgba(0, 0, 0, 0.75)";
      g.stroke();
      g.fillStyle = "#000";
      g.fillText(String(k + 1), x, y + 0.5);
    });
  });
  const title = $derived(
    map
      ? `Emplacements : ${lobby.players.map((p, i) => `${order[i] + 1} ${p.name} (${PLAYER_COLOR_NAMES[colors[i]].toLowerCase()}, équipe ${p.team + 1})`).join(", ")}${editable ? "\nClic sur un emplacement : y partir" : ""}`
      : "",
  );
  /** Clic sur un emplacement : le choisir pour soi (s'il est pris, les deux joueurs échangent). */
  function pick(e: MouseEvent) {
    const m = map;
    if (!editable || !m || !canvas || ui.slot < 0) return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * S;
    const y = ((e.clientY - r.top) / r.height) * S;
    let best = -1;
    let bd = 16 * 16;
    m.starts.forEach(([sx, sy], k) => {
      const d = ((sx / m.w) * S - x) ** 2 + ((sy / m.h) * S - y) ** 2;
      if (d < bd) [best, bd] = [k, d];
    });
    if (best >= 0) client.lobbyAction("setStart", { slot: ui.slot, start: best });
  }
</script>

<div class="preview" class:busy title={title}>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <canvas bind:this={canvas} width={S} height={S} class:pick={editable} onclick={pick}></canvas>
  {#if !map || busy}<span class="state">{failed ? "Aperçu indisponible" : "Génération de la carte…"}</span>{/if}
</div>
<p class="dim small cap">Aperçu calculé depuis la graine · chiffre : emplacement de départ{editable ? " (clic : y partir)" : ""}</p>

<style>
  .preview { position: relative; width: 100%; aspect-ratio: 1; background: rgba(0, 0, 0, 0.35); border: 1px solid var(--line); }
  canvas { display: block; width: 100%; height: 100%; }
  canvas.pick { cursor: pointer; }
  .preview.busy canvas { opacity: 0.55; transition: opacity 0.2s; }
  .state { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--dim); font-size: 12px; letter-spacing: 0.06em; }
  .cap { margin: 0; font-size: 11px; }
</style>

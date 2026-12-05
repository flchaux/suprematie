<script lang="ts">
  // Aperçu de la carte dans le salon : la carte que la simulation générera au lancement (même graine, taille, eau et
  // joueurs ; simParams), calculée dans un Worker (game/previewWorker.ts) et dessinée comme la minicarte, relief
  // ombré, avec le point de départ de chaque joueur à sa couleur et le numéro de son équipe.
  import { untrack } from "svelte";
  import { simParams, type LobbyState } from "@supreme/shared";
  import { parseMapInfo, type MapData } from "../render/terrain.ts";
  import { paintMap } from "../render/mapImage.ts";
  import { PLAYER_COLORS, PLAYER_COLOR_NAMES } from "../models/generator.ts";

  let { lobby }: { lobby: LobbyState } = $props();
  /** côté de l'image (pixels) */
  const S = 320;
  let canvas = $state<HTMLCanvasElement | null>(null);
  let map = $state.raw<MapData | null>(null);
  let base: ImageData | null = null;
  let busy = $state(false);
  let failed = $state(false);
  let worker: Worker | null = null;
  let reqId = 0;
  // la carte ne dépend que de la graine, de la taille, de l'eau et des joueurs (nombre, équipes) : les réglages des
  // bots, la faune et le brouillard ne la changent pas
  const key = $derived(JSON.stringify([lobby.seed | 0, lobby.mapSize, lobby.water, lobby.players.map((p) => p.team)]));

  $effect(() => {
    void key;
    busy = true;
    failed = false;
    const params = untrack(() => simParams(lobby));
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

  const hex = (slot: number) => "#" + PLAYER_COLORS[slot % 8].toString(16).padStart(6, "0");
  // dessin : le fond, puis les départs (les couleurs et les équipes suivent le salon sans recalculer la carte)
  $effect(() => {
    const c = canvas;
    const m = map;
    const players = lobby.players;
    if (!c || !m || !base) return;
    const g = c.getContext("2d")!;
    g.putImageData(base, 0, 0);
    g.font = "bold 11px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    players.forEach((p, i) => {
      const s = m.starts[i];
      if (!s) return;
      const x = (s[0] / m.w) * S;
      const y = (s[1] / m.h) * S;
      g.beginPath();
      g.arc(x, y, 9, 0, Math.PI * 2);
      g.fillStyle = hex(p.slot);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = "rgba(0, 0, 0, 0.75)";
      g.stroke();
      g.fillStyle = "#000";
      g.fillText(String(p.team + 1), x, y + 0.5);
    });
  });
  const title = $derived(
    map ? `Départs : ${lobby.players.map((p) => `${p.name} (${PLAYER_COLOR_NAMES[p.slot % 8].toLowerCase()}, équipe ${p.team + 1})`).join(", ")}` : "",
  );
</script>

<div class="preview" class:busy title={title}>
  <canvas bind:this={canvas} width={S} height={S}></canvas>
  {#if !map || busy}<span class="state">{failed ? "Aperçu indisponible" : "Génération de la carte…"}</span>{/if}
</div>
<p class="dim small cap">Aperçu calculé depuis la graine · chiffre : équipe du joueur</p>

<style>
  .preview { position: relative; width: 100%; aspect-ratio: 1; background: rgba(0, 0, 0, 0.35); border: 1px solid var(--line); }
  canvas { display: block; width: 100%; height: 100%; }
  .preview.busy canvas { opacity: 0.55; transition: opacity 0.2s; }
  .state { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: var(--dim); font-size: 12px; letter-spacing: 0.06em; }
  .cap { margin: 0; font-size: 11px; }
</style>

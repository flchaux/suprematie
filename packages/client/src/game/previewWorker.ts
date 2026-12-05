// Worker de l'aperçu de la carte dans le salon : génère la carte avec les paramètres de la partie (graine, taille,
// eau, joueurs ; protocol.ts, simParams) comme la simulation le fera au lancement, et renvoie ce que dessine la
// minicarte (relief, biomes, départs, gisements). Une simulation neuve à chaque demande ; rien n'est simulé.
import { Sim } from "@supreme/shared";

let wasm: ArrayBuffer | null = null;

onmessage = async (e: MessageEvent<{ id: number; wasmUrl: string; params: number[] }>) => {
  const { id, wasmUrl, params } = e.data;
  try {
    if (!wasm) wasm = await (await fetch(wasmUrl)).arrayBuffer();
    const sim = await Sim.load(wasm);
    sim.init(params);
    const mapInfo = sim.mapInfo();
    const heights = sim.mapHeights();
    const biomes = sim.mapBiomes();
    postMessage({ id, mapInfo, heights, biomes }, { transfer: [mapInfo.buffer, heights.buffer, biomes.buffer] });
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};

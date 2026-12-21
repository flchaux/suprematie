// Anciens : trait de transfert des collecteurs vers la Cité (render/transfer.ts ; sim/src/legataires/collecte.rs).
import { describe, it, expect } from "vitest";
import { ENERGY_PACKET, MASS_PACKET, MAX_PACKETS, PACKET_SPEED, packetHz, packets } from "../src/render/transfer.ts";

describe("transfert des collecteurs", () => {
  it("un paquet porte une quantité fixe : leur rythme suit le débit réel", () => {
    // 25 millièmes de masse par tick (0,5 par seconde) : 0,5 / MASS_PACKET paquets par seconde
    expect(packetHz(25, false)).toBeCloseTo(0.5 / MASS_PACKET, 6);
    // 400 millièmes d'énergie par tick (8 par seconde)
    expect(packetHz(400, true)).toBeCloseTo(8 / ENERGY_PACKET, 6);
    // un paquet vaut 1 masse ou 5 énergie : un paquet toutes les 2 s à 0,5 M/s, 1,6 par seconde à 8 E/s
    expect(packetHz(25, false)).toBeCloseTo(0.5, 6);
    expect(packetHz(400, true)).toBeCloseTo(1.6, 6);
    // deux fois moins de débit (deux fois plus loin) : deux fois moins de paquets
    expect(packetHz(12, false) / packetHz(24, false)).toBeCloseTo(0.5, 6);
    expect(packetHz(0, true)).toBe(0);
  });

  it("les paquets filent du collecteur à la Cité, à raison de hz par seconde", () => {
    const out = new Float32Array(MAX_PACKETS);
    const len = 20;
    const hz = 2.5;
    let total = 0;
    let frames = 0;
    for (let t = 0; t < 40; t += 0.05) {
      const n = packets(t * hz, hz, len, out);
      for (let i = 0; i < n; i++) expect(out[i]).toBeGreaterThanOrEqual(0), expect(out[i]).toBeLessThanOrEqual(1);
      total += n;
      frames++;
    }
    // en moyenne, hz × durée du trajet paquets en route
    expect(total / frames).toBeCloseTo((hz * len) / PACKET_SPEED, 0);
    expect(packets(5, 0, len, out)).toBe(0);
  });

  it("un paquet avance avec le temps", () => {
    const out = new Float32Array(MAX_PACKETS);
    packets(2.5, 2.5, 30, out);
    const a = out[0];
    packets(2.75, 2.5, 30, out);
    expect(out[0]).toBeGreaterThan(a);
  });
});

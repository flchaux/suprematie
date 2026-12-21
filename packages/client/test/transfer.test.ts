// Anciens : trait de transfert des collecteurs vers la Cité (render/transfer.ts ; sim/src/legataires/collecte.rs).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { MAX_PACKETS, PACKET_HZ, PACKET_SPEED, TRANSFER_FULL, TRANSFER_RANGE, packets, transferPm } from "../src/render/transfer.ts";

describe("transfert des collecteurs", () => {
  it("les bornes sont celles de la simulation", () => {
    const rs = readFileSync(new URL("../../../sim/src/legataires/collecte.rs", import.meta.url), "utf8");
    expect(rs).toContain(`pub const FULL_RANGE: i32 = ${TRANSFER_FULL};`);
    const lib = readFileSync(new URL("../../../sim/src/legataires.rs", import.meta.url), "utf8");
    expect(lib).toContain(`pub const BEAM_RANGE: i32 = ${TRANSFER_RANGE};`);
  });

  it("le débit est inversement proportionnel à la distance, plafonné tout près, nul au-delà de la portée", () => {
    expect(transferPm(0)).toBe(1000);
    expect(transferPm(12)).toBe(1000);
    expect(transferPm(24)).toBe(500);
    expect(transferPm(36)).toBe(333);
    expect(transferPm(48)).toBe(250);
    expect(transferPm(60)).toBe(200);
    expect(transferPm(60.1)).toBe(0);
  });

  it("les paquets filent du collecteur à la Cité, plus serrés quand le débit est fort", () => {
    const out = new Float32Array(MAX_PACKETS);
    const near = packets(10, 12, 1000, out);
    for (let i = 0; i < near; i++) expect(out[i]).toBeGreaterThanOrEqual(0), expect(out[i]).toBeLessThanOrEqual(1);
    // sur un même trait, au cinquième du débit : moins de paquets en route
    const len = 40;
    let full = 0;
    let fifth = 0;
    for (let t = 0; t < 20; t += 0.05) {
      full += packets(t, len, 1000, out);
      fifth += packets(t, len, 200, out);
    }
    expect(fifth).toBeLessThan(full / 3);
    // à plein débit, en moyenne PACKET_HZ × trajet paquets en route
    const avg = full / 400;
    expect(avg).toBeCloseTo((PACKET_HZ * len) / PACKET_SPEED, 0);
    expect(packets(5, len, 0, out)).toBe(0);
  });

  it("un paquet avance avec le temps", () => {
    const out = new Float32Array(MAX_PACKETS);
    packets(1.0, 30, 1000, out);
    const a = out[0];
    packets(1.1, 30, 1000, out);
    expect(out[0]).toBeGreaterThan(a);
  });
});

// Codes d'ordres : attribués à la main, en double dans sim/src/orders.rs (`O_…`) et packages/shared/src/orders.ts
// (`O`). Deux sessions parallèles peuvent prendre le même numéro : chacun doit rester unique, des deux côtés, et
// les deux tables doivent dire la même chose.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { O } from "../src/orders.ts";

const rust = readFileSync(new URL("../../../sim/src/orders.rs", import.meta.url), "utf8");
const rustCodes = [...rust.matchAll(/^pub const O_([A-Z0-9_]+): i32 = (\d+);/gm)].map((m) => [m[1], Number(m[2])] as const);

function duplicates(pairs: readonly (readonly [string, number])[]): string[] {
  const by = new Map<number, string[]>();
  for (const [k, v] of pairs) by.set(v, [...(by.get(v) ?? []), k]);
  return [...by].filter(([, ks]) => ks.length > 1).map(([v, ks]) => `${v} : ${ks.join(", ")}`);
}

describe("codes d'ordres", () => {
  it("chaque code est unique (Rust et TypeScript)", () => {
    expect(rustCodes.length).toBeGreaterThan(50);
    expect(duplicates(rustCodes)).toEqual([]);
    expect(duplicates(Object.entries(O))).toEqual([]);
  });

  it("les deux tables donnent le même numéro au même ordre", () => {
    const ts = O as Record<string, number>;
    const diff = rustCodes.filter(([k, v]) => k in ts && ts[k] !== v).map(([k, v]) => `${k} : Rust ${v}, TS ${ts[k]}`);
    expect(diff).toEqual([]);
  });
});

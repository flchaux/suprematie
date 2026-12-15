// Composants de l'interface (.svelte) : aucun outil de types ne les lit (packages/client/CLAUDE.md), et une erreur de
// leur script (identifiant déclaré deux fois, import manquant de syntaxe) ne se voyait qu'à la construction du client,
// donc au déploiement. Chaque composant doit compiler.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { compile } from "svelte/compiler";

const dir = new URL("../src/", import.meta.url);
const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".svelte")).sort();

describe("composants Svelte", () => {
  it("il y en a", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(files)("%s compile", (f) => {
    expect(() => compile(readFileSync(new URL(f, dir), "utf8"), { filename: f, generate: "client" })).not.toThrow();
  });

  it("une déclaration en double fait échouer la compilation", () => {
    const bad = `<script lang="ts">\n  import { GEYSER } from "../game/gas.ts";\n  const GEYSER = 250;\n</script>\n<p>{GEYSER}</p>\n`;
    expect(() => compile(bad, { filename: "x.svelte", generate: "client" })).toThrow(/already been declared/);
  });
});

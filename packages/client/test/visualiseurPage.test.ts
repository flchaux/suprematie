// La page du visualiseur (src/visualiseur/main.ts) jouée dans Node, avec un faux document et sans carte graphique : elle se charge, la
// souris et le cadre « Composants » montrent, choisissent, détruisent et réparent les composants, et le stand de tir suit.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three/webgpu";
import { AIM_NONE } from "../src/game/composants.ts";
import { EVERYTHING } from "../src/visualiseur/composants.ts";

/** Élément de la page : ce que le script en lit et y écrit. */
class FakeElement {
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  options: { value: string }[] = [];
  hidden = false;
  checked = false;
  value = "";
  textContent = "";
  clientWidth = 1000;
  clientHeight = 800;
  onchange: (() => void) | null = null;
  private html = "";
  private readonly heard: Record<string, ((e: object) => void)[]> = {};
  get innerHTML(): string {
    return this.html;
  }
  /** (comme un vrai menu : la première option est choisie) */
  set innerHTML(html: string) {
    this.html = html;
    this.options = [...html.matchAll(/<option value="([^"]*)"/g)].map((m) => ({ value: m[1] }));
    if (this.options.length) this.value = this.options[0].value;
  }
  addEventListener(type: string, f: (e: object) => void): void {
    (this.heard[type] ??= []).push(f);
  }
  fire(type: string, e: object = {}): void {
    for (const f of this.heard[type] ?? []) f({ preventDefault() {}, button: 0, pointerId: 1, pointerType: "mouse", target: null, ...e });
  }
  appendChild(): void {}
  remove(): void {}
  setPointerCapture(): void {}
  getBoundingClientRect() {
    return { left: 0, top: 0 };
  }
}

interface Props { pick: (code: number) => void; hover: (code: number) => void; set: (code: number, lost: boolean) => void }
/** ce que la page a donné au cadre et au rendu, et les sons qu'elle a joués */
const page = vi.hoisted(() => ({ props: null as unknown, image: () => {}, scene: null as unknown, eye: "", sounds: [] as string[] }));
vi.mock("three/webgpu", async (original) => {
  class WebGPURenderer {
    domElement = {};
    setPixelRatio(): void {}
    setSize(): void {}
    init(): void {}
    setAnimationLoop(image: () => void): void {
      page.image = image;
    }
    render(scene: THREE.Scene, camera: THREE.Camera): void {
      page.scene = scene;
      page.eye = camera.position.toArray().join();
      camera.updateMatrixWorld();
    }
  }
  return { ...(await original<typeof THREE>()), WebGPURenderer };
});
vi.mock("svelte", () => ({ mount: (_: unknown, o: { props: unknown }) => void (page.props = o.props) }));
vi.mock("../src/visualiseur/Composants.svelte", () => ({ default: {} }));
vi.mock("../src/render/textures.ts", async (original) => ({ ...(await original<object>()), loadModelTextures: () => {} }));
vi.mock("../src/models/scultaLoad.ts", async (original) => ({ ...(await original<object>()), loadScultaModels: () => {} }));
vi.mock("../src/audio/sound.ts", () => ({ sfx: new Proxy({}, { get: (_, name) => () => void page.sounds.push(String(name)) }) }));

const elements = new Map<string, FakeElement>();
function el(id: string): FakeElement {
  let e = elements.get(id);
  if (!e) elements.set(id, (e = new FakeElement()));
  return e;
}
const win = new FakeElement();
const address = { href: "http://jeu/visualiseur", search: "", hash: "#units/l_amiral" };
let now = 0;
let frame!: typeof import("../src/visualiseur/cadre.svelte.ts").cadre;
let props!: Props;

/** Joue `n` images d'un trentième de seconde. */
function images(n: number): void {
  for (let i = 0; i < n; i++) {
    now += 1000 / 30;
    page.image();
  }
}
function meshes(root: unknown): THREE.InstancedMesh[] {
  return (root as THREE.Object3D).children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
}
const groups = () => (page.scene as THREE.Scene).children.filter((c) => c instanceof THREE.Group);
/** La vue tourne-t-elle toute seule ? */
function turns(): boolean {
  const eye = page.eye;
  images(1);
  return page.eye !== eye;
}
/** anneaux dorés affichés (src/visualiseur/stand.ts) */
const rings = () => meshes(groups()[1].children[0])[5].count;
/** pièces du modèle qui ont disparu : réduites à presque rien à côté de son corps */
function gone(): number {
  const m = new THREE.Matrix4();
  const scale = (mesh: THREE.InstancedMesh) => (mesh.getMatrixAt(0, m), m.getMaxScaleOnAxis());
  const [body, ...pieces] = meshes(groups()[0]);
  return pieces.filter((p) => scale(p) < 0.01 * scale(body)).length;
}
const shots = () => page.sounds.filter((s) => s === "fire").length;
const slabRows = () => frame.v!.groups.flatMap((g) => g.rows).filter((r) => r.slab);
function show(hash: string): void {
  address.hash = hash;
  win.fire("hashchange");
  images(2);
}
function tick(box: FakeElement, on: boolean): void {
  box.checked = on;
  box.onchange!();
  images(2);
}
function click(x: number, y: number, slide = 0): void {
  el("view").fire("pointerdown", { clientX: x, clientY: y });
  el("view").fire("pointermove", { clientX: x + slide, clientY: y });
  el("view").fire("pointerup", { clientX: x + slide, clientY: y });
  images(2);
}

beforeAll(async () => {
  const wasm = readFileSync(new URL("../public/sim.wasm", import.meta.url));
  for (const [name, value] of Object.entries({
    $state: (v: unknown) => v,
    performance: { now: () => now },
    document: { getElementById: el, querySelectorAll: () => [] },
    window: win,
    location: address,
    history: { replaceState() {} },
    devicePixelRatio: 1,
    ResizeObserver: class { observe(): void {} },
    HTMLInputElement: class {},
    fetch: () => ({ arrayBuffer: () => wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) }),
  })) vi.stubGlobal(name, value);
  el("sound").checked = true;
  await import("../src/visualiseur/main.ts");
  frame = (await import("../src/visualiseur/cadre.svelte.ts")).cadre;
  props = page.props as Props;
  images(2);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe("page du visualiseur", () => {
  it("s'ouvre sur l'unité de son adresse, composants en service, rien de choisi", () => {
    expect([frame.v!.up, frame.v!.n, frame.aim, frame.broken, frame.text]).toEqual([38, 38, AIM_NONE, false, ""]);
    expect([rings(), gone(), el("tip").hidden, el("hintParts").hidden]).toEqual([0, 0, true, false]);
  });

  it("la souris sur la liste entoure les composants ; sur le modèle, elle en nomme un, et un clic le choisit", () => {
    const view = el("view"), tip = el("tip");
    const row = frame.v!.groups[0].rows[0];
    props.hover(row.code);
    images(1);
    expect(rings()).toBe(row.n);
    props.hover(AIM_NONE);
    images(1);
    expect(rings()).toBe(0);

    let at: [number, number] | null = null;
    for (let x = 300; x < 700 && !at; x += 20) {
      for (let y = 300; y < 500 && !at; y += 20) {
        view.fire("pointermove", { clientX: x, clientY: y });
        images(2);
        if (!tip.hidden) at = [x, y];
      }
    }
    const name = tip.textContent;
    expect([name.length > 0, rings(), frame.aim]).toEqual([true, 1, AIM_NONE]);
    expect(frame.lit).toBeGreaterThanOrEqual(0);
    click(...at!);
    expect([frame.aim, frame.stands, frame.text.startsWith(name)]).toEqual([frame.lit, true, true]);
    // la rotation automatique attend la souris venue sur un composant
    el("spin").checked = true;
    expect(turns()).toBe(false);
    view.fire("pointermove", { clientX: 2, clientY: 2 });
    images(1);
    expect([turns(), tip.hidden]).toEqual([true, true]);
    el("spin").checked = false;
    // (glisser fait tourner la vue : le choix reste)
    const aim = frame.aim;
    click(...at!, 60);
    expect(frame.aim).toBe(aim);
    view.fire("pointerleave");
    images(1);
    expect([tip.hidden, rings()]).toEqual([true, 1]);
    props.pick(aim);
    images(1);
    expect([frame.aim, rings()]).toEqual([AIM_NONE, 0]);
  });

  it("ce qui est détruit quitte le modèle et se tait au stand, jusqu'à sa réparation", () => {
    props.set(EVERYTHING, true);
    expect([frame.v!.up, frame.broken, page.sounds.at(-1)]).toEqual([0, true, "explosion"]);
    expect(gone()).toBeGreaterThan(0);
    tick(el("fire"), true);
    page.sounds.length = 0;
    images(60);
    expect([shots(), el("rangeOut").textContent]).toEqual([0, expect.stringContaining("armes hors service")]);
    props.set(EVERYTHING, false);
    images(60);
    expect(shots()).toBeGreaterThan(0);
    expect([frame.v!.up, gone(), el("rangeOut").textContent]).toEqual([38, 0, expect.not.stringContaining("(")]);
    tick(el("fire"), false);
  });

  it("une unité ordinaire et un bâtiment n'ont pas de cadre", () => {
    for (const hash of ["#units/light_tank", "#buildings/hq"]) {
      show(hash);
      expect([frame.v, el("hintParts").hidden], hash).toEqual([null, true]);
    }
  });

  it("Cité : ses deux bâtiments de dalle apparaissent quand on coche le stand, et se détruisent", () => {
    show("#units/cite");
    expect(slabRows()).toEqual([]);
    tick(el("fire"), true);
    expect(slabRows().length).toBe(2);
    const before = gone();
    const { code } = slabRows()[0];
    props.pick(code);
    props.set(code, true);
    images(1);
    expect(gone()).toBeGreaterThan(before);
    expect([slabRows().length, frame.stands, frame.text]).toEqual([1, false, expect.stringContaining("la dalle est vide")]);
    tick(el("fire"), false);
    expect([slabRows().length, frame.aim, frame.broken]).toEqual([0, AIM_NONE, false]);
  });
});

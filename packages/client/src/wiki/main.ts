// Wiki en ligne (/wiki) : guide public du jeu tiré des tables de la simulation (dataJson), avec les tableaux de
// productivité. Pages : pages.ts ; calculs : calc.ts. L'adresse garde la page (#ressource/steel) ; les réglages du
// calculateur sont gardés dans le navigateur (localStorage, facultatif).
import { Sim, RACE_INDUS, type GameData } from "@supreme/shared";
import { defaultChoice } from "./calc.ts";
import { MAKERS, SECTIONS, parseRoute, renderRoute, routeTitle, type WikiState } from "./pages.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = "wiki.state";

const sim = await Sim.load(await (await fetch(new URL("/sim.wasm", location.href).href)).arrayBuffer());
const data = JSON.parse(sim.dataJson()) as GameData;

function load(): WikiState {
  const s: WikiState = { race: RACE_INDUS, choice: defaultChoice(), target: null };
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<WikiState> | null;
    if (v && MAKERS.includes(v.race ?? -1)) s.race = v.race!;
    if (v?.choice) s.choice = { ...s.choice, ...v.choice };
  } catch {
    /* stockage indisponible : réglages par défaut */
  }
  return s;
}
const state = load();
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ race: state.race, choice: state.choice }));
  } catch {
    /* rien */
  }
}

const nav = $<HTMLElement>("nav");
nav.innerHTML = SECTIONS.map(([k, n]) => `<a href="#${k === "accueil" ? "" : k}" data-sec="${k}">${n}</a>`).join("");
const content = $<HTMLElement>("content");

function render(keepScroll = false) {
  const r = parseRoute(location.hash);
  const y = window.scrollY;
  content.innerHTML = renderRoute(data, state, r);
  document.title = routeTitle(data, r);
  const sec = "key" in r ? { ressource: "ressources", batiment: "batiments", unite: "unites" }[r.page] : r.page;
  for (const a of nav.querySelectorAll<HTMLAnchorElement>("a")) a.classList.toggle("on", a.dataset.sec === sec);
  if (keepScroll) window.scrollTo(0, y);
}

window.addEventListener("hashchange", () => {
  state.target = null;
  render();
  window.scrollTo(0, 0);
  $("menu").removeAttribute("open");
});

// réglages du calculateur : la page est redessinée à chaque changement, au même endroit
content.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  const v = Number(el.value);
  if (el.hasAttribute("data-race")) {
    state.race = MAKERS[v] ?? RACE_INDUS;
    state.choice = defaultChoice();
  } else if (el.dataset.crafter !== undefined) state.choice.crafter[Number(el.dataset.crafter)] = v;
  else if (el.hasAttribute("data-extractor")) state.choice.extractor = v;
  else if (el.hasAttribute("data-purity")) state.choice.purity = [50, 100, 200][v] ?? 100;
  else if (el.dataset.recipe !== undefined) state.choice.recipe[Number(el.dataset.recipe)] = v;
  else if (el.hasAttribute("data-target")) state.target = el.value === "" || !(v > 0) ? null : v;
  else return;
  save();
  render(true);
});

render();
$("loading").remove();

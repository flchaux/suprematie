// Contrôleur de partie, navigation : menu principal, campagnes, escarmouche. Le menu et les campagnes ne prennent pas de
// place au salon : la connexion ne s'ouvre qu'en entrant en escarmouche ou en lançant une mission.
import type { GameClient } from "./client.ts";
import { hashOf, missionRoute, ownMission, routeCampaign, routeOf, type Route, type ServerStatus } from "./route.ts";
import { ui } from "./state.svelte.ts";

export async function serverStatus(): Promise<ServerStatus | null> {
  try {
    const r = await fetch("/api/status");
    return r.ok ? ((await r.json()) as ServerStatus) : null;
  } catch {
    return null;
  }
}

/** Démarrage de la page : ouvre l'écran de l'adresse et suit les boutons Précédent et Suivant du navigateur. */
export function startNav(c: GameClient): void {
  ui.name = localStorage.getItem("supreme.name") ?? "";
  window.addEventListener("hashchange", () => {
    // une partie affichée se quitte par son menu : l'adresse reprend sa valeur
    if (ui.screen === "game" || ui.screen === "loading") setAddress(ui.route);
    else enter(c, routeOf(location.hash));
  });
  enter(c, routeOf(location.hash));
}

/** Remplace l'adresse sans changer d'écran. */
export function setAddress(r: Route): void {
  ui.route = r;
  history.replaceState(null, "", location.pathname + location.search + hashOf(r));
}

/** Va à un écran, avec une nouvelle entrée dans l'historique du navigateur. */
export function go(c: GameClient, r: Route): void {
  if (routeOf(location.hash) !== r) history.pushState(null, "", location.pathname + location.search + hashOf(r));
  enter(c, r);
}

/** Pseudo choisi dans le menu : enregistré, puis l'écran demandé s'ouvre. */
export function setName(c: GameClient, name: string): void {
  ui.name = name.trim().slice(0, 20);
  localStorage.setItem("supreme.name", ui.name);
  enter(c, ui.route);
}

/** Écran qui correspond à l'adresse, hors partie. Sans pseudo, le menu le demande d'abord. */
export function homeScreen(): "menu" | "factions" | "campaign" | "lobby" {
  return !ui.name ? "menu" : ui.route === "menu" || ui.route === "factions" || ui.route === "lobby" ? ui.route : "campaign";
}

function enter(c: GameClient, r: Route): void {
  ui.route = r;
  ui.error = "";
  ui.screen = homeScreen();
  if (ui.screen === "lobby") {
    if (!c.ws) c.connect(ui.name);
    return;
  }
  c.disconnect();
  if (ui.screen !== "campaign" && ui.screen !== "factions") return;
  // page rechargée pendant une mission : retour dans la partie
  void serverStatus().then((s) => {
    if ((ui.screen === "campaign" || ui.screen === "factions") && !c.ws && ownMission(s, ui.name)) {
      if (!routeCampaign(ui.route)) setAddress(missionRoute(s!));
      c.connect(ui.name);
    }
  });
}

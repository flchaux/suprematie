// Écrans d'accueil et leur adresse : le menu principal à la racine, la campagne et l'escarmouche (le salon) après le #.
// Sans interface ni client : testé par Node.
import type { LobbyState } from "@supreme/shared";

export type Route = "menu" | "campaign" | "lobby";

const HASH: Record<Route, string> = { menu: "", campaign: "#campagne", lobby: "#escarmouche" };

export function routeOf(hash: string): Route {
  return hash === HASH.campaign ? "campaign" : hash === HASH.lobby ? "lobby" : "menu";
}

export function hashOf(r: Route): string {
  return HASH[r];
}

/** Réponse de `/api/status` (packages/server/src/main.ts). */
export interface ServerStatus {
  lobby: LobbyState;
  game: { ended: boolean } | null;
}

export function gameRunning(s: ServerStatus | null): boolean {
  return !!s && s.lobby.running && !!s.game && !s.game.ended;
}

/** Une mission de campagne de ce joueur est en cours : la page rechargée doit y revenir. */
export function ownMission(s: ServerStatus | null, name: string): boolean {
  return gameRunning(s) && !!s!.lobby.mission && s!.lobby.players.some((p) => !p.bot && p.name === name);
}

// Écrans d'accueil et leur adresse : le menu principal à la racine ; après le #, le choix de la faction, la liste des
// missions de chaque campagne et l'escarmouche (le salon).
// Sans interface ni client : testé par Node.
import { CAMPAIGNS, campaignOf, type CampaignDef, type CampaignKey, type LobbyState } from "@supreme/shared";

export type Route = "menu" | "factions" | CampaignKey | "lobby";

const HASH: Record<Route, string> = {
  menu: "", factions: "#campagne", transhumants: "#campagne-transhumants", industriels: "#campagne-industriels", lobby: "#escarmouche",
};

export function routeOf(hash: string): Route {
  return (Object.keys(HASH) as Route[]).find((r) => hash === HASH[r]) ?? "menu";
}

export function hashOf(r: Route): string {
  return HASH[r];
}

/** Campagne dont l'écran `r` liste les missions ; null : un autre écran. */
export function routeCampaign(r: Route): CampaignDef | null {
  return CAMPAIGNS.find((c) => c.key === r) ?? null;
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

/** Écran de la campagne de la mission en cours sur le serveur. */
export function missionRoute(s: ServerStatus): Route {
  return campaignOf(s.lobby.mission!).key;
}

// Démo jouée dans le Worker (?demo=…) : on peut y prendre le contrôle d'un joueur (barre de replay, `controlPlayer`
// dans clientSim.ts). Ses ordres s'ajoutent, à son nom, à la liste du tick où ils s'exécuteront, comme en partie
// (ORDER_DELAY ticks plus tard).
import { ORDER_DELAY, pack, type Cmd } from "@supreme/shared";

/** Ajoute l'ordre `cmd` du joueur `player`, donné au tick `now`, aux ordres de la démo ; renvoie son tick d'exécution. */
export function queueDemoOrder(orders: Map<number, number[]>, now: number, player: number, cmd: Cmd): number {
  const at = now + ORDER_DELAY;
  const list = orders.get(at) ?? [];
  pack(player, cmd, list);
  orders.set(at, list);
  return at;
}

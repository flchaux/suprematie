// Expulse un joueur du salon du serveur, hôte compris (navigateur resté ouvert, par exemple), et refuse son retour
// pendant 12 h par défaut. À lancer sur la machine du serveur : la clé d'administration est dans data/admin-key.txt.
// Usage : node tools/expulser.mjs <pseudo> [--heures N | --secondes N] [--port P]
// Un redémarrage du service lève les refus (ils ne sont gardés qu'en mémoire).
import { readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const port = opt("--port") ?? process.env.PORT ?? "3060";
const hours = opt("--heures");
const secs = opt("--secondes") ?? (hours !== undefined ? String(Number(hours) * 3600) : undefined);
const name = args.join(" ").trim();
if (!name) {
  console.error("Usage : node tools/expulser.mjs <pseudo> [--heures N | --secondes N] [--port P]");
  process.exit(2);
}
const data = process.env.SUPREME_DATA ?? join(new URL("..", import.meta.url).pathname, "data");
const key = readFileSync(join(data, "admin-key.txt"), "utf8").trim();
const q = new URLSearchParams({ nom: name });
if (secs !== undefined) q.set("secondes", secs);
const r = await fetch(`http://127.0.0.1:${port}/api/admin/kick?${q}`, { method: "POST", headers: { "x-admin-key": key } });
const body = await r.json();
if (!r.ok) {
  console.error(`Refusé (${r.status}) : ${body.error}`);
  process.exit(1);
}
const left = body.lobby.players.map((p) => `${p.name}${p.host ? " (hôte)" : ""}`).join(", ") || "personne";
console.log(`${name} expulsé ; retour refusé pendant ${Math.round(body.secondes / 60)} min. Salon : ${left}.`);

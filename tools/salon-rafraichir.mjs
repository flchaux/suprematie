// Salon : un joueur qui rafraîchit sa page garde sa place et le rôle d'hôte ; un joueur parti est retiré après 15 s.
// Usage : serveur de test lancé (skill essai-navigateur, SUPREME_KEY=testkey), puis
//   node tools/salon-rafraichir.mjs <port>
const port = process.argv[2] ?? "3083";
const root = new URL("..", import.meta.url).pathname;
const { createRequire } = await import("node:module");
const WebSocket = createRequire(root + "/packages/server/package.json")("ws");
const url = `ws://127.0.0.1:${port}/ws?k=testkey`;
let last = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function open(name, token) {
  return new Promise((res) => {
    const ws = new WebSocket(url);
    ws.on("message", (d) => {
      const m = JSON.parse(d);
      if (m.t === "lobby" || m.t === "welcome") last = m.lobby;
      if (m.t === "welcome") res(ws);
    });
    ws.on("open", () => ws.send(JSON.stringify({ t: "hello", name, token, key: "testkey" })));
  });
}
const show = (l) => l.players.map((p) => `${p.slot}:${p.name}${p.host ? "*" : ""}${p.connected ? "" : "(déco)"}`).join(" ");
let fail = 0;
const check = (ok, what) => { console.log(ok ? "ok  " : "ÉCHEC", what, "—", show(last)); if (!ok) fail++; };
const A = await open("Hote", "tokenAAAAAAAA");
A.send(JSON.stringify({ t: "lobby", action: "addBot", personality: "rush" }));
await sleep(200);
const B = await open("Invite", "tokenBBBBBBBB");
await sleep(200);
check(show(last) === "0:Hote* 1:IA 1 2:Invite", "départ");
// l'hôte rafraîchit : fermeture puis retour
A.close();
await sleep(300);
check(last.players[0].name === "Hote" && last.players[0].host && !last.players[0].connected, "hôte parti : place et rôle gardés");
const A2 = await open("Hote", "tokenAAAAAAAA");
await sleep(200);
check(show(last) === "0:Hote* 1:IA 1 2:Invite", "hôte revenu : même ordre, toujours hôte");
// l'invite rafraîchit
B.close();
await sleep(300);
const B2 = await open("Invite", "tokenBBBBBBBB");
await sleep(200);
check(show(last) === "0:Hote* 1:IA 1 2:Invite", "invité revenu : même place");
// l'invité part pour de bon : retiré après 15 s
B2.close();
await sleep(16000);
check(show(last) === "0:Hote* 1:IA 1", "invité parti : retiré après le délai");
A2.close();
process.exit(fail ? 1 : 0);

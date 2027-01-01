<script lang="ts">
  import { onMount } from "svelte";
  import { BClass, RACE_NAMES, SEVE } from "@supreme/shared";
  import { ui } from "../game/state.svelte.ts";
  import { client } from "../game/client.ts";
  import TopBar from "./TopBar.svelte";
  import BuildBar from "./BuildBar.svelte";
  import Selection from "./Selection.svelte";
  import SubPanel from "./SubPanel.svelte";
  import ShipParts from "./ShipParts.svelte";
  import Upgrades from "./Upgrades.svelte";
  import Research from "./Research.svelte";
  import Stats from "./Stats.svelte";
  import Help from "./Help.svelte";
  import Recipes from "./Recipes.svelte";
  import Journal from "./Journal.svelte";
  import Admin from "./Admin.svelte";
  import Icon from "./Icon.svelte";
  import Item from "./Item.svelte";
  import SplitIcon from "./SplitIcon.svelte";
  import Campaign from "./Campaign.svelte";
  import EndReport from "./EndReport.svelte";
  import GameMenu from "./GameMenu.svelte";
  import { keyOf } from "../game/keys.svelte.ts";
  import { GS_CSS, GS_LABEL } from "../render/bottlenecks.ts";
  import { ROLE_CSS, ROLE_LABEL } from "../render/economy.ts";
  import Plans from "./Plans.svelte";
  import LayerBar from "./LayerBar.svelte";
  import { cssColor, layerDef } from "../game/layers.ts";
  import { plans } from "../game/plans.svelte.ts";
  import { placeMessages, type Box } from "../game/msgPlace.ts";

  let view: HTMLDivElement;
  let box: HTMLDivElement;
  let mini = $state<HTMLCanvasElement>();
  let bottomBar = $state<HTMLDivElement>();
  /** notifications : au-dessus des panneaux du bas, jamais sur une fiche (game/msgPlace.ts) */
  let msgPos = $state({ bottom: 252, width: 480, maxH: 400, narrow: false });
  function placeMsgs() {
    const kids = bottomBar ? ([...bottomBar.children] as HTMLElement[]) : [];
    if (!kids.length) return;
    const box = (e: HTMLElement): Box => {
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right };
    };
    const panels = kids.slice(1).filter((e) => e.offsetWidth > 0).map(box);
    const topbar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--topbar-h")) || 48;
    const p = placeMessages({ vw: window.innerWidth, vh: window.innerHeight, topbar, minimap: box(kids[0]), panels });
    if (p.bottom !== msgPos.bottom || p.width !== msgPos.width || p.maxH !== msgPos.maxH || p.narrow !== msgPos.narrow) msgPos = p;
  }
  // la fiche change de taille, apparaît ou disparaît (sélection) ; la barre du haut change de hauteur ; la fenêtre aussi
  $effect(() => {
    const bar = bottomBar;
    if (!bar) return;
    const sizes = new ResizeObserver(placeMsgs);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(bar);
      for (const k of bar.children) sizes.observe(k);
      placeMsgs();
    };
    const kids = new MutationObserver(watch);
    kids.observe(bar, { childList: true });
    const top = new MutationObserver(placeMsgs);
    top.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", placeMsgs);
    watch();
    return () => {
      sizes.disconnect();
      kids.disconnect();
      top.disconnect();
      window.removeEventListener("resize", placeMsgs);
    };
  });
  $effect(() => {
    if (mini) client.attachMinimap(mini);
  });
  /** sève (ou sels) par minute d'une frondaison ou d'une racine-puits : `cell` centièmes par case, une case en `tenths` dixièmes de seconde */
  const perMin = (cell: number, tenths: number) => Math.round((cell * 6) / Math.max(1, tenths));
  let chatText = $state("");
  let now = $state(performance.now());
  onMount(() => {
    client.attach(view, box);
    const t = setInterval(() => (now = performance.now()), 1000);
    return () => clearInterval(t);
  });
  function sendChat(e: Event) {
    e.preventDefault();
    client.chat(chatText);
    chatText = "";
    ui.chatOpen = false;
  }
  const MODE_LABEL: Record<string, [string, string]> = {
    attackMove: ["attack", "Attaque en mouvement : cliquez une destination"],
    patrol: ["patrol", "Patrouille : cliquez une destination"],
    reclaim: ["reclaim", "Recyclage : cliquez une épave ou un de vos bâtiments, ou glissez un cadre pour tout recycler dans la zone"],
    assist: ["assist", "Escorte / assistance : cliquez une unité ou un bâtiment"],
    mecanoRepair: ["mod_repair", "Réparer (mécano, sans coût) : cliquez une unité ou un bâtiment allié abîmé"],
    unload: ["unload", "Déchargement : cliquez la destination"],
    tame: ["tame", "Apprivoiser : cliquez un nid de mordeurs sauvage ; la Reine s'en approche et le charme en 30 s"],
    ferryFrom: ["ferry", "Navette : cliquez le point d'embarquement (les unités de combat qui y attendent sont prises)"],
    ferryTo: ["ferry", "Navette : cliquez le point de débarquement"],
    minesFrom: ["mine", "Champ de mines : cliquez le début du tracé"],
    minesTo: ["mine", "Champ de mines : cliquez la fin du tracé (une mine toutes les trois cases, tant qu'il en a)"],
    ping: ["ping", "Ping : cliquez le point à signaler à votre équipe, sur la carte ou la minicarte"],
    teleport: ["teleport", "Téléportation : cliquez la destination"],
    jump: ["jump", "Saut hyperespace : cliquez une balise"],
    launch: ["target", "Missile stratégique : cliquez la cible"],
    fire: ["target", "Canon orbital : cliquez la cible"],
    transfer: ["teleport", "Transfert : cliquez la plateforme d'arrivée"],
    link: ["link", "Liaison : cliquez la destination (porte, gare ou héliport, le vôtre ou celui d'un allié)"],
    armoredTrain: ["link", "Train blindé : cliquez la gare d'arrivée (la vôtre ou celle d'un allié)"],
    attackGround: ["ground", "Tir au sol : cliquez la cible"],
    build: ["production", "Construction : clic gauche pour poser (glisser pour une ligne), clic droit pour annuler"],
    copy: ["copy", "Copie : glissez un cadre sur vos bâtiments terminés, clic droit pour annuler"],
    paste: ["paste", "Plan : clic gauche pour construire (Maj : garder l'outil), clic droit pour annuler"],
  };
  const MSG_ICON: Record<string, string> = { alert: "alert", good: "check", chat: "chat", info: "flag" };
  /** notre Arche sélectionnée seule : ses améliorations */
  const arkMods = $derived(ui.me >= 0 && ui.selForeign < 0 && ui.selUnits.length === 1 && ui.unitInfo?.mods?.ark ? ui.unitInfo.mods : null);
</script>

<div class="game" class:hidden={ui.screen !== "game"}>
  <div class="view" bind:this={view}></div>
  <div class="selbox" bind:this={box}></div>
  {#if ui.screen === "game"}
    <div class="vignette"></div>
    <TopBar />
    <div class="bottom" bind:this={bottomBar}>
      <div class="panel minimap">
        <LayerBar />
        <canvas bind:this={mini} width="220" height="220"></canvas>
        {#if ui.me >= 0}<button class="pingbtn" class:on={ui.mode === "ping"} title={`Ping : signaler un point à votre équipe${keyOf("ping") ? ` (${keyOf("ping")} : sous la souris)` : ""}, ou Alt+clic`} onclick={() => (ui.mode === "ping" ? client.cancelMode() : client.setMode("ping"))}><Icon name="ping" size={15} /></button>{/if}
        <span class="corner tl"></span><span class="corner br"></span>
      </div>
      <Selection />
      <!-- composant choisi de la sélection (dalle de la Cité…) : sa fiche, à droite de celle de l'hôte -->
      <SubPanel />
      <!-- vaisseau amiral des Anciens, le nôtre ou un autre : ses composants -->
      <ShipParts />
      <!-- Arche des Transhumants : ses améliorations à la place du menu de construction (la race ne construit pas) ;
           taille fixe, comme la fiche d'une usine (son atelier embarqué produit) : le contenu défile dedans -->
      {#if arkMods}<div class="panel arkpanel"><div class="arkscroll"><Upgrades mi={arkMods} refs={ui.selUnits[0].ids} reserve /></div></div>{:else if ui.canBuild}<BuildBar />{/if}
    </div>
    {#if ui.mode}
      {@const m = MODE_LABEL[ui.mode]}
      <div class="mode panel"><Icon name={m?.[0] ?? "target"} size={15} /> {m?.[1] ?? ui.mode}{#if (ui.mode === "build" || ui.mode === "paste") && keyOf("rotate")}, {keyOf("rotate")} pour tourner{#if ui.mode === "build" && ui.data?.buildings[ui.buildKind]?.cls === BClass.Belt} (direction automatique ; {keyOf("rotate")} force la direction){/if}{/if}{#if ui.mode === "build" && ([BClass.Belt, BClass.Router, BClass.Inserter] as number[]).includes(ui.data?.buildings[ui.buildKind]?.cls ?? -1)}. Peut remplacer vos tapis{/if}{#if ui.mode === "build" && ui.grass}{@const gr = ui.grass}<b class="num nowrap" class:bad={gr.near < 0 || gr.tenths > 900}>· {#if gr.near < 0}{gr.total ? "plus d'herbe dans son périmètre" : "plus d'herbe"}{:else}{gr.total ? `herbe : ${gr.left} cases (≈ ${Math.max(1, Math.round(gr.all / 60))} min)` : `herbe à ${gr.near} cases`} · une case toutes les {Math.round(gr.tenths / 10)} s, ≈ {perMin(gr.sels > gr.seve ? gr.sels : gr.seve, gr.tenths)} {gr.sels > gr.seve ? "sels" : "sève"}/min{gr.share < 950 ? ` · part ${Math.round(gr.share / 10)} %` : ""}{/if}</b>{/if}{#if ui.mode === "build" && ui.lineCost}<b class="num nowrap linecost">· {ui.lineCost.n} {ui.data?.buildings[ui.buildKind]?.name.toLowerCase() ?? ""}{ui.lineCost.n > 1 ? "s" : ""} : {#each ui.lineCost.cost as [it, n]}<span class:bad={n > (it === SEVE ? ui.seve : ui.sels)}><Item id={it} {n} size={15} /></span>{/each}{#if ui.lineCost.pct}<span class="dim">(+{ui.lineCost.pct} %{ui.lineCost.n > 1 ? " au plus loin" : ""})</span>{/if}{#if ui.data?.buildings[ui.buildKind]?.key === "root"}{@const net = ui.lineCost.seve - (ui.lineCost.cost.find(([it]) => it === SEVE)?.[1] ?? 0)}<span class="dim">· herbe :</span> {ui.lineCost.grass} case{ui.lineCost.grass > 1 ? "s" : ""}, +{ui.lineCost.seve} sève <span class="dim">· bilan</span> <span class:good={net > 0} class:bad={net < 0}>{net > 0 ? "+" : ""}{net}</span>{/if}</b>{/if}{#if ui.mode === "build" && ui.placeWhy}<b class="nowrap bad">· {ui.placeWhy}</b>{/if}{#if plans.status && (ui.mode === "copy" || ui.mode === "paste")} <b class="num nowrap">· {plans.status}</b>{/if} <span class="key">Échap</span></div>
    {/if}
    {#if ui.partTip}
      {@const t = ui.partTip}
      <div class="bottletip panel" style:left={`${t.x + 18}px`} style:top={`${t.y + 18}px`}><b>{t.name}</b><span class="dim">Clic droit : viser ce composant</span></div>
    {/if}
    <div class="messages" class:narrow={msgPos.narrow} style:bottom={`${msgPos.bottom + (ui.chatOpen ? 44 : 0)}px`} style:width={`${msgPos.width}px`} style:max-height={`${Math.max(0, msgPos.maxH - (ui.chatOpen ? 44 : 0))}px`}>
      {#each ui.messages.filter((m) => now - m.time < 10000) as m (m.id)}
        {#if m.at}
          <!-- notification qui a un lieu : un clic y mène la caméra (game/clientView.ts, lookAt) -->
          {@const at = m.at}
          <button type="button" class="msg go {m.kind}" title="Aller à cet endroit" onclick={() => client.lookAt(at.x, at.z)}><Icon name={MSG_ICON[m.kind] ?? "flag"} size={14} /><span>{m.text}</span></button>
        {:else}
          <div class="msg {m.kind}"><Icon name={MSG_ICON[m.kind] ?? "flag"} size={14} /><span>{m.text}</span></div>
        {/if}
      {/each}
    </div>
    {#if ui.chatOpen}
      <form class="chatbox panel" onsubmit={sendChat} style:bottom={`${msgPos.bottom}px`} style:width={`${msgPos.width}px`}>
        <Icon name="chat" size={15} />
        <input bind:value={chatText} placeholder="Message à tous (Entrée)" autofocus onkeydown={(e) => e.key === "Escape" && (ui.chatOpen = false)} onblur={() => !chatText.trim() && (ui.chatOpen = false)} />
      </form>
    {/if}
    {#if ui.campaign && !ui.menuOpen}<Campaign />{/if}
    {#if ui.speed === 0 && !ui.replay && !ui.menuOpen}
      <div class="pausebar panel"><Icon name="pause" size={14} /> Partie en pause{#if ui.pausedBy}<span class="dim">&nbsp;· par {ui.pausedBy}</span>{/if}{#if client.canPause()}<button class="ghost" onclick={() => client.togglePause()}><Icon name="play" size={12} /> Reprendre{#if keyOf("pause")} <span class="key">{keyOf("pause")}</span>{/if}</button>{/if}</div>
    {/if}
    {#if ui.menuOpen}<GameMenu />{/if}
    {#if ui.waiting.length}
      <div class="waiting panel"><span class="dot"></span> En attente de : {ui.waiting.join(", ")}</div>
    {/if}
    {#if ui.showPerf}
      <div class="perfbox panel num">
        <div class="kicker">Performances {#if keyOf("perf")}<span class="key">{keyOf("perf")}</span>{/if}</div>
        <div><b>{ui.fps}</b> images/s · {ui.perf.frameMs.toFixed(1)} ms par image</div>
        <div>Rendu (processeur) : {ui.perf.cpuMs.toFixed(1)} ms</div>
        <div>Appels de dessin : {ui.perf.drawCalls} · triangles : {(ui.perf.triangles / 1000).toFixed(0)} k</div>
        <div>Particules : {ui.perf.particles} · décorations : {ui.perf.decor}</div>
        <div>Moteur : {ui.backend} · ombres {ui.gfx.shadows ? `${ui.gfx.shadowEco ? "économiques" : "fines"}, ${Math.round(ui.perf.shadowSize)} cases` : "désactivées"} · halo {ui.gfx.bloom ? "oui" : "non"} · occlusion {ui.gfx.ao !== false ? "oui" : "non"} · textures {ui.gfx.textures ? "oui" : "non"} · sol {ui.gfx.ground ? "détaillé" : "simple"}</div>
      </div>
    {/if}
    {#if ui.replay}
      <div class="replay panel">
        <span class="kicker">{ui.demo ? "Démo" : "Replay"}</span>
        {#if ui.demo && ui.demoPlayers.length}
          <!-- démo : prendre le contrôle d'un joueur (ses ordres, sa vue) ou rester spectateur -->
          <select class="control" value={ui.me} title="Joueur dont vous prenez le contrôle : vous voyez ce qu'il voit et donnez ses ordres" onchange={(e) => { const el = e.target as HTMLSelectElement; client.controlPlayer(Number(el.value)); el.blur(); }}>
            <option value={-1}>Spectateur</option>
            {#each ui.demoPlayers as p (p.slot)}
              <option value={p.slot}>{ui.names[p.slot] ?? `Joueur ${p.slot + 1}`} · {RACE_NAMES[p.race] ?? "?"}</option>
            {/each}
          </select>
        {/if}
        {#each [0, 1, 2, 4, 8, 16] as s}
          <button class:on={ui.replaySpeed === s} onclick={() => client.setReplaySpeed(s)}>{#if s === 0}<Icon name="pause" size={13} />{:else}<span class="num">×{s}</span>{/if}</button>
        {/each}
        <span class="dim num">tick {ui.tick}</span>
      </div>
    {/if}
    {#if ui.showResearch}<Research />{/if}
    {#if ui.showStats}<Stats />{/if}
    {#if ui.showHelp}<Help />{/if}
    {#if ui.showRecipes}<Recipes />{/if}
    {#if ui.showJournal && ui.me >= 0}<Journal />{/if}
    {#if ui.showAdmin}<Admin />{/if}
    {#if ui.logisticsView}
      <div class="logilegend panel">
        <span class="kicker">Vue logistique</span>
        <span><i style="background:#3f5273"></i>tapis vide</span><span><i style="background:#3fd27a"></i>fluide</span><span><i style="background:#e8c234"></i>chargé</span><span><i style="background:#ff3b2e"></i>saturé</span>
        <span class="sep"></span>
        <span><i style="background:#ff3b2e"></i>sortie bloquée</span><span><i style="background:#f0a020"></i>entrée manquante</span><span><i style="background:#b060ff"></i>énergie</span><span><i style="background:#3a9a52"></i>en marche</span>
      </div>
    {/if}
    {#if ui.logiNet && !ui.logisticsView && !ui.bottleneckView && !ui.layerShown && !ui.powerView}
      <div class="logilegend panel">
        <span class="kicker">Réseau logistique</span>
        <span><i style="background:#ffa62b"></i>relais (chantiers, usines, générateurs, améliorations)</span>
        <span><i style="background:#3fe0b8"></i>robots (machines, améliorations)</span>
        {#if ui.logiNet.bare}<span><i style="background:transparent;border:2px solid #ff4a3d"></i>sans réseau à portée <b class="num">{ui.logiNet.bare}</b></span>{/if}
      </div>
    {/if}
    {#if ui.layer === "logistics" && !ui.logiNet && !ui.powerView}
      <div class="logilegend panel"><span class="kicker">Calque logistique</span><span class="dim">Aucun relais logistique ni base de robots</span></div>
    {/if}
    {#if ui.layerShown && ui.layerLegend && (ui.layer === "ores" || ui.layer === "defense" || ui.layer === "intel")}
      {@const d = layerDef(ui.layer)}
      <div class="layerlegend panel">
        <span class="kicker">Calque : {d.name}{#if keyOf(d.action)} <span class="key">{keyOf(d.action)}</span>{/if}</span>
        {#each ui.layerLegend.rows as r}
          <span class="row" class:dim={r.zero}><i class:hatch={r.hatch} class:edge={r.edge} style:--c={cssColor(r.color)}></i><span class="lbl">{r.label}</span><b class="num">{r.value}</b></span>
        {/each}
        {#if ui.layerLegend.note}<span class="dim small note">{ui.layerLegend.note}</span>{/if}
      </div>
      {#if ui.layerTip}
        {@const t = ui.layerTip}
        <div class="bottletip panel" style:left={`${t.x + 18}px`} style:top={`${t.y + 18}px`}><b style:color={cssColor(t.color)}>{t.title}</b>{#if t.text}<span>{t.text}</span>{/if}</div>
      {/if}
    {/if}
    {#if ui.powerSel && !ui.powerView && !ui.logisticsView && !ui.bottleneckView && !ui.logiNet && !ui.layerShown}
      {@const n = ui.powerSel}
      <div class="logilegend panel">
        <span class="kicker">{n.roots ? "Réseau de racines" : "Réseau électrique"}</span>
        <span><i style:background={n.dead ? "#ff4a3d" : "#" + n.color.toString(16).padStart(6, "0")}></i>{#if n.roots}<span class="num">sève {n.prod} · sels {n.demand}&nbsp;/&nbsp;{n.cap}</span>{:else if n.dead}<b class="bad">sans production</b> <span class="num">· {n.demand}&nbsp;kW demandés</span>{:else}<span class="num">{n.demand}&nbsp;/&nbsp;{n.prod}&nbsp;kW</span>{#if n.sat < 1024}<b class="bad num">&nbsp;· {Math.round((n.sat / 1024) * 100)}&nbsp;% servis</b>{/if}{/if}</span>
        {#if !n.roots && !n.dead}<span class="num" class:warn={n.autonomy >= 0 && n.autonomy < 60}>{n.autonomy < 0 ? "rien ne brûle" : "autonomie " + (n.autonomy >= 120 ? Math.round(n.autonomy / 60) + " min" : n.autonomy + " s")}</span>{/if}
        <span class="sep"></span>
        <span class="num">{#if !n.roots}{n.gens} générateur{n.gens > 1 ? "s" : ""} · {/if}{n.relays} {n.roots ? "racine" : "relais"}{n.roots && n.relays > 1 ? "s" : ""} · {n.machines} {n.roots ? "organe" : "machine"}{n.machines > 1 ? "s" : ""}{#if n.belts} · {n.belts} case{n.belts > 1 ? "s" : ""} de tapis{/if}</span>
      </div>
    {/if}
    {#if ui.bottleneckView || ui.layer === "economy"}
      {@const eco = !ui.bottleneckView}
      {@const action = eco ? "economyLayer" : "bottleneckView"}
      <div class="bottlelegend panel" class:shift={ui.powerView}>
        <span class="kicker">{eco ? "Calque : Économie" : "Calque des goulots"}{#if keyOf(action)} <span class="key">{keyOf(action)}</span>{/if}</span>
        {#each GS_LABEL as label, k}
          <span class="row" class:dim={!ui.bottleCounts[k]}><i style:background={GS_CSS[k]}></i>{label}<b class="num">{ui.bottleCounts[k] ?? 0}</b></span>
        {/each}
        <span class="dim small">Machines dans la zone vue</span>
        {#if eco}
          <span class="sep"></span>
          {#each ROLE_LABEL as label, k}
            <span class="row"><i style:background={ROLE_CSS[k]}></i>{label}</span>
          {/each}
          <span class="dim small">Autres joueurs : leur couleur, assombrie</span>
          <span class="dim small">Icône : production en cours</span>
          {#if ui.race === 1 || ui.spectator}
            <span class="dim small">Souche : <span class="good">+production</span> et <span class="bad">&minus;consommation</span> par minute, additionnées par groupe en dézoomant ; dernière ligne : eau bue par l'armée (×&nbsp;nombre d'organismes)</span>
          {/if}
          {#if ui.race === 3 || ui.spectator}
            <span class="dim small">Anciens : masse et énergie, <span class="good">+gagnées</span> et <span class="bad">&minus;dépensées</span> par minute, là où elles le sont (Cité, hangars, collecteurs, avant-postes, relais, tourelles), additionnées par groupe en dézoomant ; dernière ligne : entretien et boucliers de la flotte (×&nbsp;nombre d'unités)</span>
          {/if}
        {/if}
      </div>
      {#if ui.bottleTip}
        {@const t = ui.bottleTip}
        <div class="bottletip panel" style:left={`${t.x + 18}px`} style:top={`${t.y + 18}px`}><b>{t.name}</b><span style:color={t.color}>{t.cause}</span></div>
      {/if}
    {/if}
    {#if ui.powerView}
      {@const alive = ui.powerNets.filter((n) => !n.dead)}
      {@const dead = ui.powerNets.filter((n) => n.dead).length}
      <div class="powerlegend panel">
        <span class="kicker">{ui.race === 1 ? "Vue des racines" : "Vue électrique"}</span>
        {#each alive as n (n.id)}
          <div class="pnet">
            <i style:background={"#" + n.color.toString(16).padStart(6, "0")}></i>
            {#if n.roots}
              <span class="num">sève {n.prod} · sels {n.demand}&nbsp;/&nbsp;{n.cap}</span>
            {:else}
            <span class="num">{n.demand}&nbsp;/&nbsp;{n.prod}&nbsp;kW</span>{#if n.sat < 1024}<span class="bad">&nbsp;·&nbsp;{Math.round((n.sat / 1024) * 100)}&nbsp;%</span>{/if}<span class="dim">&nbsp;·&nbsp;</span>{#if n.autonomy < 0}<span class="dim">rien ne brûle</span>{:else}<span class:warn={n.autonomy < 60} class="num">autonomie {n.autonomy >= 120 ? Math.round(n.autonomy / 60) + " min" : n.autonomy + " s"}</span>{/if}
            {/if}
          </div>
        {:else}<span class="dim">Aucune zone alimentée</span>{/each}
        {#if ui.race === 1}
          {#if dead}<div class="pnet"><i class="deadsw"></i><span class="dim">{dead} réseau{dead > 1 ? "x" : ""} à sec (sans sève)</span></div>{/if}
          <span class="dim small">Une couleur par réseau de racines.</span>
        {:else}
        {#if dead}<div class="pnet"><i class="deadsw"></i><span class="dim">{dead} zone{dead > 1 ? "s" : ""} sans combustible ou sans générateur</span></div>{/if}
        <span class="dim small">Une couleur par réseau · consommation / production · autonomie</span>
        {/if}
      </div>
    {/if}
    {#if ui.mode === "build" && ui.data?.buildings[ui.buildKind]?.key === "splitter"}
      <div class="floorbadge panel"><span class="kicker">Sorties</span> <SplitIcon mode={ui.buildSplit} size={22} /> <b>{["gauche, avant et droite", "gauche et avant", "droite et avant"][ui.buildSplit]}</b> <span class="dim">· molette pour changer</span></div>
    {/if}
    {#if ui.mode === "build" && ui.data?.buildings[ui.buildKind]?.cls === BClass.Belt}
      <div class="floorbadge panel"><span class="kicker">Niveau</span> <b>{["Sol", "Étage 1", "Étage 2"][ui.buildFloor]}</b> <span class="dim">· molette : monter ou descendre</span></div>
    {/if}
    {#if plans.show}<Plans />{/if}
    {#if ui.gameOver}<EndReport />{/if}
  {/if}
</div>

<style>
  .game { position: fixed; inset: 0; }
  .game.hidden { visibility: hidden; }
  .view { position: absolute; inset: 0; }
  .vignette { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 50%, transparent 62%, rgba(2, 5, 9, 0.5) 100%); }
  .selbox { position: absolute; display: none; border: 1px solid var(--accent); background: rgba(62, 240, 255, 0.07); box-shadow: 0 0 12px rgba(62, 240, 255, 0.35), inset 0 0 18px rgba(62, 240, 255, 0.08); pointer-events: none; }
  .bottom { position: absolute; left: 8px; right: 8px; bottom: 8px; display: flex; gap: 8px; align-items: flex-end; pointer-events: none; }
  .bottom > :global(*) { pointer-events: auto; }
  /* taille fixe (--fixed-panel-h, ui/style.css) ; le défilement est dans .arkscroll, pas sur le panneau, dont le
     verre (::before, ::after) défilerait avec le contenu */
  .arkpanel { padding: 9px 4px 9px 11px; min-width: 0; flex-shrink: 0; width: min(600px, calc(100vw - 545px)); height: var(--fixed-panel-h); display: flex; flex-direction: column; }
  .arkscroll { flex: 1; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; padding-right: 5px; }
  @media (max-width: 1080px) { .arkpanel :global(.mods.wide) { flex-direction: column; } .arkpanel :global(.wide .opts) { flex-wrap: wrap; } }
  /* sous la rangée des calques (LayerBar) */
  .pingbtn { position: absolute; right: 8px; top: 43px; width: 26px; height: 26px; display: grid; place-items: center; padding: 0; background: rgba(5, 10, 16, 0.75); border: 1px solid var(--line); color: var(--accent); cursor: pointer; }
  .pingbtn:hover, .pingbtn.on { color: var(--amber); border-color: var(--amber); }
  .minimap { position: relative; padding: 5px; line-height: 0; flex-shrink: 0; }
  .minimap canvas { width: 220px; height: 220px; cursor: crosshair; image-rendering: pixelated; }
  .corner { position: absolute; width: 14px; height: 14px; border-color: var(--accent); border-style: solid; pointer-events: none; filter: drop-shadow(0 0 4px var(--accent)); }
  .corner.tl { top: 3px; left: 3px; border-width: 2px 0 0 2px; }
  .corner.br { bottom: 3px; right: 3px; border-width: 0 2px 2px 0; }
  .mode { position: absolute; top: calc(var(--topbar-h, 48px) + 12px); left: 50%; transform: translateX(-50%); padding: 7px 14px; display: flex; align-items: center; gap: 8px; color: var(--accent); }
  .mode :global(.key) { margin-left: 4px; }
  .nowrap { white-space: nowrap; }
  .linecost { display: inline-flex; gap: 6px; align-items: center; }
  .linecost .bad, .mode .bad { color: var(--bad); }
  /* bottom, largeur et hauteur : placeMsgs (game/msgPlace.ts) ; les plus anciens messages sont coupés en haut */
  .messages { position: absolute; left: 10px; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; gap: 4px; pointer-events: none; overflow: hidden; }
  .messages > .msg { flex-shrink: 0; max-width: 100%; }
  .messages.narrow .msg { font-size: 12px; }
  .msg {
    display: flex; align-items: center; gap: 8px; padding: 5px 12px 5px 9px;
    background: linear-gradient(90deg, rgba(10, 20, 30, 0.92), rgba(10, 20, 30, 0.6));
    border-left: 2px solid var(--accent); color: var(--text);
    animation: slide 0.2s ease-out;
  }
  .msg :global(.ic) { color: var(--accent); }
  /* notification qui a un lieu : seule à prendre la souris (les autres laissent passer les clics vers la carte) */
  .msg.go { pointer-events: auto; cursor: pointer; font: inherit; text-align: left; border: none; border-left: 2px solid var(--accent); }
  .msg.go:hover { background: linear-gradient(90deg, rgba(20, 38, 54, 0.95), rgba(20, 38, 54, 0.7)); }
  .msg.alert { border-color: var(--bad); }
  .msg.alert :global(.ic) { color: var(--bad); }
  .msg.good { border-color: var(--good); }
  .msg.good :global(.ic) { color: var(--good); }
  .msg.chat { border-color: var(--amber); }
  .msg.chat :global(.ic) { color: var(--amber); }
  .chatbox { position: absolute; left: 10px; box-sizing: border-box; max-width: 400px; padding: 6px 8px; display: flex; align-items: center; gap: 8px; color: var(--amber); }
  .chatbox input { flex: 1; min-width: 0; }
  .waiting { position: absolute; top: calc(var(--topbar-h, 48px) + 56px); left: 50%; transform: translateX(-50%); padding: 9px 16px; color: var(--warn); display: flex; align-items: center; gap: 9px; }
  .pausebar { position: absolute; top: calc(var(--topbar-h, 48px) + 10px); left: 50%; transform: translateX(-50%); padding: 7px 10px 7px 14px; color: var(--amber); display: flex; align-items: center; gap: 8px; letter-spacing: 0.08em; text-transform: uppercase; font-size: 12.5px; z-index: 20; }
  .pausebar button { margin-left: 8px; display: inline-flex; align-items: center; gap: 6px; text-transform: none; letter-spacing: 0; padding: 3px 9px; }
  .dot { width: 8px; height: 8px; background: var(--amber); box-shadow: 0 0 10px var(--amber); animation: blink 1.2s infinite; }
  .replay { position: absolute; top: calc(var(--topright-h, 48px) + 12px); right: 10px; padding: 6px 10px; display: flex; gap: 4px; align-items: center; }
  .replay button { padding: 3px 8px; min-width: 34px; display: inline-flex; justify-content: center; }
  .replay select.control { margin-right: 6px; max-width: 220px; }
  .perfbox { position: absolute; top: calc(var(--topbar-h, 48px) + 12px); left: 10px; padding: 9px 12px; font-size: 11.5px; display: flex; flex-direction: column; gap: 3px; pointer-events: none; }
  @keyframes slide { from { opacity: 0; transform: translateX(-10px); } }
  @keyframes blink { 50% { opacity: 0.3; } }
  .floorbadge { position: absolute; left: 50%; top: calc(var(--topbar-h, 48px) + 102px); transform: translateX(-50%); padding: 6px 12px; font-size: 12px; z-index: 6; pointer-events: none; white-space: nowrap; }
  .logilegend { position: absolute; left: 50%; top: calc(var(--topbar-h, 48px) + 16px); transform: translateX(-50%); display: flex; gap: 10px; align-items: center; padding: 6px 12px; font-size: 11.5px; z-index: 7; pointer-events: none; white-space: nowrap; }
  .logilegend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
  .logilegend .bad { color: var(--bad); }
  .logilegend .warn { color: var(--amber); }
  .logilegend .sep { width: 1px; height: 14px; background: var(--line); }
  .bottlelegend { position: absolute; left: 16px; top: calc(var(--topbar-h, 48px) + 16px); display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; font-size: 11.5px; z-index: 7; pointer-events: none; white-space: nowrap; min-width: 170px; }
  .bottlelegend.shift { left: 330px; }
  .bottlelegend .row { display: flex; align-items: center; }
  .bottlelegend i { display: inline-block; width: 11px; height: 11px; border-radius: 2px; margin-right: 6px; }
  .bottlelegend b { margin-left: auto; padding-left: 12px; }
  .bottlelegend .sep { height: 1px; margin: 2px 0; background: var(--line); }
  .bottletip { position: absolute; display: flex; flex-direction: column; gap: 2px; padding: 5px 9px; font-size: 12px; z-index: 8; pointer-events: none; white-space: nowrap; }
  .layerlegend { position: absolute; left: 16px; top: calc(var(--topbar-h, 48px) + 16px); display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; font-size: 11.5px; z-index: 7; pointer-events: none; max-width: 380px; }
  .layerlegend .row { display: flex; align-items: center; gap: 0; }
  .layerlegend .lbl { flex: 1; }
  .layerlegend i { display: inline-block; flex-shrink: 0; width: 11px; height: 11px; border-radius: 2px; margin-right: 6px; background: var(--c); }
  .layerlegend i.hatch { background: repeating-linear-gradient(45deg, var(--c) 0 3px, transparent 3px 6px); border: 1px solid var(--c); }
  .layerlegend i.edge { background: transparent; border: 2px solid var(--c); }
  .layerlegend b { padding-left: 12px; white-space: nowrap; }
  .layerlegend .note { white-space: normal; margin-top: 2px; }
  .powerlegend { position: absolute; left: 16px; top: calc(var(--topbar-h, 48px) + 16px); display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; font-size: 11.5px; z-index: 7; pointer-events: none; max-width: 300px; }
  .powerlegend i { display: inline-block; width: 11px; height: 11px; border-radius: 2px; margin-right: 6px; vertical-align: -1px; }
  .powerlegend .deadsw { background: repeating-linear-gradient(45deg, #ff4a3d 0 3px, transparent 3px 6px); border: 1px solid #ff4a3d; }
  .powerlegend .warn { color: var(--amber); }
</style>

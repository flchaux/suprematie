<script lang="ts">
  import { ui } from "../game/state.svelte.ts";
  import { kb, keymap, keyOf } from "../game/keys.svelte.ts";
  import { helpRows, GROUPS } from "../game/keymap.ts";
  import Icon from "./Icon.svelte";

  // raccourcis lus dans le module (ils suivent la disposition du clavier et la personnalisation)
  const rows = $derived.by(() => {
    void kb.version;
    return helpRows(keymap);
  });
  const helpKey = $derived(keyOf("help"));
  function customize() {
    ui.showHelp = false;
    kb.showKeys = true;
  }
</script>

<div class="modal panel">
  <button class="close ghost icon-btn" onclick={() => (ui.showHelp = false)} title={helpKey ? `Fermer (${helpKey})` : "Fermer"}><Icon name="close" /></button>
  <div class="modal-head">
    <Icon name="help" size={26} />
    <div>
      <div class="kicker">Manuel du commandant</div>
      <h2>Aide</h2>
    </div>
  </div>
  <div class="modal-body">
    <div class="two">
      <div>
        <h3>But</h3>
        <p>Détruire l'unité de commandement de chaque adversaire (robot de commandement, Reine ou Arche). Quand elle est détruite, son joueur est éliminé. La dernière équipe qui en a encore une gagne.</p>
        <h3>Économie</h3>
        <ul>
          <li>Il n'y a pas de réserve commune : chaque <b>dépôt</b> garde son propre stock (affiché dans sa fiche ; le total de vos dépôts est en haut). Vous commencez sans dépôt : les ressources de départ sont dans la soute du robot de commandement, qui compte comme un dépôt (le total du haut l'inclut).</li>
          <li><b>Drones</b> : le robot de commandement, les ingénieurs et les usines ont des drones qui vont chercher en vol, dans les dépôts proches (25 à 45 cases selon le constructeur, 30 pour une usine) et sur les tapis à l'arrêt (bouchés depuis 3 s : ils se posent sur la case de tête et prennent les objets tassés), ce que demande toute leur file de chantiers, pas seulement le chantier en cours. Ce qu'ils ont déjà sur eux ne se redemande pas, et un ordre annulé renvoie ces ressources au dépôt le plus proche. La soute du robot de commandement compte comme un dépôt : vous commencez sans dépôt, avec les ressources de départ dans sa soute, où puisent aussi les drones des ingénieurs et des usines à portée. Un ingénieur qui part construire loin de tout dépôt emporte d'abord les matériaux dans sa soute. La fiche d'un chantier montre ce qui manque et ce qui est à portée.</li>
          <li>Chaîne de base : <b>extracteur</b> sur un gisement → <b>tapis</b> → <b>fonderie</b> → tapis → <b>dépôt</b>.</li>
          <li><b>Dépôts</b> : un dépôt garde au plus 600 de chaque objet (2 000 une fois amélioré) ; plein, il refuse l'objet et le tapis attend. Ses sorties sont actives : il pose ses objets sur les tapis qui partent de lui et les bras peuvent les y prendre ; des filtres, dans sa fiche, limitent ce qui sort. Un générateur ne va pas chercher son combustible : amenez-le par tapis, bras ou dépôt collé.</li>
          <li><b>Débordement</b> (logistique rapide) : il envoie tout devant et, seulement quand l'avant est bloqué, à gauche puis à droite. Une ligne prioritaire reste servie et seul le surplus part ailleurs, vers un dépôt par exemple.</li>
          <li><b>Trappes</b> : un tapis qui entre dans un bâtiment le livre directement (trappe cyan) ; un tapis qui part d'une face reçoit ses produits (trappe ambre). Sans tapis, la trappe reste fermée.</li>
          <li>Les <b>bras</b> restent utiles pour prendre sur un tapis qui passe le long d'un bâtiment : un bras prend sur la case derrière lui et pose sur la case devant, seulement ce que la cible accepte. Quand un bâtiment a plusieurs sorties (bras et tapis), elles reçoivent ses produits à tour de rôle ; la part d'un bras se règle en le sélectionnant. Un bras réglé sur <b>« Surplus seulement »</b> (dans sa fiche) ne prend que ce que sa source a en trop et passe après ses autres sorties : sur un tapis, un objet à l'arrêt quand la file est bouchée en aval ; sur un fabricant ou un extracteur, un produit quand sa sortie est pleine ; dans un dépôt, un entrepôt, une gare ou un héliport, ce qui dépasse la réserve choisie (100 de chaque objet par défaut).</li>
          <li><b>Électricité</b> : vous démarrez avec un <b>générateur principal</b> (grande zone) et 20 hydrocarbures. Chaque générateur brûle de l'<b>hydrocarbure</b> (ou du carburant, 5 fois plus efficace), d'autant plus vite que sa zone consomme ; sans combustible, il ne produit rien. Un extracteur sur un gisement d'hydrocarbure fonctionne <b>sans électricité</b> : collé à un générateur, il le remplit directement ; un dépôt collé l'alimente aussi depuis son stock. Un générateur n'a pas de drone : son combustible arrive par tapis, bras, extracteur ou dépôt collé.</li>
          <li>Un bâtiment qui consomme doit être dans une zone : celle d'un générateur, étendue par des <b>relais</b> (petite zone). Un nouveau générateur crée une nouvelle zone ; des zones qui se touchent ou que des relais relient n'en forment qu'une. Un générateur <b>à sec perd sa zone</b> et ne relie plus ses voisins : deux zones reliées par lui se retrouvent isolées.</li>
          <li>Les <b>tapis consomment</b> eux aussi : une file s'arrête entièrement si l'une de ses cases est hors zone ou dans une zone éteinte (une zone seulement sous-alimentée ne les arrête pas). Entre deux zones éloignées, passez par un train (ou des relais) : les <b>gares et héliports n'ont pas besoin d'électricité</b>. Un tapis ou un bras qui <b>transporte du combustible</b> est alimenté par lui : il ne s'arrête jamais (un générateur nourri par tapis repart donc seul après une panne).</li>
          <li><b>Gaz des geysers</b> : un <b>extracteur</b> posé sur un geyser (loin des départs, en zone disputée) en tire du gaz, sans électricité. Des <b>tuyaux de gaz</b>, posés en ligne en glissant, le portent aux <b>centrales géothermiques</b> qu'ils touchent : la centrale se pose où vous voulez et brûle ce gaz sans combustible. Le gaz ondule de moitié à une fois et demie sur une minute ; plusieurs geysers sur les mêmes tuyaux lissent l'ondulation. Une centrale posée sur un geyser en tire le gaz elle-même.</li>
          <li><b>Centrale d'appoint</b> : une réserve de secours (200 hydrocarbures) qui ne produit que ce que les autres sources de sa zone ne couvrent pas. Tant que vos générateurs suffisent, elle ne brûle rien ; s'ils tombent à sec ou si la demande grimpe, elle prend le relais aussitôt.</li>
          <li><b>Vue électrique</b> (maintenir K, ou Alt + K et le bouton éclair de la rangée des calques, au-dessus de la mini-carte, pour la laisser affichée) : une couleur par réseau, zones mortes hachurées de rouge, liaisons entre générateurs et relais, et pour chaque réseau sa consommation, sa production et son autonomie. Les zones s'affichent aussi pendant la pose d'un bâtiment électrique ; sélectionner un générateur, un relais ou une machine montre son seul réseau ; la mini-carte les montre toujours, avec un point par générateur (vert, ambre sous une minute d'autonomie, rouge à sec).</li>
          <li>Les <b>assembleurs</b> ont besoin d'une recette (panneau de sélection). Les fonderies choisissent seules selon ce qu'elles reçoivent.</li>
          <li>Les <b>usines</b> reçoivent les composants des unités par des bras. Les <b>laboratoires</b> consomment les lots de recherche.</li>
          <li>Les épaves se recyclent en plaques de fer et en acier.</li>
          <li><b>Travailler ou se battre</b> : le robot de commandement (comme la Reine et l'Arche) ne tire pas pendant que son rayon construit, répare ou recycle, même si un ennemi est à portée ; il tire de nouveau dès que le travail est fini ou interrompu. En chemin vers un chantier, il se défend. Les bras réparateurs de l'Arche s'arrêtent tant qu'elle a une cible.</li>
          <li><b>Récolte du commandant</b> : sa fonderie intégrée lui permet de récolter un gisement libre de fer, de cuivre ou de silicium (clic droit dessus, ou touche M puis clic). Il extrait le minerai et le fond lui-même : une plaque toutes les 4 s (plaquette de silicium : 6 s, après l'électronique), mise dans sa soute, qui compte comme un dépôt (600 par objet). C'est deux fois moins qu'un extracteur et une fonderie de base : un dépannage, pas une usine. Un ennemi à portée de son canon met la récolte en pause ; un nouvel ordre l'arrête.</li>
        </ul>
        {#if ui.race === 2}
          <h3>Transhumants</h3>
          <ul>
            <li><b>Améliorations</b> : sélectionnez l'<b>Arche</b> seule. Elle a cinq emplacements (armement, coque, pont, mobilité, soutien) ; chacun ne garde qu'une branche. Une amélioration coûte des composants (soute de l'Arche, réserves et soutes repliées à moins de 30 cases), pas de relevés, et s'installe en 25 à 90 s, même en roulant ; l'annuler rend tout, la remplacer par une autre branche rend la moitié des composants.</li>
            <li><b>Amphibie</b> : l'Arche, ses remorques, les chenillards, les chariots et toutes vos unités traversent l'eau. Un module ne se déploie que sur la terre ; sur l'eau, vos unités craignent les torpilles.</li>
            <li><b>Réseau</b> : les bâtiments qui se touchent par un côté (poteaux et bastion compris) se passent tous les objets, de proche en proche, comme s'ils étaient collés : une file de modules ou de poteaux relie une foreuse à une fonderie éloignée. Une passerelle en métal marque chaque jonction ; la fiche donne la taille du réseau.</li>
            <li><b>Soute</b> : elle alimente les fabricants et les ateliers de son réseau, et donne tout ce qu'elle a, sauf ce qu'elle garde pour les ateliers (ce qui manque à leur prochaine unité). Une fonderie « Automatique » reliée à une soute fond son minerai le plus abondant. <b>Pas de drones</b> : tout passe par contact ou par les chariots de convoi.</li>
            <li><b>Chariots</b> (six par soute ou par Arche, payés par elle puis par les réserves à moins de 30 cases), pour les modules hors du réseau : clic droit sur un module (fabricant, foreuse, générateur, atelier) pour lui porter ce qu'il demande et rapporter sa production, Maj+clic droit sur un fabricant pour seulement le ravitailler, clic droit sur une autre soute pour lui porter ce que la leur a de plus, « Collecte » pour faire le tour des bâtiments de production et rapporter ce qui attend en sortie. Un chariot sélectionné montre sa navette (trait du foyer au module). L'Arche part avec un chariot ; à l'arrêt depuis 3 s, elle leur sert de soute, et quand elle roule, ils la suivent. Ils reprennent leur navette quand leur soute est repliée puis redéployée.</li>
            <li><b>Arche de relève</b> (recherche) : l'atelier déployé produit une nouvelle Arche, trois au plus. Le peuple ne tombe qu'avec sa dernière Arche.</li>
            <li><b>Convoi</b> : des chenillards repliés sélectionnés, clic droit sur l'Arche ou « Atteler à l'Arche » (touche {keyOf("tow") || "Atteler"}) : ils rejoignent la queue du convoi et s'y accrochent, derrière les remorques, et passent partout où l'Arche passe. Neuf au plus ; chacun ralentit l'Arche de 3 %. Un ordre de déplacement, « Déployer » ou « Dételer » en détache un ; ceux qui le suivaient remontent. L'Arche embarquée dans un transport les dételle tous.</li>
            <li><b>Camp</b> : « Déployer » (touche {keyOf("deploy") || "Déployer"}) sur l'Arche déploie le camp : elle devient un bâtiment, générateur, soute du camp, et fonderie ou assembleur au choix (section « Fabrication » de sa fiche). Les chenillards viennent des ateliers. Les modules se posent depuis sa fiche (« Construire », avec la recherche de leur chenillard) et se construisent seuls : collés au camp, avec la soute du camp ; ailleurs, avec ce que les chariots leur apportent (un chariot sans ordre s'en charge de lui-même). « Replier » (touche {keyOf("cancelBuilding") || "Replier"}) remet tout le camp en route : les modules reliés à l'Arche se replient, la suivent en file et se redéploient ensuite dans la même disposition. Un ordre de déplacement ou d'attaque ne fait pas partir l'Arche déployée.</li>
            <li><b>Chariot mineur</b> : un chariot de convoi sait extraire lentement le brut d'un gisement (« Récolter », ou clic droit sur le gisement) et le rapporte à sa soute quand sa cale est pleine : de quoi se dépanner sans foreuse.</li>
            <li><b>Poteaux relais</b> : le générateur nomade les plante lui-même, depuis sa fiche (« Planter un poteau »), sans coût ; chacun étend sa zone et ils se relaient de proche en proche. Trois au plus, six avec l'amélioration Lignes I, douze avec Lignes II. Il les rembarque quand il se replie.</li>
            <li><b>Geysers</b> : un générateur nomade se déploie sur un geyser (clic droit de son chenillard, ou « Déployer ici »). Avec la spécialité <b>Turbine à vapeur</b> (Modules lourds), il n'y brûle rien : il produit sa puissance multipliée par la pureté du geyser, qui ondule de moitié à une fois et demie sur une minute. Les geysers sont loin des départs, en zone disputée.</li>
            <li><b>Lave</b> : l'Arche, ses remorques et tourelles et les chenillards repliés passent sur les lacs de lave ; les robots, non. Un chariot y passe avec ses <b>Patins réfractaires</b>, ou attelé à l'Arche. Deux spécialités (Modules lourds) s'y déploient, le module entier sur la lave : l'<b>Écumoire de lave</b> de la foreuse (fer et cuivre en alternance, sans usure, au double d'un extracteur) et l'<b>Échangeur de lave</b> du générateur (900 kW sans combustible, constants). Les poteaux relais se plantent sur la rive.</li>
            <li>Chaque <b>module</b> a deux emplacements (rendement, spécialité ; le générateur a en plus ses lignes, l'atelier le tracteur de son mécano), chaque <b>unité de combat</b> trois (arme, châssis, équipement) et chaque chariot un, dans leur fiche ; un module garde les siens quand il se replie et se redéploie. Plusieurs unités du même type se sélectionnent et s'équipent ensemble, ou sortent de l'atelier selon un gabarit.</li>
            <li><b>Mâtin</b> : en marche offensive, en patrouille ou en escorte, il court sus à ce qui approche ; chaque autre Mâtin à moins de 6 cases renforce ses coups. <b>Berger</b> : toutes vos unités à moins de 12 cases vont plus vite ; avec un chenil, il élève ses Mâtins en marchant.</li>
            <li><b>Mécano</b> : chaque atelier déployé a le sien. Il va chercher les épaves de vos unités de combat et de vos chariots et les ramène à l'atelier au rayon tracteur, une à la fois (deux puis trois avec Double et Triple rayon). Onglet « Épaves » de l'atelier : « Réparer » pour la moitié du coût de l'unité, payée par sa réserve, en la moitié de son temps ; elle ressort avec son expérience et ses améliorations, mais une fois sur deux en perd une. « Supprimer » jette l'épave. Détruit, le mécano revient au bout d'une minute ; l'atelier replié garde ses épaves à bord.</li>
            <li><b>Armée de l'atelier</b> : peu d'unités, chères et longues à produire, mais chacune vaut plus qu'une unité ordinaire du même prix.</li>
            <li><b>Chariot bouclier</b> (Projecteurs de convoi) : sa bulle arrête les tirs ennemis venus du dehors ; gardez le convoi dedans. Il s'améliore dans sa fiche : émetteur (rayon, ou bulle réfléchissante qui renvoie une part des coups), accumulateurs (points), régénérateurs (recharge).</li>
            <li><b>Tourelles</b> (pont) : 1, 3 puis 9. « Déployer » (touche {keyOf("deploy") || "Déployer"}) les pose autour de l'Arche à l'arrêt. Consigne « suivre » : elles rentrent quand l'Arche part et se redéploient où elle s'arrête ; « tenir la place » : elles restent en avant-poste jusqu'au rappel. Une tourelle détruite se reconstruit à bord (30 s, payée).</li>
            <li><b>Relevés</b> : gagnés en explorant (un par carré de 8 × 8 cases découvert) et en détruisant des ennemis ; ils paient la recherche (les améliorations n'en coûtent pas). La recherche débloque surtout des améliorations.</li>
          </ul>
        {/if}
        <h3>Furtivité et radar</h3>
        <ul>
          <li>Une unité ennemie apparaît à vue, ou en écho au <b>radar</b>. Le <b>bombardier furtif</b> n'apparaît jamais au radar ; un <b>brouilleur mobile</b> en fait autant pour les alliés dans sa bulle (12 cases).</li>
          <li>Le <b>commando furtif</b> est invisible tant qu'il ne tire pas (5 s après chaque tir). Toute unité ou tout bâtiment le repère à quelques cases, une sonde déployée à 25 cases.</li>
          <li>Le <b>Gardien</b> encaisse mieux de face (-45 %) ; la <b>tourelle mobile</b> ne tire que déployée et encaisse alors mieux (-30 %).</li>
        </ul>
        <h3>Souris</h3>
        <table>
          <tbody>
            <tr><td>Clic gauche / glisser</td><td>Sélectionner / sélection par cadre (Maj : ajouter)</td></tr>
            <tr><td>Double-clic</td><td>Toutes les unités du même type à l'écran</td></tr>
            <tr><td>Clic / clic droit sur une icône de la fiche de sélection</td><td>Ne garder que ce type / le retirer de la sélection (plusieurs types sélectionnés)</td></tr>
            <tr><td>Clic droit</td><td>Déplacer, attaquer, assister, recycler, charger, ralliement (selon la cible)</td></tr>
            <tr><td>Clic droit sur une pièce d'une grande unité ennemie</td><td>L'attaquer en visant ce composant (arme, pattes, propulseur, générateur…). Sa fiche les montre tous avec leurs points de vie : un clic sur l'un d'eux, sur une sorte ou sur « Armes » y envoie vos tirs, et un composant détruit ne sert plus tant qu'il n'est pas réparé</td></tr>
            <tr><td>² ou Alt + clic</td><td>Ping : signaler un point à son équipe (carte ou minicarte)</td></tr>
            <tr><td>Maj + ordre</td><td>Mettre l'ordre en file</td></tr>
            <tr><td>Maj + glisser un fantôme</td><td>Déplacer une construction prévue (pas encore commencée), ou toute la sélection de fantômes (Maj + clic, cadre) : vert si la nouvelle place convient, rouge sinon</td></tr>
            <tr><td>Molette</td><td>Zoom continu (vue stratégique avec icônes de loin)</td></tr>
            <tr><td>J maintenu</td><td>Vue logistique : remplissage de chaque tapis (vide, fluide, chargé, saturé) et bâtiments bloqués, affamés ou sans énergie</td></tr>
            <tr><td>Maj + G (ou bouton entonnoir)</td><td>Calque des goulots : chaque machine de votre base en couleur, vert en marche, orange en attente d'une entrée, rouge sortie bloquée, violet sans énergie, bleu clair en pause, gris sans travail. Au survol, la raison ; en haut, le compte des machines en vue</td></tr>
            <tr><td>Rangée des calques (au-dessus de la minicarte)</td><td>Un calque à la fois sur le sol et la minicarte, le même bouton ou raccourci le retire ; seuls les goulots se combinent avec l'électricité. <b>Économie</b> (Alt + P) : tout à plat, chaque machine à la couleur de son état (comme les goulots), les autres bâtiments à celle de leur rôle (stockage, transport, réseau électrique, défense), chantiers en clair, et l'icône de la production en cours ; tapis, bras, rails et tuyaux restent visibles ; <b>Électricité</b> (Alt + K) ; <b>Logistique</b> (Alt + J) : tous vos réseaux de relais et de robots ; <b>Gisements</b> (Alt + M) : minerai restant de chaque gisement (vert plein, jaune entamé, orange bientôt vide, rouge épuisé) et puits qui faiblissent, détail au survol ; <b>Défense</b> (Alt + O) : portée de vos défenses au sol (orange), en l'air (bleu) ou les deux (vert), bâtiments hors de portée au sol (magenta), défenses ennemies connues (hachures rouges) ; <b>Renseignement</b> (Alt + V) : vue, radar seul, détection des sous-marins et furtifs, brouillage, terres jamais explorées</td></tr>
            <tr><td>Molette (pose de tapis)</td><td>Niveau du tapis : sol, étage 1 ou étage 2. Un tapis surélevé passe au-dessus des tapis et des bâtiments ; entre deux niveaux, un ascenseur se forme tout seul. Un tapis ne livre un bâtiment qu'au sol.</td></tr>
            <tr><td>Clic milieu glissé</td><td>Tourner / incliner la caméra</td></tr>
            <tr><td>Clic droit glissé (unités sélectionnées)</td><td>Formation orientée : les unités se rangent en rectangle au point cliqué, face à la direction du glisser, corps à corps et plus résistants devant, boucliers, puis tireurs, puis unités sans arme (Maj : en file). Le groupe avance à la vitesse du plus lent</td></tr>
            <tr><td>Maj + clic droit (plusieurs unités)</td><td>Formation en file : même rectangle face au trajet, gardé aux points suivants</td></tr>
            <tr><td>Clic droit glissé (sans unité), bords</td><td>Déplacer la caméra</td></tr>
          </tbody>
        </table>
      </div>
      <div>
        <div class="kh">
          <h3>Clavier</h3>
          <button class="icon-btn" onclick={customize}><Icon name="settings" size={14} /> Personnaliser les raccourcis</button>
        </div>
        <table class="keys">
          {#each GROUPS as g}
            {@const list = rows.filter((r) => r.group === g)}
            {#if list.length}
              <tbody>
                <tr class="gh"><th colspan="2">{g}</th></tr>
                {#each list as r}<tr><td>{r.keys}</td><td>{r.label}</td></tr>{/each}
              </tbody>
            {/if}
          {/each}
        </table>
      </div>
    </div>
  </div>
</div>

<style>
  .modal-head :global(.ic) { color: var(--accent); }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
  h3 { margin: 12px 0 6px; font-size: 13px; color: var(--accent); }
  h3:first-child { margin-top: 0; }
  .kh { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 4px; }
  .kh h3 { margin: 0; }
  p { margin: 0 0 6px; }
  td { padding: 4px 12px 4px 0; vertical-align: top; border-bottom: 1px solid rgba(255, 255, 255, 0.04); }
  td:first-child { color: var(--accent); white-space: nowrap; font-family: var(--font-num); font-size: 11.5px; }
  .keys td:first-child { white-space: normal; min-width: 110px; max-width: 200px; }
  .gh th { padding: 10px 0 3px; }
  ul { padding-left: 0; margin: 4px 0; list-style: none; }
  li { margin: 4px 0; padding-left: 16px; position: relative; }
  li::before { content: ""; position: absolute; left: 2px; top: 0.55em; width: 5px; height: 5px; background: var(--accent); transform: rotate(45deg); box-shadow: 0 0 6px var(--accent); }
  b { color: #fff; font-weight: 600; }
  @media (max-width: 1000px) { .two { grid-template-columns: 1fr; } }
</style>

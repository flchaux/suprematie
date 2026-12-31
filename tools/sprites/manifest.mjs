// Catalogue des icônes générées (objets, bâtiments, unités, illustrations) : une description par
// clé de données du jeu. Le style commun est ajouté par generate.mjs.

/** Style commun de toutes les icônes (charte « holo-tactique »). */
export const STYLE =
  "Single game icon for a futuristic sci-fi real-time strategy game interface. " +
  "Clean stylized 3D hard-surface render, three-quarter top-down view, matte gunmetal grey and off-white armor panels " +
  "with thin glowing cyan (#3EF0FF) light strips and small amber (#FFB547) details, soft studio rim light, " +
  "high contrast readable silhouette, centered, subject fills about 80% of the frame, " +
  "isolated on a fully transparent background, no text, no letters, no numbers, no border, no frame, no ground, no cast shadow.";

/** Style des objets (ressources et produits intermédiaires). */
export const ITEM_STYLE =
  "Single resource item icon for a futuristic sci-fi strategy game interface. " +
  "Clean stylized 3D render of a small industrial object, three-quarter view, soft studio light with a thin cyan rim light, " +
  "high contrast readable silhouette, centered, fills about 75% of the frame, isolated on a fully transparent background, " +
  "no text, no letters, no border, no frame, no ground, no cast shadow.";

export const ITEMS = {
  iron_ore: "a rough chunk of dark slate-grey iron ore (#6b7a8f) with metallic glinting veins",
  copper_ore: "a rough chunk of copper ore, rusty orange-brown rock (#c0703a) with bright copper veins",
  silicon: "a cluster of pale beige silicon crystals (#d8d0b8), slightly translucent",
  hydrocarbon: "a sealed sci-fi barrel of dark purple-black crude hydrocarbon (#2a2230) with a glossy oily drip",
  crystal: "a glowing raw energy crystal cluster, luminous cyan (#66e0ff)",
  iron_plate: "a neat stack of three brushed blue-grey iron plates (#a8b4c4) with bevelled edges",
  copper_plate: "a neat stack of three shiny copper plates, warm orange (#e08a50), bevelled edges",
  steel: "a polished bright steel ingot beam (#dfe6ee), very clean, white highlights",
  wafer: "a thin round silicon wafer disc with an iridescent violet-blue grid pattern (#7d7fa8)",
  gear: "a single chunky mechanical gear cog, grey metal (#8c96a3)",
  cable: "a coiled bundle of orange copper cable (#d9822b) with a connector",
  circuit: "a green printed circuit board (#3fa34d) with gold traces and chips",
  engine: "a compact futuristic engine block, dark grey (#5a6470) with a cyan glowing core",
  ammo: "a crate of brass ammunition shells (#c9a227), military sci-fi style",
  processor: "a square computer processor chip, blue (#2f6fd6) with glowing cyan traces",
  fuel: "a futuristic yellow fuel canister (#e0c040) with a hazard stripe",
  composite: "a stack of dark carbon composite panels (#4a4a58) with a woven fibre texture",
  refined_crystal: "a perfectly cut glowing refined crystal gem, pale cyan (#9ff2ff), faceted",
  energy_cell: "a cylindrical energy cell battery glowing mint green (#7cf0a0)",
  arm_part: "a robotic arm joint mechanical part, yellow (#e6c84a) industrial",
  pack1: "a data cartridge with a glowing red (#d04040) holographic core, sci-fi research module",
  pack2: "a data cartridge with a glowing green (#40b040) holographic core, sci-fi research module",
  pack3: "a data cartridge with a dark grey (#5a5a5a) armored shell and military markings shape, sci-fi research module",
  pack4: "a data cartridge with a glowing blue (#4060e0) holographic core, sci-fi research module",
  pack5: "a data cartridge with a glowing cyan (#50e0e0) crystal core, sci-fi research module",
  pack6: "a data cartridge with a glowing white (#f0f0f0) orbital ring core, sci-fi research module",
};

export const BUILDINGS = {
  extractor: "a compact mining extractor drill rig on a square base, drilling into the ground",
  belt1: "a short straight segment of an industrial conveyor belt with rollers",
  belt2: "a short straight segment of a fast conveyor belt with blue side rails",
  belt3: "a short straight segment of an express conveyor belt with glowing cyan side rails",
  inserter: "a small industrial robotic pick-and-place arm on a round base",
  long_inserter: "a tall industrial robotic pick-and-place arm on a round base with a very long horizontal boom and a gripper at its tip, amber light strips",
  furnace: "a compact square smelting furnace with a glowing orange mouth and a chimney",
  assembler1: "a square automated assembling machine with a hatch and a small robotic arm inside",
  assembler2: "a square fast assembling machine with blue panels and twin robotic arms",
  assembler3: "a square advanced assembling machine with glowing cyan panels and a holographic display",
  refinery: "an oil refinery module with distillation towers and pipes",
  chemical: "a chemical plant with round tanks, pipes and green glowing vats",
  lab: "a research laboratory dome with a glass cupola and holographic projector",
  depot: "a sturdy storage depot warehouse with a large loading door",
  generator: "a power generator with a turbine and glowing cyan coils",
  pylon: "a slim electrical power pylon tower with glowing insulators",
  hydro_plant: "a hydrocarbon power plant with cooling stacks and pipes",
  geothermal: "a geothermal power plant built over a steaming geyser, with a flared steam stack, turbine hall and heat exchangers",
  gas_pipe: "a short straight section of an industrial gas pipeline on small concrete footings, with a valve junction and flanged steel pipe joints",
  land_factory: "a large land vehicle factory with a big sliding door and a gantry crane",
  air_factory: "an aircraft factory with a launch pad and a control tower",
  naval_factory: "a floating naval shipyard dock with cranes",
  gantry: "a huge experimental construction gantry frame with heavy cranes",
  radar: "a radar station with a large rotating dish",
  wall: "a section of a thick armored defensive wall",
  light_turret: "a small automated gun turret with a twin barrel on a round base",
  aa_turret: "an anti-aircraft turret with upward-angled flak cannons",
  aa_turret2: "a heavy armored anti-aircraft turret with two pods of three long upward-angled flak cannons and twin radar panels",
  heavy_turret: "a heavy armored cannon turret with one large barrel",
  fixed_artillery: "a long-range fixed artillery emplacement with a very long barrel",
  shield_gen: "a shield generator emitting a translucent cyan energy dome",
  // défenses des paliers 2 à 5 (docs/spec/contenu.md, « Militaire »)
  flame_turret: "a squat armored flamethrower turret on a round base, two orange fuel tanks on its back, a short wide nozzle with a small blue pilot flame",
  ion_turret: "an ion defense tower with stacked copper coils and glowing blue rings around a forked emitter crackling with electric arcs",
  laser_turret: "a massive laser defense turret on a heavy armored base, a long focusing barrel ending in a glowing cyan crystal lens, cooling fins on the sides",
  repair_station: "a repair station platform with two articulated robotic repair arms holding welding tools, a mast with an amber rotating beacon, hazard stripes on the deck",
  armored_wall: "a short section of a very thick dark steel armored wall made of riveted heavy plates",
  wall_gate: "a short defensive wall section with a gate in the middle: two light steel door leaves between two concrete pillars under a steel lintel, one leaf swung half open",
  armored_gate: "a heavy armored gate in a defensive wall: two thick dark riveted steel door leaves between massive plated pillars under a heavy steel lintel, slightly ajar",
  reactive_wall: "a short section of very thick dark steel wall covered in rows of explosive reactive armor bricks with yellow and black hazard edges",
  reactive_gate: "a heavy armored gate between massive pillars, pillars and door leaves covered in explosive reactive armor bricks with yellow and black hazard edges",
  transfer: "a teleport transfer platform with a glowing ring on the floor",
  warehouse: "a shared team warehouse: a long storage hall with a sloped roof, two cylindrical silos and a loading bay",
  rail: "a short straight segment of railway track with sleepers and two steel rails",
  station: "a small freight train station: a raised loading platform with a canopy roof, a gantry and stacked cargo containers",
  cargo_pad: "a cargo drone landing pad: an octagonal pad with H markings, corner beacon lights and a small control tower",
  splitter: "a compact conveyor belt splitter block with one input and three glowing output arrows (left, forward, right)",
  sorter: "a compact conveyor sorting block with a small scanner window, one glowing arrow forward and one to the left",
  overflow: "a compact conveyor overflow valve block with a bright forward arrow and two dim side arrows",
  main_generator: "a large industrial power station block with a turbine hall, an hydrocarbon fuel tank with an amber gauge, two smokestacks and a tall transmitter mast with glowing rings",
  collector: "a short conveyor belt segment straddled by a small boxy gantry hood on four legs, a glowing amber suction mouth over the belt, a small hopper on top",
  nest: "an alien creature nest: an organic mound of earth and brown chitin with dark burrow holes, curved bone ribs and clusters of glowing amber eggs",
  replicator_hive: "a crashed alien ship hull made of grey metal blocks with glowing blue seams, loose metal cubes scattered around",
  ancient_ruin: "ancient alien stone ruins with broken pale columns, a carved arch with glowing glyphs and a pedestal holding a floating amber energy crystal",
  eppz_socket: "a power socket cradle with three claws holding a glowing amber hexagonal energy crystal, glowing rings",
  logistic_relay: "a logistics relay: a square paved pad with four small round drone landing pads at its corners, a central octagonal base with a blue dome and a slim mast topped by a glowing cyan ring beacon",
  gift_portal: "a glowing gateway arch on a platform where allied troops walk through to join another commander",
  roboport: "a logistics robot hub: a square tower with a landing pad on top, beacon lights and small flying robots",
  gate: "a large circular transit portal gate with a swirling energy field",
  area_shield: "a large area shield projector tower with energy coils",
  crystal_reactor: "a crystal fusion reactor with a glowing cyan crystal core in a containment ring",
  missile_silo: "a strategic missile silo with open blast doors and a missile tip visible",
  antimissile: "an anti-missile defense launcher with vertical interceptor tubes",
  beacon: "a hyperspace navigation beacon antenna emitting a light pulse",
  orbital: "an orbital cannon uplink station with a huge vertical cannon pointing to the sky",
  // missiles tactiques (docs/spec/contenu.md, « Missiles tactiques »)
  tac_launcher: "a fixed tactical missile launcher: a rotating armored mount on a concrete pad carrying a tilted box of four launch tubes, white missile noses with red tips peeking out, a small fire-control radar dish",
  tac_defense: "a small point-defense turret against missiles: a compact rotating head with two short barrels and a small radar dish, on a round concrete base",
};

export const UNITS = {
  commander: "a large bipedal commander mech robot, heavy armor, a big arm cannon, a glowing cockpit visor",
  eng1: "a small hovering construction drone with a manipulator arm and a nano-lathe emitter",
  eng3: "a medium hovering construction drone with two manipulator arms, advanced",
  eng5: "a large hovering heavy construction drone with four manipulator arms and glowing emitters",
  line_robot: "a small bipedal infantry combat robot with a rifle arm",
  moto: "a fast hover bike scout vehicle",
  light_tank: "a light tracked battle tank with a single turret",
  artillery: "a mobile artillery vehicle with a long angled barrel on wheels",
  mobile_aa: "a mobile anti-aircraft vehicle with flak cannons pointing up",
  sonde: "a small detection probe vehicle with an antenna mast and sensor dish",
  assault_walker: "a four-legged assault walker mech with twin guns",
  hover_tank: "a heavy hover tank floating on an air cushion, amphibious",
  missile_launcher: "a mobile missile launcher truck with a raised missile rack",
  mobile_shield: "a mobile shield generator vehicle projecting a small energy bubble",
  ion_cannon: "a mobile ion cannon vehicle with a glowing cyan coil gun",
  drone_launcher: "a mobile drone carrier vehicle launching small drones",
  siege_walker: "a huge heavy siege walker mech with massive cannons",
  shock_robot: "a heavy shock-trooper robot with electric arc weapons",
  heavy_artillery: "a heavy self-propelled artillery vehicle with a massive barrel and deployment legs",
  scout_plane: "a small sleek scout aircraft with a sensor pod",
  interceptor: "a fast delta-wing interceptor fighter jet",
  glider: "a sleek attack glider aircraft with underwing guns",
  transport: "a heavy transport aircraft with four vertical thrusters and a cargo bay",
  gunship: "an armored gunship aircraft with rotors and side cannons",
  bomber: "a stealthy flying wing bomber aircraft",
  asf: "an advanced air superiority fighter with forward swept wings",
  strat_bomber: "a huge strategic bomber aircraft with long wings",
  frigate: "a small naval frigate warship with a gun turret",
  submarine: "a sleek attack submarine partially surfaced",
  destroyer: "a naval destroyer warship with several gun turrets",
  missile_cruiser: "a large missile cruiser warship with vertical launch cells",
  spider: "a gigantic experimental spider walker with eight legs and a glowing laser emitter dome at the centre of its body",
  colossus: "a gigantic experimental humanoid colossus robot",
  fortress: "a gigantic experimental walking fortress with many turrets",
  mastodon: "a gigantic experimental armored tank hull with a twin-howitzer turret on top, carried high on four tall articulated hydraulic legs with round flat feet",
  hauler: "a gigantic experimental armored transport walker: a rounded bulky wagon-like hull with a wide wraparound glazed bridge in the nose, a rear loading ramp, rocket pods on the flanks and a small twin machine-gun turret on the back, on four thick short articulated hydraulic legs with round flat feet",
  mothership: "a gigantic experimental flying saucer mothership",
  hyper_cruiser: "a gigantic experimental hyperspace cruiser starship",
  roach: "a gigantic experimental armoured tank shaped like a cockroach, segmented glossy carapace with wing covers, six jointed legs, long antennae, twin mandible cannons at the front",
  dragon: "a gigantic experimental flying robot Chinese dragon, long serpentine segmented body, horned head with long whiskers, amber dorsal crest, glowing energy pearl in front of its open mouth",
  star_cruiser: "a gigantic experimental wedge-shaped capital starship, long triangular hull seen from above, stepped superstructure and a command tower at the rear, rows of small gun turrets, glowing engines",
  guardian: "a medium battle tank on tracks with a very thick wedge-shaped frontal armor glacis covered with reactive armor blocks, squat turret with a medium cannon",
  flame_tank: "a squat flamethrower tank on tracks with heavy hazard-striped side skirts, a low rounded dome turret with a short finned flame projector nozzle and a small glowing pilot light, two large horizontal cylindrical fuel tanks with hazard bands on the rear deck, copper hoses",
  rocket_battery: "a six-wheeled military truck carrying a tilted rectangular rocket launcher box with a 4 by 4 grid of rocket tubes",
  commando: "a slim angular dark stealth commando robot soldier with a glowing visor, a thin rifle and a backpack of explosive charges, partially shimmering cloak",
  jammer: "a four-wheeled electronic warfare vehicle with a tall antenna mast and a large rotating jamming panel, glowing emitters",
  deploy_turret: "a heavy tracked self-propelled turret with four folded hydraulic stabilizer legs on its sides and a big twin-barrel plasma cannon turret",
  stealth_bomber: "a black faceted stealth flying wing bomber with sharp angular edges and recessed glowing engine exhausts",
  ew_plane: "a straight-winged electronic warfare aircraft with a large rotating radar dome on its back and antennas under the fuselage",
  heavy_transport: "a massive armored heavy-lift transport aircraft with a square cargo hold and four large ducted rotors",
  carrier: "a long naval aircraft carrier warship with a flat flight deck, an island superstructure on one side and small jets parked on deck",
  railgun_ship: "a heavy battleship warship with two front turrets carrying very long twin railgun barrels with glowing coils, massive central superstructure",
  beast_s: "a small six-legged alien beetle creature with a segmented brown chitin carapace, bone spines on its back, hooked mandibles and glowing amber eyes",
  beast_m: "a six-legged alien beetle beast with a segmented brown chitin carapace, rows of bone spines, big hooked mandibles, a red maw and glowing amber eyes",
  beast_l: "a huge six-legged alien beetle beast, a living organic creature and not a robot, warm dark brown and ochre chitin shoulder plates, curved ivory bone horns, crushing mandibles and glowing amber eyes, no metal parts and no cyan lights on it",
  dune_worm: "a giant segmented desert burrowing worm, a living organic creature and not a robot, its body arching up out of a crater of pale sand, ringed rust-brown and sandy hide with dark joints, a row of short dorsal fins, a broad rounded shovel-shaped snout with a horizontal slit mouth and two hooked side mandibles, small amber eyes on its cheeks, sand pouring off its head, no metal parts and no cyan lights on it",
  tripod: "a tall alien war machine standing on three very long thin jointed metal legs: a wide flat lens-shaped polished steel hood high above the ground with a ring of small glowing acid-green slits and a row of green eyes at the front, dark underside with black cables hanging below, a heat-ray projector box with a glowing green lens on a folded arm at the front, disc feet with claws",
  roll_droid: "a bronze combat droid deployed on three arched legs with twin blasters, next to its rolled-up wheel form",
  replicator: "a small spider-like robot made of grey metal blocks with a glowing blue core and six blocky legs",
  disruptor: "a stocky robot soldier carrying a long rifle with glowing blue coils",
  // variantes des paliers supérieurs (docs/spec/contenu.md, « Paliers des unités ») : même famille que la version de base
  minigun_robot: "a stocky bipedal combat robot carrying a big six-barrel rotary minigun with an ammunition box and a feed belt",
  heavy_tank: "a heavy tracked battle tank, wide tracks, a massive hull of sloped armor plates, a big faceted turret with a long thick cannon and a muzzle brake",
  flak: "a heavy six-wheeled anti-aircraft truck with continuous mudguards and a small cab at the front, a big turret carrying four flak cannons pointing steeply up to the sky in two twin pods, a small fire-control radar dish on a mast at the rear",
  spy_plane: "a sleek strategic reconnaissance jet, a very long slender fuselage, thin delta wings, twin engines, sensor pods and a small radome, no weapons",
  heavy_gunship: "a heavy armored hovering gunship with four ducted rotors, a glazed cockpit, twin energy guns under the nose and a small anti-aircraft turret on its back",
  torpedo_bomber: "a twin-engine torpedo bomber aircraft with straight wings, a glazed nose and two large torpedoes slung under its belly",
  hunter_sub: "a long sleek hunter-killer submarine, a streamlined conning tower, a sonar dome at the bow, torpedo tube doors, cross-shaped tail fins and a propeller",
  aa_cruiser: "an anti-aircraft cruiser warship, a long hull, a superstructure with rotating radar dishes, rows of vertical missile launch cells and surface-to-air missile launchers, a deck gun at the bow",
  // train blindé (docs/spec/logistique.md, « Trains blindés ») : voitures sur rails
  armored_loco: "an armored railway locomotive on a short stretch of rail track, a long hull of sloped riveted armor plates, a sloped front hood with a hazard-striped plow, a small armored cab with narrow glowing vision slits, a small machine-gun turret on the roof, armored skirts over the wheel bogies",
  flak_wagon: "an armored railway anti-aircraft wagon on a short stretch of rail track, a low armored tub on two wheel bogies, a rotating turret with twin pairs of flak cannons pointing steeply up to the sky, a small fire-control radar on a mast, ammunition crates at both ends",
  gun_wagon: "an armored railway artillery wagon on a short stretch of rail track, an armored hull on two wheel bogies, a big rotating armored casemate turret with one very long howitzer barrel with a muzzle brake",
};

/**
 * Style des icônes de la Souche (race vivante) : même cadrage que STYLE, mais ni métal ni panneaux.
 * Matières des modèles (assets/models/souche*.ts) : chitine noire luisante, os, écorce de racine, chair
 * verte ou rouille, sève vert acide lumineuse. Les plaques à la couleur du joueur sont rendues en chitine
 * gris ardoise (l'icône est la même pour tous les joueurs) ; un contre-jour clair détache les formes
 * sombres du fond sombre de l'interface.
 */
export const SOUCHE_STYLE =
  "Single game icon for a sci-fi real-time strategy game interface, showing one living organism of an alien insectoid swarm faction that grows its buildings and its soldiers. " +
  "Clean stylized 3D creature render with simple chunky shapes, three-quarter top-down view, glossy black chitin carapace with lighter slate-grey dorsal plates and crests, " +
  "tan ivory bone spikes, claws and ribs, dark brown gnarled root bark, dark green and rust-red flesh, bioluminescent acid green (#9DFF3A) sap sacs, veins and eggs, " +
  "no metal, no machinery, no armor panels, no technology, bright cool rim light outlining the dark shapes so they stand out on a dark interface, " +
  "high contrast readable silhouette, centered, subject fills about 80% of the frame, " +
  "isolated on a fully transparent background, no text, no letters, no numbers, no border, no frame, no ground, no cast shadow.";

/** Style des objets de la Souche (sève, sels, ADN) : petits objets organiques, lisibles à 18 pixels. */
export const SOUCHE_ITEM_STYLE =
  "Single resource item icon for a sci-fi strategy game interface, one small organic object from a living alien swarm faction. " +
  "Clean stylized 3D render with a very simple bold shape, three-quarter view, soft studio light with a thin pale rim light, " +
  "high contrast readable silhouette, centered, fills about 75% of the frame, isolated on a fully transparent background, " +
  "no text, no letters, no border, no frame, no ground, no cast shadow.";

/** Objets de la Souche (couleurs de sim/src/data.rs). */
export const SOUCHE_ITEMS = {
  seve: "a single fat glossy drop of thick glowing green plant sap (#7fc24a), teardrop shape, hanging from the tip of a short dark brown root",
  sels: "a small cluster of pale beige cubic mineral salt crystals (#d9d2c0), matte and angular, gripped by two thin dark brown rootlets",
  adn: "a short chunky double helix of DNA made of two twisted purple strands (#c35bd6) joined by glowing pink rungs, organic and fleshy",
  eau: "a single round drop of clear pale blue water (#4aa8e0) with a bright highlight, held in a small cupped dark green leaf, two thin dark brown rootlets curling under the leaf",
};

/**
 * Organes de la Souche. Chaque description suit le modèle 3D (souche.ts, souche-organes.ts) ; deux
 * voisins du menu se distinguent par la silhouette (menu : racine, rhizome, graine-mère, frondaison,
 * racine-puits, bulbe, terrier ; couveuse, matrice, panse, frayère, cocon ; épine, ronce, sporange, floraison).
 */
export const SOUCHE_BUILDINGS = {
  seed_heart:
    "a monstrous heart half buried in a low mound: a tall bulbous rust-red flesh heart with fleshy lobes on top, sheathed in six bulging chitin plates, " +
    "gripped by tall curved bone claws that rise around it and bend over its top, glowing acid green veins between the plates, three open artery tubes with glowing green mouths at the summit, " +
    "six black clawed roots plunging outward into the ground",
  root:
    "one small low root knot: a flat knotted lump of twisted brown bark with one round smooth bead of glowing acid green sap bulging on top (a plain bead, no pupil, no arrow, no symbol), " +
    "three small black chitin scales around the bead, and two thick gnarled root cables leaving the knot in opposite directions, left and right, " +
    "each with a thin glowing green vein along its top and a few small bone thorns, very simple wide and flat shape",
  rhizome:
    "a big knot of roots: a fat gnarled brown tuber half buried in the ground, ringed by a crown of upright slate-grey chitin plates, with four very thick sinuous roots like tree trunks " +
    "crawling out to the four corners in an X shape and diving into the ground, black scales and bone spines on their backs, small glowing acid green vents on top of the tuber",
  leaves:
    "a short bark stump carrying a flat rosette of eight large broad pointed green leaves spread out like a star seen from above, alternately light and dark green with a pale midrib, " +
    "three small upright fronds in the centre and three tiny glowing spores on thin stalks",
  taproot:
    "a swollen bottle-shaped trunk of brown bark planted upright in the ground like a drilling well: wide belly narrowing to a thin neck, two bands of slate-grey chitin around the belly, " +
    "four glowing acid green veins climbing up its sides, a glowing green sucking mouth at the very top under four small leaves, six roots diving into a mound of dry earth around its foot",
  borehole:
    "a freshly dug borehole seen from above at a slight angle: a low round mound of turned brown earth with a few dark clods and stones, a dark round hole in its centre with a glint of pale blue water deep inside, " +
    "a thin slate-grey chitin ring around the hole, three thin roots poking out of the dug earth, very low and flat shape",
  well:
    "a living well: a round rim of pale bone around a pool of clear pale blue water, ringed by a slate-grey chitin band, three arched bone ribs rising from the rim and meeting above the water, " +
    "holding a fleshy glowing acid green pump sac at their top with thin green veins hanging down into the water, small clusters of glowing sap beads at its foot",
  sylvan_root:
    "a giant tree rooted in the ground: a thick gnarled dark brown bark trunk with two slate-grey bands and glowing acid green sap veins, two small amber eyes in a knot of the bark, " +
    "a wide rounded crown of dark green foliage clumps with glowing acid green sap fruit, its roots spreading over a low mound of dark purple-brown humus and diving into it",
  terraformer:
    "a squat rust-red fleshy bulb ringed by a slate-grey chitin collar, crowned by five broad fresh green leaves around a glowing acid green bud, " +
    "six thick brown roots crawling out over the ground and diving into it, the bulb sits on a round patch of lush fresh green grass that spreads over cracked yellow desert sand around it",
  bulb:
    "a big round sap storage sac, a translucent yellow-green balloon glowing from inside, held in a net of eight dark green ribs, a collar of slate-grey chitin at its narrow neck with three tiny leaves, " +
    "cupped by six dark green sepals at the base, with two small glowing acid green satellite bulbs beside it",
  burrow:
    "a gaping round tunnel mouth lying flat at ground level seen from above: a thick ring of rust-red flesh armoured with chitin plates, two concentric crowns of bone fangs curved inward, " +
    "a black ringed throat going straight down with a faint acid green glow at the bottom, four anchor claws at the corners, nothing rising above it",
  brood:
    "an egg nest inside a cage of six large curved bone ribs that rise from a round rim of slate-grey chitin and bend inward like a rib cage, open at the front between two tall bone jaw blades, " +
    "at the back a rust-red flesh egg-laying sac with an ovipositor tube leaning over the nest, and inside five dark leathery eggs with glowing acid green tips plus a few fully glowing green eggs",
  matrix:
    "a tall organic double helix: two thick twisted strands, one green and one brown, spiralling up around a thin central stem like a DNA spiral, joined by glowing cyan rungs with small glowing beads, " +
    "standing on a small bark mound with three roots, topped by a glowing seed held by three small leaves",
  maw:
    "an upright stomach sac leaning forward: a fat veined rust-red flesh bag squeezed by bone ribs, its wide round mouth open to the sky and filled with a pool of bright glowing acid green liquid, " +
    "thick fleshy lips ringed with small teeth, four black chitin mandibles with bone tips standing around the mouth, a second pouch and a gut trailing on the ground behind, swollen glowing sacs at its foot",
  spawnery:
    "a ring of living coral reef floating on a small disc of dark water, open at the front: a dark birthing pool arched over by large bone ribs like a rib cage, " +
    "a large slate-grey fan-shaped hood standing at the back, clusters of translucent eggs with dark embryos on the reef, two tentacles guarding the opening, a few seaweed fronds",
  cocoon:
    "a giant upright chrysalis: a tall ringed egg of rust-red flesh gripped by six enormous curved bone claws with dark membranes stretched between them, its skin split open at the front on a bright acid green glow " +
    "where a folded monster pushes through, lowered horned skull and two crossed bone scythes, armoured slate-grey shoulders, a glowing green ember at the very top",
  thorn:
    "a living gun turret: a fleshy dark green pod sitting on a small bark mound with a collar of leaves, one big sharp bone thorn sticking forward out of its round mouth like a cannon barrel, " +
    "a few smaller bone spikes around the mouth, a slate-grey crest on its back, two glowing acid green sacs on its flanks, two tiny amber eyes",
  bramble:
    "a short section of living thorn wall: thick twisted bramble stems, black chitin and rust-red, woven together horizontally like a hedge of giant barbed wire, " +
    "bristling with long bone thorns pointing outward on both sides, a glowing acid green sap vein visible between the stems, one slate-grey bud on top",
  sporangium:
    "a living spore mortar: a squat stump armoured with chitin plates and ringed with glowing green spore sacs at its foot, carrying one large ringed chitin tube angled steeply up and forward like a mortar barrel, " +
    "its muzzle opening into a corolla of six pointed rust-red petals with glowing green spores inside",
  bloom:
    "a tall alien flower on a single curved dark green stem with three leaves at its foot: one large tilted dish-shaped corolla facing the sky like a radar dish, six big yellow petals and six small rust-red petals, " +
    "a glowing acid green heart with five thin stamens",
  // organes des paliers supérieurs (souche-paliers.ts)
  ganglion:
    "a living nerve cluster on a low bark mound: a knot of five round fleshy rust-red nodes glowing purple-pink from inside, joined by thick twisted nerve cords, " +
    "a few thin glowing acid green veins between them, small slate-grey chitin scales on the biggest node, short roots gripping the mound",
  bile_gland:
    "a heavy living defence turret: a big swollen gland full of glowing acid green bile on a wide armoured base of black chitin plates and bone buttresses, " +
    "a thick fleshy neck rising forward ending in a wide round spitting mouth ringed with bone fangs, slate-grey crest plates on its back, a few dripping glowing drops",
  membrane_dome:
    "a living shield emitter: a low bulb of dark green flesh with a slate-grey chitin collar, crowned with five tall curved bone ribs that hold stretched translucent rust-red membranes veined with glowing acid green sap, " +
    "forming an open cup like a half-open flower, a faint glowing green bubble shimmering above it",
};

/**
 * Organismes de la Souche. Chaque description suit le modèle 3D (souche.ts, souche-essaim.ts,
 * souche-oeufs.ts) ; chaque espèce a sa silhouette, et les trois œufs se distinguent par la coque.
 */
export const SOUCHE_UNITS = {
  queen:
    "a great swarm queen standing on six long arched black chitin legs with bone spurs, a huge bulging egg-laying abdomen behind her ringed with chitin and carrying glowing acid green eggs on its flanks, " +
    "two raised bone scythe arms in front, an elongated head crowned with a tall fan-shaped slate-grey crest bristling with bone spikes, crescent mandibles, amber eyes, glowing green maw",
  sower:
    "a small low hunched worker bug on six thin arched legs, carrying on its back one big leathery brown seed pod veined with glowing acid green sap and held by bone hooks, " +
    "dark green abdomen, small elongated head with short mandibles and amber eyes, harmless looking",
  gnawer:
    "a small lean fast hunter bug stretched low and forward, rust-red flesh body under slate-grey dorsal plates, a row of long bone spines laid back along its spine, a thin tail ending in a stinger, " +
    "a long black chitin head with two very large crescent mandibles wide open, four amber eyes, six long arched legs",
  spitter:
    "a four-legged acid artillery creature: a large glowing acid green sac swelling on its back under a small chitin cap, held by black ribs, a long neck raised forward and up " +
    "carrying a fan-shaped collar frill bristling with bone spikes and a small head with a round glowing spitting mouth",
  shell:
    "a living tank: a heavy dark green dome shell like a giant pill bug, striped across with four broad black chitin bands, a ridge of big bone spikes along the top, " +
    "an armoured head at the front with two curled ram horns of bone, six short massive legs, small glowing green vents under the rim of the shell",
  vine:
    "a carnivorous plant creature: a dark green bulb crowned with a ring of curved black chitin fangs around a glowing green throat, a bundle of four long rust-red flesh tentacles reaching forward, " +
    "barbed with bone and ending in hooks, walking on six thin black tendrils",
  membrane:
    "a flying creature seen from above with wings spread wide: slim black chitin body, two large bat-like wings of rust-red membrane veined with glowing acid green sap, bone hooks at the wing tips, " +
    "glowing green spore sacs at the shoulders, elongated head with mandibles, long thin tail ending in a stinger",
  egg_s:
    "one small closed alien egg: a smooth dark green leathery egg shaped like a closed tulip bud, a round cup below and four pointed lips closed into a tip above, " +
    "thin glowing acid green slits between the lips, a thin raised collar of slate-grey chitin around its middle (organic, part of the shell, not a metal band), three tiny rootlets at its base",
  egg_m:
    "one closed alien egg: a dark green leathery egg shaped like a closed tulip bud, four pointed lips closed into a tip, thin glowing acid green slits between the lips, " +
    "a thin raised collar of slate-grey chitin around its middle (organic, part of the shell, not a metal band), and six round tan bone studs like warts around its lower half",
  egg_l:
    "one big armoured closed alien egg: a thick brown bark-like egg shaped like a closed tulip bud, four pointed lips closed into a tip, glowing acid green slits between the lips, " +
    "a thin raised collar of slate-grey chitin around its middle (organic, part of the shell, not a metal band) with a crown of eight bone spikes pointing outward all around it",
  burster:
    "a small six-legged insect carrying on its back a huge swollen bladder far bigger than itself, taut and about to burst, glowing acid green under a net of black veins with bulging blisters, " +
    "a few slate-grey scales pushed apart along the top, tiny low head with mandibles",
  dart:
    "a stocky four-legged creature with armoured slate-grey shoulders carrying on its back a muscle pouch from which a tight bundle of long straight bone needles points up at the sky like a missile rack, " +
    "glowing green venom sacs at the base of the needles, low ram-like head",
  burrower:
    "a long armoured centipede lying low on the ground: six overlapping carapace segments along its body alternately slate-grey and black, a row of very tall bone spines standing along its spine, " +
    "a wedge-shaped head between two big digging arms ending in bone shovels with four claws, short legs, a pincer at the tail",
  nurse:
    "a gentle unarmed healer creature: a long swollen rust-red abdomen full of sap with two rows of glowing acid green teats along its flanks, a mossy green back, thin hanging tendrils each ending in a glowing drop, " +
    "a wide round slate-grey collar frill around a smooth pale bone mask with no mouth and several small eyes, six short fleshy legs",
  hornet:
    "a winged hunter wasp seen from above: black chitin thorax, pinched waist, a striped wasp abdomen curled under onto a long bone stinger, two pairs of narrow swept-back wings veined with glowing acid green sap, " +
    "a head with two huge glowing green compound eyes and antennae",
  moray:
    "a sea serpent swimming: a long ringed body undulating in three arched loops, dark flesh with dorsal scales and a serrated slate-grey dorsal sail fin with bone rays, a raised neck, " +
    "a head with long gaping jaws full of fangs and a glowing green throat, a scythe-shaped tail fin",
  leviathan:
    "a giant amphibious sea monster: a broad low dark hull of flesh, its back armoured with large black chitin vaults under a spine of slate-grey shields with bone spikes, corals and barnacles encrusted on its flanks, " +
    "four long flipper legs, a wide tail fluke, a head as wide as the body with a shovel-shaped lower jaw bristling with tusks, glowing green mouth, four eyes and two glowing lures, no outline stroke around the creature",
  behemoth:
    "the largest beast of the swarm: four pillar legs with bone knees carrying a mountain of large upright slate-grey and black scales pierced by glowing green spore chimneys, " +
    "at the front an upright torso with a rib cage over a glowing sap heart, two gigantic bone scythe arms closing in front of it, a low head with a collar frill and a glowing maw with many mandibles",
  // chrysalides de la métamorphose (voir sim/src/metamorphose.rs) : hautes et fuselées, rien d'un œuf trapu
  chrysalis:
    "one tall slender alien pupa standing upright, spindle-shaped and two and a half times taller than wide, its rust-red leathery shell ringed with raised segment ridges like an insect cocoon, " +
    "wrapped in a few spiralling strands of pale silk, four long vertical valves with thin glowing acid green seams between them, a raised collar of slate-grey chitin near its base, planted in a small mound of dark soil with rootlets",
  chrysalis_l:
    "one huge tall alien pupa standing upright, spindle-shaped and twice as tall as wide, its black glossy chitin shell ringed with raised bone ridges and studded with short bone spikes pointing upward, " +
    "wrapped in spiralling strands of pale silk, four long vertical valves with glowing acid green seams between them, a raised collar of slate-grey chitin near its base, planted in a mound of dark soil with thick roots",
  // organismes des paliers supérieurs (souche-paliers.ts)
  great_spitter:
    "a heavy acid artillery creature on thick legs: two big glowing acid green sacs swelling side by side on its back held by black ribs, a long thick neck raised forward and up " +
    "carrying a wide fan-shaped slate-grey collar frill bristling with bone spikes and a head with a large round glowing spitting mouth",
  strangler:
    "a large carnivorous plant creature: a fat dark green bulb crowned with a ring of curved black chitin fangs around a glowing green throat, a wide fan of eight long rust-red barbed tentacles spread forward and sideways, " +
    "ending in bone hooks, walking on six thick black tendrils",
  crusher:
    "a huge heavy living tank beast: a massive domed back of thick slate-grey and black chitin plates with a ridge of big bone spikes, a low wide head at the front with enormous crushing bone jaws open, " +
    "six very short thick legs, small glowing green vents along its flanks, bigger and bulkier than a pill bug",
  ray:
    "a large flying manta ray creature seen from above with wide flat triangular wings of dark rust-red membrane veined with glowing acid green sap, slate-grey plates along its back, " +
    "rows of glowing green spore sacs under the wing roots, a small head with two horn-like fins, a long thin tail ending in a bone stinger",
  matron:
    "a big armed healer creature: a long swollen rust-red abdomen with two rows of large glowing acid green teats, a wide round slate-grey collar frill, a raised head with a round glowing spitting mouth and bone fangs, " +
    "thin hanging tendrils ending in glowing drops, six sturdy legs",
  // géants de fin de partie (souche-geants.ts)
  pounder:
    "a massive hunched siege beast on six short thick legs: a huge glowing acid green bile sac on its rump bound by black ribs and a slate-grey strap, " +
    "a long ringed fleshy mortar barrel rising from its shoulders forward and steeply up with a slate-grey muzzle ring and bone spikes around a glowing mouth, a low ram head with curled bone horns",
  hive:
    "a giant walking hive: a tall domed hive of dark brown bark dotted with rows of glowing acid green honeycomb cells rimmed in black chitin, two slate-grey bands around it and three black chimneys on top, " +
    "carried high on six long arched black legs, a cluster of rust-red eggs hanging under its belly, a small head with a slate-grey collar frill at the front",
  chasm_worm:
    "a colossal segmented worm bursting out of a mound of earth: a thick ringed rust-red body lying on the ground behind, armoured with black and slate-grey chitin arches and a row of bone spikes, " +
    "its front reared high, ending in a huge round gaping maw facing forward, ringed with inward-pointing bone fangs around a glowing acid green throat, four big bone lips opening like petals",
  medusa:
    "a colossal floating jellyfish creature drifting in the air: a tall rounded bell of rust-red flesh veined with glowing acid green sap, a crown of slate-grey chitin plates and glowing green gas sacs on top, " +
    "a slate-grey band and scalloped lobes around the rim, four frilled oral arms and dozens of long thin trailing tentacles beaded with glowing acid drops hanging far below it",
  ichneumon:
    "a slender parasitic wasp seen from above at an angle: a very thin black chitin body with a thread-like waist, a long curved abdomen ringed with slate-grey bands and glowing green eggs on its flanks, " +
    "two pairs of narrow dark membrane wings veined with glowing green, big amber eyes, very long bent antennae, and an extremely long thin bone ovipositor trailing behind, longer than its body",
  // Sylve errante et sangsue (souche-sylve.ts)
  sylvan:
    "a giant walking tree: a thick gnarled dark brown bark trunk with two slate-grey bands and thin glowing acid green sap veins, two small amber eyes in a knot of the bark, " +
    "a wide rounded crown of dark green foliage clumps with hanging glowing acid green sap fruit, standing high on six long arched root-legs of bark ending in bone claws",
  leech:
    "a flat segmented leech crawling low on the ground: a long ringed rust-red body banded with black chitin rings and one slate-grey band, a glowing acid green sac on its back, " +
    "a large round sucker mouth at the front with a slate-grey rim and a crown of small bone teeth around a glowing acid green throat",
  chimera:
    "a monstrous stitched chimera beast on six arched black chitin legs, low and massive, head down: a rust-red flesh thorax sewn to a dark green abdomen by a glowing acid green scar with bone staples, " +
    "a ridge of bone vertebrae along its back crossed by three slate-grey arches, a glowing acid green sac caged by black ribs on its rump, fans of bone quills with glowing tips on its shoulders, " +
    "huge curved bone sabre fangs and mismatched amber and green eyes on a black chitin head, two barbed fleshy tentacles under its jaw, a swollen glowing amber blood bladder at the tip of its tail",
  chimera_cocoon:
    "a huge low fused cocoon on a mound of torn earth: three swollen lobes of black and rust-red chitin melted together, wrapped in pale silk strands, glowing acid green seams between four hard valves, " +
    "a slate-grey band around its waist, a bone spike, a claw and a chitin plate of the devoured creatures breaking through the shell",
};

/** Illustrations (pas d'arrière-plan transparent). */
/**
 * Style des icônes des Transhumants (peuple nomade en convoi de chenillards) : même cadrage que STYLE.
 * Matières des modèles (assets/models/transhumants.ts, nomades/) : plaques de tôle rivetées et rapiécées de
 * teintes dépareillées, rouille, peinture écaillée, bâches de toile beige, planches et caisses, cuivre, petites
 * lampes ambre. Les bandes à la couleur du joueur sont rendues en bleu acier passé (l'icône est la même pour
 * tous les joueurs).
 */
export const TRANSH_STYLE =
  "Single game icon for a sci-fi real-time strategy game interface, showing one vehicle or machine of a nomadic scavenger faction that lives in a moving convoy of tracked vehicles. " +
  "Clean stylized 3D hard-surface render with simple chunky shapes, three-quarter top-down view, riveted grey sheet-metal plates patched with mismatched panels, rusty orange-brown plates, chipped paint, " +
  "weathered wooden planks and crates, tan canvas tarps, copper pipes, small warm amber lamps, a few faded steel-blue painted stripes, soft studio rim light, " +
  "high contrast readable silhouette, centered, subject fills about 80% of the frame, " +
  "isolated on a fully transparent background, no text, no letters, no numbers, no border, no frame, no ground, no cast shadow.";

/** Style des objets des Transhumants (relevés) : petits objets de récupération, lisibles à 18 pixels. */
export const TRANSH_ITEM_STYLE =
  "Single resource item icon for a sci-fi strategy game interface, one small salvaged object from a nomadic scavenger faction. " +
  "Clean stylized 3D render with a very simple bold shape, three-quarter view, soft studio light with a thin warm rim light, " +
  "high contrast readable silhouette, centered, fills about 75% of the frame, isolated on a fully transparent background, " +
  "no text, no letters, no border, no frame, no ground, no cast shadow.";

/** Objets des Transhumants (couleurs de sim/src/data.rs). */
export const TRANSH_ITEMS = {
  releves: "a rolled survey chart of yellowed paper (#e8b84a) tied with a red cord, lying across a small brass surveying compass",
  metal_ore: "a rough chunk of mixed metal ore, dull bronze-grey rock (#8f7d6b) streaked with both slate-grey iron veins and bright orange copper veins",
};

/**
 * Modules déployés des Transhumants. Chaque description suit le modèle 3D (nomades/*.ts) : le chenillard posé sur
 * ses stabilisateurs, son gréement dressé ; le même module replié est dans TRANSH_UNITS (« ch_… »).
 */
export const TRANSH_BUILDINGS = {
  t_drill: "a deployed nomad drilling rig: a tracked carrier resting on four extended stabilizer legs with pads, a tall lattice drilling mast raised upright at the back, a spiral drill rod plunged into the ground, a motor head at the top",
  t_furnace: "a deployed nomad smelter: a tracked carrier on stabilizer legs, a big crucible glowing orange tilted between two pillars, a tall telescopic chimney raised, a blower box with a duct",
  t_assembler: "a deployed nomad assembler: a tracked carrier on stabilizer legs, a jointed robotic arm raised over a turntable, a workbench under a wide tan canvas awning, crates of parts",
  t_refinery: "a deployed nomad refinery: a tracked carrier on stabilizer legs, three distillation columns standing upright, a horizontal tank, a swinging pipe and a small burning flare stack",
  t_generator: "a deployed nomad power generator: a tracked carrier on stabilizer legs, a diesel engine block with tall exhaust stacks, a radiator with a horizontal fan, a raised telescopic lattice power pylon with insulators",
  t_hold: "a deployed nomad storage depot: a tracked carrier on stabilizer legs, a long rusty shipping container, a stacked container with an open door, crates under a cargo net, a raised loading crane, side boards lowered as loading docks",
  t_lab: "a deployed nomad laboratory: a tracked carrier on stabilizer legs, a tan canvas shelter on a frame with two side extensions slid out and a porthole, a tall telescopic observation mast with a satellite dish, two antennas",
  t_workshop: "a deployed nomad vehicle factory: a large tracked carrier on stabilizer legs, a long tan canvas hangar tent extended on steel hoops, a lowered loading ramp at the front, crates and tools",
  t_bastion: "a deployed nomad heavy gun bastion: a tracked carrier on stabilizer legs, a large faceted armored turret raised on a telescopic column with a long heavy cannon, sandbags and ammunition crates",
  t_pole: "a portable electric relay mast: a tripod of three wooden poles tied together near the top, a two-stage telescopic steel mast rising from the tripod, a crossbar with white ceramic insulators, three thin cables anchored to small ground pegs, a small pennant on top, an amber lamp",
  ark_dock: "a small portable power generator set on skids, a boxy engine with an exhaust pipe, a power socket box with a coiled cable, a short mast with an amber lantern",
  t_beacon: "a small seismic sensor stake planted almost flush in the dirt: a round rusty steel plate on the ground with three anchor feet, a low copper bell-shaped geophone ringed with iron, a short steel mast with a colored band, a thin whip antenna and a small glowing cyan diode, a canvas bag and a clod of earth beside it",
};

/**
 * Unités des Transhumants. Chaque description suit le modèle 3D (transhumants.ts, nomades/*.ts) ; un chenillard
 * (« ch_… ») porte son module replié sur le plateau, gréement couché.
 */
export const TRANSH_UNITS = {
  ark: "the Ark, a huge long armored land-train vehicle on four wide track units, a long hull with side skirts, a bow turret with a cannon, a bridge with a narrow glazed slit, a row of tan canvas tents on hoops and smoking chimneys along the deck, a folded crane, a twin-barrel anti-aircraft turret at the stern",
  ark_car: "a flat armored trailer wagon on two short track units with a towbar and a hook, a deck of planks and steel plates with low side rails, empty",
  ch_drill: "a folded drilling rig on a tracked carrier: a small driver cab on the left, an engine and toolboxes, a lattice drilling mast lying folded along the deck with a spiral drill bit, stabilizer legs tucked in",
  ch_furnace: "a folded smelter on a tracked carrier: a big round crucible cradled between two pillars, a short lowered chimney, a blower box with a duct, a small driver cab at the front left",
  ch_assembler: "a folded assembler on a tracked carrier: a jointed robotic arm folded down on a turntable, a workbench under a tan canvas awning, crates of parts, a small driver cab at the front left",
  ch_refinery: "a folded refinery on a tracked carrier: distillation columns lying down along the deck, a horizontal tank, pipes and a short flare stack, a small driver cab at the front left",
  ch_generator: "a folded power generator on a tracked carrier: a diesel engine block with exhaust stacks, a radiator with a fan, a lowered telescopic power pylon, cable drums, a small driver cab at the front left",
  ch_hold: "a folded storage depot on a tracked carrier: a long rusty shipping container, a stacked container with a door, crates under a cargo net, a small folded loading crane, a small driver cab at the front left",
  ch_lab: "a folded laboratory on a tracked carrier: a tan canvas shelter on a frame with a porthole, a lowered observation mast with a small satellite dish, two antennas, a small driver cab at the front left",
  ch_workshop: "a folded vehicle factory on a large tracked carrier: a long telescopic tan canvas hangar tent on steel hoops, a folded loading ramp at the front, crates and tools, a small driver cab at the front left",
  ch_bastion: "a folded heavy gun turret on a tracked carrier: a faceted armored turret lowered on its column with its long barrel pointing backwards, sandbags and ammunition crates, a small driver cab at the front left",
  tracker: "a light scout buggy with four big tires, an open patched body, a roll cage, a canvas sunshade, an observation mast with an amber optic and a machine gun, fuel cans",
  rider: "a fast light tank on wide tracks, a low hull with a sloped glacis, side skirts, a flat faceted turret with a medium cannon and a canvas mantlet, rolled tarps and fuel cans on the rear deck",
  harrow: "a mobile anti-aircraft vehicle on light tracks, a turret carrying four cannons pointing up to the sky in two pods, a canvas skirt, an amber gunsight",
  towed_gun: "a towed field gun: a small tracked tractor with a tarp-covered cab pulling a two-wheeled gun carriage with joined trails, a long raised steel barrel, a canvas gun shield",
  ram: "a heavy armored battering vehicle on wide tracks, thick track guards, a hull of sloped rusty plates, a huge toothed chevron steel ramming prow at the front, exhaust pipes, a low cockpit with a narrow slit",
  t_cart: "a small tracked cargo cart: two short tracks, a low chassis, a driver seat with handlebars and a windscreen under a canvas awning at the front left, an open bed with wooden side boards, a folded towbar at the back",
  turret_gun: "a small deployable machine-gun turret on a tiny tracked mount with four outstretched support legs, a boxy armored mount with twin machine guns",
  turret_aa: "a small deployable anti-aircraft turret on a tiny tracked mount with four outstretched support legs, twin long barrels pointing up to the sky",
  turret_mortar: "a small deployable mortar turret on a tiny tracked mount with four outstretched support legs, a short wide mortar tube angled steeply upward",
  mastiff: "a four-legged scrap-metal assault robot dog: a broad engine-block chest, a hunched back, a thin rear, four jointed legs, a low head shaped like an excavator bucket with a toothed jaw, sheet-metal ears, a chain tail",
  drover: "a mid-sized two-legged scrap-metal assault robot: reverse-jointed girder legs with hydraulic pistons and flat track-pad feet, a squat torso made of a patched horizontal steel tank with a rusty chest plate and a narrow glowing amber visor slit, a small boxy head with a single amber eye, short arms whose forearms are twin autocannons with muzzle brakes, two exhaust stacks on its back",
  herder: "a large heavy two-legged scrap-metal assault walker: thick straight girder legs with tractor-tire knees and wide track-pad feet, a broad riveted rust-orange box torso with a sloped armored prow and a small glazed cab on top, huge shoulder pauldrons with empty steel weapon cradles, forearms that are heavy cannons with muzzle brakes, an engine block and two tall exhaust stacks on its back",
  shepherd: "a giant hunched scrap-metal command walker: a boiler chest with a glowing amber firebox, truck-cab shoulders, a long tan canvas tarp coat, a low head with hanging cables under a sensor dome, girder legs wrapped in canvas, a claw left arm, a crane-jib right arm crowned with copper electrodes",
  t_shield_cart: "a small tracked shield projector cart: two short tracks, a low chassis, a closed cab at the front left, a generator box in the middle, an emitter mast with copper rings and a glowing cyan globe on top, capacitors lying at the back",
  t_roll_droid: "a rusty scrap-metal combat droid deployed on three thin arched legs, a domed head, two arms with twin blasters, a rolled sand-coloured tarp strapped on its curved back and a small pennant, next to its rolled-up closed armoured wheel form",
  emp_mine: "a small round rolling landmine on four little rubber wheels: a low rusty disc body, a polished metal dome wound with two copper coils, a short antenna and a glowing cyan light on top, half sunk into the dirt with small sparks of blue electricity around it",
  t_shaped_mine: "a small round rolling landmine on four little rubber wheels: a low rusty disc body topped by an upside-down steel shaped-charge cone ringed with iron bands, a bolted sheet-metal lid, three rusty fins, a small red detonator box with a short antenna and an amber light, half sunk into the dirt",
  t_mine_cart: "a small tracked minelayer cart: two short tracks, a low chassis, a driver seat with handlebars under a tan canvas awning at the front, a steel rack on the deck holding two stacks of round rusty landmines strapped down, a tilted chute at the back where mines drop to the ground, a small pennant and an amber lantern",
  mecano: "a squat scrap-metal mechanic droid on two short tracks: a barrel-shaped riveted rusty body, a small domed head with a single amber eye lens, two jointed manipulator arms with a clamp and a wrench, a copper tractor-beam emitter on a short mast at its back, a small dish ringed with copper coils around a glowing cyan core, toolboxes and a coiled cable",
};

/**
 * Style des icônes des Anciens (peuple savant, bâtisseur des ruines, revenu d'exil avec une cité volante) : même cadrage
 * que STYLE. Matières des modèles (assets/models/legataires.ts, jeu de matières « legat ») : métal gris très clair et
 * acier polis, verre bleu ciel ; la couleur du joueur, un simple liseré, est rendue en bleu acier. Tout vole par
 * antigravité : ni ailes, ni tuyères, ni fumée. Rendu technique et réaliste (demande du 21 décembre 2026 : « moins
 * futuriste ») : structure et mécanique visibles, peu de lumière. Un contre-jour froid détache le métal clair du fond sombre.
 */
export const LEGAT_STYLE =
  "Single game icon for a sci-fi real-time strategy game interface, showing one floating machine or structure of an ancient, highly advanced civilisation " +
  "that built great ruins long ago and has returned from exile, using antigravity. " +
  "Detailed realistic 3D render of a believable engineered object, like a high-end hard-surface concept model, three-quarter top-down view, " +
  "visible structure and mechanics: ribs, girders, bolted panels, hinges, hydraulic pistons, cables, hatches, vents and seams, " +
  "brushed and polished light-grey steel and pale aluminium with subtle wear, real glass with steel mullions, " +
  "only a few small restrained pale-blue indicator lights and emitter plates, a thin steel-blue trim, " +
  "no wings, no jet engines, no smoke, no rust, not cartoonish, not toy-like, no neon glow, " +
  "crisp cool rim light outlining the pale shapes so they stand out on a dark interface, " +
  "high contrast readable silhouette, centered, subject fills about 80% of the frame, " +
  "isolated on a fully transparent background, no text, no letters, no numbers, no border, no frame, no ground, no cast shadow.";

/** Style des objets des Anciens (masse, énergie) : un symbole très simple, lisible à 18 pixels. */
export const LEGAT_ITEM_STYLE =
  "Single resource item icon for a sci-fi strategy game interface, one simple symbolic object of an ancient, highly advanced civilisation " +
  "with mirror-polished silvery metal and sky-blue glass. " +
  "Clean stylized 3D render with a very simple bold shape, three-quarter view, soft studio light with a crisp cool rim light, " +
  "high contrast readable silhouette, centered, fills about 75% of the frame, isolated on a fully transparent background, " +
  "no text, no letters, no border, no frame, no ground, no cast shadow.";

/** Objets des Anciens (couleurs de sim/src/data.rs) : deux symboles qui ne se confondent pas, l'un plein, l'autre lumineux. */
export const LEGAT_ITEMS = {
  masse: "a compact stack of three thick hexagonal ingots of mirror-polished pale silver metal (#b8c0c8), two side by side and one on top, bevelled edges catching the light, a thin glowing cyan line along each seam",
  energie: "a single tall faceted crystal of glowing sky-blue light (#8fd8ff), pointed at both ends, floating upright inside a thin polished silver hexagonal ring, a soft blue glow around it",
};

/** Hangars de la Cité posée (assets/models/legataires.ts) : l'aire de pose sous la Cité ; à distinguer de la Cité elle-même. */
export const LEGAT_BUILDINGS = {
  cite_dock: "a wide flat hexagonal landing pad of polished pale silver metal seen from above, a glowing cyan hexagonal ring inlaid in the deck and a smaller inner ring, six small amber beacon lights at its six corners, a large dark rectangular hangar door opening in the deck at the front edge with a thin steel-blue trim, a small sleek silver shuttle parked on the pad",
  l_anneaux: "a small flat hexagonal platform of polished pale silver metal seen from above, five thin stacked metal rings inside a round recess around a glowing pale blue glass lens, three slender silver pylons at the corners each tipped with a glowing cyan crystal",
  l_relai: "a small flat hexagonal platform of polished pale silver metal, a tall slender tapering silver mast with three thin fins on a tripod base, topped by a glowing blue glass sphere inside two crossed thin glowing cyan rings, three small dish receivers near the base facing outward",
  l_forge: "a small flat hexagonal platform of polished pale silver metal seen from above, a short round glass rotunda in the middle, three slender silver arms holding a thin ring above it, six small glowing cyan spindle-shaped drones resting on cradles around the ring",
  // bâtiments de dalle de la Cité (assets/models/legataires.ts, `slotMakers`) : fiche d'une dalle, comme la barre d'un ingénieur
  l_dalle_hangars: "a small flat hexagonal platform of polished pale silver metal, a low hangar of three nested pointed vaults with a dark open bay and a glowing cyan door frame at the front, a short landing strip with glowing chevrons",
  l_dalle_tourelle: "a small flat hexagonal platform of polished pale silver metal carrying a round armoured turret with a white teardrop dome and two short twin plasma barrels with glowing cyan tips, a thin glowing cyan ring around its base",
  l_dalle_labo: "a small flat hexagonal platform of polished pale silver metal carrying a round research hall with a large sky-blue glass dome, thin silver ribs over the dome and a small glowing cyan antenna on top",
  l_dalle_reacteur: "a small flat hexagonal platform of polished pale silver metal carrying a compact reactor: three short white cylinders around a glowing cyan sphere core held in a silver cage, faint blue light rising",
  l_dalle_silo: "a small flat hexagonal platform of polished pale silver metal carrying three tall rounded silver silos of different heights with thin cyan bands and a stack of hexagonal pale silver ingots at their foot",
  l_dalle_antiair: "a small flat hexagonal platform of polished pale silver metal carrying two round white turrets, each with four thin barrels pointed steeply at the sky, small glowing cyan tips",
  l_dalle_dock: "a small flat rectangular platform of polished pale silver metal with two long parallel cradle arms, a glass gantry bridging over them and a slim control tower with a glowing cyan light",
  l_dalle_canon: "a small flat hexagonal platform of polished pale silver metal carrying a low white turret with one very long heavy cannon barrel with three steel collars, raised slightly upward, a glowing cyan ring at the muzzle",
  l_dalle_bruleur: "a small flat octagonal platform of polished pale silver metal carrying a round white combustion chamber with a band of glowing orange portholes under a clear glass dome, a slim white chimney with steel rings glowing orange at its top, and two small white hoppers of dark grey ore feeding the chamber from the sides",
  l_dalle_synthe: "a small flat square platform of polished pale silver metal carrying a white press with two jaws lined with glowing cyan light gripping a dark grey ore ingot on a small plinth, two white coil columns wrapped in glowing cyan rings behind it, and a small stack of dark grey ingots beside it",
  // posés sur la carte (assets/models/legataires_avant_postes.ts)
  l_garde: "a small flat hexagonal platform of polished pale silver metal, a short steel pillar carrying a white teardrop turret with one long plasma barrel glowing cyan at the tip, three slim pylons around it with glowing cyan crystal tips holding a thin glowing ring",
  l_avant_poste: "a large hexagonal outpost platform of polished pale silver metal with two stepped tiers, a central glass tower with silver ribs topped by a glowing sphere inside two crossed cyan rings, a launch ring with small amber drones on one side, a small vaulted hangar at the front and a radar dish at the back",
  // artefacts de la carte (assets/models/legataires_artefacts.ts) : vestiges originaux, posés pour tous les joueurs
  art_porte: "a large upright ring of weathered grey stone blocks standing on a low stone dais with three steps, thin glowing cyan rune slits between the blocks, a shimmering pale cyan light film filling the ring, a small stone pillar console with a glowing cyan orb beside it",
  art_ruche: "the half-buried wreck of a huge dark organic spaceship lying on its side in a sand drift, a ribbed charcoal hull with black curved ribs, rows of tall dark spines along its back, small glowing amber pods along its flanks, a torn fin lying nearby",
  art_pyramide: "an unfinished ancient Egyptian pyramid of bright golden-yellow limestone with smooth sloping faces on the lower part, the top third missing: a flat summit with rough exposed stepped courses of big blocks, some blocks fallen on the slopes, a brown mud-brick construction ramp running up one side, a dark entrance with a lintel at the front flanked by two small obelisks, sand dunes at its foot",
  art_station: "a huge grey metal sphere half sunk into a ring-shaped crater, rows of dark square hull plates, a tilted steel docking ring around it and a broken second ring above, two glowing cyan cracks in the hull, bent antennas with a red light on top, metal debris around",
  art_croiseur: "the wreck of a long pale grey arrowhead-shaped warship lying flat with its pointed bow buried in sand, a stepped upper hull with a central ridge, a low glass-slitted command deck at the rear, a square engine block with three dark nozzles, a glowing cyan crack across the middle",
  art_marcheur: "a giant boxy grey four-legged war machine lying toppled on its side on a patch of white snow, four jointed metal legs sticking up in the air with dark knee joints and round feet, a round sensor dome with a red band at the front end, amber portholes along the body",
  art_chasseur: "a small pale grey fighter plane with delta wings and twin tail fins, its nose stuck at a steep angle into a dark round crater, a blue glass canopy, red stripes on the wings, a faint amber glow in its rear engine, clods of earth around",
  art_robot: "the chrome frame of a giant humanoid robot lying on churned earth, a sleek elongated head with a single glowing red visor slit, a ribbed spine and arched chrome ribs, a red energy core in the chest, one arm raised to the sky with an open metal hand",
  art_ver: "the skeleton of a giant worm arching out of a wide patch of rust-orange sand, a long bone spine with ring-shaped vertebrae growing larger toward the head, a huge round toothy mouth ring at the front resting on the sand",
  art_epave: "the wreck of a dark ribbed biomechanical ship shaped like a split seed pod, two glowing acid-green slits along its open front, curved crests on its back, a nest of brown leathery cocoons with glowing green tips on black ground in front of it",
  art_tuyau: "a fluted pale stone column on a square stone slab, a glowing amber cube floating and tilted on one corner above the column, two thin glowing cyan rings orbiting the cube, four small stone posts with cyan lights at the corners",
  art_bolide: "the wreck of a desert racing pod: two very long pale silver jet engines with split jaw-like front air intakes, yellow and red bands and small fins, one lying in a furrow and one stuck at an angle in the sand, a zigzag glowing cyan energy arc between them, two slack dark cables trailing to a tiny overturned open cockpit pod with a rounded yellow nose, on rippled sand",
  art_canonniere: "the wreck of a bulky pale grey troop gunship lying on its belly on red desert ground, a rounded bulbous nose with two stepped blue glass canopies, a big side door open on a dark empty troop bay framed in red, two blue glass bubble turrets at the wing roots, one short swept wing torn off and lying nearby, a tail boom with a fin, tall red rock spires around",
  art_araignee: "a large silver spherical war droid standing on three long thin jointed legs whose knees rise above the body, the fourth leg broken at the knee, the round body tilted and resting half on the ground, a long cannon with a dish pointing to the sky from the top, a glowing red sensor eye at the front, on mossy forest ground with ferns, a stump and puddles",
  art_chenillard: "a huge tall rust-brown tracked desert fortress vehicle shaped like a slanted trapezoid, four big dark caterpillar track blocks at its corners, a lowered ribbed ramp at the sloped front, a long dark horizontal window slit on the command deck at the top, riveted plates, vents, ladders, a walkway, antennas and a small crane on the roof, sand piled around",
  // art_croix : description refusée par le service d'images (21 décembre 2026) ; l'icône est tirée de l'aperçu Sculta du modèle
  art_croix: "a pale grey starfighter with four wings spread in an X shape, red stripes on the wings, four round engines and long cannons at the wingtips, its long pointed nose plunged into a dark round swamp pool, a small dome behind the blue canopy, a big dead gnarled tree with roots, reeds, hanging moss and vines around, green swamp ground",
  art_barge: "the burned wreck of a large sand-colored wooden sail barge with ornate railings, two masts with torn off-white sails and a deck cannon, a blackened hole in its hull, run aground and tilted at the edge of a big funnel-shaped sand pit with a dark round mouth at its bottom ringed with white pointed teeth and a beak, a few rust-red tentacles on the slope",
};

/** Unités des Anciens (assets/models/legataires.ts). Les vaisseaux voisins se distinguent par la silhouette : machine d'extraction, fer de lance, navette trapue. */
export const LEGAT_UNITS = {
  cite: "a floating city engineered like real architecture, seen from a three-quarter view: a thick hexagonal base platform of heavy light-grey steel with stepped terraces at its corners, " +
    "under it a deep machine hull of ribs, girders and heat-sink fins with a ring of pale-blue emitter plates at the bottom; " +
    "from its centre rises one tall tiered tower, the dominant feature, built like a skyscraper: stacked glass curtain-wall stages with steel mullions and floor slabs, each stage narrower than the one below, braced by six slim steel buttresses, ending in a thin antenna mast; " +
    "six much lower slender needle towers with glass bases stand around it near the platform edges, small antennas and service hatches",
  cite_vol: "a floating city in flight, engineered like real architecture, seen from a three-quarter view from slightly below: a thick hexagonal base platform of heavy light-grey steel with stepped terraces at its corners, " +
    "under it a deep machine hull of ribs, girders and heat-sink fins with a ring of pale-blue emitter plates at the bottom; " +
    "from its centre rises one tall tiered tower, the dominant feature, built like a skyscraper: stacked glass curtain-wall stages with steel mullions and floor slabs, each stage narrower than the one below, braced by six slim steel buttresses, ending in a thin antenna mast; " +
    "six much lower slender needle towers with glass bases stand around it near the platform edges, small antennas and service hatches, a faint pale-blue shimmer of air under the hull",
  l_collector: "a heavy flying mining drone, engineered and believable: a hexagonal armoured hold body of brushed light-grey steel with bolted panels, corner ribs and a small inspection window on each face, a pointed hexagonal roof with a hatch and a small transmitter lens on a fork mount; " +
    "underneath, a stubby funnel and a heavy spiral drill bit pointing down, surrounded by three jointed hydraulic grab arms with pistons; " +
    "around the body three cylindrical lift pods on strut arms, with pale-blue emitter plates underneath and folding landing legs with foot pads",
  l_pointe: "a small wingless antigravity fighter seen from above, pointing to the upper right, shaped like a broad arrowhead of mirror-polished pale silver metal, wide and flat at the back and sharp at the front, a sky-blue glass canopy in its middle, two short blade-like emitter prongs at the nose with glowing cyan tips, a large glowing cyan antigravity ring encircling its rear half, bold compact silhouette",
  l_navette: "a stubby research shuttle of polished pale silver metal with rounded square edges, a large sloped mirror sky-blue windshield at the front, a small glass sensor dome under the nose and two thin antennas, a flat rear ramp, two long rounded antigravity pods on its flanks held by short pylons and ringed with glowing cyan bands, glowing cyan discs underneath",
  l_arpenteur: "a slim one-seat antigravity scout sled hovering just above the ground, a low teardrop hull of polished pale silver metal with a sky-blue glass canopy, two thin steel skids glowing cyan underneath, a small sensor mast with a cyan ring at the back and a short gun on a low turret",
  l_egide: "a hovering hexagonal shield platform of polished pale silver metal, a mirror sky-blue glass dome in the middle surrounded by three stacked glowing cyan projector rings held by slim pylons, thin glass panels along its six sides and a short plasma cannon at the front",
  l_lame: "a long flat wingless antigravity attack ship shaped like a blade, of mirror-polished pale silver metal, two thin parallel side hulls with cyan light lines, a sky-blue glass canopy, a large glowing cyan antigravity ring around its rear third and twin guns under the nose",
  l_dalle: "a futuristic hexagonal floating platform of pale silver metal with a glowing cyan rim, carrying a sleek hangar of three nested pointed vaults with a glowing blue glass bay at the front, a short runway with glowing rails and chevrons, small amber lights",
  l_amiral: "a colossal flagship, a warship and a flying city in one: a long spearhead-shaped hull of pale silver armour plates in several stepped decks, its bow split into two mandibles holding a large round glowing cyan lens, a big ring-shaped gate set flat in the foredeck, a stepped glass and metal pyramid city at the stern with a command bridge, slim towers and a tall blue blade-like spire, twin-barrel turrets along the deck edges, and on each side a long separate hangar pod joined by thick arms, its open deck covered by a row of slim arches with small sleek attack ships parked underneath",
  l_prisme: "a long blocky battle cruiser made of chamfered armour blocks, very light metallic grey hull with raised plates, glossy sky-blue glass skylights and window bands, thin glowing cyan lines along the edges: a tall rear block with a stepped roof and four round glass ports, two boxy side pods open at the front on each flank, a raised neck carrying a bridge with a faceted sky-blue window, a wide central deck with stepped flanks and a long recessed trench lit by a cyan strip, a tapered chamfered bow with a small bay and two thin forward antennas, faint cyan antigravity glow underneath, no engines",
  l_char: "a heavy wingless antigravity battle tank hovering low, a wide wedge-shaped hull of polished pale silver metal, two long rounded antigravity pods on its flanks with glowing cyan undersides, a big round white turret with a sky-blue visor and two long plasma cannon barrels",
  l_colon: "a long slender wingless colony transport ship of polished pale silver metal, a spindle-shaped hull with a sky-blue canopy, a large hexagonal glass cargo bay on its back holding a folded small outpost with a glowing mast, three glowing cyan antigravity rings along the hull",
};

export const ART = {
  keyart: {
    size: "1536x1024",
    background: "opaque",
    prompt:
      "Wide cinematic key art for a futuristic sci-fi real-time strategy game, title screen background. " +
      "Night battlefield on an alien plain seen from high above: sprawling automated factories connected by glowing conveyor lines, " +
      "columns of robots and tanks advancing, distant explosions, aircraft contrails, a huge commander mech silhouette in the foreground left. " +
      "Deep navy and charcoal tones with luminous cyan (#3EF0FF) lights and a few amber (#FFB547) highlights, volumetric haze, " +
      "painterly but crisp, dark enough to put interface panels on top, large calm dark area in the center, no text, no logo, no letters.",
  },
  emblem: {
    size: "1024x1024",
    background: "transparent",
    prompt:
      "Minimal futuristic faction emblem for a sci-fi strategy game: a sharp angular chevron crown shape made of thin glowing cyan (#3EF0FF) lines " +
      "and gunmetal plates, with a small amber (#FFB547) diamond in the center, symmetric, flat vector-like 3D, " +
      "isolated on a fully transparent background, no text, no letters.",
  },
};

/** Style des petites décorations du sol (panneaux face à la caméra, vues de trois quarts de haut). */
export const DECOR_STYLE =
  "Single small terrain decoration sprite for a futuristic sci-fi real-time strategy game seen from a high camera. " +
  "Clean stylized 3D render, three-quarter top-down view from about 50 degrees above the horizon, soft even daylight from the upper left, " +
  "muted natural colors, slightly desaturated, matte, readable simple silhouette, the base of the object touches the bottom of the frame, " +
  "centered horizontally, isolated on a fully transparent background, no ground plane, no cast shadow, no text, no border.";

/**
 * Décorations : clé → description. L'ordre est celui des cases de l'atlas (process.py) et du
 * tableau DECOR_KINDS de packages/client/src/render/decor.ts.
 */
export const DECOR = {
  grass_tuft: "a small tuft of wild green grass blades with two thin seed stems",
  bush: "a round leafy green shrub bush, dense small leaves",
  flowers: "a small clump of green leaves with tiny yellow and white wildflowers",
  conifer: "a small stylized conifer pine tree, dark green layered foliage, short brown trunk",
  stump: "an old cut tree stump with exposed rings and a few roots, brown wood",
  dead_tree: "a small dead leafless tree with twisted grey-brown bare branches",
  dry_shrub: "a dry tumbleweed-like shrub with thin yellow-brown twigs",
  rocks: "a small cluster of three grey rounded stones of different sizes",
  boulder: "a single weathered grey granite boulder with a few cracks and a bit of moss",
  reeds: "a clump of tall green and tan reeds and cattails",
  fallen_log: "a fallen mossy tree log lying on its side with pale cut ends, a broken branch and two small brown mushrooms",
  ruined_pillar: "a weathered broken stone column on a square base, slanted break at the top, ivy and moss, a fallen drum beside it",
  fern: "a lush green fern clump with arching fronds spreading outward",
  crystal: "a small cluster of pale cyan translucent crystals growing from a grey rock, faint inner glow",
  snow_pine: "a small stylized conifer pine tree covered with snow, dark green under white snow",
  ice_rock: "a small grey rock partly covered with snow and ice",
};

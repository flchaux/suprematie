//! Simulation déterministe du STR, compilée en WebAssembly.
//! Interface : init, step, render_buffer, snapshot, restore (+ fonctions d'aide pour l'interface et les bots).
//! Les échanges passent par un tampon d'entrée (`in_buf`) et un tampon de sortie (`out_ptr`/`out_len`).

pub mod diag;
pub mod admin;
pub mod aide;
pub mod ameliorations;
pub mod ancrage;
pub mod arche_bord;
pub mod belts;
pub mod legataires;
pub mod biomes;
pub mod cartes;
pub mod bouclier;
pub mod buildings;
pub mod camp;
pub mod campagne;
pub mod chariots;
pub mod combat;
pub mod composants;
pub mod convoi;
pub mod data;
pub mod drones;
pub mod eau;
pub mod essaim;
pub mod familles;
pub mod fixed;
pub mod flow;
pub mod formation;
pub mod gabarits;
pub mod gaz;
pub mod gisements;
pub mod lave;
pub mod grid;
pub mod liaisons;
pub mod logistics;
pub mod fret;
pub mod metamorphose;
pub mod chimere;
pub mod morsure;
pub mod missiles;
pub mod map;
pub mod mecano;
pub mod nature;
pub mod ver;
pub mod invasion;
pub mod mine;
pub mod guerilla;
pub mod orders;
pub mod plans;
pub mod prof;
pub mod postures;
pub mod priorite;
pub mod puits;
pub mod ponte;
pub mod races;
pub mod rampe;
pub mod repli;
pub mod ravitaillement;
pub mod reglages;
pub mod render;
pub mod reseau_logi;
pub mod rng;
pub mod save;
pub mod ser;
pub mod soil;
pub mod sorties;
pub mod souche;
pub mod sangsue;
pub mod sylve;
pub mod tourelle_mobile;
pub mod transfert;
pub mod trains;
pub mod transhumants;
pub mod troupeau;
pub mod twins;
pub mod units;
pub mod world;
pub mod zone_eco;

use std::cell::RefCell;
use world::World;

thread_local! {
    static WORLD: RefCell<Option<World>> = const { RefCell::new(None) };
    static INBUF: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn read_i32s(n_words: u32) -> Vec<i32> {
    INBUF.with(|b| {
        let b = b.borrow();
        let n = (n_words as usize).min(b.len() / 4);
        (0..n).map(|i| i32::from_le_bytes([b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]])).collect()
    })
}

fn set_out_i32(v: &[i32]) -> *const u8 {
    OUT.with(|o| {
        let mut o = o.borrow_mut();
        o.clear();
        o.reserve(v.len() * 4);
        for x in v {
            o.extend_from_slice(&x.to_le_bytes());
        }
        o.as_ptr()
    })
}

fn set_out_bytes(v: Vec<u8>) -> *const u8 {
    OUT.with(|o| {
        *o.borrow_mut() = v;
        o.borrow().as_ptr()
    })
}

fn with_world<R>(f: impl FnOnce(&mut World) -> R, default: R) -> R {
    WORLD.with(|w| match w.borrow_mut().as_mut() {
        Some(w) => f(w),
        None => default,
    })
}

/// Réserve le tampon d'entrée de `n` octets et renvoie son adresse.
#[no_mangle]
pub extern "C" fn in_buf(n: u32) -> *mut u8 {
    INBUF.with(|b| {
        let mut b = b.borrow_mut();
        b.resize(n as usize, 0);
        b.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn out_len() -> u32 {
    OUT.with(|o| o.borrow().len() as u32)
}

/// Crée une partie. Paramètres (i32) dans le tampon d'entrée : [graine, taille, eau, nb joueurs, (équipe, bot, mult. ressources, mult. construction)…]
#[no_mangle]
pub extern "C" fn init(n_words: u32) -> u32 {
    let p = read_i32s(n_words);
    let mut w = World::new(&p);
    w.place_start_buildings();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Applique les ordres du tick (i32 dans le tampon d'entrée), avance d'un tick, renvoie le hash d'état.
#[no_mangle]
pub extern "C" fn step(n_words: u32) -> u32 {
    let o = read_i32s(n_words);
    with_world(|w| w.step(&o), 0)
}

/// Comme `step`, sans calculer le hash d'état (ticks où personne ne le lit) ; renvoie toujours 0.
#[no_mangle]
pub extern "C" fn advance(n_words: u32) -> u32 {
    let o = read_i32s(n_words);
    with_world(|w| w.advance(&o), ());
    0
}

#[no_mangle]
/// Tampon de rendu de la zone ; `n_pins` références de bâtiments (u32) dans le tampon d'entrée y sont ajoutées
/// où qu'elles soient (sélection du joueur, voir `render::render_pinned`).
#[allow(clippy::too_many_arguments)]
pub extern "C" fn render_buffer(x0: i32, y0: i32, x1: i32, y1: i32, detail: i32, player: i32, with_vis: i32, n_pins: u32) -> *const u8 {
    let pins: Vec<u32> = read_i32s(n_pins).into_iter().map(|x| x as u32).collect();
    let v = with_world(|w| render::render_pinned(w, x0, y0, x1, y1, detail, player, with_vis != 0, &pins), Vec::new());
    set_out_i32(&v)
}

/// Bâtiments de toute la carte que le joueur voit, et la grille « vue » de son équipe (`render::map_buildings`).
#[no_mangle]
pub extern "C" fn map_buildings(player: i32) -> *const u8 {
    let v = with_world(|w| render::map_buildings(w, player), Vec::new());
    set_out_i32(&v)
}

#[no_mangle]
pub extern "C" fn snapshot() -> *const u8 {
    let v = with_world(|w| save::snapshot(w), Vec::new());
    set_out_bytes(v)
}

/// Parties de l'instantané (`save::sections`), une par ligne : « chemin\tdébut\tfin » (diagnostic d'une
/// désynchronisation, voir tools/desync.mjs).
#[no_mangle]
pub extern "C" fn snapshot_sections() -> *const u8 {
    let v = with_world(|w| save::sections(w), Vec::new());
    let mut s = String::new();
    for (l, a, b) in v {
        s.push_str(&format!("{l}\t{a}\t{b}\n"));
    }
    set_out_bytes(s.into_bytes())
}

/// Empreinte de chaque donnée dérivée de l'état (`diag::derived`), une par ligne : « nom\tempreinte hexadécimale »
/// (diagnostic d'une désynchronisation, voir tools/desync.mjs).
#[no_mangle]
pub extern "C" fn derived_hashes() -> *const u8 {
    let v = with_world(|w| diag::derived(w), Vec::new());
    let mut s = String::new();
    for (l, h) in v {
        s.push_str(&format!("{l}\t{h:016x}\n"));
    }
    set_out_bytes(s.into_bytes())
}

/// Recharge un état sérialisé (octets dans le tampon d'entrée). Renvoie le hash, ou 0 en cas d'échec.
#[no_mangle]
pub extern "C" fn restore(n_bytes: u32) -> u32 {
    let bytes = INBUF.with(|b| b.borrow()[..(n_bytes as usize).min(b.borrow().len())].to_vec());
    match save::restore(&bytes) {
        Some(w) => {
            let h = w.hash();
            WORLD.with(|x| *x.borrow_mut() = Some(w));
            h
        }
        None => 0,
    }
}

/// Files d'ordres des unités dont les identifiants (u32) sont dans le tampon d'entrée.
#[no_mangle]
pub extern "C" fn unit_orders(n_bytes: u32) -> *const u8 {
    let ids: Vec<u32> = INBUF.with(|b| {
        let b = b.borrow();
        let n = (n_bytes as usize).min(b.len()) / 4;
        (0..n).map(|i| u32::from_le_bytes([b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]])).collect()
    });
    let v = with_world(|w| render::unit_orders(w, &ids), Vec::new());
    set_out_i32(&v)
}

/// Postures de combat des unités et bâtiments dont les références (u32) sont dans le tampon d'entrée : une par
/// référence, -1 pour ce qui n'en prend pas (voir render::stances).
#[no_mangle]
pub extern "C" fn stances(n_bytes: u32) -> *const u8 {
    let refs: Vec<u32> = INBUF.with(|b| {
        let b = b.borrow();
        let n = (n_bytes as usize).min(b.len()) / 4;
        (0..n).map(|i| u32::from_le_bytes([b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]])).collect()
    });
    let v = with_world(|w| render::stances(w, &refs), Vec::new());
    set_out_i32(&v)
}

/// Événements du dernier tick (5 mots chacun, comme dans le tampon de rendu) : le Worker les garde quand il
/// enchaîne plusieurs ticks avant d'envoyer une image, pour qu'aucun ne se perde (journal, sons, effets).
#[no_mangle]
pub extern "C" fn tick_events() -> *const u8 {
    let v = with_world(|w| w.events.clone(), Vec::new());
    set_out_i32(&v)
}

/// File de recherche d'un joueur (technologies dans l'ordre).
#[no_mangle]
pub extern "C" fn research_queue(player: i32) -> *const u8 {
    let v = with_world(|w| w.players.get(player as usize).map(|p| p.research_queue.iter().map(|&t| t as i32).collect()).unwrap_or_default(), Vec::new());
    set_out_i32(&v)
}

/// Constructions prévues d'un joueur (ordres de construction pas encore commencés).
#[no_mangle]
pub extern "C" fn planned_builds(player: i32) -> *const u8 {
    let v = with_world(|w| render::planned_builds(w, player), Vec::new());
    set_out_i32(&v)
}

#[no_mangle]
pub extern "C" fn data_json() -> *const u8 {
    set_out_bytes(data::data_json().into_bytes())
}

/// Carte (voir render::map_info) : dimensions, eau, départs, gisements, leur pureté, puis les lacs de lave (nombre de
/// suites, puis début et longueur de chaque suite de cases ; voir lave::runs).
#[no_mangle]
pub extern "C" fn map_info() -> *const u8 {
    let v = with_world(|w| render::map_info(w), Vec::new());
    set_out_i32(&v)
}

/// Puits d'hydrocarbure : par gisement (ordre de `map_info`), réserve restante et débit en ‰ (voir puits.rs).
#[no_mangle]
pub extern "C" fn well_levels() -> *const u8 {
    let v = with_world(|w| puits::levels(w), Vec::new());
    set_out_i32(&v)
}

/// Gisements de minerai pour le joueur `p` : par gisement (ordre de `map_info`), minerai restant et contenu total à
/// son niveau de Forage profond (unités ; -1, -1 : ne s'épuise pas ainsi ; voir gisements.rs).
#[no_mangle]
pub extern "C" fn ore_levels(p: i32) -> *const u8 {
    let v = with_world(|w| gisements::levels(w, p.clamp(0, 255) as u8), Vec::new());
    set_out_i32(&v)
}

/// Artefacts des Anciens que le joueur `p` a repérés ou trouvés : par artefact, case x, case y, état, fouille (‰)
/// (legataires/artefacts.rs ; vide pour les autres joueurs).
#[no_mangle]
pub extern "C" fn artefacts(p: i32) -> *const u8 {
    let v = with_world(|w| legataires::artefacts::words(w, p), Vec::new());
    set_out_i32(&v)
}

/// Mission de campagne en cours (voir campagne::info) ; vide pour une partie ordinaire.
#[no_mangle]
pub extern "C" fn campaign_info() -> *const u8 {
    let v = with_world(|w| campagne::info(w), Vec::new());
    set_out_i32(&v)
}

#[no_mangle]
pub extern "C" fn map_heights() -> *const u8 {
    let v = with_world(|w| w.map.height.clone(), Vec::new());
    set_out_bytes(v)
}

/// Biomes de la carte (voir biomes::Biomes::export) : poids par texel, puis biome de chaque case.
#[no_mangle]
pub extern "C" fn map_biomes() -> *const u8 {
    let v = with_world(|w| w.biomes.export(), Vec::new());
    set_out_bytes(v)
}

#[no_mangle]
pub extern "C" fn bot_dump() -> *const u8 {
    let v = with_world(|w| render::bot_dump(w), Vec::new());
    set_out_i32(&v)
}

#[no_mangle]
pub extern "C" fn info_building(r: u32) -> *const u8 {
    let s = with_world(|w| render::info_building(w, r), "null".into());
    set_out_bytes(s.into_bytes())
}

/// Réseau logistique du bâtiment `r` (0 : tous les réseaux, pendant la pose) pour un joueur (JSON, voir
/// reseau_logi::logi_net). Lecture seule.
#[no_mangle]
pub extern "C" fn logi_net(player: i32, r: u32) -> *const u8 {
    let s = with_world(|w| reseau_logi::logi_net(w, player, r), "null".into());
    set_out_bytes(s.into_bytes())
}

/// Zones électriques de l'équipe d'un joueur (JSON, voir render::power_zones).
#[no_mangle]
pub extern "C" fn power_zones(player: i32) -> *const u8 {
    let s = with_world(|w| render::power_zones(w, player), "null".into());
    set_out_bytes(s.into_bytes())
}

/// Économie de la zone au centre de l'écran (JSON, voir zone_eco::zone_economy).
#[no_mangle]
pub extern "C" fn zone_economy(player: i32, tx: i32, ty: i32) -> *const u8 {
    let s = with_world(|w| zone_eco::zone_economy(w, player, tx, ty), "null".into());
    set_out_bytes(s.into_bytes())
}

/// Débits par lieu de la Souche et des Anciens, pour la vue économique (voir zone_eco::eco_rates).
#[no_mangle]
pub extern "C" fn eco_rates(player: i32) -> *const u8 {
    let v = with_world(|w| zone_eco::eco_rates(w, player), Vec::new());
    set_out_i32(&v)
}

/// Chemin de tapis du tapis `r` (double clic) : références des tapis, voir belts::belt_path.
#[no_mangle]
pub extern "C" fn belt_path(r: u32) -> *const u8 {
    let v = with_world(|w| w.building(r).map(|b| belts::belt_path(w, b).into_iter().map(|t| w.building_ref(t) as i32).collect()).unwrap_or_default(), Vec::new());
    set_out_i32(&v)
}

#[no_mangle]
pub extern "C" fn info_unit(id: u32) -> *const u8 {
    let s = with_world(|w| render::info_unit(w, id), "null".into());
    set_out_bytes(s.into_bytes())
}

/// Case de mer (eau salée de la Souche, voir eau::seas) : 1 si oui ; 0 aussi tant que les mers ne sont pas calculées
/// (partie sans la Souche).
#[no_mangle]
pub extern "C" fn is_sea(x: i32, y: i32) -> i32 {
    with_world(|w| (w.map.inside(x, y) && eau::is_sea(w, w.map.idx(x, y))) as i32, 0)
}

#[no_mangle]
pub extern "C" fn can_place(owner: i32, kind: i32, x: i32, y: i32, dir: i32) -> i32 {
    with_world(|w| buildings::can_place(w, owner as u8, kind as u16, x, y, dir as u8) as i32, 0)
}

/// Ticks avant que le joueur puisse poser ce bâtiment là sans toucher de décombres de son équipe (0 : aucun).
#[no_mangle]
pub extern "C" fn debris_left(owner: i32, kind: i32, x: i32, y: i32, dir: i32) -> i32 {
    if owner < 0 || kind < 0 {
        return 0;
    }
    with_world(|w| buildings::debris_left(w, owner as u8, kind as u16, x, y, dir as u8) as i32, 0)
}

/// Aperçu de pose des machines jumelles. Tampon d'entrée (i32) : [joueur, type, puis (x, y, dir)…] ;
/// renvoie, par emplacement, les cases de bord collées à une future jumelle (voir twins::twin_preview).
#[no_mangle]
pub extern "C" fn twin_preview(n_words: u32) -> *const u8 {
    let a = read_i32s(n_words);
    let v = with_world(
        |w| {
            if a.len() < 2 || a[0] < 0 || a[1] < 0 {
                return Vec::new();
            }
            let cells: Vec<(i32, i32, u8)> = a[2..].chunks_exact(3).map(|c| (c[0], c[1], c[2] as u8)).collect();
            twins::twin_preview(w, a[0] as u8, a[1] as u16, &cells)
        },
        Vec::new(),
    );
    set_out_i32(&v)
}

/// Aperçu du déplacement de constructions prévues (voir plans::move_preview). Tampon d'entrée (i32) : [joueur,
/// dx, dy (cases), puis (type, x, y, direction)…] ; renvoie 1 ou 0 par plan.
#[no_mangle]
pub extern "C" fn plan_move_preview(n_words: u32) -> *const u8 {
    let a = read_i32s(n_words);
    let v = with_world(
        |w| {
            if a.len() < 3 || a[0] < 0 || a[0] as usize >= w.players.len() {
                return Vec::new();
            }
            let list: Vec<plans::Plan> = a[3..].chunks_exact(4).map(|c| (c[0].clamp(0, u16::MAX as i32) as u16, c[1], c[2], c[3].clamp(0, 255) as u8)).collect();
            plans::move_preview(w, a[0] as u8, a[1], a[2], &list).into_iter().map(|b| b as i32).collect()
        },
        Vec::new(),
    );
    set_out_i32(&v)
}

/// Aperçu d'une formation orientée (voir orders::formation_preview). Tampon d'entrée (i32) : [joueur, x, y
/// (sous-unités, but), angle (16 bits), en file (0 ou 1), puis identifiants…] ; renvoie id, x, y par unité.
#[no_mangle]
pub extern "C" fn formation_preview(n_words: u32) -> *const u8 {
    let a = read_i32s(n_words);
    let v = with_world(
        |w| {
            if a.len() < 5 || a[0] < 0 {
                return Vec::new();
            }
            orders::formation_preview(w, a[0] as u8, a[1], a[2], a[3], a[4] != 0, &a[5..])
        },
        Vec::new(),
    );
    set_out_i32(&v)
}

/// Disponible pour payer en un point (voir render::reach_stock). Tampon d'entrée (i32) : [joueur, x, y
/// (cases, centre), rayon (cases), puis identifiants des constructeurs dont la soute compte…] ; renvoie la
/// quantité par objet.
#[no_mangle]
pub extern "C" fn reach_stock(n_words: u32) -> *const u8 {
    let a = read_i32s(n_words);
    let v = with_world(
        |w| {
            if a.len() < 4 || a[0] < 0 {
                return Vec::new();
            }
            let ids: Vec<u32> = a[4..].iter().map(|&v| v as u32).collect();
            let t = crate::fixed::TILE;
            render::reach_stock(w, a[0] as u8, a[1] * t + t / 2, a[2] * t + t / 2, a[3].max(0) * t, &ids)
        },
        Vec::new(),
    );
    set_out_i32(&v)
}

/// Aperçu de pose d'une file (voir transhumants::preview_line).
/// Tampon d'entrée (i32) : [joueur, type, puis (x, y, dir)…] ; renvoie 1 ou 0 par emplacement.
#[no_mangle]
pub extern "C" fn can_place_line(n_words: u32) -> *const u8 {
    let a = read_i32s(n_words);
    let v = with_world(
        |w| {
            if a.len() < 2 || a[0] < 0 || a[1] < 0 || a[1] as usize >= data::BUILDINGS.len() || a[0] as usize >= w.players.len() {
                return Vec::new();
            }
            let cells: Vec<(i32, i32, u8)> = a[2..].chunks_exact(3).map(|c| (c[0], c[1], c[2] as u8)).collect();
            crate::transhumants::preview_line(w, a[0] as u8, a[1] as u16, &cells).into_iter().map(|b| b as i32).collect()
        },
        Vec::new(),
    );
    set_out_i32(&v)
}

/// Aperçu du déploiement d'un chenillard (voir buildings::can_deploy : son module, avec ses améliorations ; l'écumoire
/// et l'échangeur se posent sur la lave). Tampon d'entrée (i32) : [identifiant du chenillard, puis (x, y, dir)…] ;
/// renvoie 1 ou 0 par emplacement (rien si ce n'est pas un chenillard).
#[no_mangle]
pub extern "C" fn can_deploy_line(n_words: u32) -> *const u8 {
    let a = read_i32s(n_words);
    let v = with_world(
        |w| {
            let Some(s) = a.first().and_then(|&id| w.unit(id as u32)) else { return Vec::new() };
            let bkind = data::udef(w.units.kind[s]).deploys;
            if bkind == data::NO_KIND {
                return Vec::new();
            }
            let (owner, mods) = (w.units.owner[s], w.units.cold[s].mods);
            a[1..].chunks_exact(3).map(|c| (buildings::can_deploy(w, owner, bkind, c[0], c[1], c[2] as u8, mods) && crate::ancrage::camp_ok(w, owner, bkind, c[0], c[1])) as i32).collect()
        },
        Vec::new(),
    );
    set_out_i32(&v)
}

/// Sol mangé par la Souche pour un joueur (voir soil::layer) : suites [longueur << 8 | joueur + 1].
#[no_mangle]
pub extern "C" fn soil_layer(player: i32) -> *const u8 {
    let v = with_world(|w| soil::layer(w, player), Vec::new());
    set_out_i32(&v)
}

/// Cases terraformées vues par un joueur (voir biomes::terra_layer) : suites [longueur << 8 | joueur + 1].
#[no_mangle]
pub extern "C" fn terra_layer(player: i32) -> *const u8 {
    let v = with_world(|w| crate::biomes::terra_layer(w, player), Vec::new());
    set_out_i32(&v)
}

/// Nombre de cases terraformées (les bots refont leur carte des cases interdites quand il change).
#[no_mangle]
pub extern "C" fn terra_count() -> u32 {
    with_world(|w| w.terra_n, 0)
}

/// Aperçu de pose d'une frondaison ou d'une racine-puits (voir soil::preview).
#[no_mangle]
pub extern "C" fn soil_preview(player: i32, kind: i32, x: i32, y: i32) -> *const u8 {
    let v = with_world(|w| if kind < 0 || !(0..8).contains(&player) { Vec::new() } else { soil::preview(w, player as u8, kind as u16, x, y) }, Vec::new());
    set_out_i32(&v)
}

/// Coût d'une file posée d'un coup (voir souche::line_cost). Tampon d'entrée (i32) : [joueur, type, puis
/// (x, y, dir)…] ; renvoie [supplément le plus fort (%), cases d'herbe, sève tirée, puis objet, total, pour chaque objet].
#[no_mangle]
pub extern "C" fn line_cost(n_words: u32) -> *const u8 {
    let a = read_i32s(n_words);
    let v = with_world(
        |w| {
            if a.len() < 2 || a[0] < 0 || a[1] < 0 || a[1] as usize >= data::BUILDINGS.len() || a[0] as usize >= w.players.len() {
                return Vec::new();
            }
            let cells: Vec<(i32, i32, u8)> = a[2..].chunks_exact(3).map(|c| (c[0], c[1], c[2] as u8)).collect();
            souche::line_cost(w, a[0] as u8, a[1] as u16, &cells)
        },
        Vec::new(),
    );
    set_out_i32(&v)
}

/// Bâtiment sur une case : kind+1 | propriétaire<<8 | direction<<16 | (complet)<<20, ou 0.
#[no_mangle]
pub extern "C" fn tile_info(x: i32, y: i32) -> i32 {
    with_world(
        |w| {
            if !w.map.inside(x, y) {
                return -1;
            }
            let o = w.map.occ[w.map.idx(x, y)];
            if o == 0 {
                return 0;
            }
            let b = &w.buildings[(o - 1) as usize];
            (b.kind as i32 + 1) | (b.owner as i32) << 8 | (b.dir as i32) << 16 | (b.complete() as i32) << 20
        },
        -1,
    )
}

/// Comme `tile_info`, au niveau `floor` (0 : le sol ; 1 et 2 : tapis surélevés), -1 hors de la carte ou du niveau.
#[no_mangle]
pub extern "C" fn tile_info_floor(x: i32, y: i32, floor: i32) -> i32 {
    with_world(
        |w| {
            if !w.map.inside(x, y) || !(0..crate::map::FLOORS as i32).contains(&floor) {
                return -1;
            }
            let o = w.map.occ_floor(w.map.idx(x, y), floor as u8);
            if o == 0 {
                return 0;
            }
            let b = &w.buildings[(o - 1) as usize];
            (b.kind as i32 + 1) | (b.owner as i32) << 8 | (b.dir as i32) << 16 | (b.complete() as i32) << 20
        },
        -1,
    )
}

/// Référence du bâtiment sur une case, ou 0.
#[no_mangle]
pub extern "C" fn building_at(x: i32, y: i32) -> u32 {
    with_world(
        |w| {
            if !w.map.inside(x, y) {
                return 0;
            }
            let o = w.map.occ[w.map.idx(x, y)];
            if o == 0 {
                0
            } else {
                w.building_ref((o - 1) as usize)
            }
        },
        0,
    )
}

/// Passabilité d'une case (bits P_LAND, P_HOVER, P_NAVAL).
#[no_mangle]
pub extern "C" fn tile_pass(x: i32, y: i32) -> i32 {
    with_world(|w| if w.map.inside(x, y) { w.map.pass[w.map.idx(x, y)] as i32 } else { 0 }, 0)
}

#[no_mangle]
pub extern "C" fn current_tick() -> u32 {
    with_world(|w| w.tick, 0)
}

#[no_mangle]
pub extern "C" fn state_hash() -> u32 {
    with_world(|w| w.hash(), 0)
}

/// Épave la plus proche du point (sous-unités), à moins de 2 cases, ou 0.
#[no_mangle]
pub extern "C" fn wreck_at(x: i32, y: i32) -> u32 {
    with_world(
        |w| {
            let mut best = 0u32;
            let mut bd = (2 * fixed::TILE as i64).pow(2);
            for (i, wk) in w.wrecks.iter().enumerate() {
                if wk.alive {
                    let d = fixed::dist2(wk.x, wk.y, x, y);
                    if d < bd {
                        bd = d;
                        best = w.wreck_ref(i);
                    }
                }
            }
            best
        },
        0,
    )
}

/// Banc de performance : remplace la partie par la partie de référence synthétique
/// (8 joueurs, 8 000 unités, ~40 000 bâtiments et tapis). Hors jeu en réseau.
#[no_mangle]
pub extern "C" fn bench_reference() -> u32 {
    let w = stress::reference_world_quiet();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Scène de démonstration de la logistique (remplace le monde courant).
#[no_mangle]
pub extern "C" fn logistics_demo() -> u32 {
    let w = stress::logistics_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Scène de démonstration des trains blindés (remplace le monde courant).
#[no_mangle]
pub extern "C" fn trains_demo() -> u32 {
    let w = stress::trains_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Galerie des projectiles (remplace le monde courant).
#[no_mangle]
pub extern "C" fn projectiles_demo() -> u32 {
    let w = stress::projectiles_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Vitrine des modèles : un exemplaire de chaque bâtiment et de chaque unité (remplace le monde courant).
#[no_mangle]
pub extern "C" fn showcase_demo() -> u32 {
    let w = stress::showcase_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des anneaux, de la porte et des droïdes (remplace le monde courant).
#[no_mangle]
pub extern "C" fn anciens_demo() -> u32 {
    let w = stress::anciens_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des Transhumants : soute, chariots de convoi en navette, générateur et poteaux (remplace le monde courant).
#[no_mangle]
pub extern "C" fn arche_demo() -> u32 {
    let w = stress::arche_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des robots des Transhumants (remplace le monde courant).
#[no_mangle]
pub extern "C" fn robots_demo() -> u32 {
    let w = stress::robots_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo du mécano des Transhumants (remplace le monde courant).
#[no_mangle]
pub extern "C" fn mecano_demo() -> u32 {
    let w = stress::mecano_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des Transhumants qui traversent un bras de mer (remplace le monde courant).
#[no_mangle]
pub extern "C" fn gue_demo() -> u32 {
    let w = stress::gue_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

#[no_mangle]
pub extern "C" fn nomades_demo() -> u32 {
    let w = stress::nomades_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo de l'usine géante : deux usines géantes qui montent des expérimentales (remplace le monde courant).
#[no_mangle]
pub extern "C" fn usine_geante_demo() -> u32 {
    let w = stress::usine_geante_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des chantiers : chantiers figés à tous les avancements (remplace le monde courant).
#[no_mangle]
pub extern "C" fn chantiers_demo() -> u32 {
    let w = stress::chantiers_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des relais logistiques : chaîne de relais qui ravitaille un chantier et une usine éloignés.
#[no_mangle]
pub extern "C" fn relais_demo() -> u32 {
    let w = stress::relais_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo du journal des événements et de la fiche des fabricants (voir stress::journal_demo).
#[no_mangle]
pub extern "C" fn journal_demo() -> u32 {
    let w = stress::journal_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des ascenseurs de tapis : files qui changent de niveau (remplace le monde courant).
#[no_mangle]
pub extern "C" fn lifts_demo() -> u32 {
    let w = stress::lifts_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo de la ponte de la Souche : couveuses qui pondent en boucle (remplace le monde courant).
#[no_mangle]
pub extern "C" fn ponte_demo() -> u32 {
    let w = stress::ponte_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo de l'entretien en eau de la Souche : organismes qui se dessèchent (remplace le monde courant).
#[no_mangle]
pub extern "C" fn soif_demo() -> u32 {
    let w = stress::soif_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo du ver-gouffre : il plonge, file sous terre et remonte mordre un char (remplace le monde courant).
#[no_mangle]
pub extern "C" fn ver_demo() -> u32 {
    let w = stress::ver_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo du ver des dunes : une colonne de chars réveille le ver, qui surgit sous elle (remplace le monde courant).
#[no_mangle]
pub extern "C" fn dunes_demo() -> u32 {
    let w = stress::dunes_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo de l'invasion et de la mine IEM : des tripodes tombent sur des chars, une ligne de mines paralyse une colonne
/// (remplace le monde courant).
#[no_mangle]
pub extern "C" fn invasion_demo() -> u32 {
    let w = stress::invasion_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des biomes interdits à la Souche : née au désert, terraformeurs au travail (remplace le monde courant).
#[no_mangle]
pub extern "C" fn desert_demo() -> u32 {
    let w = stress::desert_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo de la Souche, suite : nouveaux organes et organismes (remplace le monde courant).
#[no_mangle]
pub extern "C" fn essaim_demo() -> u32 {
    let w = stress::essaim_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo de l'apprivoisement d'un nid par la Reine de la Souche (remplace le monde courant).
#[no_mangle]
pub extern "C" fn taming_demo() -> u32 {
    let w = stress::taming_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Démo des déplacements en formation orientée (remplace le monde courant).
#[no_mangle]
pub extern "C" fn formation_demo() -> u32 {
    let w = stress::formation_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Scène de démonstration des armes (remplace le monde courant).
#[no_mangle]
pub extern "C" fn weapons_demo() -> u32 {
    let w = stress::weapons_demo();
    let h = w.hash();
    WORLD.with(|x| *x.borrow_mut() = Some(w));
    h
}

/// Équipe gagnante (-1 : partie en cours, -2 : aucune).
#[no_mangle]
pub extern "C" fn game_winner() -> i32 {
    with_world(|w| w.winner, -1)
}

#[cfg(test)]
mod tests;
#[cfg(test)]
mod campagne_tests;
#[cfg(test)]
mod campagne_industriels_tests;
#[cfg(test)]
mod missiles_tests;
#[cfg(test)]
mod brouillard_tests;
#[cfg(test)]
mod gaz_tests;
#[cfg(test)]
mod priorite_tests;
#[cfg(test)]
mod gisements_tests;
#[cfg(test)]
mod ravitaillement_tests;
#[cfg(test)]
mod biomes_tests;
#[cfg(test)]
mod cartes_tests;
#[cfg(test)]
mod lave_tests;
#[cfg(test)]
mod lave_modules_tests;
#[cfg(test)]
mod terraforme_tests;
#[cfg(test)]
mod logistics_tests;
#[cfg(test)]
mod fret_tests;
#[cfg(test)]
mod liaisons_tests;
#[cfg(test)]
mod trains_tests;
#[cfg(test)]
mod features_tests;
#[cfg(test)]
mod journal_tests;
#[cfg(test)]
mod goulots_tests;
#[cfg(test)]
mod formation_tests;
#[cfg(test)]
mod paliers_tests;
#[cfg(test)]
mod defenses_tests;
#[cfg(test)]
mod familles_tests;
#[cfg(test)]
mod cracheurs_tests;
#[cfg(test)]
mod usines_tests;
#[cfg(test)]
mod nature_tests;
#[cfg(test)]
mod repli_tests;
#[cfg(test)]
mod ver_tests;
#[cfg(test)]
mod morsure_tests;
#[cfg(test)]
mod invasion_tests;
#[cfg(test)]
mod guerilla_tests;
#[cfg(test)]
mod twin_preview_tests;
#[cfg(test)]
mod twins_tests;
#[cfg(test)]
mod harvest_tests;
#[cfg(test)]
mod reparation_tests;
#[cfg(test)]
mod reconstruction_tests;
#[cfg(test)]
mod commandant_tests;
#[cfg(test)]
mod production_tests;
#[cfg(test)]
mod anciens_tests;
#[cfg(test)]
mod main_gen_tests;
#[cfg(test)]
mod energie_tests;
#[cfg(test)]
mod voie_cable_tests;
#[cfg(test)]
mod drones_tests;
#[cfg(test)]
mod drones_tapis_tests;
#[cfg(test)]
mod relays_tests;
#[cfg(test)]
mod reseau_logi_tests;
#[cfg(test)]
mod anticipation_tests;
#[cfg(test)]
mod separation_tests;
#[cfg(test)]
mod enjambe_tests;
#[cfg(test)]
mod pickup_tests;
#[cfg(test)]
mod races_tests;
#[cfg(test)]
mod aide_tests;
#[cfg(test)]
mod admin_tests;
#[cfg(test)]
mod eau_tests;
#[cfg(test)]
mod essaim_tests;
#[cfg(test)]
mod soil_tests;
#[cfg(test)]
mod ponte_tests;
#[cfg(test)]
mod metamorphose_tests;
#[cfg(test)]
mod chimere_tests;
#[cfg(test)]
mod profondeur_tests;
#[cfg(test)]
mod geants_tests;
#[cfg(test)]
mod volants_tests;
#[cfg(test)]
mod sylve_tests;
#[cfg(test)]
mod sangsue_tests;
#[cfg(test)]
mod zone_eco_tests;
#[cfg(test)]
mod pause_tests;
#[cfg(test)]
mod sorties_tests;
#[cfg(test)]
mod plans_tests;
#[cfg(test)]
mod postures_tests;
#[cfg(test)]
mod batterie_tests;
#[cfg(test)]
mod tourelle_mobile_tests;
#[cfg(test)]
mod canons_tests;
#[cfg(test)]
mod sulfateuse_tests;
pub mod stress;
#[cfg(test)]
mod ameliorations_tests;
#[cfg(test)]
mod equipement_tests;
#[cfg(test)]
mod transhumants_tests;
#[cfg(test)]
mod ancrage_tests;
#[cfg(test)]
mod legataires_tests;
#[cfg(test)]
mod legataires_energie_tests;
#[cfg(test)]
mod legataires_unites_tests;
#[cfg(test)]
mod legataires_relai_tests;
#[cfg(test)]
mod legataires_avant_postes_tests;
#[cfg(test)]
mod legataires_dome_tests;
#[cfg(test)]
mod legataires_soute_tests;
#[cfg(test)]
mod legataires_recherche_tests;
#[cfg(test)]
mod legataires_pouvoirs_tests;
#[cfg(test)]
mod legataires_drones_tests;
#[cfg(test)]
mod legataires_batiments_tests;
#[cfg(test)]
mod legataires_tourelles_tests;
#[cfg(test)]
mod legataires_flotte_tests;
#[cfg(test)]
mod legataires_batailles_tests;
#[cfg(test)]
mod legataires_porteur_tests;
#[cfg(test)]
mod legataires_composants_tests;
#[cfg(test)]
mod composants_tests;
#[cfg(test)]
mod souffle_tests;
#[cfg(test)]
mod legataires_visee_tests;
#[cfg(test)]
mod legataires_modes_tests;
#[cfg(test)]
mod legataires_artefacts_tests;
#[cfg(test)]
mod legataires_collecte_tests;
#[cfg(test)]
mod legataires_flux_tests;
#[cfg(test)]
mod legataires_disrupteur_tests;
#[cfg(test)]
mod camp_tests;
#[cfg(test)]
mod transfert_tests;
#[cfg(test)]
mod passages_tests;
#[cfg(test)]
mod recherches_tests;
#[cfg(test)]
mod chariots_tests;
#[cfg(test)]
mod troupeau_tests;
#[cfg(test)]
mod marcheurs_tests;
#[cfg(test)]
mod bouclier_tests;
#[cfg(test)]
mod convoi_tests;
#[cfg(test)]
mod lignes_tests;
#[cfg(test)]
mod vapeur_tests;
#[cfg(test)]
mod mecano_tests;
#[cfg(test)]
mod mecano_reparation_tests;
#[cfg(test)]
mod fonte_mixte_tests;
#[cfg(test)]
mod portee_min_tests;
#[cfg(test)]
mod approche_tests;
#[cfg(test)]
mod puits_tests;
#[cfg(test)]
mod appoint_tests;
#[cfg(test)]
mod attelages_tests;
#[cfg(test)]
mod murs_tests;
#[cfg(test)]
mod priorites_chariots_tests;
#[cfg(test)]
mod niveaux_tests;
#[cfg(test)]
mod rampe_tests;

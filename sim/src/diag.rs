//! Diagnostic d'une désynchronisation : empreinte de chaque donnée dérivée de l'état (jamais sauvegardée, refaite au
//! chargement ou au fil des ticks). Après `restore(snapshot())`, toutes doivent être les mêmes que dans la partie
//! d'origine, sinon la suite diffère : `tools/desync.mjs` compare les deux listes et nomme celles qui diffèrent.
//! Rien ici n'est lu par la simulation.
use crate::ser::Hasher;
use crate::world::World;

fn h_u8(v: &[u8]) -> u64 {
    let mut h = Hasher::new();
    h.add(v.len() as u64);
    for c in v.chunks(8) {
        let mut x = 0u64;
        for (i, &b) in c.iter().enumerate() {
            x |= (b as u64) << (8 * i);
        }
        h.add(x);
    }
    h.h
}
fn h_u16(v: &[u16]) -> u64 {
    let mut h = Hasher::new();
    h.add(v.len() as u64);
    for &x in v {
        h.add(x as u64);
    }
    h.h
}
fn h_u32(v: &[u32]) -> u64 {
    let mut h = Hasher::new();
    h.add(v.len() as u64);
    for &x in v {
        h.add(x as u64);
    }
    h.h
}
fn h_u64(v: &[u64]) -> u64 {
    let mut h = Hasher::new();
    h.add(v.len() as u64);
    for &x in v {
        h.add(x);
    }
    h.h
}
/// Entrées d'une table par bâtiment qui valent autre chose que `none` (la longueur de la table dépend du moment où
/// elle a été faite, pas son contenu).
fn h_set<T: Copy + PartialEq + Into<u64>>(v: &[T], none: T) -> u64 {
    let mut h = Hasher::new();
    for (i, &x) in v.iter().enumerate() {
        if x != none {
            h.add(i as u64);
            h.add(x.into());
        }
    }
    h.h
}
fn h_debug<T: std::fmt::Debug>(v: &T) -> u64 {
    h_u8(format!("{v:?}").as_bytes())
}

/// Empreinte de chaque donnée dérivée, nommée.
pub fn derived(w: &World) -> Vec<(String, u64)> {
    let mut out: Vec<(String, u64)> = Vec::new();
    let mut put = |name: &str, h: u64| out.push((name.to_string(), h));
    let m = &w.map;
    put("map.occ", h_u32(&m.occ));
    put("map.occ_up", h_u32(&m.occ_up));
    put("map.pass", h_u8(&m.pass));
    put("map.lava", h_u8(&m.lava));
    let g = &w.grid;
    put("grid.fine", h_u32(&g.fine.items) ^ h_u32(&g.fine.start).rotate_left(1) ^ h_u16(&g.fine.teams).rotate_left(2));
    put("grid.coarse", h_u32(&g.coarse.items) ^ h_u32(&g.coarse.start).rotate_left(1) ^ h_u16(&g.coarse.teams).rotate_left(2));
    put("grid.bcells", h_debug(&g.bcells) ^ h_debug(&g.bteams).rotate_left(1) ^ h_u16(&g.bmask).rotate_left(2));
    put("vis_w", w.vis_w as u64);
    put("shields", h_debug(&w.shields));
    put("domes", h_debug(&w.domes));
    put("tac_missiles", h_u32(&w.tac_missiles));
    put("moves", h_debug(&w.moves));
    put("dead_units", h_u32(&w.dead_units));
    put("dead_buildings", h_u32(&w.dead_buildings));
    put("n_teams", w.n_teams as u64);
    put("stores", h_u32(&w.stores));
    put("relays", h_u32(&w.relays));
    put("jams", h_debug(&w.jams));
    put("shooter", w.shooter as u64);
    put("hit", (w.hit_from.0 as u32 as u64) ^ (w.hit_from.1 as u32 as u64) << 32 ^ w.hit_weapon as u64);
    put("flagships", h_u32(&w.flagships));
    put("terreau", h_u8(&w.terreau));
    put("eaters", h_u16(&w.eaters));
    // (semeurs comptés : seuls ceux du tick en cours servent)
    put("aid", h_debug(&w.aid.iter().enumerate().filter(|(_, a)| a.0 == w.tick + 1).collect::<Vec<_>>()));
    put("aquifer", h_u32(&w.aquifer));
    put("salt", h_u32(&w.salt));
    put("sea", h_u64(&w.sea));
    put("biomes", h_u8(&w.biomes.cell) ^ h_u8(&w.biomes.weights).rotate_left(1) ^ w.biomes.key as u64);
    put("royal", h_u16(&w.royal));
    put("flock", h_debug(&w.flock));
    let t = &w.tnets;
    let none = crate::world::NONE;
    put("tnets.dirty", t.dirty as u64);
    put("tnets.of", h_set(&t.of, none) ^ h_set(&t.at, none).rotate_left(1));
    put("tnets.members", h_debug(&t.members));
    put("tnets.hops", h_debug(&t.hops));
    put("gas.dirty", w.gas.dirty as u64);
    put("gas.of", h_set(&w.gas.of, none) ^ (w.gas.nets.len() as u64) << 40);
    put("gas.out", h_set(&w.gas.out.iter().map(|&x| x as u32).collect::<Vec<_>>(), 0));
    let n = &w.nav;
    put("nav.classes", n.classes as u64);
    for c in 0..n.region.len() {
        put(&format!("nav.region[{c}]"), h_u8(&n.region[c]) ^ h_u8(&n.nreg[c]).rotate_left(1) ^ h_debug(&n.adj[c]).rotate_left(2));
    }
    put("nav.dirty", h_u32(&n.dirty));
    put("nav.gates", h_debug(&n.gates) ^ h_debug(&n.gates_next).rotate_left(1) ^ h_u32(&n.gate_count).rotate_left(2));
    put("nav.goals", h_u64(&n.goals.keys().copied().collect::<Vec<_>>()));
    for (k, goal) in &n.goals {
        put(&format!("nav.goals[{k:x}].refs"), goal.refs as u64);
        put(&format!("nav.goals[{k:x}].dist"), h_u16(&goal.dist));
        // champs fins calculés à la demande (cache) : comparés secteur par secteur, là où les deux en ont un
        for (s, f) in &goal.fields {
            put(&format!("cache:nav.goals[{k:x}].fields[{s}]"), h_u16(f));
        }
    }
    out
}

/// Données dérivées qui diffèrent entre `w` et sa copie rechargée (`restore(snapshot(w))`), un tick sans ordre après le
/// rechargement (comme tools/desync.mjs et tools/reload-check.ts : avant ce tick, grilles et déplacements de la partie
/// datent du début du tick précédent, ceux de la copie de la fin) : vide si le rechargement rend la partie à l'identique.
/// Tests seulement : `w` avance d'un tick.
pub fn restore_gaps(w: &mut World) -> Vec<String> {
    let mut r = crate::save::restore(&crate::save::snapshot(w)).expect("instantané illisible");
    w.step(&[]);
    r.step(&[]);
    let mine: std::collections::BTreeMap<String, u64> = derived(w).into_iter().collect();
    let theirs: std::collections::BTreeMap<String, u64> = derived(&r).into_iter().collect();
    compare(&mine, &theirs)
}

/// Noms des données qui diffèrent entre deux relevés de `derived` ; une entrée de cache (« cache: ») n'est comparée
/// que si les deux relevés l'ont.
pub fn compare(mine: &std::collections::BTreeMap<String, u64>, theirs: &std::collections::BTreeMap<String, u64>) -> Vec<String> {
    let cache = |k: &str| k.starts_with("cache:");
    let mut out: Vec<String> = mine.iter().filter(|(k, v)| theirs.get(*k).map_or(!cache(k), |o| o != *v)).map(|(k, _)| k.clone()).collect();
    out.extend(theirs.keys().filter(|k| !cache(k) && !mine.contains_key(*k)).cloned());
    out
}

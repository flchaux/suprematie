//! Découpage du temps d'un tick par système, pour les mesures (`stress_profile`, sim/src/stress.rs).
//!
//! Seulement dans les tests natifs (`cfg(test)`), et seulement quand une mesure l'a allumé (`start`) : l'horloge
//! n'est lue que là, hors de l'état de la partie, et ne décide de rien. Dans le module WebAssembly et dans les
//! autres tests, `prof!` se réduit à l'expression mesurée.

#[cfg(test)]
thread_local! {
    static ON: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
    /// (nom du poste, nanosecondes cumulées, appels), dans l'ordre de la première mesure.
    static ACC: std::cell::RefCell<Vec<(&'static str, u64, u64)>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// Allume la mesure et remet les compteurs à zéro.
#[cfg(test)]
pub fn start() {
    ON.with(|o| o.set(true));
    ACC.with(|a| a.borrow_mut().clear());
}

/// Éteint la mesure et rend les compteurs : (poste, nanosecondes cumulées, appels).
#[cfg(test)]
pub fn stop() -> Vec<(&'static str, u64, u64)> {
    ON.with(|o| o.set(false));
    ACC.with(|a| std::mem::take(&mut *a.borrow_mut()))
}

#[cfg(test)]
#[allow(clippy::disallowed_types)]
pub fn now() -> Option<std::time::Instant> {
    if ON.with(|o| o.get()) {
        Some(std::time::Instant::now())
    } else {
        None
    }
}

/// Nanosecondes écoulées depuis `t0` (0 quand la mesure est éteinte).
#[cfg(test)]
#[allow(clippy::disallowed_types)]
pub fn since(t0: Option<std::time::Instant>) -> u64 {
    t0.map_or(0, |t| t.elapsed().as_nanos() as u64)
}

#[cfg(test)]
#[allow(clippy::disallowed_types)]
pub fn add(name: &'static str, t0: Option<std::time::Instant>) {
    if t0.is_some() {
        add_ns(name, since(t0), 1);
    }
}

/// Ajoute au poste un temps cumulé ailleurs (boucle par entité), compté pour `calls` appels.
#[cfg(test)]
pub fn add_ns(name: &'static str, ns: u64, calls: u64) {
    if !ON.with(|o| o.get()) {
        return;
    }
    ACC.with(|a| {
        let mut a = a.borrow_mut();
        match a.iter_mut().find(|e| std::ptr::eq(e.0, name) || e.0 == name) {
            Some(e) => {
                e.1 += ns;
                e.2 += calls;
            }
            None => a.push((name, ns, calls)),
        }
    });
}

/// `prof!("poste", expression)` : l'expression, dont le temps est ajouté au poste quand la mesure est allumée.
#[macro_export]
macro_rules! prof {
    ($name:expr, $e:expr) => {{
        #[cfg(test)]
        let t0 = $crate::prof::now();
        let r = $e;
        #[cfg(test)]
        $crate::prof::add($name, t0);
        r
    }};
}

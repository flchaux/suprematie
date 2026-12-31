// Calcul long découpé en étapes : un générateur rend la main à chaque `yield`, et celui qui l'appelle choisit de le mener
// d'un trait (`drain`) ou de l'étaler sur les temps morts du navigateur (render/warmUp.ts).
export type Steps<T> = Generator<void, T>;

/** Mène un calcul par étapes jusqu'au bout et rend son résultat. */
export function drain<T>(steps: Steps<T>): T {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

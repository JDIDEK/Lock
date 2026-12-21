// Portée des réponses gardées en cache. Le mode démo a ses propres références et
// n'ouvre aucune connexion : ses données fictives ne peuvent pas se mélanger à
// celles d'un vrai profil (constaté en v0.2.0, docs/13 §1).

let demo = false;

export function setDemoScope(active: boolean): void {
  demo = active;
}
export const isDemoScope = (): boolean => demo;

/** Clé de cache d'une requête, propre à la démo quand elle est active. */
export const cacheKey = (params: object, inDemo = demo): string =>
  JSON.stringify(inDemo ? { ...params, demo: true } : params);

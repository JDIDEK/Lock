// Catalogue réel (noms, images, objets, distributions) utilisé par la démo et les
// mesures. Chargé à la demande : il n'entre pas dans le premier écran.
export interface Catalog {
  cdn: string;
  heroes: {
    id: number;
    name: string;
    type: string;
    icon: string;
    card: string;
    background: string;
  }[];
  ranks: { tier: number; name: string; color: string; image: string }[];
  items: { id: number; name: string; slot: string; cost: number; tier: number; icon: string }[];
  metrics: string[];
  /** Héros → statistique (ordre de `metrics`) → quantiles P1 à P99. */
  quantiles: Record<string, number[][]>;
}

export const loadCatalog = async (): Promise<Catalog> =>
  (await import('./catalog.json')).default as unknown as Catalog;

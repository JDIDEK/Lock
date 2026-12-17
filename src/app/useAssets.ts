// Noms et portraits des héros, noms des rangs, objets et dates de gros patchs :
// chargés à la demande et partagés par toute l'application.
import { useEffect, useState } from 'react';
import { type Hero, loadHeroes, loadRankColors, loadRankEmblems, loadRanks } from '../meta/heroes';
import { type ItemAsset, loadItems } from '../meta/items';
import { loadBigPatches } from '../meta/patches';
import { appDb, isDemoMode } from './useImport';

export interface Assets {
  heroes: Map<number, Hero>;
  ranks: Map<number, string>;
  /** Emblème de chaque palier de rang. */
  emblems: Map<number, string>;
  /** Couleur officielle de chaque palier (#rrggbb), à rendre lisible avant usage. */
  tierColors: Map<number, string>;
}

const EMPTY: Assets = {
  heroes: new Map(),
  ranks: new Map(),
  emblems: new Map(),
  tierColors: new Map(),
};
const EMPTY_ITEMS: Map<number, ItemAsset> = new Map();

let shared: Promise<Assets> | null = null;
let sharedItems: Promise<Map<number, ItemAsset>> | null = null;
let sharedPatches: Promise<number[]> | null = null;
let demoAssetsOverride: Assets | null = null;
let demoItemsOverride: Map<number, ItemAsset> | null = null;
let demoPatchesOverride: number[] | null = null;
let generation = 0;
const listeners = new Set<() => void>();

/** Vide les promesses partagées (ex. entrée/sortie du mode démo ou vidage du cache). */
export function resetAssetCaches(): void {
  shared = null;
  sharedItems = null;
  sharedPatches = null;
  generation += 1;
  for (const fn of listeners) fn();
}

function useAssetGeneration(): number {
  const [gen, setGen] = useState(generation);
  useEffect(() => {
    const onChange = () => setGen(generation);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);
  return gen;
}

/** Permet au mode démo d'injecter ses référentiels en mémoire sans réseau. */
export function setDemoAssets(
  assets: Assets | null,
  items: Map<number, ItemAsset> | null = null,
  patches: number[] | null = null,
): void {
  demoAssetsOverride = assets;
  demoItemsOverride = items;
  demoPatchesOverride = patches;
  resetAssetCaches();
}

export function useAssets(): Assets {
  const gen = useAssetGeneration();
  const demo = isDemoMode() ? demoAssetsOverride : null;
  const [assets, setAssets] = useState<Assets>(() => demo ?? EMPTY);
  useEffect(() => {
    void gen;
    if (demo) {
      setAssets(demo);
      return;
    }
    let cancelled = false;
    shared ??= appDb().then(async (db) => {
      // Les deux lectures des rangs partagent le même cache : la seconde ne télécharge rien.
      const [heroes, ranks] = await Promise.all([loadHeroes(db), loadRanks(db)]);
      const [emblems, tierColors] = await Promise.all([loadRankEmblems(db), loadRankColors(db)]);
      return { heroes, ranks, emblems, tierColors };
    });
    shared
      .then((a) => {
        if (!cancelled) setAssets(a);
      })
      .catch(() => {
        shared = null; // nouvel essai à la prochaine ouverture
      });
    return () => {
      cancelled = true;
    };
  }, [demo, gen]);
  return demo ?? assets;
}

/** Catalogue des objets Deadlock, chargé paresseusement (uniquement quand une vue l'affiche). */
export function useItemAssets(): Map<number, ItemAsset> {
  const gen = useAssetGeneration();
  const demo = isDemoMode() ? demoItemsOverride : null;
  const [items, setItems] = useState<Map<number, ItemAsset>>(() => demo ?? EMPTY_ITEMS);
  useEffect(() => {
    void gen;
    if (demo) {
      setItems(demo);
      return;
    }
    let cancelled = false;
    sharedItems ??= appDb().then((db) => loadItems(db));
    sharedItems
      .then((m) => {
        if (!cancelled) setItems(m);
      })
      .catch(() => {
        sharedItems = null;
      });
    return () => {
      cancelled = true;
    };
  }, [demo, gen]);
  return demo ?? items;
}

/** Dates des gros patchs (secondes Unix), partagées pour annoter les courbes temporelles. */
export function useBigPatches(): number[] {
  const gen = useAssetGeneration();
  const demo = isDemoMode() ? demoPatchesOverride : null;
  const [patches, setPatches] = useState<number[]>(() => demo ?? []);
  useEffect(() => {
    void gen;
    if (demo) {
      setPatches(demo);
      return;
    }
    let cancelled = false;
    sharedPatches ??= appDb().then((db) => loadBigPatches(db));
    sharedPatches
      .then((list) => {
        if (!cancelled) setPatches(list);
      })
      .catch(() => {
        sharedPatches = null;
      });
    return () => {
      cancelled = true;
    };
  }, [demo, gen]);
  return demo ?? patches;
}

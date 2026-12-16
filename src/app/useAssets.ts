// Noms et portraits des héros, noms des rangs : chargés une fois pour toute l'application.
import { useEffect, useState } from 'react';
import { type Hero, loadHeroes, loadRankColors, loadRankEmblems, loadRanks } from '../meta/heroes';
import { appDb } from './useImport';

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
let shared: Promise<Assets> | null = null;

export function useAssets(): Assets {
  const [assets, setAssets] = useState<Assets>(EMPTY);
  useEffect(() => {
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
  }, []);
  return assets;
}

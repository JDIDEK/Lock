// Noms et portraits des héros, noms des rangs : chargés une fois pour toute l'application.
import { useEffect, useState } from 'react';
import { type Hero, loadHeroes, loadRanks } from '../meta/heroes';
import { appDb } from './useImport';

export interface Assets {
  heroes: Map<number, Hero>;
  ranks: Map<number, string>;
}

const EMPTY: Assets = { heroes: new Map(), ranks: new Map() };
let shared: Promise<Assets> | null = null;

export function useAssets(): Assets {
  const [assets, setAssets] = useState<Assets>(EMPTY);
  useEffect(() => {
    let cancelled = false;
    shared ??= appDb().then(async (db) => {
      const [heroes, ranks] = await Promise.all([loadHeroes(db), loadRanks(db)]);
      return { heroes, ranks };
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

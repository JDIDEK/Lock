// Identité du compte suivi pour la carte de profil : nom, avatar, rang actuel.
import { useEffect, useState } from 'react';
import { loadPlayerProfile, type PlayerProfile } from '../overview/profile';
import { loadPlayerRank, type PlayerRank } from '../overview/rank';
import { appDb, type ImportState } from './useImport';

export interface Player {
  profile: PlayerProfile | null;
  rank: PlayerRank | null;
}

export function usePlayer(state: ImportState): Player | null {
  const accountId = state.status === 'ready' ? state.accountId : null;
  const lastSync = state.status === 'ready' ? state.coverage.lastSyncAt : null;
  const [player, setPlayer] = useState<Player | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: relu après chaque synchronisation.
  useEffect(() => {
    if (accountId === null) {
      setPlayer(null);
      return;
    }
    let current = true;
    void appDb().then(async (db) => {
      const now = Date.now();
      const [profile, rank] = await Promise.all([
        loadPlayerProfile(db, accountId, { now }),
        loadPlayerRank(db, accountId, { now }),
      ]);
      if (current) setPlayer({ profile, rank });
    });
    return () => {
      current = false;
    };
  }, [accountId, lastSync]);
  return player;
}

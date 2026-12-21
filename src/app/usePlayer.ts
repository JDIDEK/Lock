// Identité du compte suivi pour la carte de profil : nom, avatar, rang actuel.
import { loadPlayerProfile, type PlayerProfile } from '../overview/profile';
import { loadPlayerRank, type PlayerRank } from '../overview/rank';
import { useResource } from './resource';
import { appDb, type ImportState } from './useImport';

export interface Player {
  profile: PlayerProfile | null;
  rank: PlayerRank | null;
}

export function usePlayer(state: ImportState): Player | null {
  const id = state.status === 'ready' ? state.accountId : null;
  const sync = state.status === 'ready' ? state.coverage.lastSyncAt : null;
  const player = useResource<Player>(
    id === null ? null : `player|${id}|${sync}`,
    `player|${id}`,
    async () => {
      const db = await appDb();
      const now = Date.now();
      const [profile, rank] = await Promise.all([
        loadPlayerProfile(db, id ?? 0, { now }),
        loadPlayerRank(db, id ?? 0, { now }),
      ]);
      return { profile, rank };
    },
  );
  return player.status === 'ready' ? player.value : null;
}

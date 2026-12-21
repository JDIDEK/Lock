// Compositions de mes matchs, lues quand une vue les montre et partagées ensuite.
import { type Lineups, loadLineups } from '../matches/data';
import { useApp } from './AppContext';
import { type Resource, useResource } from './resource';
import { appDb } from './useImport';

export function useLineups(): Resource<Lineups> {
  const { account, version } = useApp();
  const id = account?.accountId ?? 0;
  return useResource(account ? `lineups|${version}` : null, `lineups|${id}`, async () =>
    loadLineups(await appDb(), id),
  );
}

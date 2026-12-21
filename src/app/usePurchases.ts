// Achats d'objets de mes matchs avec un héros, partagés par son dossier et la vue Objets.
// Sans le catalogue de la boutique, une erreur : la liste compterait les pouvoirs.
import { loadPurchases, type Purchase } from '../builds/compute';
import { loadItems } from '../meta/items';
import { useApp } from './AppContext';
import { type Resource, useResource } from './resource';
import { appDb } from './useImport';

export function usePurchases(hero: number | null): Resource<Purchase[]> {
  const { account, version } = useApp();
  const id = account?.accountId ?? 0;
  return useResource(
    hero === null ? null : `purchases|${version}|${hero}`,
    `purchases|${id}|${hero}`,
    async () => {
      const db = await appDb();
      return loadPurchases(db, id, hero ?? 0, await loadItems(db));
    },
  );
}

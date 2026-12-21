// Suppression d'un profil et de ses données (RGPD, docs/09 §8).
// Exécutée dans le worker d'import, après l'arrêt de la tâche en cours, pour
// qu'aucune écriture tardive ne recrée des lignes du profil supprimé.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { DEMO_ACCOUNT_ID } from '../demo/account';

/**
 * Efface tout ce qui appartient au compte, en un seul lot atomique.
 * Les matchs partagés avec un autre profil suivi sont gardés ; les autres
 * partent avec leurs compositions et bans (cascade). Les réponses d'API propres
 * à un joueur (`/v1/players/…`) sont retirées du cache ; les références de
 * population, anonymes et communes, restent.
 */
export async function forgetAccount(db: Db, accountId: number): Promise<void> {
  await db.batch([
    db.run(sql`DELETE FROM match WHERE match_id IN (
      SELECT match_id FROM my_match WHERE account_id = ${accountId}
      EXCEPT SELECT match_id FROM my_match WHERE account_id <> ${accountId})`),
    db.run(sql`DELETE FROM my_item WHERE account_id = ${accountId}`),
    db.run(sql`DELETE FROM my_final_stats WHERE account_id = ${accountId}`),
    db.run(sql`DELETE FROM my_death WHERE account_id = ${accountId}`),
    db.run(sql`DELETE FROM ingest_job WHERE account_id = ${accountId}`),
    db.run(sql`DELETE FROM ingest_reject WHERE account_id = ${accountId}`),
    db.run(sql`UPDATE match_player SET account_id = NULL WHERE account_id = ${accountId}`),
    // my_match, saved_query et coach_goal suivent par cascade.
    db.run(sql`DELETE FROM account WHERE account_id = ${accountId}`),
    db.run(sql`DELETE FROM ref_cache WHERE route LIKE '/v1/players%'`),
    // Références fictives de la démo : inutiles dès qu'on la quitte.
    ...(accountId === DEMO_ACCOUNT_ID
      ? [db.run(sql`DELETE FROM ref_cache WHERE json_extract(params, '$.demo') = 1`)]
      : []),
  ]);
}

/** Vide le cache des réponses d'API : tout sera retéléchargé au besoin. */
export async function clearRefCache(db: Db): Promise<void> {
  await db.run(sql`DELETE FROM ref_cache`);
}

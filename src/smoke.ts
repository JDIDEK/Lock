// Test de fumée (ADR 0006, src-tauri/src/smoke.rs) : une fois la fenêtre affichée,
// vérifie la chaîne complète et rapporte au côté Rust, qui quitte l'appli.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { sql } from 'drizzle-orm';
import { createDb, tauriDriver } from './db/client';

export async function runSmokeCheck(): Promise<void> {
  if (!isTauri() || !(await invoke<boolean>('smoke_mode'))) return;
  let ok = false;
  let detail: string;
  try {
    const db = createDb(await tauriDriver());
    // `values` : lignes positionnelles, sans dépendre du mappage des colonnes.
    const rows = await db.values<[number]>(
      sql`select count(*) from sqlite_master where type = 'table'`,
    );
    const tables = Number(rows[0]?.[0] ?? 0);
    const visible = await getCurrentWindow().isVisible();
    const rendered = document.getElementById('view-title') !== null;
    ok = tables > 0 && visible && rendered;
    detail = `tables=${tables} fenêtre_visible=${visible} vue_rendue=${rendered} agent=${navigator.userAgent}`;
  } catch (error) {
    detail = `erreur : ${String(error)}`;
  }
  await invoke('smoke_report', { ok, detail });
}

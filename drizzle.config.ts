import { defineConfig } from 'drizzle-kit';

// Les migrations générées sont embarquées dans le binaire et appliquées par le
// côté Rust au démarrage (src-tauri/src/db.rs), dans une transaction.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './src-tauri/migrations',
});

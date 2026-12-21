// Préférences d'affichage gardées d'un lancement à l'autre. Un stockage refusé ou
// une valeur d'une autre version ne bloque jamais l'interface.
export function readStored<T>(key: string, valid: (v: unknown) => v is T, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    const value: unknown = raw === null ? null : JSON.parse(raw);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Stockage local indisponible : la préférence vaut pour cette session.
  }
}

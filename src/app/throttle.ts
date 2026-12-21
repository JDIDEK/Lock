/**
 * Applique la dernière valeur reçue, au plus une fois par `ms`. Une valeur plus récente
 * remplace celle qui attend sans repousser l'échéance : une suite continue de valeurs
 * est donc appliquée à intervalle régulier, jamais seulement à la fin.
 */
export function throttleLatest<T>(apply: (value: T) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: T;
  const fire = () => {
    timer = null;
    apply(latest);
  };
  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  return {
    push(value: T, urgent: boolean) {
      latest = value;
      if (urgent) stop();
      timer ??= setTimeout(fire, urgent ? 0 : ms);
    },
    stop,
  };
}

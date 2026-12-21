// Vue chargée à part, affichée sans attente une fois son fichier là. `React.lazy`
// suspend toujours au premier rendu, même si le fichier est déjà en mémoire, et React
// retient alors l'affichage 300 ms : mesuré à chaque première ouverture de vue.
import { type ComponentType, useEffect, useState } from 'react';

export interface Deferred<P> {
  View: ComponentType<P>;
  preload: () => Promise<void>;
}

export function deferred<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
): Deferred<P> {
  let Ready: ComponentType<P> | null = null;
  const preload = async () => {
    Ready = (await load()).default;
  };
  return {
    preload,
    // biome-ignore lint/correctness/noComponentHookFactories: appelée une fois par vue, au chargement du module.
    View: (props: P) => {
      const [state, setState] = useState<'waiting' | 'ready' | { error: unknown }>(
        Ready ? 'ready' : 'waiting',
      );
      useEffect(() => {
        if (Ready) return;
        let live = true;
        preload().then(
          () => live && setState('ready'),
          (error: unknown) => live && setState({ error }),
        );
        return () => {
          live = false;
        };
      }, []);
      // Rendu à l'écran d'erreur de la vue (Boundary), qui propose de réessayer.
      if (typeof state === 'object') throw state.error;
      return Ready ? <Ready {...props} /> : null;
    },
  };
}

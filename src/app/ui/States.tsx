// États d'une vue (docs/13 §2), chacun avec ses mots : chargement, réseau absent,
// calcul en échec, résultat partiel, période vide. « Rien à signaler » n'en fait pas
// partie : c'est un résultat, écrit par la vue elle-même.
import type { ReactNode } from 'react';
import type { Dictionary } from '../../i18n/fr';
import { num } from '../format';
import type { Resource } from '../resource';
import { Skeleton } from './Skeleton';

export function Notice({
  title,
  children,
  action,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: { label: string; onClick: () => void } | undefined;
}) {
  return (
    <div className="max-w-xl py-5">
      <p className="text-[15px] font-medium">{title}</p>
      {children && <p className="mt-1 text-muted">{children}</p>}
      {action && (
        <button type="button" onClick={action.onClick} className="btn mt-3">
          {action.label}
        </button>
      )}
    </div>
  );
}

/** Ce qu'il faut montrer tant qu'un calcul n'est pas prêt ; `rows` lignes à venir. */
export function Pending({
  t,
  resource,
  rows = 4,
}: {
  t: Dictionary;
  resource: Exclude<Resource<unknown>, { status: 'ready' }>;
  rows?: number;
}) {
  if (resource.status === 'error')
    return (
      <div role="alert">
        <Notice
          title={resource.network ? t.states.networkTitle : t.states.failedTitle}
          action={{ label: t.states.retry, onClick: resource.retry }}
        >
          {resource.network ? t.states.networkBody : t.states.failedBody}
        </Notice>
      </div>
    );
  const downloading = resource.total > 0 && resource.done < resource.total;
  return (
    <div role="status" className="py-4">
      {downloading ? (
        <div className="mb-4 max-w-md text-[13px] text-muted">
          <p>{t.states.refs(num(resource.done), num(resource.total))}</p>
          <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-raised">
            <div
              className="h-full bg-copper transition-[width] duration-300"
              style={{ width: `${(100 * resource.done) / resource.total}%` }}
            />
          </div>
          <p className="mt-2">{t.states.refsHint}</p>
        </div>
      ) : (
        <span className="sr-only">{t.states.computing}</span>
      )}
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: squelette fixe.
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}

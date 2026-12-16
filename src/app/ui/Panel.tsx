// Primitives de mise en page (docs/09 §4) : panneau d'analyse, tuile de chiffre
// clé, pastille d'évolution, touche de raccourci, en-tête de vue.
import type { ReactNode } from 'react';

/** Bloc d'analyse autonome. Jamais de panneau dans un panneau. */
export function Panel({
  title,
  actions,
  children,
  className = '',
  labelledBy,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** id du titre, pour nommer la région. */
  labelledBy?: string;
}) {
  return (
    <section aria-labelledby={labelledBy} className={`panel p-5 ${className}`}>
      {(title || actions) && (
        <header className="mb-4 flex items-center justify-between gap-4">
          {title && (
            <h2 id={labelledBy} className="text-[15px] font-semibold tracking-[-0.02em] text-ivory">
              {title}
            </h2>
          )}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/**
 * Chiffre clé en trois vitesses : libellé mono, grand chiffre, contexte
 * statistique dessous (intervalle, effectif).
 */
export function KpiTile({
  label,
  value,
  context,
  icon,
}: {
  label: ReactNode;
  value: ReactNode;
  context?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="field-label flex items-center gap-1.5">
        {icon}
        {label}
      </dt>
      <dd className="text-[30px] leading-tight font-semibold tracking-[-0.03em] tabular-nums">
        {value}
      </dd>
      {context && <dd className="mt-0.5 text-xs text-muted tabular-nums">{context}</dd>}
    </div>
  );
}

/**
 * Évolution d'un fait (rang, résultat) : flèche colorée doublée d'un texte.
 * `change` null = pas de donnée sur la fenêtre.
 */
export function DeltaPill({
  label,
  change,
  short,
  spoken,
  empty,
}: {
  label: string;
  change: number | null;
  /** Texte visible de la valeur, sans signe (« 3 crans »). */
  short: (n: number) => string;
  /** Phrase complète pour les lecteurs d'écran (« en hausse de 3 crans »). */
  spoken: (n: number) => string;
  empty: string;
}) {
  const tone =
    change === null || change === 0
      ? 'bg-raised text-ivory'
      : change > 0
        ? 'bg-jade-tint text-ivory'
        : 'bg-rose-tint text-ivory';
  return (
    <div className={`rounded-lg px-2.5 py-1.5 ${tone}`}>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="text-sm font-medium tabular-nums">
        {change === null ? (
          <span className="text-muted">{empty}</span>
        ) : change === 0 ? (
          spoken(0)
        ) : (
          <>
            <span aria-hidden="true" className={change > 0 ? 'text-jade' : 'text-rose'}>
              {change > 0 ? '▲' : '▼'}{' '}
            </span>
            <span aria-hidden="true">{short(change)}</span>
            <span className="sr-only">{spoken(change)}</span>
          </>
        )}
      </dd>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

/** En-tête de vue (~56 px) : titre et sous-titre à gauche, actions à droite. */
export function ViewHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex min-h-14 items-center justify-between gap-6 border-b border-border pb-4">
      <div className="flex min-w-0 items-baseline gap-4">
        <h1 id="view-title" className="text-[22px] font-semibold tracking-[-0.035em]">
          {title}
        </h1>
        {subtitle && <p className="truncate text-[13px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

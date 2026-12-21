// Ossature commune des vues (docs/13 §2) : un titre, des sections séparées par le
// blanc et un filet, aucune boîte. Le contenu porte la hiérarchie, pas les cadres.
import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** En-tête de vue. `actions` : la période et les filtres, toujours à droite. */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pb-7">
      <div className="min-w-0">
        <h1 id="view-title" className="text-[26px] leading-8 font-semibold tracking-[-0.035em]">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-end gap-3">{actions}</div>}
    </header>
  );
}

export function Section({
  id,
  title,
  hint,
  actions,
  children,
  className = '',
}: {
  /** id du titre : nomme la région pour les lecteurs d'écran. */
  id: string;
  title: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={`min-w-0 ${className}`}>
      <header className="flex min-h-9 items-end justify-between gap-4 border-b border-border pb-2.5">
        <div className="min-w-0">
          <h2 id={id} className="text-[17px] leading-6 font-semibold tracking-[-0.02em]">
            {title}
          </h2>
          {hint && <p className="text-[13px] text-muted">{hint}</p>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

/** Lien d'action discret : texte et flèche, jamais une boîte. */
export function LinkButton({
  children,
  onClick,
  icon = 'chevronRight',
  className = '',
}: {
  children: ReactNode;
  onClick: () => void;
  icon?: IconName | null;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group inline-flex shrink-0 items-center gap-1 rounded text-[13px] text-muted transition-colors hover:text-ivory ${className}`}
    >
      <span className="underline decoration-border-strong underline-offset-4 group-hover:decoration-ivory">
        {children}
      </span>
      {icon && <Icon name={icon} className="size-3.5" />}
    </button>
  );
}

/** Méthode repliée : toujours là, jamais dans le passage. */
export function Method({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group max-w-3xl text-[13px] text-muted">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded hover:text-ivory [&::-webkit-details-marker]:hidden">
        <Icon name="chevronRight" className="size-3.5 transition-transform group-open:rotate-90" />
        {title}
      </summary>
      <div className="mt-2 space-y-2 pl-5 leading-relaxed">{children}</div>
    </details>
  );
}

/** Fait chiffré : un grand nombre, son unité, son contexte. */
export function Figure({
  value,
  unit,
  tone,
}: {
  value: ReactNode;
  unit?: ReactNode;
  tone?: 'good' | 'bad' | undefined;
}) {
  return (
    <p className="leading-none">
      <span
        className={`block text-[30px] leading-8 font-semibold tracking-[-0.045em] ${
          tone === 'good' ? 'text-jade' : tone === 'bad' ? 'text-rose' : ''
        }`}
      >
        {value}
      </span>
      {unit && <span className="mt-1 block text-[13px] text-muted">{unit}</span>}
    </p>
  );
}

/**
 * Phrase dont les mots entre astérisques sont mis en valeur : soulignés, dans la
 * couleur de leur verdict. Le mot porte le sens, la couleur ne fait que l'appuyer.
 */
export function Said({
  text,
  tones = [],
}: {
  text: string;
  tones?: readonly ('good' | 'bad' | undefined)[];
}) {
  return text.split('*').map((part, i) => {
    if (i % 2 === 0) return part;
    const tone = tones[(i - 1) / 2];
    return (
      <em
        // biome-ignore lint/suspicious/noArrayIndexKey: morceaux fixes d'une même phrase.
        key={i}
        className={`not-italic underline decoration-2 underline-offset-[0.2em] ${
          tone === 'good'
            ? 'decoration-jade'
            : tone === 'bad'
              ? 'decoration-rose'
              : 'decoration-border-strong'
        }`}
      >
        {part}
      </em>
    );
  });
}

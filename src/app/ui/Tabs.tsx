// Onglets (motif ARIA « tabs ») : flèches gauche et droite, un seul arrêt de tabulation.
// `id` nomme les onglets et leur panneau : `${id}-${clé}` et `${id}-panel`.
import type { KeyboardEvent, ReactNode } from 'react';

export function Tabs<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  className = '',
}: {
  id: string;
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const onKey = (e: KeyboardEvent) => {
    const move = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (move === 0) return;
    e.preventDefault();
    const at = options.findIndex((o) => o.value === value);
    const next = options[(at + move + options.length) % options.length];
    if (!next) return;
    onChange(next.value);
    document.getElementById(`${id}-${next.value}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={`-ml-3 flex ${className}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            id={`${id}-${o.value}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`${id}-panel`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={onKey}
            className={`-mb-px border-b-2 px-3 py-2.5 transition-colors focus-visible:-outline-offset-2 ${
              active ? 'border-ivory font-medium' : 'border-transparent text-muted hover:text-ivory'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// Sélecteur de héros avec recherche instantanée et portraits : remplace les listes
// natives de 45+ lignes tout en gardant un parcours clavier complet (Flèches, Entrée, Échap).
import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Hero } from '../../meta/heroes';
import { HeroPortrait } from './HeroPortrait';
import { Icon } from './Icon';

export interface HeroOption {
  id: number;
  name: string;
  hero: Hero | undefined;
  count?: number;
}

export function HeroCombobox({
  label,
  value,
  options,
  allLabel,
  searchPlaceholder,
  noResultLabel,
  onChange,
  className = 'min-w-52',
}: {
  label: string;
  value: number | null;
  options: readonly HeroOption[];
  /** Libellé pour `null` (« Tous les héros ») ; omis si un choix est obligatoire. */
  allLabel?: string;
  searchPlaceholder: string;
  noResultLabel: string;
  onChange: (heroId: number | null) => void;
  className?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);

  const selected = useMemo(
    () => (value === null ? null : (options.find((o) => o.id === value) ?? null)),
    [options, value],
  );

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: (HeroOption | null)[] = [];
    if (allLabel && (!q || allLabel.toLowerCase().includes(q))) list.push(null);
    for (const o of options) {
      if (!q || o.name.toLowerCase().includes(q)) list.push(o);
    }
    return list;
  }, [options, query, allLabel]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setHighlight(0);
    // Focus le champ de recherche à l'ouverture.
    const t = requestAnimationFrame(() => inputRef.current?.focus());
    const onOutside = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    return () => {
      cancelAnimationFrame(t);
      window.removeEventListener('mousedown', onOutside);
    };
  }, [open]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: réinitialise la surbrillance quand la recherche change.
  useEffect(() => {
    setHighlight(0);
  }, [query]);

  const pick = (entry: HeroOption | null) => {
    onChange(entry ? entry.id : null);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((i) => Math.min(entries.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = entries[highlight];
      if (target !== undefined) pick(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  return (
    <div ref={root} className={`relative ${className}`}>
      <span id={`${id}-label`} className="field-label mb-1.5">
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        aria-labelledby={`${id}-label`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-full items-center gap-2 rounded-md border border-border-strong bg-surface pr-2.5 pl-2 text-left text-[13px] text-ivory transition-colors hover:bg-raised"
      >
        {selected ? (
          <>
            <HeroPortrait hero={selected.hero} size="sm" />
            <span className="min-w-0 flex-1 truncate">{selected.name}</span>
            {selected.count !== undefined && (
              <span className="text-xs text-muted tabular-nums">{selected.count}</span>
            )}
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-ivory">
            {allLabel ?? searchPlaceholder}
          </span>
        )}
        <Icon name="chevronDown" className="size-3.5 text-muted" />
      </button>

      {open && (
        <div className="absolute left-0 z-30 mt-1.5 w-64 overflow-hidden rounded-xl border border-border bg-elevated shadow-[0_14px_36px_rgb(0_0_0/0.55)]">
          <div className="flex items-center gap-2 border-b border-border px-2.5 py-2">
            <Icon name="search" className="size-3.5 text-muted" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={`${id}-list`}
              aria-activedescendant={
                entries[highlight] !== undefined ? `${id}-opt-${highlight}` : undefined
              }
              aria-label={searchPlaceholder}
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onInputKey}
              className="w-full bg-transparent text-[13px] text-ivory placeholder:text-muted focus:outline-none"
            />
          </div>
          <div
            id={`${id}-list`}
            role="listbox"
            aria-labelledby={`${id}-label`}
            className="max-h-64 overflow-y-auto py-1"
          >
            {entries.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted">{noResultLabel}</p>
            ) : (
              entries.map((entry, i) => {
                const isSelected = entry === null ? value === null : entry.id === value;
                const isActive = i === highlight;
                return (
                  <button
                    key={entry === null ? 'all' : entry.id}
                    type="button"
                    id={`${id}-opt-${i}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlight(i)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(entry);
                    }}
                    onClick={() => pick(entry)}
                    className={`flex w-full cursor-pointer items-center gap-2.5 px-2.5 py-1.5 text-left text-[13px] ${
                      isActive ? 'bg-raised text-ivory' : 'text-ivory/90'
                    }`}
                  >
                    {entry ? (
                      <>
                        <HeroPortrait hero={entry.hero} size="sm" />
                        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                        {entry.count !== undefined && (
                          <span className="text-xs text-muted tabular-nums">{entry.count}</span>
                        )}
                      </>
                    ) : (
                      <span className="min-w-0 flex-1 truncate pl-1 font-medium">{allLabel}</span>
                    )}
                    {isSelected && <Icon name="check" className="size-3.5 text-jade" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

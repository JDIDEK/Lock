// Choix exclusif de deux à six options : boutons radio natifs (flèches au clavier,
// annoncés comme groupe), habillés en contrôle segmenté (ADR 0007).
import { useId } from 'react';

export function Segmented<T extends string>({
  label,
  hideLabel = false,
  small = false,
  value,
  options,
  onChange,
}: {
  label: string;
  /** Libellé lu mais pas affiché, quand le contexte suffit à l'œil. */
  hideLabel?: boolean;
  small?: boolean;
  value: T;
  options: readonly { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  const name = useId();
  // Groupe ARIA plutôt que fieldset/legend : la légende se place différemment
  // selon le moteur et décalait l'alignement avec les listes voisines.
  return (
    <div role="radiogroup" aria-labelledby={`${name}-label`}>
      <span id={`${name}-label`} className={hideLabel ? 'sr-only' : 'field-label mb-1.5'}>
        {label}
      </span>
      <div
        className={`inline-flex rounded-md border border-border-strong/60 bg-ink p-0.5 ${small ? 'h-7' : 'h-9'}`}
      >
        {options.map((o) => (
          <label
            key={o.value}
            title={o.title}
            className={`flex cursor-pointer items-center rounded text-[13px] transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-jade ${small ? 'px-2' : 'px-3'} ${
              o.value === value ? 'bg-raised text-ivory' : 'text-muted hover:text-ivory'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </div>
  );
}

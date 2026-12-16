// Choix exclusif de deux à quatre options : boutons radio natifs (flèches au clavier,
// annoncés comme groupe), habillés en contrôle segmenté (ADR 0007).
import { useId } from 'react';

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const name = useId();
  // Groupe ARIA plutôt que fieldset/legend : la légende se place différemment
  // selon le moteur et décalait l'alignement avec les listes voisines.
  return (
    <div role="radiogroup" aria-labelledby={`${name}-label`}>
      <span id={`${name}-label`} className="field-label mb-1.5">
        {label}
      </span>
      <div className="inline-flex h-9 rounded-md border border-border-strong p-0.5">
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex cursor-pointer items-center rounded px-3 text-[13px] transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-jade ${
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

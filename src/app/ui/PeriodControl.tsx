// Période partagée par les vues (docs/13 §4) : la changer ici la change partout.
import { PERIODS, type Period } from '../../domain/period';
import { useApp } from '../AppContext';
import { Segmented } from './Segmented';

const KEYS = PERIODS.map(String) as `${Period}`[];

export function PeriodControl() {
  const { t, period, setPeriod, since } = useApp();
  return (
    <Segmented
      label={t.period.label}
      hideLabel
      value={String(period) as `${Period}`}
      options={KEYS.filter((k) => k !== 'patch' || period === 'patch' || since !== null).map(
        (k) => ({ value: k, label: t.period.short[k], title: t.period.long[k] }),
      )}
      onChange={(k) => {
        const next = PERIODS.find((p) => String(p) === k);
        if (next !== undefined) setPeriod(next);
      }}
    />
  );
}

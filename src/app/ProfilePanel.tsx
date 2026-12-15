// Profil de la vue d'ensemble (F05) : mêmes définitions et même code que le Lab.
import { useEffect, useState } from 'react';
import type { Dictionary } from '../i18n/fr';
import { profileOf } from '../lab/profile';
import type { LabRow } from '../lab/run';
import { num, pct } from './labShared';
import { appDb, type ImportState } from './useImport';

type Ready = Extract<ImportState, { status: 'ready' }>;

export function ProfilePanel({ t, state }: { t: Dictionary; state: Ready }) {
  const c = state.coverage;
  // Recalculé quand les données du compte changent, pas à chaque événement d'import.
  const version = `${state.accountId}|${c.matches}|${c.eligible}|${c.withPlayers}`;
  const [profile, setProfile] = useState<{ version: string; row: LabRow | null } | null>(null);

  useEffect(() => {
    let current = true;
    void appDb()
      .then((db) => profileOf(db, state.accountId))
      .then((row) => {
        if (current) setProfile({ version, row });
      });
    return () => {
      current = false;
    };
  }, [version, state.accountId]);

  if (profile === null) return null;
  const row = profile.row;
  return (
    <section className="mt-12 border-t border-border pt-6" aria-labelledby="profile-title">
      <h2 id="profile-title" className="font-medium">
        {t.profile.title}
      </h2>
      {row === null ? (
        <p className="mt-2 text-muted">{t.profile.none}</p>
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-x-10 gap-y-6 sm:grid-cols-3">
            <Figure label={t.profile.matches} value={num(row.matches)} />
            <Figure
              label={t.profile.winRate}
              value={pct(row.winRate)}
              detail={t.profile.interval(pct(row.low), pct(row.high))}
            />
            <Figure
              label={t.profile.kda3}
              value={`${num(row.kills, 1)} / ${num(row.deaths, 1)} / ${num(row.assists, 1)}`}
            />
            <Figure label={t.profile.kda} value={num(row.kda, 2)} />
            <Figure label={t.profile.soulsPerMin} value={num(row.soulsPerMin)} />
          </dl>
          <p className="mt-6 max-w-xl text-sm text-muted">{t.profile.scope}</p>
        </>
      )}
    </section>
  );
}

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em]">{value}</dd>
      {detail && <dd className="text-sm text-muted">{detail}</dd>}
    </div>
  );
}

// Ce que toutes les vues partagent (docs/13 §4) : le compte, ses matchs, la période
// d'analyse, les sessions et les ouvertures croisées. Une seule période pour toute
// l'application : le même chiffre porte partout sur les mêmes matchs.
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_GAP,
  SESSION_GAPS,
  type Session,
  type SessionGap,
  type SessionPlace,
  sessionPlaces,
  splitSessions,
} from '../analysis/sessions';
import type { Metric } from '../benchmarks/metrics';
import { DEFAULT_PERIOD, isPeriod, type Period, periodStart } from '../domain/period';
import type { Locale } from '../i18n';
import type { Dictionary } from '../i18n/fr';
import type { LabWork } from '../lab/draft';
import { loadMyMatches, type MatchRow } from '../matches/data';
import type { Relation } from '../meta/cells';
import type { Drilldown, Place, View } from './navigation';
import { type Resource, useResource } from './resource';
import { readStored, writeStored } from './stored';
import { throttleLatest } from './throttle';
import { type Assets, useAssets, useBigPatches } from './useAssets';
import { appDb, type ImportState } from './useImport';

export type Account = Extract<ImportState, { status: 'ready' }>;

export interface Openers {
  view: (view: View) => void;
  match: (matchId: number) => void;
  matches: (drill: Drilldown) => void;
  hero: (heroId: number) => void;
  benchmarks: (hero?: number | null, metric?: Metric) => void;
  meta: (hero?: number | null, relation?: Relation) => void;
  items: (hero?: number | null) => void;
  lab: (work: LabWork) => void;
  /** Retient un choix dans le lieu courant (héros affiché, match ouvert). */
  update: (patch: Omit<Partial<Place>, 'view'>) => void;
  back: (() => void) | null;
}

export interface AppValue {
  t: Dictionary;
  locale: Locale;
  assets: Assets;
  patches: number[];
  state: ImportState;
  /** Compte suivi ; null avant le premier import. */
  account: Account | null;
  /** Change quand les données du compte changent : clé des calculs. */
  version: string;
  /** Mes matchs, du plus récent au plus ancien. */
  matches: Resource<MatchRow[]>;
  now: number;
  period: Period;
  setPeriod: (p: Period) => void;
  /** Début de la période, secondes Unix ; null si le dernier gros patch est inconnu. */
  since: number | null;
  gap: SessionGap;
  setGap: (g: SessionGap) => void;
  sessions: Session[];
  places: ReadonlyMap<number, SessionPlace>;
  open: Openers;
  heroName: (id: number) => string;
}

const Context = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const value = useContext(Context);
  if (!value) throw new Error('useApp hors de AppProvider');
  return value;
}

/** Compte et matchs, pour les vues qui ne s'affichent qu'une fois un profil importé. */
export function useAccount(): Account {
  const { account } = useApp();
  if (!account) throw new Error('vue ouverte sans compte');
  return account;
}

const versionOf = (a: Account | null) =>
  a === null
    ? ''
    : [
        a.accountId,
        a.coverage.matches,
        a.coverage.eligible,
        a.coverage.withPlayers,
        a.coverage.withItems,
        a.coverage.withDetail,
        a.coverage.withTimeline,
      ].join('|');

/** Pendant un import, les chiffres bougent sans arrêt : on relit au plus toutes les 5 s. */
const SETTLE_MS = 5000;

function useSettled(version: string, accountId: number | null, busy: boolean): string {
  const [settled, setSettled] = useState({ version, accountId });
  const [throttle] = useState(() => throttleLatest(setSettled, SETTLE_MS));
  useEffect(() => {
    if (settled.version === version) return;
    const urgent = !busy || settled.accountId !== accountId || settled.version === '';
    throttle.push({ version, accountId }, urgent);
  }, [version, accountId, busy, settled, throttle]);
  useEffect(() => () => throttle.stop(), [throttle]);
  return settled.accountId === accountId ? settled.version : version;
}

const PERIOD_KEY = 'lockiq:period';
const GAP_KEY = 'lockiq:session-gap';
const isGap = (v: unknown): v is SessionGap => SESSION_GAPS.includes(v as SessionGap);
const NO_ROWS: MatchRow[] = [];

export function AppProvider({
  t,
  locale,
  state,
  open,
  children,
}: {
  t: Dictionary;
  locale: Locale;
  state: ImportState;
  open: Openers;
  children: ReactNode;
}) {
  const assets = useAssets();
  const patches = useBigPatches();
  const account = state.status === 'ready' ? state : null;
  const accountId = account?.accountId ?? null;
  const version = useSettled(versionOf(account), accountId, account?.activity != null);
  const [period, setPeriodState] = useState<Period>(() =>
    readStored(PERIOD_KEY, isPeriod, DEFAULT_PERIOD),
  );
  const [gap, setGapState] = useState<SessionGap>(() => readStored(GAP_KEY, isGap, DEFAULT_GAP));

  const matches = useResource(
    accountId === null ? null : `matches|${version}`,
    `matches|${accountId}`,
    async () => loadMyMatches(await appDb(), accountId ?? 0),
  );
  const rows = matches.status === 'ready' ? matches.value : NO_ROWS;

  // L'heure de référence avance avec les données, pas à chaque rendu : deux vues
  // ouvertes à une minute d'écart comptent les mêmes matchs.
  // biome-ignore lint/correctness/useExhaustiveDependencies: recalé quand les données changent.
  const now = useMemo(() => Math.floor(Date.now() / 1000), [version]);
  const since = useMemo(() => periodStart(period, now, patches), [period, now, patches]);
  const sessions = useMemo(() => splitSessions(rows, gap), [rows, gap]);
  const places = useMemo(() => sessionPlaces(sessions), [sessions]);

  const value = useMemo<AppValue>(
    () => ({
      t,
      locale,
      assets,
      patches,
      state,
      account,
      version,
      matches,
      now,
      period,
      setPeriod: (p) => {
        writeStored(PERIOD_KEY, p);
        setPeriodState(p);
      },
      since,
      gap,
      setGap: (g) => {
        writeStored(GAP_KEY, g);
        setGapState(g);
      },
      sessions,
      places,
      open,
      heroName: (id) => assets.heroes.get(id)?.name ?? t.meta.unknownHero(String(id)),
    }),
    [
      t,
      locale,
      assets,
      patches,
      state,
      account,
      version,
      matches,
      now,
      period,
      since,
      gap,
      sessions,
      places,
      open,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

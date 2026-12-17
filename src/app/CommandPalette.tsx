// Palette de commandes Ctrl+K (cahier §3.1, §3.4) : navigation instantanée vers
// une vue, un héros (Dossier Héros), une requête sauvegardée, un match par ID ou une action.
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { Locale } from '../i18n';
import type { Dictionary } from '../i18n/fr';
import { listSaved, type SavedEntry } from '../lab/saved';
import type { QuerySpec } from '../lab/spec';
import type { MatchRow } from '../matches/data';
import type { Hero } from '../meta/heroes';
import { PRIMARY_VIEWS, type View } from './navigation';
import { HeroPortrait } from './ui/HeroPortrait';
import { Icon, type IconName } from './ui/Icon';
import { Kbd } from './ui/Panel';
import { useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';
import { useMatches } from './useMatches';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  detail?: string;
  shortcut?: string;
  icon?: IconName;
  hero?: Hero | undefined;
  run: () => void;
}

const VIEW_ICON: Record<View, IconName> = {
  overview: 'overview',
  benchmarks: 'benchmarks',
  meta: 'meta',
  lab: 'lab',
  matches: 'matches',
  hero: 'hero',
  settings: 'settings',
};

export function CommandPalette({
  open,
  onClose,
  t,
  importState,
  locale,
  onSelectView,
  onOpenHero,
  onOpenMatch,
  onOpenSavedQuery,
  onSync,
  onToggleLocale,
  onSwitchAccount,
  onAddAccount,
}: {
  open: boolean;
  onClose: () => void;
  t: Dictionary;
  importState: ImportState;
  locale: Locale;
  onSelectView: (v: View) => void;
  onOpenHero: (heroId: number) => void;
  onOpenMatch: (matchId: number) => void;
  onOpenSavedQuery: (name: string, spec: QuerySpec) => void;
  onSync: () => void;
  onToggleLocale: () => void;
  onSwitchAccount: (accountId: number) => void;
  onAddAccount: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [savedQueries, setSavedQueries] = useState<SavedEntry[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const assets = useAssets();
  const ready = importState.status === 'ready' ? importState : null;
  const matches = useMatches(
    ready?.accountId ?? 0,
    ready ? `${ready.coverage.matches}|${ready.coverage.withPlayers}` : 'none',
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    if (ready) {
      void appDb()
        .then((db) => listSaved(db, ready.accountId))
        .then(setSavedQueries)
        .catch(() => setSavedQueries([]));
    } else {
      setSavedQueries([]);
    }
    return () => cancelAnimationFrame(frame);
  }, [open, ready]);

  // Comptage des héros joués pour les trier par volume.
  const playedHeroes = useMemo(() => {
    const counts = new Map<number, number>();
    for (const m of (matches ?? []) as MatchRow[]) {
      counts.set(m.heroId, (counts.get(m.heroId) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [matches]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];
    const q = query.trim().toLowerCase();

    // 1. Vues principales + Paramètres
    for (const [i, v] of PRIMARY_VIEWS.entries()) {
      list.push({
        id: `view-${v}`,
        group: t.palette.groupViews,
        label: t.nav[v],
        detail: t.views[v],
        shortcut: `Ctrl ${i + 1}`,
        icon: VIEW_ICON[v],
        run: () => onSelectView(v),
      });
    }
    list.push({
      id: 'view-settings',
      group: t.palette.groupViews,
      label: t.nav.settings,
      detail: t.views.settings,
      icon: 'settings',
      run: () => onSelectView('settings'),
    });

    // 2. Match par identifiant exact ou préfixe numérique
    if (ready && /^\d{3,}$/.test(q) && matches) {
      for (const m of matches.filter((row) => String(row.matchId).includes(q)).slice(0, 5)) {
        const hero = assets.heroes.get(m.heroId);
        list.push({
          id: `match-${m.matchId}`,
          group: t.palette.groupMatches,
          label: `${hero?.name ?? t.meta.unknownHero(String(m.heroId))} · #${m.matchId}`,
          detail: `${t.matches.outcome[m.outcome]} · ${m.kills}/${m.deaths}/${m.assists}`,
          hero,
          run: () => onOpenMatch(m.matchId),
        });
      }
    }

    // 3. Héros joués → Dossier Héros
    if (ready) {
      for (const [heroId, count] of playedHeroes) {
        const hero = assets.heroes.get(heroId);
        const name = hero?.name ?? t.meta.unknownHero(String(heroId));
        list.push({
          id: `hero-${heroId}`,
          group: t.palette.groupHeroes,
          label: name,
          detail: t.overview.matchCount(String(count)),
          hero,
          run: () => onOpenHero(heroId),
        });
      }
    }

    // 4. Requêtes enregistrées du Data Lab
    if (ready) {
      for (const entry of savedQueries) {
        if (!entry.spec) continue;
        const spec = entry.spec;
        list.push({
          id: `saved-${entry.id}`,
          group: t.palette.groupSaved,
          label: entry.name,
          icon: 'lab',
          run: () =>
            onOpenSavedQuery(entry.name, {
              ...spec,
              population: { ...spec.population, accountId: ready.accountId },
            }),
        });
      }
    }

    // 5. Autres profils + Actions rapides
    if (ready) {
      for (const acc of ready.accounts) {
        if (acc.accountId === ready.accountId) continue;
        list.push({
          id: `account-${acc.accountId}`,
          group: t.palette.groupProfiles,
          label: acc.personaName ?? String(acc.accountId),
          detail: String(acc.accountId),
          icon: 'users',
          run: () => onSwitchAccount(acc.accountId),
        });
      }
      if (!ready.isDemo) {
        list.push({
          id: 'action-sync',
          group: t.palette.groupActions,
          label: t.import.refresh,
          shortcut: 'Ctrl R',
          icon: 'sync',
          run: onSync,
        });
      }
      list.push({
        id: 'action-add-account',
        group: t.palette.groupActions,
        label: t.profiles.addAccount,
        icon: 'plus',
        run: onAddAccount,
      });
    }

    list.push({
      id: 'action-locale',
      group: t.palette.groupActions,
      label: t.palette.switchLocale(locale === 'fr' ? 'English' : 'Français'),
      icon: 'settings',
      run: onToggleLocale,
    });

    if (!q) return list.slice(0, 18);
    return list
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.detail?.toLowerCase().includes(q) ?? false) ||
          item.group.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [
    query,
    t,
    ready,
    matches,
    playedHeroes,
    assets.heroes,
    savedQueries,
    locale,
    onSelectView,
    onOpenHero,
    onOpenMatch,
    onOpenSavedQuery,
    onSync,
    onToggleLocale,
    onSwitchAccount,
    onAddAccount,
  ]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: réinitialise la ligne active à chaque frappe.
  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const exec = (item: CommandItem) => {
    onClose();
    item.run();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = items[active];
      if (target) exec(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.palette.title}
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/70 px-4 pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="view-enter w-full max-w-xl overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.65)]">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Icon name="search" className="size-4 text-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
            placeholder={t.palette.placeholder}
            aria-label={t.palette.placeholder}
            className="w-full bg-transparent text-[15px] text-ivory placeholder:text-muted focus:outline-none"
          />
          <Kbd>{locale === 'fr' ? 'Échap' : 'Esc'}</Kbd>
        </div>

        <div
          ref={listRef}
          role="listbox"
          aria-label={t.palette.title}
          className="max-h-80 overflow-y-auto py-2"
        >
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted">{t.palette.empty}</p>
          ) : (
            items.map((item, i) => {
              const showGroup = i === 0 || items[i - 1]?.group !== item.group;
              const isAct = i === active;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <p className="field-label px-4 pt-2 pb-1 text-[10px]">{item.group}</p>
                  )}
                  <button
                    type="button"
                    data-idx={i}
                    role="option"
                    aria-selected={isAct}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => exec(item)}
                    className={`flex w-full items-center gap-3 px-4 py-2 text-left text-[13px] transition-colors ${
                      isAct ? 'bg-raised text-ivory' : 'text-ivory/85'
                    }`}
                  >
                    {item.hero !== undefined ? (
                      <HeroPortrait hero={item.hero} size="sm" />
                    ) : item.icon ? (
                      <Icon name={item.icon} className="size-4 text-muted" />
                    ) : null}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.label}</span>
                      {item.detail && (
                        <span className="block truncate text-xs text-muted">{item.detail}</span>
                      )}
                    </span>
                    {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

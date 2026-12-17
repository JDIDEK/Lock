// Paramètres (docs/09 §8) : profil, langue, données locales, raccourcis, méthode.
// Une colonne de panneaux, un par sujet ; la suppression du profil se confirme
// deux fois et nomme ce qui part.
import { useEffect, useId, useRef, useState } from 'react';
import type { Locale } from '../i18n';
import type { Dictionary } from '../i18n/fr';
import { clearRefCache } from '../ingest/forget';
import { Icon } from './ui/Icon';
import { Kbd } from './ui/Panel';
import { RankBadge } from './ui/RankBadge';
import { Segmented } from './ui/Segmented';
import { resetAssetCaches, useAssets } from './useAssets';
import { appDb, type ImportState } from './useImport';
import { usePlayer } from './usePlayer';
import type { Updates } from './useUpdate';

const num = (v: number) => v.toLocaleString(document.documentElement.lang);

export function SettingsView({
  t,
  state,
  updates,
  locale,
  onLocale,
  onForget,
  onSelectAccount,
  onAddAccount,
}: {
  t: Dictionary;
  state: ImportState;
  updates: Updates;
  locale: Locale;
  onLocale: (l: Locale) => void;
  onForget: (accountId: number) => void;
  onSelectAccount?: (accountId: number) => void;
  onAddAccount?: () => void;
}) {
  const s = t.settings;
  return (
    <div className="mt-5 max-w-3xl space-y-4">
      {state.status === 'ready' && (
        <Profile
          t={t}
          state={state}
          onSelectAccount={onSelectAccount}
          onAddAccount={onAddAccount}
        />
      )}

      <section className="panel px-5 py-4" aria-labelledby="settings-lang">
        <h2 id="settings-lang" className="text-[15px] font-medium">
          {s.language}
        </h2>
        <div className="mt-3">
          <Segmented
            label={s.languageLabel}
            value={locale}
            options={[
              { value: 'fr', label: 'Français' },
              { value: 'en', label: 'English' },
            ]}
            onChange={onLocale}
          />
        </div>
      </section>

      <UpdateSection t={t} updates={updates} />

      <Data t={t} state={state} onForget={onForget} />

      <section className="panel px-5 py-4" aria-labelledby="settings-keys">
        <h2 id="settings-keys" className="text-[15px] font-medium">
          {s.shortcuts}
        </h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
          {s.keys.map(([keys, what]) => (
            <div key={keys} className="contents">
              <dt>
                <Kbd>{keys}</Kbd>
              </dt>
              <dd className="text-muted">{what}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel px-5 py-4" aria-labelledby="settings-method">
        <h2 id="settings-method" className="text-[15px] font-medium">
          {s.method}
        </h2>
        <dl className="mt-3 space-y-3 text-[13px]">
          {s.methodItems.map(([term, text]) => (
            <div key={term}>
              <dt className="font-medium">{term}</dt>
              <dd className="mt-0.5 max-w-prose text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel px-5 py-4" aria-labelledby="settings-privacy">
        <h2 id="settings-privacy" className="text-[15px] font-medium">
          {s.privacy}
        </h2>
        <p className="mt-2 max-w-prose text-[13px] text-muted">{s.privacyText}</p>
      </section>
    </div>
  );
}

function Profile({
  t,
  state,
  onSelectAccount,
  onAddAccount,
}: {
  t: Dictionary;
  state: Extract<ImportState, { status: 'ready' }>;
  onSelectAccount?: ((accountId: number) => void) | undefined;
  onAddAccount?: (() => void) | undefined;
}) {
  const player = usePlayer(state);
  const assets = useAssets();
  const name = player?.profile?.name || String(state.accountId);
  return (
    <section className="panel px-5 py-4" aria-labelledby="settings-profile">
      <div className="flex flex-wrap items-center gap-4">
        {player?.profile?.avatar ? (
          <img src={player.profile.avatar} alt="" className="size-14 rounded-lg" />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-14 place-items-center rounded-lg bg-raised text-xl font-semibold"
          >
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 id="settings-profile" className="truncate text-lg font-semibold">
            {name}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-4 text-[13px] text-muted">
            <RankBadge badge={player?.rank?.badge ?? null} assets={assets} size="sm" withName />
            <span>{t.settings.accountId(String(state.accountId))}</span>
            <span>{t.settings.matches(num(state.coverage.matches))}</span>
          </p>
        </div>
        {onAddAccount && (
          <button type="button" onClick={onAddAccount} className="btn shrink-0">
            <Icon name="plus" className="size-3.5" />
            {t.profiles.addAccount}
          </button>
        )}
      </div>
      {state.accounts.length > 1 && onSelectAccount && (
        <div className="mt-4 border-t border-border-subtle pt-4">
          <p className="field-label">{t.profiles.switchTitle}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {state.accounts.map((acc) => {
              const active = acc.accountId === state.accountId;
              return (
                <li key={acc.accountId}>
                  <button
                    type="button"
                    onClick={() => onSelectAccount(acc.accountId)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] transition-colors ${
                      active
                        ? 'border-jade/60 bg-raised font-medium text-ivory'
                        : 'border-border bg-ink/50 text-muted hover:bg-raised hover:text-ivory'
                    }`}
                  >
                    <span>{acc.personaName ?? String(acc.accountId)}</span>
                    {acc.isDemo && (
                      <span className="rounded bg-copper/15 px-1.5 py-0.5 font-mono text-[10px] text-copper">
                        {t.demo.badge}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function Data({
  t,
  state,
  onForget,
}: {
  t: Dictionary;
  state: ImportState;
  onForget: (accountId: number) => void;
}) {
  const s = t.settings;
  const id = useId();
  const [cache, setCache] = useState<'idle' | 'busy' | 'done'>('idle');
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const accountId = state.status === 'ready' ? state.accountId : null;
  const confirmButton = useRef<HTMLButtonElement>(null);

  // Le bouton d'origine disparaît : le focus passe à la confirmation.
  useEffect(() => {
    if (step === 1) confirmButton.current?.focus();
  }, [step]);

  // Une confirmation oubliée retombe d'elle-même.
  useEffect(() => {
    if (step !== 1) return;
    const timer = setTimeout(() => setStep(0), 15_000);
    return () => clearTimeout(timer);
  }, [step]);

  return (
    <section className="panel px-5 py-4" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-[15px] font-medium">
        {s.data}
      </h2>
      <p className="mt-1 max-w-prose text-[13px] text-muted">{s.dataLocal}</p>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border-subtle pt-4">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium">{s.cacheTitle}</p>
          <p className="text-[13px] text-muted">{s.cacheText}</p>
        </div>
        <button
          type="button"
          className="btn shrink-0"
          disabled={cache === 'busy'}
          onClick={async () => {
            setCache('busy');
            await clearRefCache(await appDb());
            resetAssetCaches();
            setCache('done');
          }}
        >
          {s.cacheButton}
        </button>
        <p role="status" className="w-full text-[13px] text-muted empty:hidden">
          {cache === 'done' ? s.cacheDone : ''}
        </p>
      </div>

      {accountId !== null && (
        <div className="mt-4 border-t border-border-subtle pt-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium">{s.forgetTitle}</p>
              <p className="text-[13px] text-muted">{s.forgetText}</p>
            </div>
            {step === 0 && (
              <button type="button" className="btn shrink-0" onClick={() => setStep(1)}>
                {s.forgetButton}
              </button>
            )}
          </div>
          {step >= 1 && (
            <div
              role="alertdialog"
              aria-labelledby={`${id}-confirm`}
              className="mt-3 rounded-lg border border-border-strong bg-raised px-4 py-3"
            >
              <p id={`${id}-confirm`} className="text-[13px] font-medium">
                {s.forgetConfirm(String(accountId))}
              </p>
              <ul className="mt-1 list-disc pl-5 text-[13px] text-muted">
                {s.forgetList.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  ref={confirmButton}
                  type="button"
                  className="btn border-ivory"
                  disabled={step === 2}
                  onClick={() => {
                    setStep(2);
                    onForget(accountId);
                  }}
                >
                  {step === 2 ? s.forgetBusy : s.forgetFinal}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={step === 2}
                  onClick={() => setStep(0)}
                >
                  {s.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function UpdateSection({ t, updates }: { t: Dictionary; updates: Updates }) {
  const u = t.update;
  const { state, version } = updates;
  const busy = state.status === 'checking' || state.status === 'installing';
  return (
    <section className="panel px-5 py-4" aria-labelledby="settings-update">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 id="settings-update" className="text-[15px] font-medium">
            {u.title}
          </h2>
          <p className="text-[13px] text-muted">{version ? u.current(version) : u.unavailable}</p>
        </div>
        {state.status === 'available' ? (
          <button type="button" className="btn shrink-0" onClick={() => void updates.install()}>
            {u.installNamed(state.info.version)}
          </button>
        ) : (
          <button
            type="button"
            className="btn shrink-0"
            disabled={busy || version === null}
            onClick={() => void updates.check()}
          >
            {u.check}
          </button>
        )}
      </div>
      <p role="status" className="mt-2 text-[13px] text-muted empty:hidden">
        {state.status === 'checking'
          ? u.checking
          : state.status === 'none'
            ? u.upToDate
            : state.status === 'installing'
              ? u.installing
              : state.status === 'error'
                ? u.error
                : ''}
      </p>
      {(state.status === 'available' || state.status === 'installing') && state.info.notes && (
        <div className="mt-3 border-t border-border-subtle pt-3">
          <h3 className="field-label">{u.notes}</h3>
          <p className="max-w-prose text-[13px] whitespace-pre-line">{state.info.notes}</p>
        </div>
      )}
      <p className="mt-2 max-w-prose text-xs text-muted">{u.privacy}</p>
    </section>
  );
}

// Paramètres : profil, import, langue, mises à jour, données locales, raccourcis,
// méthode. La suppression du profil se confirme deux fois et nomme ce qui part.
import { useEffect, useId, useRef, useState } from 'react';
import type { Locale } from '../i18n';
import type { Dictionary } from '../i18n/fr';
import { clearRefCache } from '../ingest/forget';
import { type Account, useApp } from './AppContext';
import { DataStatus } from './DataStatus';
import { num } from './format';
import { resetResources } from './resource';
import type { AccountActions } from './Sidebar';
import { Icon } from './ui/Icon';
import { Img } from './ui/Img';
import { Kbd } from './ui/Kbd';
import { PageHeader, Section } from './ui/Page';
import { RankBadge } from './ui/RankBadge';
import { Segmented } from './ui/Segmented';
import { resetAssetCaches } from './useAssets';
import { appDb } from './useImport';
import { usePlayer } from './usePlayer';
import type { Updates } from './useUpdate';

export default function SettingsView({
  updates,
  actions,
  onLocale,
  onForget,
}: {
  updates: Updates;
  actions: AccountActions;
  onLocale: (l: Locale) => void;
  onForget: (accountId: number) => void;
}) {
  const { t, locale, account } = useApp();
  const s = t.settings;
  return (
    <>
      <PageHeader title={t.nav.settings} subtitle={t.views.settings} />
      <div className="max-w-3xl space-y-10">
        {account && <Profile account={account} actions={actions} />}

        {account && (
          <Section id="settings-import" title={t.overview.data}>
            <DataStatus account={account} actions={actions} />
          </Section>
        )}

        <Section id="settings-lang" title={s.language}>
          <div className="pt-4">
            <Segmented
              label={s.languageLabel}
              hideLabel
              value={locale}
              options={[
                { value: 'fr', label: 'Français' },
                { value: 'en', label: 'English' },
              ]}
              onChange={onLocale}
            />
          </div>
        </Section>

        <UpdateSection t={t} updates={updates} />
        <Data t={t} accountId={account?.accountId ?? null} onForget={onForget} />

        <Section id="settings-keys" title={s.shortcuts}>
          <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2.5 pt-4">
            {s.keys.map(([keys, what]) => (
              <div key={keys} className="contents">
                <dt>
                  <Kbd>{keys}</Kbd>
                </dt>
                <dd className="text-muted">{what}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="settings-method" title={s.method} hint={t.nav.method}>
          <dl className="space-y-4 pt-4">
            {s.methodItems.map(([term, text]) => (
              <div key={term}>
                <dt className="font-medium">{term}</dt>
                <dd className="mt-0.5 max-w-prose text-muted">{text}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="settings-privacy" title={s.privacy}>
          <p className="max-w-prose pt-4 text-muted">{s.privacyText}</p>
        </Section>
      </div>
    </>
  );
}

function Profile({ account, actions }: { account: Account; actions: AccountActions }) {
  const { t, state, assets } = useApp();
  const player = usePlayer(state);
  const name = account.isDemo ? t.demo.name : player?.profile?.name || String(account.accountId);
  return (
    <section aria-labelledby="settings-profile">
      <div className="flex flex-wrap items-center gap-4">
        <Img
          src={player?.profile?.avatar}
          alt=""
          className="size-14 rounded-lg"
          fallback={
            <span
              aria-hidden="true"
              className="grid size-14 place-items-center rounded-lg bg-raised text-xl font-semibold"
            >
              {name.slice(0, 1).toUpperCase()}
            </span>
          }
        />
        <div className="min-w-0 flex-1">
          <h2 id="settings-profile" className="truncate text-lg font-semibold tracking-[-0.02em]">
            {name}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-4 text-[13px] text-muted">
            <RankBadge badge={player?.rank?.badge ?? null} assets={assets} size="sm" withName />
            {!account.isDemo && <span>{t.settings.accountId(String(account.accountId))}</span>}
            <span>{t.settings.matches(num(account.coverage.matches))}</span>
          </p>
        </div>
        <button type="button" onClick={actions.add} className="btn shrink-0">
          <Icon name="plus" className="size-3.5" />
          {t.profiles.addAccount}
        </button>
      </div>
      {account.accounts.length > 1 && (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {account.accounts.map((acc) => {
            const active = acc.accountId === account.accountId;
            return (
              <li key={acc.accountId}>
                <button
                  type="button"
                  onClick={() => actions.select(acc.accountId)}
                  aria-pressed={active}
                  className="flex h-11 w-full items-center gap-3 px-2 text-left hover:bg-raised/60"
                >
                  <span className={`flex-1 truncate ${active ? 'font-medium' : 'text-muted'}`}>
                    {acc.isDemo ? t.demo.name : (acc.personaName ?? String(acc.accountId))}
                  </span>
                  {active && <Icon name="check" className="size-4" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Data({
  t,
  accountId,
  onForget,
}: {
  t: Dictionary;
  accountId: number | null;
  onForget: (accountId: number) => void;
}) {
  const s = t.settings;
  const id = useId();
  const [cache, setCache] = useState<'idle' | 'busy' | 'done'>('idle');
  const [step, setStep] = useState<0 | 1 | 2>(0);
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
    <Section id={`${id}-title`} title={s.data}>
      <p className="max-w-prose pt-4 text-muted">{s.dataLocal}</p>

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
            resetResources();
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
    </Section>
  );
}

function UpdateSection({ t, updates }: { t: Dictionary; updates: Updates }) {
  const u = t.update;
  const { state, version } = updates;
  const busy = state.status === 'checking' || state.status === 'installing';
  return (
    <Section id="settings-update" title={u.title}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
        <p className="min-w-0 flex-1 text-muted">{version ? u.current(version) : u.unavailable}</p>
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
      <p className="mt-2 max-w-prose text-[13px] text-muted">{u.privacy}</p>
    </Section>
  );
}

import type { Dictionary } from './fr';

export const en: Dictionary = {
  appName: 'LockIQ',
  nav: {
    label: 'Main navigation',
    overview: 'Overview',
    meta: 'Meta',
    lab: 'Lab',
    matches: 'Matches',
    settings: 'Settings',
  },
  empty: {
    title: 'No data imported yet',
    body: 'Your data will appear here once your match history is imported.',
  },
  views: {
    overview: 'Your diagnosis: win rate, coverage and signals.',
    meta: 'Your allies, your opponents and absent heroes.',
    lab: 'Query your matches without writing code.',
    matches: 'Filtered history and details of every match.',
    settings: 'Language, data, export and deletion.',
  },
  import: {
    title: 'Import your match history',
    label: 'Steam account',
    hint: 'Profile link, SteamID64, SteamID or name.',
    detected: 'Steam accounts found on this PC',
    lastUsed: 'last used',
    orManual: 'Or enter another account:',
    submit: 'Import',
    search: 'Search',
    searching: 'Searching…',
    noResult: 'No profile found for this name.',
    pick: 'Choose your profile',
    searchFailed: 'The search failed. Try again in a moment.',
    invalid: {
      empty: 'Enter an account.',
      'out-of-range': 'This ID does not match any Steam account.',
      'not-individual': 'This ID refers to a group, not a player.',
      'malformed-steamid2': 'Incomplete SteamID (format STEAM_0:1:12345).',
      'malformed-steamid3': 'Incomplete SteamID3 (format [U:1:12345]).',
    },
    unavailable: 'Import works in the desktop app.',
    refresh: 'Update',
    idle: 'Up to date',
    activity: {
      history: 'Importing match history…',
      bulk_players: 'Importing team compositions…',
      bulk_self: 'Importing your items and stats…',
      detail: 'Importing details of recent matches…',
    },
    crashed: 'Import stopped: ',
  },
  coverage: {
    title: 'Data coverage',
    matches: 'Matches imported',
    eligible: 'Usable (normal mode, win or loss)',
    derived: 'Result recomputed (older history)',
    players: 'All 12 players known',
    bans: 'Bans known',
    items: 'Items and stats',
    detail: 'Details (deaths)',
    rejected: 'Rejected records',
    failed: 'Failed tasks',
    pending: 'Pending tasks',
    missingInApi: (n: string, date: string) =>
      `${n} matches have no team composition in the API (most recent from ${date}). The API holds little detailed data for older matches: analyses that need it cover the available period only.`,
    period: 'Period',
  },
  meta: {
    tabsLabel: 'Relation',
    tabs: { enemy: 'Opponents', ally: 'Allies' },
    caption: {
      enemy: 'Your wins against each enemy hero, compared with your usual level',
      ally: 'Your wins with each allied hero, compared with your usual level',
    },
    loading: 'Computing…',
    loadingRefs: (done: string, total: string) =>
      `Downloading population baselines: ${done} of ${total}. Later runs will be instant.`,
    error: 'The computation failed: population baselines could not be downloaded.',
    waitingImport:
      'Import in progress: match lineups are arriving, this view will fill in when it ends.',
    retry: 'Try again',
    noMatches: (days: string) =>
      `No usable match in the last ${days} days (normal mode, known lineup and badge).`,
    level: (points: string, even: boolean) =>
      even
        ? 'Overall, you win as often as the players in your matches, at equal level. The gaps below are measured against that level.'
        : `Overall, you win ${points} percentage points compared with the players in your matches, at equal level. The gaps below are measured against that usual level.`,
    scope: (matches: string, days: string, excluded: string) =>
      `${matches} matches in the last ${days} days, ${excluded} left out for missing lineup or badge.`,
    noSignal: 'No gap stands out from chance yet.',
    signals: (n: string) => `Gaps that stand out from chance: ${n}.`,
    col: {
      hero: 'Hero',
      matches: 'Matches',
      wins: 'Wins / expected at your level',
      delta: 'Gap to your level (95% CI)',
      chart: 'Interval',
      status: 'Status',
    },
    points: (v: string) => `${v} pts`,
    signal: 'Signal',
    exploratory: 'exploratory',
    unknownHero: (id: string) => `Hero ${id}`,
    method:
      'Expected: win rate of players on the same hero against the same hero, at the same average badge and in the same month, with your matches removed, shifted by your overall level. Weakest gaps first, by a cautious estimate (pulled toward your level when matches are few). “Signal”: a gap of at least 5 points, over at least 10 matches, that survives correction for multiple comparisons (q < 0.10).',
    fallbacks: (n: string) =>
      `${n} cases too rare were compared with the hero against all heroes, for lack of a sufficient baseline.`,
  },
  status: { noProfile: 'No profile imported' },
  shortcut: 'Shortcut',
};

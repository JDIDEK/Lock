/** Dictionnaire de référence : toute clé ajoutée ici doit exister en anglais (vérifié par tsc). */
export const fr = {
  appName: 'LockIQ',
  nav: {
    label: 'Navigation principale',
    overview: 'Vue d’ensemble',
    meta: 'Meta',
    lab: 'Lab',
    matches: 'Matchs',
    settings: 'Paramètres',
  },
  empty: {
    title: 'Aucune donnée importée',
    body: 'Les données apparaîtront ici après l’import de votre historique.',
  },
  views: {
    overview: 'Votre diagnostic : winrate, couverture et signaux.',
    meta: 'Vos alliés, vos adversaires et les héros absents.',
    lab: 'Interrogez vos parties sans écrire de code.',
    matches: 'Historique filtré et détail de chaque match.',
    settings: 'Langue, données, export et suppression.',
  },
  import: {
    title: 'Importer votre historique',
    label: 'Compte Steam',
    hint: 'Lien de profil, SteamID64, SteamID ou pseudo.',
    detected: 'Comptes Steam trouvés sur ce PC',
    lastUsed: 'dernier utilisé',
    orManual: 'Ou saisissez un autre compte :',
    submit: 'Importer',
    search: 'Rechercher',
    searching: 'Recherche…',
    noResult: 'Aucun profil trouvé pour ce pseudo.',
    pick: 'Choisissez votre profil',
    searchFailed: 'La recherche a échoué. Réessayez dans un instant.',
    invalid: {
      empty: 'Saisissez un compte.',
      'out-of-range': 'Cet identifiant ne correspond à aucun compte Steam.',
      'not-individual': 'Cet identifiant désigne un groupe, pas un joueur.',
      'malformed-steamid2': 'SteamID incomplet (format STEAM_0:1:12345).',
      'malformed-steamid3': 'SteamID3 incomplet (format [U:1:12345]).',
    },
    unavailable: 'L’import fonctionne dans l’application de bureau.',
    refresh: 'Mettre à jour',
    idle: 'À jour',
    activity: {
      history: 'Import de l’historique…',
      bulk_players: 'Import des compositions…',
      bulk_self: 'Import de vos objets et statistiques…',
      detail: 'Import du détail des matchs récents…',
    },
    crashed: 'L’import s’est arrêté : ',
  },
  coverage: {
    title: 'Couverture des données',
    matches: 'Matchs importés',
    eligible: 'Exploitables (mode normal, victoire ou défaite)',
    derived: 'Résultat recalculé (historique ancien)',
    players: 'Composition des 12 joueurs',
    bans: 'Bans connus',
    items: 'Objets et statistiques',
    detail: 'Détail (morts)',
    rejected: 'Enregistrements refusés',
    failed: 'Tâches en échec',
    pending: 'Tâches en attente',
    missingInApi: (n: string, date: string) =>
      `${n} matchs n’ont pas de composition dans l’API (le plus récent date du ${date}). L’API publie peu de données détaillées pour les matchs anciens : les analyses qui en ont besoin portent sur la période couverte.`,
    period: 'Période',
  },
  matches: {
    none: 'Aucun match importé pour ce compte.',
    count: (shown: string, total: string) => `${shown} matchs affichés sur ${total}`,
    caption: 'Vos matchs, du plus récent au plus ancien. Entrée ouvre le détail.',
    col: {
      date: 'Date',
      hero: 'Héros',
      result: 'Résultat',
      kda: 'K / D / A',
      netWorth: 'Âmes',
      duration: 'Durée',
      badge: 'Badge moyen',
    },
    outcome: {
      win: 'Victoire',
      loss: 'Défaite',
      abandon: 'Abandon',
      penalized: 'Pénalité',
      party_penalized: 'Pénalité de groupe',
      not_scored: 'Non compté',
      invalid: 'Invalide',
    },
    filter: {
      hero: 'Héros joué',
      allHeroes: 'Tous',
      result: 'Résultat',
      allResults: 'Tous',
      otherResults: 'Autres (abandons, pénalités…)',
      mode: 'Mode',
      normal: 'Normal',
      allModes: 'Tous',
    },
    close: 'Fermer',
    derived: 'résultat recalculé',
    badges: 'Badges par équipe',
    matchId: 'Match',
    available: 'Données disponibles',
    data: {
      players: 'Composition',
      bans: 'Bans',
      items: 'Objets et statistiques',
      detail: 'Détail (morts)',
    },
    yes: 'oui',
    no: 'non',
    myTeam: 'Votre équipe',
    enemyTeam: 'Équipe adverse',
    you: 'vous',
    noPlayers: 'Composition inconnue : l’API ne l’a pas pour ce match.',
    bansUnknown: 'Bans inconnus pour ce match.',
    noBans: 'Aucun héros banni.',
    bans: (list: string) => `Bannis : ${list}.`,
  },
  meta: {
    tabsLabel: 'Relation analysée',
    tabs: { enemy: 'Adversaires', ally: 'Alliés' },
    caption: {
      enemy: 'Vos victoires contre chaque héros adverse, comparées à votre niveau habituel',
      ally: 'Vos victoires avec chaque héros allié, comparées à votre niveau habituel',
    },
    loading: 'Calcul en cours…',
    loadingRefs: (done: string, total: string) =>
      `Téléchargement des références de population : ${done} sur ${total}. Les calculs suivants seront immédiats.`,
    error: 'Le calcul a échoué : les références de population n’ont pas pu être téléchargées.',
    waitingImport:
      'Import en cours : les compositions des matchs arrivent, la vue se remplira à la fin de l’import.',
    retry: 'Réessayer',
    noMatches: (days: string) =>
      `Aucun match exploitable sur les ${days} derniers jours (mode normal, composition et badge connus).`,
    level: (points: string, even: boolean) =>
      even
        ? 'En général, vous gagnez autant que les joueurs de vos matchs, à niveau égal. Les écarts ci-dessous sont mesurés par rapport à ce niveau.'
        : `En général, vous gagnez ${points} points de pourcentage par rapport aux joueurs de vos matchs, à niveau égal. Les écarts ci-dessous sont mesurés par rapport à ce niveau habituel.`,
    scope: (matches: string, days: string, excluded: string) =>
      `${matches} matchs sur les ${days} derniers jours, ${excluded} écartés faute de composition ou de badge.`,
    noSignal: 'Aucun écart ne se distingue du hasard pour l’instant.',
    signals: (n: string) => `Écarts qui se distinguent du hasard : ${n}.`,
    col: {
      hero: 'Héros',
      matches: 'Matchs',
      wins: 'Victoires / attendues à votre niveau',
      delta: 'Écart à votre niveau (IC 95 %)',
      chart: 'Intervalle',
      status: 'Statut',
    },
    points: (v: string) => `${v} pts`,
    signal: 'Signal',
    exploratory: 'exploratoire',
    unknownHero: (id: string) => `Héros ${id}`,
    method:
      'Attendu : taux de victoire des joueurs du même héros face au même héros, au même badge moyen et le même mois, vos matchs retirés, décalé de votre niveau général. Les moins bons écarts en tête, selon une estimation prudente (ramenée vers votre niveau quand les matchs sont peu nombreux). « Signal » : écart d’au moins 5 points, sur au moins 10 matchs, qui résiste à la correction pour comparaisons multiples (q < 0,10).',
    fallbacks: (n: string) =>
      `${n} cas trop rares comparés au héros face à tous les héros, faute de référence suffisante.`,
  },
  status: { noProfile: 'Aucun profil importé' },
  shortcut: 'Raccourci',
} as const;

type Widen<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends (...args: never[]) => string
      ? T[K]
      : Widen<T[K]>;
};
export type Dictionary = Widen<typeof fr>;

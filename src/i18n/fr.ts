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

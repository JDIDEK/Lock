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
  status: { noProfile: 'Aucun profil importé' },
  shortcut: 'Raccourci',
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Dictionary = Widen<typeof fr>;

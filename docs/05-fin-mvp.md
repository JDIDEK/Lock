# Fin du MVP : import fiable, Meta complète, profil

Date : 15/12/2026. Exigences F04, F05, F07, F09, F10 et F11 du cahier v2. Ordre habituel : réflexion, critique, décision.

## 1. Import fiable (F04, F07)

**Constat.** Au lancement, le moteur d'import ne démarre que si l'utilisateur clique sur « Mettre à jour ». Le 15/12, l'appli affichait « À jour » avec 210 tâches en attente, laissées par la session précédente. Aucune synchronisation automatique, pas de Ctrl+R, pas de pause.

**Réflexion.** Le cahier demande trois choses distinctes :

- reprendre la file là où elle s'était arrêtée, y compris après fermeture (F04) ;
- chercher les nouveaux matchs au lancement et sur Ctrl+R, sans retélécharger l'existant (F07) ;
- pouvoir mettre en pause.

**Critique.**

- Relancer la file au démarrage ne coûte rien de plus : les tâches en attente sont déjà bornées par les quotas (ADR 0004). Le risque est de ralentir le premier rendu. Le moteur tourne dans un Web Worker, donc le fil de l'interface n'est pas touché (budget P01).
- La synchro au lancement ne doit porter que sur le dernier compte utilisé, jamais sur tous les profils, pour ne pas multiplier les appels.
- La passe historique est une seule requête qui renvoie toute la liste. Les passes suivantes ne visent que les matchs sans composition ou sans statistiques. La synchro est donc déjà incrémentale. Il n'y a aucun `force_refetch`.
- Une pause qui couperait une tâche au milieu laisserait un lot à moitié écrit. La pause doit attendre la fin de la tâche en cours, dont l'écriture est déjà atomique.
- « À jour » ne peut s'afficher que si la file est vide. Sinon, le statut indique ce qui attend.

**Décision.**

- Au démarrage : le worker reprend la file (tâches en attente et tâches interrompues), puis demande l'historique du dernier compte utilisé.
- Ctrl+R et « Mettre à jour » font la même chose. Ctrl+R est listé avec les autres raccourcis.
- Bouton « Mettre en pause » pendant un import, « Reprendre » ensuite. La pause prend effet à la fin de la tâche en cours. Elle n'est pas gardée d'une session à l'autre : au prochain lancement, l'import reprend.
- Statut calculé par une fonction pure et testée, à partir de la file et de l'activité. Valeurs possibles : en cours, en pause, en attente (N tâches), à jour, erreur.

## 2. Filtres de la vue Meta (F09)

**Réflexion.** Le cahier cite héros joué, patch, dates, durée, mode et rang.

**Critique.** L'écart affiché compare mes défaites à celles de la population, cellule par cellule (mois, badge du match, mon héros, l'autre héros : docs/02 §2). Un filtre n'est valide que si la référence est conditionnée de la même façon. Sinon, on compare deux populations différentes.

- **Héros joué** : la référence est déjà par héros joué. Filtre valide, sans téléchargement.
- **Rang** : la référence est par badge de match. Filtre valide (palier du badge moyen du match), sans téléchargement.
- **Période** : la référence est par mois. Filtre valide. Une période plus longue demande plus de mois, donc plus de téléchargements (10 à 20 s chacun en ce moment). Le choix est limité à 30 jours, 90 jours (par défaut) et « depuis le dernier gros patch ». La liste des gros patchs vient de l'API (`/v1/patches/big-days`). Limite écrite : le mois du patch mélange l'avant et l'après dans la référence.
- **Durée** : la référence n'est pas conditionnée par la durée. Filtrer mes matchs de plus de 35 minutes et les comparer à une population toutes durées confondues fausserait l'écart. Ce filtre est donc **exclu** de la vue Meta, et la question est renvoyée au Lab, qui la traite en descriptif.
- **Mode** : la référence ne porte que sur le mode normal. Le filtre reste fixé et c'est écrit.
- **Auto-inclusion** : mes matchs sont retirés de la population avant comparaison. Ce retrait doit porter sur **tous** mes matchs, pas seulement sur ceux retenus par le filtre. Sinon, les matchs filtrés resteraient comptés dans la référence.

**Décision.** Trois filtres : héros joué, rang, période. Ils sont appliqués aux observations ; le retrait de mes matchs porte toujours sur l'ensemble. La correction pour comparaisons multiples (Benjamini-Hochberg) est refaite sur les héros restants.

**Précisions de réalisation.**

- Le retrait de mes matchs se fait par mois entier : le calcul lit donc tous mes matchs du premier mois de la période, y compris ceux d'avant son début. Avant cette correction, les matchs du début du premier mois restaient comptés dans la référence.
- Le repli « période entière » (paires trop rares) porte sur les mois de la période, filtres ignorés. Ainsi une ligne filtrée est la restriction exacte de la ligne complète : un test vérifie qu'une partition par palier ou par héros additionne exactement l'observé et l'attendu.
- Les dates des gros patchs sont relues une fois par jour et gardées hors ligne. Sans date connue, la vue le dit au lieu d'inventer une période.

## 3. Drilldown de la vue Meta (F10)

**Décision.** Le nombre de matchs de chaque ligne est un bouton. Il ouvre la vue Matchs avec exactement les matchs qui composent l'écart : ceux de la période et des filtres, avec ce héros allié ou adverse, retenus pour le calcul (composition et badge connus). Même bandeau « Depuis la vue Meta » et même retour (Alt+←) que pour le Lab.

**Critique.** La liste doit correspondre à l'effectif affiché. Elle est donc construite à partir des observations du calcul, pas d'une requête refaite à part. Un test vérifie que les deux effectifs sont égaux.

## 4. Tier list personnelle (F11)

**Réflexion.** Le cahier demande de trier par taux lissé ou brut, par volume ou par écart, et de signaler puis déprioriser les faibles effectifs.

**Critique.** Le tri par écart brut met en tête un héros vu trois fois. Ce tri reste disponible parce qu'il est demandé, mais le tri par défaut reste l'estimation prudente (écart rétréci, docs/02 §4), qui dépriorise déjà les faibles effectifs.

**Décision.**

- Trois tris : écart prudent (par défaut), écart brut, matchs. L'estimation prudente n'a pas de colonne à elle : un en-tête cliquable ne peut donc pas porter les trois tris. Le choix se fait dans une liste « Trier par » à côté des filtres, et la colonne triée porte `aria-sort` (écart brut : croissant, le pire en tête ; matchs : décroissant).
- En tri brut, les faibles effectifs passent en dernier (cahier : « signaler puis déprioriser »).
- Les lignes de moins de 10 matchs sont grisées, comme dans le Lab, avec la mention « faible effectif ».
- Une ligne peut avoir un intervalle qui ne recouvre pas zéro sans porter l'étiquette « Signal ». Cela arrive quand la correction pour comparaisons multiples ne la retient pas. La colonne « Statut » le dit déjà.

## 5. Profil dans la vue d'ensemble (F05)

**Réflexion.** Nombre de matchs, winrate, KDA, économie, dernière synchronisation, couverture.

**Critique.** Un winrate sans intervalle ni population annoncée est trompeur. « Économie » n'a de sens qu'en âmes par minute : le total dépend de la durée.

**Décision.**

- Bloc « Profil » au-dessus de la couverture : matchs exploitables (mode normal, victoire ou défaite), taux de victoire avec intervalle de Wilson, K/D/A moyens et KDA agrégé, âmes par minute. La période couverte et la dernière synchronisation restent dans le bloc de couverture juste en dessous, à côté du bouton « Mettre à jour », pour ne pas les afficher deux fois.
- Mêmes définitions que le Lab, calculées avec le même code (QuerySpec sans condition) pour que les deux vues ne divergent jamais.
- La date de dernière synchronisation est celle de la dernière passe historique réussie.
- Une valeur indisponible s'affiche « – » avec sa raison, jamais 0 ; sans aucun match exploitable, le bloc le dit en une phrase au lieu d'afficher des zéros.

## 6. Ordre de réalisation

1. Import fiable : statut, reprise au lancement, synchro auto, Ctrl+R, pause.
2. Profil dans la vue d'ensemble.
3. Meta : filtres, drilldown, tri et faible effectif.
4. Vérification dans l'appli réelle sous Linux, puis PR.

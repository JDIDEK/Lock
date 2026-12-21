// Carrière fictive (mode démo et mesures de performance) : un joueur cohérent, tiré
// au sort avec une graine. Chaque statistique est lue dans la distribution réelle du
// héros (catalog.json) au percentile voulu, si bien que les valeurs sont plausibles
// et que les analyses retrouvent les forces et faiblesses décidées ici.
import type {
  match,
  matchBan,
  matchPlayer,
  matchTimeline,
  myDeath,
  myFinalStats,
  myItem,
  myMatch,
} from '../db/schema';
import { timelineRow } from '../ingest/store';
import { normalCdf, seededRandom } from '../stats/core';
import type { PlayerSeries, Timeline } from '../timeline/timeline';
import type { Catalog } from './catalog';

const LEVELS = [1, 5, 10, 25, 50, 75, 90, 95, 99] as const;
const HOUR = 3600;
const DAY = 86_400;

/**
 * Dernière fin de session plausible avant `before`, à l'heure locale : le soir trois
 * fois sur quatre, l'après-midi sinon. `u` : tirage uniforme de 0 à 1.
 */
function sessionEnd(before: number, u: number): number {
  const day = new Date(before * 1000);
  day.setHours(0, 0, 0, 0);
  const hour = u < 0.25 ? 15 + 12 * u : 21.5 + 4 * (u - 0.25);
  const end = Math.floor(day.getTime() / 1000 + hour * HOUR);
  return end > before ? end - DAY : end;
}
/** Hors de portée des vrais identifiants de match. */
const FIRST_MATCH_ID = 9_000_000_000_000;

/** Héros des parties fictives. */
export const LINEUP = [
  1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 27, 31, 35, 50, 52, 63, 65,
];
const HAZE = 13;
const INFERNUS = 1;
const LASH = 31;
const VINDICTA = 3;
const MINA = 63;
const DYNAMO = 11;
/** Adversaire difficile et bon partenaire : les deux effets que la vue Meta doit retrouver. */
const NEMESIS = 6;
const PARTNER = 12;

/** Niveau du joueur par statistique, en écarts types au-dessus de la médiane du palier. */
const LEVEL: Record<string, number> = {
  net_worth_per_min: 0.5,
  last_hits: 0.55,
  denies: 0.15,
  neutral_damage_per_min: 0.7,
  player_damage_per_min: 0.12,
  kills: 0.05,
  assists: 0.02,
  deaths: -0.62,
  boss_damage_per_min: 0.45,
  accuracy: -0.28,
  crit_shot_rate: -0.12,
  healing_per_min: 0.1,
};

export interface CareerOptions {
  accountId: number;
  nowSec: number;
  matches: number;
  seed: number;
  /** Date du changement de héros principal, comme après un gros patch. */
  patchAt: number;
  catalog: Catalog;
  /** Points de rang avant le premier match. */
  startPoints?: number;
}

export interface Career {
  matches: (typeof match.$inferInsert)[];
  mine: (typeof myMatch.$inferInsert)[];
  players: (typeof matchPlayer.$inferInsert)[];
  bans: (typeof matchBan.$inferInsert)[];
  items: (typeof myItem.$inferInsert)[];
  stats: (typeof myFinalStats.$inferInsert)[];
  deaths: (typeof myDeath.$inferInsert)[];
  timelines: (typeof matchTimeline.$inferInsert)[];
  /** Points de rang après le dernier match. */
  points: number;
}

export const SUB_RANK_XP = [1000, 1000, 1000, 1000, 1000, 1500];
const TIER_XP = 6500;

/** Badge pour un total de points, comme le jeu (docs/12). */
export function badgeForPoints(points: number): number {
  const tier = Math.min(10, Math.floor(points / TIER_XP));
  return (tier + 1) * 10 + Math.min(6, Math.floor((points - tier * TIER_XP) / 1000) + 1);
}

/** Objets que le joueur achète avec chaque héros, dans l'ordre : cœur stable, fin variable. */
export function heroBuild(catalog: Catalog, hero: number): number[] {
  const rand = seededRandom(hero * 7919);
  const type = catalog.heroes.find((h) => h.id === hero)?.type ?? 'marksman';
  const main = ['marksman', 'assassin', 'brawler'].includes(type) ? 'weapon' : 'spirit';
  const pick = (slot: string, tier: number, n: number) =>
    catalog.items
      .filter((i) => i.slot === slot && i.tier === tier)
      .map((i) => ({ id: i.id, r: rand() }))
      .sort((a, b) => a.r - b.r)
      .slice(0, n)
      .map((i) => i.id);
  return [
    ...pick(main, 1, 2),
    ...pick('vitality', 1, 1),
    ...pick(main, 2, 2),
    ...pick('vitality', 2, 1),
    ...pick(main, 3, 2),
    ...pick('vitality', 3, 1),
    ...pick(main, 4, 1),
    ...pick('vitality', 4, 1),
    ...pick(main, 4, 3).slice(1),
  ];
}

export function generateCareer(o: CareerOptions): Career {
  const rand = seededRandom(o.seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const { catalog } = o;
  const metricIndex = new Map(catalog.metrics.map((m, i) => [m, i]));
  const costs = new Map(catalog.items.map((i) => [i.id, i.cost]));
  const builds = new Map<number, number[]>();

  /** Valeur d'une statistique au quantile `u` (0 à 1) de la distribution du héros. */
  const quantile = (hero: number, metric: string, u: number): number => {
    const q = catalog.quantiles[hero]?.[metricIndex.get(metric) ?? 0] ?? [];
    const p = Math.min(98.9, Math.max(1.1, u * 100));
    for (let i = 1; i < LEVELS.length; i++) {
      const hi = LEVELS[i] ?? 99;
      const lo = LEVELS[i - 1] ?? 1;
      if (p <= hi) {
        const a = q[i - 1] ?? 0;
        return a + ((p - lo) / (hi - lo)) * ((q[i] ?? a) - a);
      }
    }
    return q.at(-1) ?? 0;
  };
  /** Pareil depuis un niveau `z`, retourné pour les morts : bien jouer, c'est mourir moins. */
  const at = (hero: number, metric: string, z: number) =>
    quantile(hero, metric, normalCdf(metric === 'deaths' ? -z : z));

  // Dates : sessions de 1 à 6 matchs le soir, remontées depuis maintenant.
  const starts: { t: number; duration: number; session: number }[] = [];
  let cursor = o.nowSec - 2 * HOUR;
  for (let session = 0; starts.length < o.matches; session++) {
    const size = Math.min(6, 1 + Math.floor(-Math.log(1 - rand()) * 2.4));
    for (let i = 0; i < size && starts.length < o.matches; i++) {
      const duration = Math.round(Math.min(3300, Math.max(1020, 1950 + normal() * 380)));
      cursor -= duration;
      starts.push({ t: cursor, duration, session });
      cursor -= 240 + Math.floor(rand() * 900);
    }
    cursor = sessionEnd(cursor - Math.floor((0.2 - Math.log(1 - rand()) * 0.7) * DAY), rand());
  }
  starts.reverse();

  const out: Career = {
    matches: [],
    mine: [],
    players: [],
    bans: [],
    items: [],
    stats: [],
    deaths: [],
    timelines: [],
    points: o.startPoints ?? 7 * TIER_XP + 1200,
  };

  let mood = 0;
  let lastSession = -1;
  let favourite = HAZE;
  starts.forEach(({ t, duration, session }, i) => {
    const recent = o.matches - i; // 1 pour le dernier match
    if (session !== lastSession) {
      mood = normal() * 0.28;
      lastSession = session;
      // Un ou deux héros par session, comme un vrai joueur.
      const r = rand();
      const newcomer = t >= o.patchAt ? MINA : VINDICTA;
      favourite =
        r < 0.42 ? HAZE : r < 0.66 ? INFERNUS : r < 0.8 ? LASH : r < 0.93 ? newcomer : DYNAMO;
    }
    const hero =
      rand() < 0.8 ? favourite : ([HAZE, INFERNUS, LASH][Math.floor(rand() * 3)] ?? HAZE);
    const others = LINEUP.filter((h) => h !== hero)
      .map((id) => ({ id, r: rand() }))
      .sort((a, b) => a.r - b.r)
      .map((x) => x.id);
    const allies = others.slice(0, 5);
    const enemies = others.slice(5, 11);
    const team = rand() < 0.5 ? 0 : 1;
    const minutes = duration / 60;

    // Comment la partie tourne pour mon équipe, puis mon propre match.
    const flow = normal();
    const form: Record<string, number> = {};
    for (const [metric, level] of Object.entries(LEVEL)) {
      let z = level + mood + 0.3 * flow + normal() * 0.88;
      // Histoire racontée par la démo : la précision progresse sur les 35 derniers
      // matchs, les morts augmentent sur les 30 derniers, Mina reste à apprendre.
      if (metric === 'accuracy' || metric === 'crit_shot_rate') z += recent <= 35 ? 0.62 : -0.15;
      if (metric === 'deaths') z += recent <= 30 ? -0.45 : 0.2;
      if (hero === MINA) z -= 0.35;
      form[metric] = z;
    }
    const individual = Object.values(form).reduce((a, b) => a + b, 0) / Object.keys(form).length;
    const edge =
      0.6 +
      1.15 * flow +
      0.75 * individual +
      (enemies.includes(NEMESIS) ? -1.35 : 0) +
      (allies.includes(PARTNER) ? 0.7 : 0);
    const win = rand() < 1 / (1 + Math.exp(-edge));

    const badgeBefore = badgeForPoints(out.points);
    const step = (win ? 1 : -1) * (rand() < 0.75 ? 350 : 300 + Math.floor(rand() * 12) * 10);
    // Aux bornes de la démo, l'écart affiché reste celui réellement appliqué.
    const delta = Math.min(9.9 * TIER_XP, Math.max(6 * TIER_XP, out.points + step)) - out.points;
    out.points += delta;
    const badge = badgeForPoints(out.points);
    const matchId = FIRST_MATCH_ID + i;

    const z = (m: string) => form[m] ?? 0;
    const kills = Math.round(at(hero, 'kills', z('kills')));
    const deaths = Math.round(at(hero, 'deaths', z('deaths')));
    const assists = Math.round(at(hero, 'assists', z('assists')));
    const netWorth = Math.round(at(hero, 'net_worth_per_min', z('net_worth_per_min')) * minutes);
    const lastHits = Math.round(at(hero, 'last_hits', z('last_hits')));
    const denies = Math.round(at(hero, 'denies', z('denies')));

    out.matches.push({
      matchId,
      startTime: t,
      durationS: duration,
      matchMode: 4,
      gameMode: 1,
      winningTeam: win ? team : 1 - team,
      averageBadge: badgeBefore,
      averageBadgeTeam0: badgeBefore,
      averageBadgeTeam1: badgeBefore,
      notScored: false,
      lowPriPool: false,
      bansKnown: true,
      hasPlayers: true,
      hasDetail: true,
      updatedAt: o.nowSec,
    });
    const common = {
      accountId: o.accountId,
      matchId,
    };
    const totals = { kills, deaths, assists, netWorth, lastHits, denies };
    out.mine.push({
      ...common,
      startTime: t,
      heroId: hero,
      team,
      outcome: win ? 'win' : 'loss',
      outcomeSource: 'api',
      badge,
      rankedDelta: delta,
      calibrationLeft: null,
      usedDemotionProtection: false,
      ...totals,
      heroLevel: Math.min(36, 10 + Math.round(minutes * 0.65)),
      abandonedTimeS: null,
    });

    // Les 11 autres : leurs morts d'abord, puis les kills de chaque équipe s'y ajustent.
    const lanes = [1, 1, 4, 4, 6, 6];
    const seats = [
      ...(team === 0 ? [hero, ...allies] : enemies),
      ...(team === 1 ? [hero, ...allies] : enemies),
    ].map((h, slot) => {
      const side = slot < 6 ? 0 : 1;
      const me = side === team && h === hero;
      const tilt = (side === team ? 1 : -1) * (win ? 0.35 : -0.35);
      const v = (m: string) => Math.round(at(h, m, tilt + normal() * 0.85));
      return {
        slot: slot + 1,
        side,
        hero: h,
        me,
        deaths: me ? deaths : v('deaths'),
        weight: me ? 0 : 1 + v('kills'),
        kills: me ? kills : 0,
        assists: me ? assists : v('assists'),
        netWorth: me
          ? netWorth
          : Math.round(at(h, 'net_worth_per_min', tilt + normal() * 0.85) * minutes),
        lastHits: me ? lastHits : v('last_hits'),
        denies: me ? denies : v('denies'),
        damage: me ? 0 : at(h, 'player_damage_per_min', tilt + normal() * 0.8) * minutes,
        boss: me ? 0 : at(h, 'boss_damage_per_min', tilt + normal() * 0.8) * minutes,
        healing: me ? 0 : at(h, 'healing_per_min', normal() * 0.8) * minutes,
      };
    });
    for (const side of [0, 1]) {
      const foes = seats.filter((s) => s.side !== side);
      const own = seats.filter((s) => s.side === side && !s.me);
      let left = foes.reduce((a, s) => a + s.deaths, 0) - (side === team ? kills : 0);
      // Mes kills dépassent les morts tirées en face : on ajoute les morts manquantes.
      for (let k = 0; left < 0; k++, left++) (foes[k % foes.length] as (typeof foes)[0]).deaths++;
      const weights = own.reduce((a, s) => a + s.weight, 0) || 1;
      own.forEach((s, k) => {
        s.kills =
          k === own.length - 1 ? left : Math.min(left, Math.round((left * s.weight) / weights));
        left -= s.kills;
      });
    }

    const f = {
      damage: at(hero, 'player_damage_per_min', z('player_damage_per_min')) * minutes,
      boss: at(hero, 'boss_damage_per_min', z('boss_damage_per_min')) * minutes,
      healing: at(hero, 'healing_per_min', z('healing_per_min')) * minutes,
    };
    const bullets = Math.round(minutes * (70 + rand() * 40));
    const hit = Math.round(bullets * at(hero, 'accuracy', z('accuracy')));
    const heroHits = Math.round(hit * 0.42);
    const mySeat = seats.find((s) => s.me);
    if (mySeat) Object.assign(mySeat, f);

    for (const s of seats)
      out.players.push({
        matchId,
        playerSlot: s.slot,
        accountId: s.me ? o.accountId : null,
        team: s.side,
        heroId: s.hero,
        pregameHeroId: null,
        kills: s.kills,
        deaths: s.deaths,
        assists: s.assists,
        netWorth: s.netWorth,
        lastHits: s.lastHits,
        denies: s.denies,
        level: Math.min(36, 9 + Math.round(minutes * 0.65)),
        assignedLane: lanes[(s.slot - 1) % 6] ?? 4,
        abandonTimeS: null,
      });
    for (const id of others.slice(11, 13)) out.bans.push({ matchId, heroId: id });

    // Déroulé : courbes cumulées vers les totaux, avec une avance qui peut se renverser.
    const times = [180, 360, 540, 720, 900, 1200, 1500, 1800, 2100, 2400, 2700, 3000].filter(
      (x) => x < duration - 20,
    );
    times.push(duration);
    const swing = normal() * 0.07 * (rand() < 0.35 ? 2 : 1);
    // À-coups des combats d'équipe, tirés à part pour ne pas décaler le reste de la carrière.
    const fights = seededRandom(matchId);
    let push = 0;
    const pushes = times.map((x) => {
      push = 0.55 * push + (fights() - 0.5) * 0.16;
      return push * Math.sin(Math.PI * (x / duration));
    });
    const series = seats.map((s): PlayerSeries => {
      const curve = (total: number, power: number) =>
        times.map((x) => Math.round(total * (x / duration) ** power));
      const taken = seats.filter((e) => e.side !== s.side).reduce((a, e) => a + e.damage, 0);
      return {
        slot: s.slot,
        team: s.side,
        nw: times.map((x, i) => {
          const u = x / duration;
          const lead = swing * Math.sin(Math.PI * u) + (pushes[i] ?? 0);
          const bump = 1 + (s.side === 0 ? 1 : -1) * lead;
          return Math.round(s.netWorth * u ** 1.12 * bump);
        }),
        pd: curve(s.damage, 1.35),
        bd: curve(s.boss, 1.6),
        hl: curve(s.healing, 1.3),
        dt: curve((taken * (s.deaths + 3)) / 54, 1.3),
        k: curve(s.kills, 1.15),
        d: curve(s.deaths, 1.15),
        a: curve(s.assists, 1.15),
      };
    });
    const winner = win ? team : 1 - team;
    const fallen: Timeline['objectives'] = [];
    const fell = (side: number, ids: number[], from: number, to: number, chance: number) => {
      for (const id of ids)
        if (rand() < chance)
          fallen.push([side, id, Math.round(duration * (from + rand() * (to - from)))]);
    };
    fell(1 - winner, [1, 3, 4], 0.2, 0.36, 1);
    fell(1 - winner, [5, 7, 8], 0.42, 0.7, 1);
    fell(1 - winner, [12, 14, 15], 0.72, 0.9, 1);
    fell(1 - winner, [10, 11], 0.91, 0.95, 1);
    fell(winner, [1, 3, 4], 0.22, 0.45, 0.85);
    fell(winner, [5, 7, 8], 0.5, 0.85, 0.45);
    fallen.push([1 - winner, 9, Math.round(duration * 0.97)], [1 - winner, 0, duration]);
    const midAt = Math.round(duration * (0.55 + rand() * 0.3));
    const timeline: Timeline = {
      v: 1,
      t: times,
      players: series,
      objectives: fallen.sort((a, b) => a[2] - b[2]),
      midBoss: rand() < 0.75 ? [[winner, rand() < 0.85 ? winner : 1 - winner, midAt]] : [],
    };
    out.timelines.push(timelineRow(matchId, timeline));

    out.stats.push({
      ...common,
      stats: {
        player_damage: Math.round(f.damage),
        boss_damage: Math.round(f.boss),
        neutral_damage: Math.round(
          at(hero, 'neutral_damage_per_min', z('neutral_damage_per_min')) * minutes,
        ),
        player_healing: Math.round(f.healing),
        player_damage_taken: series.find((s) => s.slot === mySeat?.slot)?.dt.at(-1) ?? 0,
        shots_hit: hit,
        shots_missed: bullets - hit,
        hero_bullets_hit: heroHits,
        hero_bullets_hit_crit: Math.round(
          heroHits * at(hero, 'crit_shot_rate', z('crit_shot_rate')),
        ),
      },
    });

    // Achats : chaque objet quand le cumul des coûts est atteint par ma courbe d'âmes.
    let build = builds.get(hero);
    if (!build) {
      build = heroBuild(catalog, hero);
      builds.set(hero, build);
    }
    let spent = 0;
    let seq = 0;
    for (const [rank, itemId] of build.entries()) {
      if (rank > 1 && rand() < (rank > 9 ? 0.5 : 0.1)) continue;
      spent += costs.get(itemId) ?? 0;
      const share = (spent * (1.03 + rand() * 0.08)) / Math.max(1, netWorth);
      if (share >= 0.97) break;
      const when = Math.round(duration * share ** (1 / 1.12));
      out.items.push({
        ...common,
        seq: seq++,
        itemId,
        upgradeId: 0,
        gameTimeS: when,
        soldTimeS:
          rank < 2 && duration > when + 1100 ? when + 900 + Math.floor(rand() * 200) : null,
        netWorthAtBuy: Math.round(netWorth * share),
        imbuedAbilityId: null,
      });
    }

    const firstFoe = team === 0 ? 7 : 1;
    for (let k = 0; k < deaths; k++) {
      const u = ((k + 0.3 + rand() * 0.6) / (deaths + 0.4)) ** 0.87;
      const lane = [-1, 0, 1][Math.floor(rand() * 3)] ?? 0;
      out.deaths.push({
        ...common,
        seq: k,
        gameTimeS: Math.round(duration * u),
        killerSlot: firstFoe + Math.floor(rand() * 6),
        timeToKillS: Math.round((1.6 + rand() * 5.4) * 10) / 10,
        deathDurationS: Math.round(8 + u * 42),
        deathX: Math.round(lane * 5200 + normal() * 1300),
        deathY: Math.round((rand() - 0.5) * 13_000),
      });
    }
  });
  return out;
}

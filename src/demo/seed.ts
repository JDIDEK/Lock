// Mode démo (cahier §5.1) : génère un jeu de données fictif, déterministe et
// réaliste dans SQLite (matchs, compositions 6v6, objets, statistiques finales,
// morts détaillées, références de population et requêtes Lab), afin de découvrir
// 100 % des vues sans compte Steam ni réseau.
import type { Db } from '../db/client';
import {
  account,
  match,
  matchBan,
  matchPlayer,
  myDeath,
  myFinalStats,
  myItem,
  myMatch,
  refCache,
  savedQuery,
} from '../db/schema';
import { forgetAccount } from '../ingest/forget';
import { METHOD_VERSION } from '../stats/core';

/** Identifiant dédié au profil de démonstration (jamais confondu avec un compte réel). */
export const DEMO_ACCOUNT_ID = 900_000_001;

/** Générateur pseudo-aléatoire déterministe (Mulberry32). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const DEMO_HEROES = [
  { id: 1, name: 'Infernus' },
  { id: 2, name: 'Seven' },
  { id: 3, name: 'Vindicta' },
  { id: 4, name: 'Lady Geist' },
  { id: 6, name: 'Abrams' },
  { id: 7, name: 'Wraith' },
  { id: 8, name: 'McGinnis' },
  { id: 10, name: 'Paradox' },
  { id: 11, name: 'Dynamo' },
  { id: 12, name: 'Kelvin' },
  { id: 13, name: 'Haze' },
  { id: 14, name: 'Holliday' },
  { id: 15, name: 'Bebop' },
  { id: 16, name: 'Calico' },
  { id: 17, name: 'Grey Talon' },
  { id: 18, name: 'Mo & Krill' },
  { id: 19, name: 'Shiv' },
  { id: 20, name: 'Ivy' },
  { id: 25, name: 'Warden' },
  { id: 27, name: 'Yamato' },
  { id: 31, name: 'Lash' },
  { id: 35, name: 'Viscous' },
  { id: 50, name: 'Pocket' },
  { id: 52, name: 'Mirage' },
];

const DEMO_RANKS = [
  { tier: 7, name: 'Emissary', color: '#E07A5F' },
  { tier: 8, name: 'Archon', color: '#C084FC' },
  { tier: 9, name: 'Oracle', color: '#60A5FA' },
  { tier: 10, name: 'Phantom', color: '#F59E0B' },
  { tier: 11, name: 'Eternus', color: '#4FCF98' },
];

const DEMO_ITEMS = [
  { id: 1001, name: 'Basic Magazine', slot: 'weapon', cost: 500, tier: 1 },
  { id: 1002, name: 'Headshot Booster', slot: 'weapon', cost: 500, tier: 1 },
  { id: 1003, name: 'Active Reload', slot: 'weapon', cost: 1250, tier: 2 },
  { id: 1004, name: 'Kinetic Dash', slot: 'weapon', cost: 1250, tier: 2 },
  { id: 1005, name: 'Burst Fire', slot: 'weapon', cost: 3000, tier: 3 },
  { id: 1006, name: 'Ricochet', slot: 'weapon', cost: 6000, tier: 4 },
  { id: 2001, name: 'Extra Health', slot: 'vitality', cost: 500, tier: 1 },
  { id: 2002, name: 'Sprint Boots', slot: 'vitality', cost: 500, tier: 1 },
  { id: 2003, name: 'Bullet Armor', slot: 'vitality', cost: 1250, tier: 2 },
  { id: 2004, name: 'Spirit Armor', slot: 'vitality', cost: 1250, tier: 2 },
  { id: 2005, name: 'Fortitude', slot: 'vitality', cost: 3000, tier: 3 },
  { id: 2006, name: 'Unstoppable', slot: 'vitality', cost: 6000, tier: 4 },
  { id: 3001, name: 'Extra Spirit', slot: 'spirit', cost: 500, tier: 1 },
  { id: 3002, name: 'Mystic Burst', slot: 'spirit', cost: 500, tier: 1 },
  { id: 3003, name: 'Improved Cooldown', slot: 'spirit', cost: 1250, tier: 2 },
  { id: 3004, name: 'Cold Front', slot: 'spirit', cost: 1250, tier: 2 },
  { id: 3005, name: 'Torment Pulse', slot: 'spirit', cost: 3000, tier: 3 },
  { id: 3006, name: 'Boundless Spirit', slot: 'spirit', cost: 6000, tier: 4 },
];

const MY_POOL = [13, 50, 10, 1, 7, 31]; // Haze, Pocket, Paradox, Infernus, Wraith, Lash

function monthKey(sec: number): string {
  const d = new Date(sec * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Insère le jeu de démonstration complet dans SQLite (idempotent). */
export async function seedDemoAccount(db: Db, nowMs = Date.now()): Promise<void> {
  await forgetAccount(db, DEMO_ACCOUNT_ID);
  const rand = rng(20261217);
  const nowSec = Math.floor(nowMs / 1000);
  const matchCount = 84;
  const seasonStart = nowSec - 72 * 86_400;

  await db.insert(account).values({
    accountId: DEMO_ACCOUNT_ID,
    personaName: 'LockIQ Demo',
    avatarUrl: null,
    addedAt: nowSec,
    lastSyncAt: nowSec,
  });

  // 1. Générer 84 matchs réalistes sur les 70 derniers jours.
  const matchesRows: (typeof match.$inferInsert)[] = [];
  const myMatchRows: (typeof myMatch.$inferInsert)[] = [];
  const playerRows: (typeof matchPlayer.$inferInsert)[] = [];
  const banRows: (typeof matchBan.$inferInsert)[] = [];
  const itemRows: (typeof myItem.$inferInsert)[] = [];
  const statsRows: (typeof myFinalStats.$inferInsert)[] = [];
  const deathRows: (typeof myDeath.$inferInsert)[] = [];

  // Progression de points sur la saison (Oracle 4 -> Phantom 3).
  const subRankXp = [1000, 1000, 1000, 1000, 1000, 1500];
  let points = 55_400; // Oracle 4 environ
  const badgeForPoints = (pts: number) => {
    const tierIdx = Math.min(10, Math.max(0, Math.floor(pts / 6500)));
    const rem = pts - tierIdx * 6500;
    const sub = Math.min(6, Math.floor(rem / 1000) + 1);
    return (tierIdx + 1) * 10 + sub;
  };

  const monthsSeen = new Set<string>();
  const badgesSeen = new Set<number>();

  for (let i = 0; i < matchCount; i++) {
    const matchId = 99_000_000 + i;
    const daysAgo = Math.round(((matchCount - 1 - i) / matchCount) * 68);
    const startTime = nowSec - daysAgo * 86_400 - Math.floor(rand() * 28_000) - 1800;
    const durationS = 1450 + Math.floor(rand() * 1150); // 24 à 43 min
    const myHeroId = MY_POOL[Math.floor(rand() ** 1.35 * MY_POOL.length)] ?? 13;
    const myTeam = rand() < 0.5 ? 0 : 1;

    // Choisir 11 autres héros distincts.
    const others = DEMO_HEROES.filter((h) => h.id !== myHeroId)
      .map((h) => ({ id: h.id, r: rand() }))
      .sort((a, b) => a.r - b.r)
      .slice(0, 11)
      .map((x) => x.id);
    const allies = others.slice(0, 5);
    const enemies = others.slice(5, 11);

    // Créer un vrai signal statistique contre Abrams (6) pour illustrer la vue Meta !
    const vsAbrams = enemies.includes(6);
    const winProb = vsAbrams ? 0.28 : 0.57;
    const win = rand() < winProb;
    const delta = win ? 320 + Math.floor(rand() * 90) : -(310 + Math.floor(rand() * 70));
    points = Math.max(46_000, points + delta);
    const badge = badgeForPoints(points);
    const avgBadge = Math.max(71, badge - (rand() < 0.3 ? 1 : 0));

    monthsSeen.add(monthKey(startTime));
    badgesSeen.add(avgBadge);

    const kills = (win ? 7 : 4) + Math.floor(rand() * 8);
    const deaths = (win ? 2 : 5) + Math.floor(rand() * 5);
    const assists = (win ? 8 : 5) + Math.floor(rand() * 8);
    const minutes = durationS / 60;
    // Un joueur fort en âmes/min et précis sur les tirs pour générer des Signaux Repères réalistes.
    const spm = 1080 + Math.floor(rand() * 290);
    const netWorth = Math.round(spm * minutes);
    const lastHits = Math.round((4.2 + rand() * 1.8) * minutes);
    const denies = Math.floor(rand() * 16);

    matchesRows.push({
      matchId,
      startTime,
      durationS,
      matchMode: 4, // Ranked
      gameMode: 1, // Normal
      winningTeam: win ? myTeam : 1 - myTeam,
      averageBadge: avgBadge,
      averageBadgeTeam0: avgBadge,
      averageBadgeTeam1: avgBadge,
      notScored: false,
      lowPriPool: false,
      bansKnown: true,
      hasPlayers: true,
      hasDetail: true,
      updatedAt: nowSec,
    });

    myMatchRows.push({
      accountId: DEMO_ACCOUNT_ID,
      matchId,
      startTime,
      heroId: myHeroId,
      team: myTeam,
      outcome: win ? 'win' : 'loss',
      outcomeSource: 'api',
      badge,
      rankedDelta: delta,
      calibrationLeft: null,
      usedDemotionProtection: false,
      kills,
      deaths,
      assists,
      netWorth,
      lastHits,
      denies,
      heroLevel: Math.min(30, 18 + Math.floor(minutes / 4)),
      abandonedTimeS: null,
    });

    const lanes = [1, 1, 4, 4, 6, 6];
    const team0Heroes = myTeam === 0 ? [myHeroId, ...allies] : enemies;
    const team1Heroes = myTeam === 1 ? [myHeroId, ...allies] : enemies;
    for (let slot = 0; slot < 12; slot++) {
      const team = slot < 6 ? 0 : 1;
      const idx = slot % 6;
      const hId = (team === 0 ? team0Heroes[idx] : team1Heroes[idx]) ?? 1;
      const isMe = team === myTeam && hId === myHeroId;
      playerRows.push({
        matchId,
        playerSlot: slot + 1,
        accountId: isMe ? DEMO_ACCOUNT_ID : 500_000 + slot * 17 + i,
        team,
        heroId: hId,
        pregameHeroId: null,
        kills: isMe ? kills : 3 + Math.floor(rand() * 10),
        deaths: isMe ? deaths : 3 + Math.floor(rand() * 8),
        assists: isMe ? assists : 4 + Math.floor(rand() * 11),
        netWorth: isMe ? netWorth : Math.round((850 + rand() * 380) * minutes),
        lastHits: isMe ? lastHits : Math.round((3.1 + rand() * 2.1) * minutes),
        denies: isMe ? denies : Math.floor(rand() * 12),
        level: Math.min(30, 17 + Math.floor(minutes / 4)),
        assignedLane: lanes[idx] ?? 4,
        abandonTimeS: null,
      });
    }

    // 2 bans par match.
    const banned = DEMO_HEROES.filter((h) => h.id !== myHeroId && !others.includes(h.id)).slice(
      0,
      2,
    );
    for (const b of banned) banRows.push({ matchId, heroId: b.id });

    // Chronologie de 10 objets achetés (2 vendus en mid-game).
    const pickedItems = DEMO_ITEMS.slice(0, 12)
      .map((it) => ({ it, r: rand() }))
      .sort((a, b) => a.it.tier - b.it.tier || a.r - b.r)
      .slice(0, 10)
      .map((x) => x.it);
    pickedItems.forEach((it, seq) => {
      const buyTime = Math.round(((seq + 1) / 11) * durationS * 0.9);
      const sold = seq < 2 ? Math.round(buyTime + durationS * 0.35) : null;
      itemRows.push({
        accountId: DEMO_ACCOUNT_ID,
        matchId,
        seq,
        itemId: it.id,
        upgradeId: it.id,
        gameTimeS: buyTime,
        soldTimeS: sold !== null && sold < durationS ? sold : null,
        netWorthAtBuy: Math.round((buyTime / durationS) * netWorth),
        imbuedAbilityId: null,
      });
    });

    // Statistiques finales pour Repères.
    const bullets = 600 + Math.floor(rand() * 500);
    const hits = Math.round(bullets * (0.44 + rand() * 0.14));
    const crits = Math.round(hits * (0.17 + rand() * 0.1));
    statsRows.push({
      accountId: DEMO_ACCOUNT_ID,
      matchId,
      stats: {
        player_damage: Math.round((950 + rand() * 550) * minutes),
        boss_damage: Math.round((260 + rand() * 240) * minutes),
        shots_hit: hits,
        shots_missed: bullets - hits,
        hero_bullets_hit: hits,
        hero_bullets_hit_crit: crits,
      },
    });

    // Morts détaillées avec tueur, TTK et coordonnées 2D.
    const enemyBaseSlot = myTeam === 0 ? 7 : 1;
    for (let dSeq = 0; dSeq < deaths; dSeq++) {
      const gt = Math.round(((dSeq + 1) / (deaths + 1)) * durationS);
      deathRows.push({
        accountId: DEMO_ACCOUNT_ID,
        matchId,
        seq: dSeq,
        gameTimeS: gt,
        killerSlot: enemyBaseSlot + Math.floor(rand() * 6),
        timeToKillS: Math.round((1.8 + rand() * 5.2) * 10) / 10,
        deathDurationS: 18 + Math.floor((gt / durationS) * 45),
        deathX: Math.round((rand() - 0.5) * 14_000),
        deathY: Math.round((rand() - 0.5) * 14_000),
      });
    }
  }

  // Insérer en lots propres (respecte la limite de paramètres SQLite).
  for (let i = 0; i < matchesRows.length; i += 40) {
    await db.insert(match).values(matchesRows.slice(i, i + 40));
    await db.insert(myMatch).values(myMatchRows.slice(i, i + 40));
    await db.insert(myFinalStats).values(statsRows.slice(i, i + 40));
  }
  for (let i = 0; i < playerRows.length; i += 60) {
    await db.insert(matchPlayer).values(playerRows.slice(i, i + 60));
  }
  for (let i = 0; i < banRows.length; i += 80) {
    await db.insert(matchBan).values(banRows.slice(i, i + 80));
  }
  for (let i = 0; i < itemRows.length; i += 80) {
    await db.insert(myItem).values(itemRows.slice(i, i + 80));
  }
  for (let i = 0; i < deathRows.length; i += 80) {
    await db.insert(myDeath).values(deathRows.slice(i, i + 80));
  }

  // 2. Référentiels et caches locaux pour que 100 % des vues fonctionnent hors ligne.
  const lastMatch = myMatchRows.at(-1);
  const patch1 = nowSec - 42 * 86_400;
  const patch2 = nowSec - 16 * 86_400;

  const cacheRows: (typeof refCache.$inferInsert)[] = [
    {
      route: '/v1/assets/heroes',
      params: '{}',
      fetchedAt: nowSec,
      body: JSON.stringify(DEMO_HEROES.map((h) => ({ ...h, icon: null, card: null }))),
    },
    {
      route: '/v1/assets/ranks',
      params: '{}',
      fetchedAt: nowSec,
      body: JSON.stringify(DEMO_RANKS.map((r) => ({ ...r, image: null }))),
    },
    {
      route: '/v1/assets/items',
      params: '{}',
      fetchedAt: nowSec,
      body: JSON.stringify(DEMO_ITEMS.map((it) => ({ ...it, icon: null }))),
    },
    {
      route: '/v1/patches/big-days',
      params: '{}',
      fetchedAt: nowSec,
      body: JSON.stringify([patch1, patch2]),
    },
    {
      route: '/v1/assets/ranked-seasons',
      params: '{}',
      fetchedAt: nowSec,
      body: JSON.stringify([
        {
          interval: 2,
          start: seasonStart,
          end: nowSec + 60 * 86_400,
          subRankXp,
        },
      ]),
    },
    {
      route: '/v1/players/rank',
      params: JSON.stringify({ account: DEMO_ACCOUNT_ID }),
      fetchedAt: nowSec,
      body: JSON.stringify({
        badge: lastMatch?.badge ?? 102,
        at: lastMatch?.startTime ?? nowSec,
        anchor: lastMatch ? { matchId: lastMatch.matchId, points, interval: 2 } : null,
      }),
    },
  ];

  // Caches de référence Repères (par mois × palier).
  const tiersSeen = new Set([...badgesSeen].map((b) => Math.floor(b / 10)));
  const benchBody: Record<number, Record<string, number[]>> = {};
  for (const h of DEMO_HEROES) {
    benchBody[h.id] = {
      net_worth_per_min: [620, 740, 810, 910, 1020, 1140, 1260, 1340, 1480],
      player_damage_per_min: [420, 560, 680, 840, 1050, 1280, 1520, 1700, 2050],
      kills: [0, 1, 2, 4, 6, 9, 12, 15, 20],
      deaths: [0, 1, 2, 4, 6, 8, 10, 12, 15],
      assists: [1, 2, 3, 5, 8, 11, 14, 17, 22],
      kda: [0.4, 0.8, 1.2, 1.8, 2.5, 3.6, 5.2, 7.0, 11.0],
      accuracy: [0.22, 0.28, 0.32, 0.37, 0.43, 0.49, 0.55, 0.59, 0.68],
      crit_shot_rate: [0.05, 0.08, 0.1, 0.13, 0.17, 0.22, 0.27, 0.31, 0.4],
      boss_damage_per_min: [40, 90, 130, 200, 310, 440, 600, 730, 980],
      last_hits: [40, 65, 85, 110, 140, 175, 215, 245, 300],
    };
  }
  const benchJson = JSON.stringify(benchBody);
  for (const m of monthsSeen) {
    for (const tier of tiersSeen) {
      cacheRows.push({
        route: '/v1/analytics/player-stats/metrics',
        params: JSON.stringify({ month: m, tier }),
        fetchedAt: nowSec,
        body: benchJson,
      });
    }
  }

  // Caches de référence Meta (par relation × mois × badge) : taux équilibrés ~50 %.
  const pairs: [number, number, number, number][] = [];
  for (const h1 of DEMO_HEROES) {
    for (const h2 of DEMO_HEROES) {
      if (h1.id === h2.id) continue;
      pairs.push([h1.id, h2.id, 150, 300]);
    }
  }
  const metaJson = JSON.stringify(pairs);
  for (const route of ['/v1/analytics/hero-counter-stats', '/v1/analytics/hero-synergy-stats']) {
    for (const m of monthsSeen) {
      for (const b of badgesSeen) {
        cacheRows.push({
          route,
          params: JSON.stringify({ month: m, badge: b }),
          fetchedAt: nowSec,
          body: metaJson,
        });
      }
    }
  }

  for (const row of cacheRows) {
    await db
      .insert(refCache)
      .values(row)
      .onConflictDoUpdate({
        target: [refCache.route, refCache.params],
        set: { fetchedAt: row.fetchedAt, body: row.body },
      });
  }

  // 3. Deux requêtes sauvegardées dans le Data Lab pour la palette Ctrl+K et le Lab.
  await db.insert(savedQuery).values([
    {
      accountId: DEMO_ACCOUNT_ID,
      name: 'Par héros joué (démo)',
      methodVersion: METHOD_VERSION,
      createdAt: nowSec,
      updatedAt: nowSec,
      spec: JSON.stringify({
        version: 1,
        population: { accountId: DEMO_ACCOUNT_ID, mode: 'normal' },
        groupBy: ['hero'],
      }),
    },
    {
      accountId: DEMO_ACCOUNT_ID,
      name: 'Semaine par semaine (démo)',
      methodVersion: METHOD_VERSION,
      createdAt: nowSec,
      updatedAt: nowSec,
      spec: JSON.stringify({
        version: 1,
        population: { accountId: DEMO_ACCOUNT_ID, mode: 'normal' },
        groupBy: ['week'],
      }),
    },
  ]);
}

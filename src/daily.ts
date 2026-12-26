import { DailyChallengeDef, DailyModifierId, LevelConfig, SaveProgress, WeatherState } from './types';
import { ytPlayables } from './ytPlayables';

interface ModifierTemplate {
  modifier: DailyModifierId;
  modifierLabel: string;
  modifierIcon: string;
  titles: string[];
  descriptions: string[];
  weather: WeatherState;
  nightBlizzard: boolean;
  startExplosiveAmmo: number;
  startPiercingAmmo: number;
  scoreMultiplier: number;
  buildLevel: (tier: 0 | 1 | 2) => LevelConfig;
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTimeUntilDailyRefresh(now = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const diffMs = Math.max(0, tomorrow.getTime() - now.getTime());
  const totalMins = Math.floor(diffMs / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

const MODIFIER_TEMPLATES: ModifierTemplate[] = [
  {
    modifier: 'gale_wind',
    modifierLabel: 'Gale Force Wind',
    modifierIcon: '💨',
    titles: ['Crosswind Range', 'Alpine Gale Trial', 'Tempest Marksman'],
    descriptions: [
      'Fierce shifting crosswinds bend every snow arrow. Lead your shots for +15% score.',
      'Howling mountain gusts test your wind gauge reading. +15% score bonus.',
      'Master relentless summit crosswinds to claim a hefty crystal haul.',
    ],
    weather: 'heavy_blizzard',
    nightBlizzard: false,
    startExplosiveAmmo: 2,
    startPiercingAmmo: 3,
    scoreMultiplier: 1.15,
    buildLevel: (tier) => ({
      level: 10 + tier * 15,
      title: 'Gale Force Wind',
      chapter: 'Blizzard Summit',
      timeLimit: 52 - tier * 3,
      targetHits: 8 + tier * 3,
      targetScore: 1100 + tier * 850,
      maxConcurrent: 4 + tier,
      spawnInterval: 1.45 - tier * 0.25,
      baseSpeed: 2.1 + tier * 0.65,
      targetScale: 0.98 - tier * 0.08,
      minDepth: 16,
      maxDepth: 32 + tier * 5,
      windBase: 4.4 + tier * 1.1,
      windGust: 2.8 + tier * 0.8,
      patterns: tier === 0 ? ['slide', 'bob'] : ['slide', 'bob', 'figure8', 'pendulum'],
      weights: { bullseye: 0.40, snowman: 0.28, crystal: 0.20, splitter: 0.12 },
      goldenChance: 0.22,
      timefreezeChance: 0.18,
    }),
  },
  {
    modifier: 'golden_rush',
    modifierLabel: 'Golden Rush',
    modifierIcon: '✦',
    titles: ['Solstice Flurry', 'Golden Snowflake Hunt', 'Gilded Sky Sprint'],
    descriptions: [
      'Extra Golden Snowflakes soar across the winter sky. Chain hits for huge multipliers.',
      'Golden Snowflakes appear 3x more often — shoot them down before they drift away!',
      'A dazzling golden shower above the pine ridge. Rack up a towering score.',
    ],
    weather: 'gentle_snow',
    nightBlizzard: false,
    startExplosiveAmmo: 2,
    startPiercingAmmo: 2,
    scoreMultiplier: 1.0,
    buildLevel: (tier) => ({
      level: 8 + tier * 12,
      title: 'Golden Rush',
      chapter: 'Alpenglow Dusk',
      timeLimit: 50 - tier * 2,
      targetHits: 9 + tier * 3,
      targetScore: 1400 + tier * 1050,
      maxConcurrent: 5 + Math.min(2, tier),
      spawnInterval: 1.2 - tier * 0.2,
      baseSpeed: 2.2 + tier * 0.55,
      targetScale: 0.96 - tier * 0.06,
      minDepth: 15,
      maxDepth: 34 + tier * 4,
      windBase: 1.1 + tier * 0.5,
      windGust: 0.9 + tier * 0.4,
      patterns: ['slide', 'bob', 'figure8'],
      weights: { bullseye: 0.34, snowman: 0.26, crystal: 0.24, splitter: 0.16 },
      goldenChance: 0.72,
      timefreezeChance: 0.16,
    }),
  },
  {
    modifier: 'frost_frenzy',
    modifierLabel: 'Frost Burst Frenzy',
    modifierIcon: '❄',
    titles: ['Glacial Volley', 'Frost Burst Frenzy', 'Avalanche Barrage'],
    descriptions: [
      'Start loaded with 5 Frost Burst & 3 Piercing arrows against packed target waves.',
      'Rapid-fire waves of frost targets! Unleash explosive Frost Burst arrows for multi-hits.',
      'Dense winter target swarms — chain explosive blasts to smash the score goal.',
    ],
    weather: 'gentle_snow',
    nightBlizzard: false,
    startExplosiveAmmo: 5,
    startPiercingAmmo: 3,
    scoreMultiplier: 1.0,
    buildLevel: (tier) => ({
      level: 12 + tier * 14,
      title: 'Frost Burst Frenzy',
      chapter: 'Glacier Noon',
      timeLimit: 48 - tier * 2,
      targetHits: 11 + tier * 4,
      targetScore: 1500 + tier * 1000,
      maxConcurrent: 6 + (tier >= 2 ? 1 : 0),
      spawnInterval: 0.72 - tier * 0.1,
      baseSpeed: 2.1 + tier * 0.5,
      targetScale: 0.96 - tier * 0.06,
      minDepth: 15,
      maxDepth: 32 + tier * 4,
      windBase: 1.0 + tier * 0.5,
      windGust: 0.8 + tier * 0.4,
      patterns: ['slide', 'bob', 'figure8', 'pendulum'],
      weights: { bullseye: 0.30, snowman: 0.24, crystal: 0.24, splitter: 0.22 },
      goldenChance: 0.24,
      timefreezeChance: 0.20,
    }),
  },
  {
    modifier: 'aurora_precision',
    modifierLabel: 'Aurora Precision',
    modifierIcon: '✨',
    titles: ['Northern Starlight', 'Aurora Precision', 'Celestial Sharpshooter'],
    descriptions: [
      'Under shimmering northern lights, targets are smaller and swifter. +25% precision bonus.',
      'Crisp frosty aurora skies with nimble, compact targets. Every bullseye counts (+25% score).',
      'Thread the needle beneath dancing aurora curtains for maximum crystal rewards.',
    ],
    weather: 'frosty_aurora',
    nightBlizzard: false,
    startExplosiveAmmo: 1,
    startPiercingAmmo: 4,
    scoreMultiplier: 1.25,
    buildLevel: (tier) => ({
      level: 18 + tier * 14,
      title: 'Aurora Precision',
      chapter: 'Starlit Aurora',
      timeLimit: 50 - tier * 2,
      targetHits: 8 + tier * 3,
      targetScore: 1250 + tier * 950,
      maxConcurrent: 4 + tier,
      spawnInterval: 1.3 - tier * 0.2,
      baseSpeed: 2.6 + tier * 0.75,
      targetScale: 0.80 - tier * 0.05,
      minDepth: 18 + tier * 2,
      maxDepth: 36 + tier * 5,
      windBase: 0.9 + tier * 0.4,
      windGust: 0.7 + tier * 0.3,
      patterns: ['slide', 'figure8', 'pendulum', 'erratic'],
      weights: { bullseye: 0.36, snowman: 0.18, crystal: 0.30, splitter: 0.16 },
      goldenChance: 0.24,
      timefreezeChance: 0.24,
    }),
  },
  {
    modifier: 'blizzard_gauntlet',
    modifierLabel: 'Night Blizzard Gauntlet',
    modifierIcon: '🌨',
    titles: ['Neon Snowstorm', 'Night Blizzard Gauntlet', 'Midnight Whiteout'],
    descriptions: [
      'Brave glowing neon targets in a swirling Night Blizzard for +25% bonus points.',
      'Heavy midnight snowfall and luminous targets — use Time-Freeze crystals wisely!',
      'Survive the full fury of the Night Blizzard Gauntlet and hit the summit score.',
    ],
    weather: 'heavy_blizzard',
    nightBlizzard: true,
    startExplosiveAmmo: 3,
    startPiercingAmmo: 2,
    scoreMultiplier: 1.25,
    buildLevel: (tier) => ({
      level: 20 + tier * 15,
      title: 'Night Blizzard Gauntlet',
      chapter: 'Blizzard Summit',
      timeLimit: 52 - tier * 3,
      targetHits: 9 + tier * 3,
      targetScore: 1450 + tier * 1050,
      maxConcurrent: 5 + Math.min(2, tier),
      spawnInterval: 1.25 - tier * 0.2,
      baseSpeed: 2.3 + tier * 0.65,
      targetScale: 0.92 - tier * 0.07,
      minDepth: 16,
      maxDepth: 35 + tier * 5,
      windBase: 2.8 + tier * 0.8,
      windGust: 1.9 + tier * 0.6,
      patterns: ['slide', 'bob', 'figure8', 'pendulum', 'erratic'],
      weights: { bullseye: 0.32, snowman: 0.20, crystal: 0.26, splitter: 0.22 },
      goldenChance: 0.24,
      timefreezeChance: 0.32,
    }),
  },
  {
    modifier: 'combo_master',
    modifierLabel: 'Combo Master',
    modifierIcon: '🔥',
    titles: ['Steady Bowstring', 'Combo Master', 'Unbroken Streak'],
    descriptions: [
      'Every hit grants +2 Combo, but misses reset your streak and deduct 150 points!',
      'High-stakes precision: double combo growth per hit, -150 pts penalty on any miss.',
      'Keep your aim ice-cold — build an x8 multiplier without a single stray arrow.',
    ],
    weather: 'frosty_aurora',
    nightBlizzard: false,
    startExplosiveAmmo: 2,
    startPiercingAmmo: 2,
    scoreMultiplier: 1.1,
    buildLevel: (tier) => ({
      level: 14 + tier * 14,
      title: 'Combo Master',
      chapter: 'Dawn Frost',
      timeLimit: 50 - tier * 2,
      targetHits: 8 + tier * 3,
      targetScore: 1600 + tier * 1200,
      maxConcurrent: 4 + tier,
      spawnInterval: 1.35 - tier * 0.2,
      baseSpeed: 2.1 + tier * 0.6,
      targetScale: 0.94 - tier * 0.07,
      minDepth: 15,
      maxDepth: 32 + tier * 4,
      windBase: 1.2 + tier * 0.6,
      windGust: 0.9 + tier * 0.5,
      patterns: ['slide', 'bob', 'figure8', 'pendulum'],
      weights: { bullseye: 0.42, snowman: 0.24, crystal: 0.20, splitter: 0.14 },
      goldenChance: 0.26,
      timefreezeChance: 0.20,
    }),
  },
];

const TIER_REWARDS: [number, number, number] = [15, 25, 40];
const TIER_LABELS: ['Frost Trial', 'Alpine Trial', 'Summit Trial'] = [
  'Frost Trial',
  'Alpine Trial',
  'Summit Trial',
];

export function getDailyChallenges(dateKey = getTodayDateKey()): DailyChallengeDef[] {
  const rng = mulberry32(hashString(`frost-archery-daily-${dateKey}`));
  // Fisher-Yates shuffle a copy of MODIFIER_TEMPLATES to pick 3 distinct modifiers for today
  const pool = [...MODIFIER_TEMPLATES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = pool.slice(0, 3);

  return picked.map((tpl, idx) => {
    const slot = idx as 0 | 1 | 2;
    const cfg = tpl.buildLevel(slot);
    const title = tpl.titles[slot] ?? tpl.titles[0];
    const description = tpl.descriptions[slot] ?? tpl.descriptions[0];
    return {
      id: `${dateKey}_${slot}`,
      dateKey,
      slot,
      tierLabel: TIER_LABELS[slot],
      title,
      description,
      goalSummary: `Hit ${cfg.targetHits} targets & reach ${ytPlayables.formatNumber(cfg.targetScore)} pts (${cfg.timeLimit}s)`,
      modifier: tpl.modifier,
      modifierLabel: tpl.modifierLabel,
      modifierIcon: tpl.modifierIcon,
      crystalReward: TIER_REWARDS[slot],
      weather: tpl.weather,
      nightBlizzard: tpl.nightBlizzard,
      startExplosiveAmmo: tpl.startExplosiveAmmo,
      startPiercingAmmo: tpl.startPiercingAmmo,
      scoreMultiplier: tpl.scoreMultiplier,
      levelConfig: cfg,
    };
  });
}

export function isDailyChallengeCompleted(progress: SaveProgress, challengeId: string, dateKey: string): boolean {
  const list = progress.dailyCompleted?.[dateKey];
  return Array.isArray(list) && list.includes(challengeId);
}

export function getDailyCompletedCount(progress: SaveProgress, dateKey = getTodayDateKey()): number {
  const list = progress.dailyCompleted?.[dateKey];
  return Array.isArray(list) ? list.length : 0;
}

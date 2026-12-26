import { AlpineChapter, LevelConfig, MovementPattern, WeatherState } from './types';

export const TOTAL_LEVELS = 60;

export const CHAPTER_ORDER: { chapter: AlpineChapter; start: number; end: number; accent: string }[] = [
  { chapter: 'Dawn Frost', start: 1, end: 12, accent: '#9cd8ff' },
  { chapter: 'Glacier Noon', start: 13, end: 24, accent: '#6ce8ff' },
  { chapter: 'Alpenglow Dusk', start: 25, end: 36, accent: '#ffb088' },
  { chapter: 'Starlit Aurora', start: 37, end: 48, accent: '#6effd2' },
  { chapter: 'Blizzard Summit', start: 49, end: 60, accent: '#b8a8ff' },
];

export interface ChapterTheme {
  name: AlpineChapter;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  auroraStrength: number;
  starOpacity: number;
}

export const CHAPTER_THEMES: Record<AlpineChapter, ChapterTheme> = {
  'Dawn Frost': {
    name: 'Dawn Frost',
    skyTop: 0x0d1f3d,
    skyMid: 0x2b5588,
    skyHorizon: 0xb0d0eb,
    fogColor: 0x82a9cf,
    fogDensity: 0.0064,
    hemiSky: 0xa6d0fa,
    hemiGround: 0x334d6c,
    hemiIntensity: 1.38,
    sunColor: 0xffd5a6,
    sunIntensity: 2.65,
    sunPos: [34, 28, 14],
    auroraStrength: 0.16,
    starOpacity: 0.32,
  },
  'Glacier Noon': {
    name: 'Glacier Noon',
    skyTop: 0x164680,
    skyMid: 0x4c8ec9,
    skyHorizon: 0xd0ecff,
    fogColor: 0xa2cae8,
    fogDensity: 0.0068,
    hemiSky: 0xdcf2ff,
    hemiGround: 0x567594,
    hemiIntensity: 1.92,
    sunColor: 0xfff8ec,
    sunIntensity: 3.15,
    sunPos: [-22, 46, 20],
    auroraStrength: 0.0,
    starOpacity: 0.0,
  },
  'Alpenglow Dusk': {
    name: 'Alpenglow Dusk',
    skyTop: 0x151a3b,
    skyMid: 0x563c6e,
    skyHorizon: 0xeb987c,
    fogColor: 0x7e6482,
    fogDensity: 0.0088,
    hemiSky: 0xffc2a6,
    hemiGround: 0x373f5e,
    hemiIntensity: 1.68,
    sunColor: 0xffa672,
    sunIntensity: 2.95,
    sunPos: [-36, 21, -12],
    auroraStrength: 0.24,
    starOpacity: 0.45,
  },
  'Starlit Aurora': {
    name: 'Starlit Aurora',
    skyTop: 0x071226,
    skyMid: 0x133254,
    skyHorizon: 0x3a6e8f,
    fogColor: 0x1e3e5e,
    fogDensity: 0.0090,
    hemiSky: 0x7ae0d8,
    hemiGround: 0x263c59,
    hemiIntensity: 1.54,
    sunColor: 0xb4dcff,
    sunIntensity: 2.42,
    sunPos: [24, 34, -18],
    auroraStrength: 0.95,
    starOpacity: 0.96,
  },
  'Blizzard Summit': {
    name: 'Blizzard Summit',
    skyTop: 0x12223a,
    skyMid: 0x2d4c6f,
    skyHorizon: 0x8baac7,
    fogColor: 0x6282a2,
    fogDensity: 0.0110,
    hemiSky: 0xadd5f8,
    hemiGround: 0x354b66,
    hemiIntensity: 1.72,
    sunColor: 0xd8edff,
    sunIntensity: 2.55,
    sunPos: [18, 38, 12],
    auroraStrength: 0.40,
    starOpacity: 0.36,
  },
};

export const NIGHT_BLIZZARD_THEME: ChapterTheme = {
  name: 'Blizzard Summit',
  skyTop: 0x030716,
  skyMid: 0x0b1636,
  skyHorizon: 0x1b2e59,
  fogColor: 0x101e3b,
  fogDensity: 0.0225,
  hemiSky: 0x6696e0,
  hemiGround: 0x1a2744,
  hemiIntensity: 1.12,
  sunColor: 0x94c0ff,
  sunIntensity: 1.62,
  sunPos: [20, 34, -14],
  auroraStrength: 0.48,
  starOpacity: 0.30,
};

const LEVEL_TITLES = [
  'First Snowfall', 'Timber Range', 'Crisp Morning', 'Pine Clearing', 'Lantern Trail',
  'Snowman Parade', 'Gentle Breeze', 'Frosted Rings', 'Quiet Valley', 'Dawn Marksman',
  'Rime Meadow', 'Frostbreak Ridge', 'Crystal Shimmer', 'Glacier Drift', 'Ice Medallions',
  'Sunlit Ridge', 'Crosswind Test', 'Twin Lanes', 'Frozen Brook', 'Glacier Sharpshooter',
  'Figure-Eight Frost', 'Alpine Tempo', 'Diamond Glare', 'Crevasse Crossing', 'Alpenglow Horizon',
  'Warm Lanterns', 'Shifting Gusts', 'Pendulum Pines', 'Crimson Dusk', 'Dusk Ranger',
  'Twilight Flurry', 'Swaying Snowmen', 'Dusk Precision', 'Golden Gale', 'Amber Snowdrift',
  'Sunset Finale', 'Aurora Rising', 'Starlit Aim', 'Northern Shimmer', 'Celestial Bow',
  'Midnight Crystal', 'Erratic Flurries', 'Polar Crosswind', 'Constellation Arc', 'Deep Freeze',
  'Moonlit Medallions', 'Aurora Cascade', 'Starlight Master', 'Summit Approach', 'Tempest Volley',
  'Gale Force', 'Whiteout Drift', 'Avalanche Tempo', 'Ice Spire', 'Glacial Precision',
  'Storm Chaser', 'Frozen Crown', 'Apex Marksman', 'Grand Frost Master', 'Eternal Sovereign',
];

function chapterForLevel(level: number): AlpineChapter {
  if (level <= 12) return 'Dawn Frost';
  if (level <= 24) return 'Glacier Noon';
  if (level <= 36) return 'Alpenglow Dusk';
  if (level <= 48) return 'Starlit Aurora';
  return 'Blizzard Summit';
}

export function isBossLevelNumber(level: number): boolean {
  return level > 0 && level % 10 === 0 && level <= TOTAL_LEVELS;
}

export function getDifficultyTierLabel(level: number): string {
  if (level <= 12) return 'Novice';
  if (level <= 24) return 'Marksman';
  if (level <= 36) return 'Veteran';
  if (level <= 48) return 'Master';
  return 'Grandmaster';
}

const BOSS_TITLES: Record<number, string> = {
  10: 'Frost Golem: Dawn Titan',
  20: 'Frost Golem: Glacier Colossus',
  30: 'Frost Golem: Alpenglow Giant',
  40: 'Frost Golem: Aurora Behemoth',
  50: 'Frost Golem: Summit Monarch',
  60: 'Frost Golem: Eternal Sovereign',
};

export function getLevelConfig(levelInput: number): LevelConfig {
  const level = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(levelInput)));
  const t = (level - 1) / (TOTAL_LEVELS - 1); // 0.0 -> 1.0
  const chapter = chapterForLevel(level);
  const isBoss = isBossLevelNumber(level);

  const patterns: MovementPattern[] = ['slide'];
  if (level >= 3) patterns.push('bob');
  if (level >= 10) patterns.push('figure8');
  if (level >= 20) patterns.push('pendulum');
  if (level >= 30) patterns.push('erratic');

  const crystalWeight = level < 7 ? 0 : Math.min(0.34, 0.13 + (level - 7) * 0.0045);
  const splitterWeight = level < 14 ? 0 : Math.min(0.26, 0.13 + (level - 14) * 0.0030);
  const snowmanWeight = Math.max(0.18, 0.44 - t * 0.22);
  const bullseyeWeight = Math.max(0.22, 1.0 - crystalWeight - splitterWeight - snowmanWeight);
  const timefreezeChance = level < 18 ? 0 : Math.min(0.36, 0.20 + (level - 18) * 0.004);

  const bossTier = Math.round(level / 10);
  const targetHits = isBoss ? 6 + bossTier * 2 : Math.round(5 + level * 0.36);
  const targetScore = isBoss
    ? Math.round((1500 + bossTier * 850) / 50) * 50
    : Math.round((400 + level * 105 + level * level * 4.2) / 25) * 25;
  const timeLimit = isBoss
    ? 68 + bossTier * 4
    : Math.max(36, Math.round(58 - t * 16 + (level % 5 === 0 ? 5 : 0)));

  return {
    level,
    title: isBoss ? BOSS_TITLES[level] ?? `Frost Golem Boss ${level}` : LEVEL_TITLES[level - 1] ?? `Alpine Trial ${level}`,
    chapter,
    isBossLevel: isBoss,
    timeLimit,
    targetScore,
    targetHits,
    maxConcurrent: isBoss ? 2 : Math.min(8, 3 + Math.floor((level + 1) / 10)),
    spawnInterval: isBoss ? 3.4 : Math.max(0.68, 2.08 - t * 1.32),
    baseSpeed: 1.48 + t * 4.95,
    targetScale: Math.max(0.64, 1.08 - t * 0.41),
    minDepth: 14.5 + t * 6.5,
    maxDepth: 27 + t * 23,
    windBase: 0.30 + t * 5.2,
    windGust: 0.22 + t * 3.5,
    patterns,
    weights: {
      bullseye: bullseyeWeight,
      snowman: snowmanWeight,
      crystal: crystalWeight,
      splitter: splitterWeight,
    },
    goldenChance: isBoss ? 0.32 : Math.min(0.25, 0.12 + t * 0.11),
    timefreezeChance: isBoss ? Math.max(0.28, timefreezeChance) : timefreezeChance,
  };
}

export function getInitialWeatherForLevel(level: number): WeatherState {
  if (level >= 49) return 'heavy_blizzard';
  if (level >= 37) return 'frosty_aurora';
  if (level % 6 === 0) return 'heavy_blizzard';
  if (level % 3 === 0) return 'frosty_aurora';
  return 'gentle_snow';
}

export function getTimeAttackConfig(): LevelConfig {
  return {
    level: 1,
    title: 'Time-Attack Target Rush',
    chapter: 'Alpenglow Dusk',
    timeLimit: 45,
    targetScore: 999999,
    targetHits: 999,
    maxConcurrent: 6,
    spawnInterval: 0.56,
    baseSpeed: 2.8,
    targetScale: 0.94,
    minDepth: 15,
    maxDepth: 34,
    windBase: 1.4,
    windGust: 1.4,
    patterns: ['slide', 'bob', 'figure8', 'pendulum'],
    weights: {
      bullseye: 0.34,
      snowman: 0.24,
      crystal: 0.24,
      splitter: 0.18,
    },
    goldenChance: 0.28,
    timefreezeChance: 0.22,
  };
}

export function getEnduranceConfig(speedMult: number): LevelConfig {
  const clamped = Math.max(1.0, Math.min(3.0, speedMult));
  const t = (clamped - 1.0) / 2.0; // 0..1
  return {
    level: 1,
    title: 'Moving Target Endurance',
    chapter: 'Starlit Aurora',
    timeLimit: 9999,
    targetScore: 999999,
    targetHits: 999,
    maxConcurrent: Math.min(6, 4 + Math.floor(t * 2.5)),
    spawnInterval: Math.max(0.65, 1.35 - t * 0.65),
    baseSpeed: 2.35 * clamped,
    targetScale: Math.max(0.72, 0.98 - t * 0.22),
    minDepth: 16 + t * 4,
    maxDepth: 32 + t * 14,
    windBase: 1.1 + t * 3.8,
    windGust: 0.9 + t * 2.6,
    patterns: ['slide', 'bob', 'figure8', 'pendulum', 'erratic'],
    weights: {
      bullseye: 0.34,
      snowman: 0.22,
      crystal: 0.26,
      splitter: 0.18,
    },
    goldenChance: 0.22,
    timefreezeChance: 0.20,
  };
}

export function getEndlessRushConfig(wave: number, speedMult: number): LevelConfig {
  const w = Math.max(1, Math.floor(wave));
  const clamped = Math.max(1.0, Math.min(3.2, speedMult));
  const t = Math.min(1.0, (w - 1) / 8 + (clamped - 1.0) * 0.25);

  const patterns: MovementPattern[] = ['slide', 'bob'];
  if (w >= 2) patterns.push('figure8');
  if (w >= 3) patterns.push('pendulum');
  if (w >= 4) patterns.push('erratic');

  const splitterWeight = w < 2 ? 0.08 : Math.min(0.24, 0.10 + (w - 1) * 0.025);
  const crystalWeight = Math.min(0.30, 0.16 + (w - 1) * 0.022);
  const snowmanWeight = Math.max(0.18, 0.30 - t * 0.10);
  const bullseyeWeight = Math.max(0.26, 1.0 - splitterWeight - crystalWeight - snowmanWeight);

  return {
    level: w,
    title: 'Endless 3-Miss Rush',
    chapter: w >= 6 ? 'Blizzard Summit' : w >= 4 ? 'Starlit Aurora' : w >= 2 ? 'Alpenglow Dusk' : 'Glacier Noon',
    timeLimit: 9999,
    targetScore: 999999,
    targetHits: 999,
    maxConcurrent: Math.min(7, 4 + Math.floor((w - 1) / 2)),
    spawnInterval: Math.max(0.54, 1.24 - t * 0.66),
    baseSpeed: (2.05 + (w - 1) * 0.34) * (0.85 + clamped * 0.22),
    targetScale: Math.max(0.68, 0.98 - t * 0.28),
    minDepth: 15 + t * 5,
    maxDepth: 30 + t * 18,
    windBase: 1.0 + t * 4.4,
    windGust: 0.9 + t * 3.1,
    patterns,
    weights: {
      bullseye: bullseyeWeight,
      snowman: snowmanWeight,
      crystal: crystalWeight,
      splitter: splitterWeight,
    },
    goldenChance: Math.min(0.26, 0.15 + t * 0.10),
    timefreezeChance: w >= 2 ? Math.min(0.28, 0.16 + t * 0.10) : 0.12,
  };
}



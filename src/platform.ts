import { TOTAL_LEVELS } from './levels';
import {
  ArcherGloveId,
  ArrowTrailId,
  BowCarvingId,
  BowstringId,
  SaveProgress,
  WindIntensityPreset,
} from './types';
import { ytPlayables } from './ytPlayables';

const HIGH_SCORE_KEY = 'frost_archery_high_score';
const PROGRESS_KEY = 'frost_archery_3d_progress';
const WIND_INTENSITY_KEY = 'frost_archery_wind_intensity';
const memoryFallback = new Map<string, unknown>();

let touchDetected = false;

const VALID_CARVINGS: BowCarvingId[] = [
  'classic_pine',
  'carved_birchwood',
  'burnished_walnut',
  'frost_inlaid_cedar',
  'nordic_oak',
  'frost_birch',
  'obsidian_cedar',
];
const VALID_GLOVES: ArcherGloveId[] = ['alpine_leather', 'crimson_mittens', 'frosted_stag', 'aurora_gauntlets'];
const VALID_STRINGS: BowstringId[] = ['hemp_twine', 'ice_blue', 'aurora_emerald', 'golden_starlight'];
const VALID_TRAILS: ArrowTrailId[] = ['standard_frost', 'peppermint_swirl', 'golden_sparkle', 'aurora_ribbon'];
const VALID_WIND_INTENSITIES: WindIntensityPreset[] = ['gentle_breeze', 'standard_gale', 'extreme_blizzard'];

export const DEFAULT_PROGRESS: SaveProgress = {
  schemaVersion: 4,
  unlockedLevel: 1,
  currentLevel: 1,
  bestScore: 0,
  levelStars: {},
  timeAttackBest: 0,
  enduranceBest: 0,
  endlessBest: 0,
  equippedCarving: 'classic_pine',
  equippedGlove: 'alpine_leather',
  equippedString: 'hemp_twine',
  equippedTrail: 'standard_frost',
  bestBullseyeStreak: 0,
  movingIcePlatform: true,
  frostCrystals: 0,
  dailyCompleted: {},
  purchasedItems: [],
  windIntensity: 'standard_gale',
  tournamentWeeklyBest: {},
};

export function markTouchInput(): void {
  touchDetected = true;
}

export function isTouchMode(): boolean {
  if (touchDetected) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse)').matches;
  }
  return false;
}

export function triggerHaptic(ms: number): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported vibration
  }
}

function readLocalWindIntensity(): WindIntensityPreset | null {
  if (ytPlayables.isInPlayablesEnv()) return null;
  try {
    const val = window.localStorage.getItem(WIND_INTENSITY_KEY);
    if (val && VALID_WIND_INTENSITIES.includes(val as WindIntensityPreset)) {
      return val as WindIntensityPreset;
    }
  } catch {
    // Ignore sandboxed iframe storage error
  }
  return null;
}

function sanitizeProgress(raw: unknown, fallbackBest: number): SaveProgress {
  const localWind = readLocalWindIntensity();
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_PROGRESS,
      bestScore: Math.max(0, Math.floor(fallbackBest)),
      levelStars: {},
      dailyCompleted: {},
      purchasedItems: [],
      windIntensity: localWind ?? DEFAULT_PROGRESS.windIntensity,
      tournamentWeeklyBest: {},
    };
  }
  const obj = raw as Record<string, unknown>;
  const unlockedRaw = typeof obj.unlockedLevel === 'number' && Number.isFinite(obj.unlockedLevel) ? obj.unlockedLevel : 1;
  const unlockedLevel = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(unlockedRaw)));
  const currentRaw = typeof obj.currentLevel === 'number' && Number.isFinite(obj.currentLevel) ? obj.currentLevel : unlockedLevel;
  const currentLevel = Math.max(1, Math.min(unlockedLevel, Math.floor(currentRaw)));
  const savedBest = typeof obj.bestScore === 'number' && Number.isFinite(obj.bestScore) ? Math.floor(obj.bestScore) : 0;
  const timeAttackBest =
    typeof obj.timeAttackBest === 'number' && Number.isFinite(obj.timeAttackBest)
      ? Math.max(0, Math.floor(obj.timeAttackBest))
      : 0;
  const enduranceBest =
    typeof obj.enduranceBest === 'number' && Number.isFinite(obj.enduranceBest)
      ? Math.max(0, Math.floor(obj.enduranceBest))
      : 0;
  const endlessBest =
    typeof obj.endlessBest === 'number' && Number.isFinite(obj.endlessBest)
      ? Math.max(0, Math.floor(obj.endlessBest))
      : 0;
  const frostCrystals =
    typeof obj.frostCrystals === 'number' && Number.isFinite(obj.frostCrystals)
      ? Math.max(0, Math.floor(obj.frostCrystals))
      : 0;
  const bestBullseyeStreak =
    typeof obj.bestBullseyeStreak === 'number' && Number.isFinite(obj.bestBullseyeStreak)
      ? Math.max(0, Math.floor(obj.bestBullseyeStreak))
      : 0;
  const movingIcePlatform =
    typeof obj.movingIcePlatform === 'boolean' ? obj.movingIcePlatform : DEFAULT_PROGRESS.movingIcePlatform;

  const equippedCarving = VALID_CARVINGS.includes(obj.equippedCarving as BowCarvingId)
    ? (obj.equippedCarving as BowCarvingId)
    : DEFAULT_PROGRESS.equippedCarving;
  const equippedGlove = VALID_GLOVES.includes(obj.equippedGlove as ArcherGloveId)
    ? (obj.equippedGlove as ArcherGloveId)
    : DEFAULT_PROGRESS.equippedGlove;
  const equippedString = VALID_STRINGS.includes(obj.equippedString as BowstringId)
    ? (obj.equippedString as BowstringId)
    : DEFAULT_PROGRESS.equippedString;
  const equippedTrail = VALID_TRAILS.includes(obj.equippedTrail as ArrowTrailId)
    ? (obj.equippedTrail as ArrowTrailId)
    : DEFAULT_PROGRESS.equippedTrail;
  const windIntensity = VALID_WIND_INTENSITIES.includes(obj.windIntensity as WindIntensityPreset)
    ? (obj.windIntensity as WindIntensityPreset)
    : localWind ?? DEFAULT_PROGRESS.windIntensity;

  const levelStars: Record<number, number> = {};
  if (obj.levelStars && typeof obj.levelStars === 'object') {
    for (const [k, v] of Object.entries(obj.levelStars as Record<string, unknown>)) {
      const lv = Number(k);
      const st = Number(v);
      if (Number.isInteger(lv) && lv >= 1 && lv <= TOTAL_LEVELS && Number.isFinite(st)) {
        levelStars[lv] = Math.max(1, Math.min(3, Math.floor(st)));
      }
    }
  }

  // Keep only the 14 most recent daily completion dates so storage stays lean
  const dailyCompleted: Record<string, string[]> = {};
  if (obj.dailyCompleted && typeof obj.dailyCompleted === 'object') {
    const entries = Object.entries(obj.dailyCompleted as Record<string, unknown>)
      .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v))
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 14);
    for (const [dateKey, list] of entries) {
      const cleanIds = Array.from(
        new Set((list as unknown[]).filter((x): x is string => typeof x === 'string' && x.length <= 40))
      );
      if (cleanIds.length > 0) {
        dailyCompleted[dateKey] = cleanIds;
      }
    }
  }

  const purchasedItems = Array.isArray(obj.purchasedItems)
    ? Array.from(
        new Set(
          (obj.purchasedItems as unknown[]).filter((x): x is string => typeof x === 'string' && x.length <= 48)
        )
      )
    : [];

  const tournamentWeeklyBest: Record<string, number> = {};
  if (obj.tournamentWeeklyBest && typeof obj.tournamentWeeklyBest === 'object') {
    const entries = Object.entries(obj.tournamentWeeklyBest as Record<string, unknown>)
      .filter(([k, v]) => /^\d{4}-W\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v))
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 8);
    for (const [wk, sc] of entries) {
      tournamentWeeklyBest[wk] = Math.max(0, Math.floor(sc as number));
    }
  }

  return {
    schemaVersion: 4,
    unlockedLevel,
    currentLevel,
    bestScore: Math.max(0, savedBest, Math.floor(fallbackBest)),
    levelStars,
    timeAttackBest,
    enduranceBest,
    endlessBest,
    equippedCarving,
    equippedGlove,
    equippedString,
    equippedTrail,
    bestBullseyeStreak,
    movingIcePlatform,
    frostCrystals,
    dailyCompleted,
    purchasedItems,
    windIntensity,
    tournamentWeeklyBest,
  };
}

export async function loadProgress(): Promise<SaveProgress> {
  if (ytPlayables.isInPlayablesEnv()) {
    const rawCloud = await ytPlayables.loadData();
    if (rawCloud) {
      try {
        const parsed = JSON.parse(rawCloud) as unknown;
        return sanitizeProgress(parsed, 0);
      } catch {
        ytPlayables.logWarning();
      }
    }
    return sanitizeProgress(memoryFallback.get(PROGRESS_KEY) ?? null, Number(memoryFallback.get(HIGH_SCORE_KEY) ?? 0) || 0);
  }

  let legacyBest = 0;
  try {
    const rawBest = window.localStorage.getItem(HIGH_SCORE_KEY);
    if (rawBest !== null) legacyBest = Math.max(legacyBest, Number(rawBest) || 0);
    const rawProg = window.localStorage.getItem(PROGRESS_KEY);
    return sanitizeProgress(rawProg ? JSON.parse(rawProg) : null, legacyBest);
  } catch {
    const memBest = Number(memoryFallback.get(HIGH_SCORE_KEY) ?? 0) || 0;
    return sanitizeProgress(memoryFallback.get(PROGRESS_KEY) ?? null, Math.max(legacyBest, memBest));
  }
}

export function saveProgress(progress: SaveProgress): void {
  const clean = sanitizeProgress(progress, progress.bestScore);
  memoryFallback.set(PROGRESS_KEY, clean);
  memoryFallback.set(HIGH_SCORE_KEY, clean.bestScore);
  memoryFallback.set(WIND_INTENSITY_KEY, clean.windIntensity);

  if (ytPlayables.isInPlayablesEnv()) {
    try {
      void ytPlayables.saveData(JSON.stringify(clean));
    } catch {
      ytPlayables.logWarning();
    }
    return;
  }

  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(clean));
    window.localStorage.setItem(HIGH_SCORE_KEY, String(clean.bestScore));
    window.localStorage.setItem(WIND_INTENSITY_KEY, clean.windIntensity);
  } catch {
    // Sandboxed iframe fallback already updated
  }
}

export function registerAutoSave(_getProgress: () => SaveProgress): () => void {
  // Cloud saves are flushed on state changes and immediately inside ytgame.system.onPause().
  return () => {};
}

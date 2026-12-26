import { LevelConfig, MovementPattern } from './types';
import { ytPlayables } from './ytPlayables';

export interface WeeklyRivalEntry {
  id: string;
  name: string;
  title: string;
  score: number;
  isPlayer: boolean;
  rank: number;
}

export interface WeeklyTournamentInfo {
  weekKey: string; // e.g. "2026-W52"
  weekNumber: number;
  year: number;
  eventName: string;
  subtitle: string;
  resetIn: string;
  rivals: Omit<WeeklyRivalEntry, 'rank'>[];
}

const WEEKLY_STORAGE_KEY = 'frost_archery_weekly_tournament_v1';

const EVENT_THEMES: { name: string; subtitle: string }[] = [
  { name: 'Aurora Crown Open', subtitle: '90s Escalating Waves · Starlit Northern Sky' },
  { name: 'Glacier Summit Cup', subtitle: '90s Escalating Waves · Shielded Targets & Crosswinds' },
  { name: 'Silver Pine Classic', subtitle: '90s Escalating Waves · High-Combo Frost Gallery' },
  { name: 'Polar Star Invitational', subtitle: '90s Escalating Waves · Elemental Quiver Showcase' },
  { name: 'Snowdrift Masters', subtitle: '90s Escalating Waves · Rapid Alpine Waves' },
  { name: 'Winter Solstice Open', subtitle: '90s Escalating Waves · Shimmering Aurora Range' },
];

// 100% original fictional rival archers
const RIVAL_POOL: { name: string; title: string }[] = [
  { name: 'Freya Lindholm', title: 'Northern Marksman' },
  { name: 'Aarav Kulkarni', title: 'Glacier Ranger' },
  { name: 'Tenzin Dorje', title: 'Summit Hawkeye' },
  { name: 'Soren Vestergaard', title: 'Frostbow Veteran' },
  { name: 'Meera Nair', title: 'Aurora Sharpshooter' },
  { name: 'Kaelen Frost', title: 'Ice-Ridge Hunter' },
  { name: 'Ananya Deshmukh', title: 'Alpine Ace' },
  { name: 'Bram Halvorsen', title: 'Timberline Archer' },
  { name: 'Nadia Solberg', title: 'Starlight Fletcher' },
  { name: 'Rohan Sen', title: 'Blizzard Tracker' },
  { name: 'Astrid Nyman', title: 'Snowfield Captain' },
  { name: 'Vikram Rao', title: 'Gale-Wind Striker' },
  { name: 'Linnea Holm', title: 'Crystal Volley Pro' },
  { name: 'Kabir Verma', title: 'Pine-Crest Scout' },
];

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getIsoWeekInfo(now = new Date()): { year: number; weekNumber: number; weekKey: string } {
  const utc = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = utc.getUTCDay() || 7; // Mon=1 .. Sun=7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNumber = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  const year = utc.getUTCFullYear();
  const weekKey = `${year}-W${String(weekNumber).padStart(2, '0')}`;
  return { year, weekNumber, weekKey };
}

export function getTimeUntilWeeklyReset(now = new Date()): string {
  const day = now.getDay(); // Sun=0, Mon=1..Sat=6
  const daysUntilNextMon = day === 0 ? 1 : 8 - day;
  const nextMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntilNextMon, 0, 0, 0, 0);
  const diffMs = Math.max(0, nextMonday.getTime() - now.getTime());
  const totalHours = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return `${days}d ${hours}h`;
  const mins = Math.floor((diffMs % 3600000) / 60000);
  return `${hours}h ${mins}m`;
}

export function getWeeklyTournamentInfo(now = new Date()): WeeklyTournamentInfo {
  const { year, weekNumber, weekKey } = getIsoWeekInfo(now);
  const seed = hashString(`frost-archery-weekly-${weekKey}`);
  const rand = seededRand(seed);

  const theme = EVENT_THEMES[seed % EVENT_THEMES.length];

  // Deterministically shuffle rival pool and pick 9 rivals with realistic ascending scores
  const pool = [...RIVAL_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  // Score tiers from approachable entry ranks up to grandmaster #1 (~18,000-24,000)
  const baseScores = [21800, 18400, 15200, 12600, 10200, 8100, 6200, 4400, 2600];
  const rivals: Omit<WeeklyRivalEntry, 'rank'>[] = baseScores.map((base, idx) => {
    const jitter = Math.round(((rand() - 0.5) * 950) / 25) * 25;
    const score = Math.max(1200, base + jitter);
    const r = pool[idx];
    return {
      id: `rival-${weekKey}-${idx}`,
      name: r.name,
      title: r.title,
      score,
      isPlayer: false,
    };
  });

  return {
    weekKey,
    weekNumber,
    year,
    eventName: theme.name,
    subtitle: theme.subtitle,
    resetIn: getTimeUntilWeeklyReset(now),
    rivals,
  };
}

export function buildWeeklyLeaderboard(
  playerScore: number,
  info: WeeklyTournamentInfo = getWeeklyTournamentInfo()
): { entries: WeeklyRivalEntry[]; playerRank: number; nextRivalGap: number | null } {
  const all: Omit<WeeklyRivalEntry, 'rank'>[] = [
    ...info.rivals,
    {
      id: 'player',
      name: 'You (Alpine Archer)',
      title: playerScore > 0 ? 'Weekly Best' : 'Unranked — Play to Enter',
      score: Math.max(0, Math.floor(playerScore)),
      isPlayer: true,
    },
  ];

  all.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.isPlayer ? -1 : 1;
  });

  const entries: WeeklyRivalEntry[] = all.map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }));

  const playerIdx = entries.findIndex((e) => e.isPlayer);
  const playerRank = playerIdx >= 0 ? entries[playerIdx].rank : entries.length;
  const nextRivalGap =
    playerIdx > 0 ? Math.max(1, entries[playerIdx - 1].score - entries[playerIdx].score + 1) : null;

  return { entries, playerRank, nextRivalGap };
}

export function getRankBadgeLabel(rank: number): string {
  if (rank === 1) return '🥇 #1 Frost Champion';
  if (rank === 2) return '🥈 #2 Silver Marksman';
  if (rank === 3) return '🥉 #3 Bronze Archer';
  if (rank <= 5) return `★ #${rank} Top 5 Finisher`;
  return `#${rank} Weekly Contender`;
}

export function loadWeeklyTournamentBest(weekKey: string): number {
  if (ytPlayables.isInPlayablesEnv()) return 0;
  try {
    const raw = window.localStorage.getItem(WEEKLY_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = parsed[weekKey];
    return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
  } catch {
    return 0;
  }
}

export function saveWeeklyTournamentBest(weekKey: string, score: number): void {
  if (ytPlayables.isInPlayablesEnv()) return;
  const cleanScore = Math.max(0, Math.floor(score));
  try {
    const raw = window.localStorage.getItem(WEEKLY_STORAGE_KEY);
    const parsed: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const prev = typeof parsed[weekKey] === 'number' ? parsed[weekKey] : 0;
    parsed[weekKey] = Math.max(prev, cleanScore);
    // Prune to keep last 8 weeks only
    const keys = Object.keys(parsed).sort().reverse().slice(0, 8);
    const trimmed: Record<string, number> = {};
    for (const k of keys) trimmed[k] = parsed[k];
    window.localStorage.setItem(WEEKLY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore sandboxed iframe localStorage errors (SaveProgress handles host storage)
  }
}

export function getTournamentWaveForElapsed(elapsedSeconds: number): number {
  if (elapsedSeconds >= 70) return 5; // Final 20s Aurora Frenzy
  if (elapsedSeconds >= 50) return 4;
  if (elapsedSeconds >= 32) return 3;
  if (elapsedSeconds >= 16) return 2;
  return 1;
}

export function getTournamentWaveConfig(wave: number): LevelConfig {
  const w = Math.max(1, Math.min(5, Math.floor(wave)));
  const t = (w - 1) / 4; // 0.0 -> 1.0
  const patterns: MovementPattern[] = ['slide', 'bob'];
  if (w >= 2) patterns.push('figure8');
  if (w >= 3) patterns.push('pendulum');
  if (w >= 4) patterns.push('erratic');

  return {
    level: w,
    title: w === 5 ? 'Tournament Final Frenzy' : `Tournament Wave ${w}`,
    chapter: 'Starlit Aurora',
    timeLimit: 90,
    targetScore: 999999,
    targetHits: 999,
    maxConcurrent: Math.min(8, 5 + Math.floor(w * 0.7)),
    spawnInterval: Math.max(0.48, 1.08 - t * 0.56),
    baseSpeed: 2.35 + t * 2.45,
    targetScale: Math.max(0.76, 0.98 - t * 0.2),
    minDepth: 15 + t * 3.5,
    maxDepth: 32 + t * 12,
    windBase: 1.2 + t * 2.8,
    windGust: 0.9 + t * 2.1,
    patterns,
    weights: {
      bullseye: Math.max(0.24, 0.36 - t * 0.1),
      snowman: Math.max(0.18, 0.24 - t * 0.05),
      crystal: 0.24 + t * 0.07,
      splitter: 0.16 + t * 0.08,
    },
    goldenChance: 0.24 + t * 0.12,
    timefreezeChance: 0.22 + t * 0.06,
  };
}

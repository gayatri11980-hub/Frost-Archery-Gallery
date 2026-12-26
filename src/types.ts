export type GameScreen = 'title' | 'playing' | 'paused' | 'levelclear' | 'gameover' | 'workshop' | 'daily' | 'tournament';

export type GameMode = 'campaign' | 'timeattack' | 'endurance' | 'endless' | 'daily' | 'tournament';

export type WeatherState = 'gentle_snow' | 'heavy_blizzard' | 'frosty_aurora';

export type WindIntensityPreset = 'gentle_breeze' | 'standard_gale' | 'extreme_blizzard';

export type DailyModifierId =
  | 'gale_wind'
  | 'golden_rush'
  | 'frost_frenzy'
  | 'aurora_precision'
  | 'blizzard_gauntlet'
  | 'combo_master';

export interface DailyChallengeDef {
  id: string;
  dateKey: string;
  slot: 0 | 1 | 2;
  tierLabel: 'Frost Trial' | 'Alpine Trial' | 'Summit Trial';
  title: string;
  description: string;
  goalSummary: string;
  modifier: DailyModifierId;
  modifierLabel: string;
  modifierIcon: string;
  crystalReward: number;
  weather: WeatherState;
  nightBlizzard: boolean;
  startExplosiveAmmo: number;
  startPiercingAmmo: number;
  scoreMultiplier: number;
  levelConfig: LevelConfig;
}

export type BowCarvingId =
  | 'classic_pine'
  | 'carved_birchwood'
  | 'burnished_walnut'
  | 'frost_inlaid_cedar'
  | 'nordic_oak'
  | 'frost_birch'
  | 'obsidian_cedar';
export type ArcherGloveId = 'alpine_leather' | 'crimson_mittens' | 'frosted_stag' | 'aurora_gauntlets';
export type BowstringId = 'hemp_twine' | 'ice_blue' | 'aurora_emerald' | 'golden_starlight';
export type ArrowTrailId = 'standard_frost' | 'peppermint_swirl' | 'golden_sparkle' | 'aurora_ribbon';
export type IcePlatformMode = 'stationary' | 'glide' | 'figure8' | 'drift_bob';

export type TargetKind =
  | 'bullseye'
  | 'snowman'
  | 'crystal'
  | 'golden'
  | 'rareGoldenFrost'
  | 'crystalMultiplier'
  | 'splitter'
  | 'splitterMini'
  | 'timefreeze';

export type MovementPattern = 'slide' | 'bob' | 'figure8' | 'pendulum' | 'erratic';

export type AlpineChapter =
  | 'Dawn Frost'
  | 'Glacier Noon'
  | 'Alpenglow Dusk'
  | 'Starlit Aurora'
  | 'Blizzard Summit';

export interface ArrowWindContext {
  windX: number;
  windGust: number;
  weatherIntensity: number; // 0 (calm/aurora) .. 0.35 (gentle snow) .. 1.0 (heavy/night blizzard)
  windIntensityMult: number; // 0.45 (Gentle Breeze), 1.0 (Standard Gale), 1.85 (Extreme Blizzard)
}

export interface LevelConfig {
  level: number;
  title: string;
  chapter: AlpineChapter;
  isBossLevel?: boolean;
  timeLimit: number;
  targetScore: number;
  targetHits: number;
  maxConcurrent: number;
  spawnInterval: number;
  baseSpeed: number;
  targetScale: number;
  minDepth: number;
  maxDepth: number;
  windBase: number;
  windGust: number;
  patterns: MovementPattern[];
  weights: {
    bullseye: number;
    snowman: number;
    crystal: number;
    splitter: number;
  };
  goldenChance: number;
  timefreezeChance: number;
}

export interface SaveProgress {
  schemaVersion: number;
  unlockedLevel: number;
  currentLevel: number;
  bestScore: number;
  levelStars: Record<number, number>;
  timeAttackBest: number;
  enduranceBest: number;
  endlessBest: number;
  equippedCarving: BowCarvingId;
  equippedGlove: ArcherGloveId;
  equippedString: BowstringId;
  equippedTrail: ArrowTrailId;
  bestBullseyeStreak: number;
  movingIcePlatform: boolean;
  frostCrystals: number;
  dailyCompleted: Record<string, string[]>;
  purchasedItems: string[];
  windIntensity: WindIntensityPreset;
  tournamentWeeklyBest: Record<string, number>;
}

export type ArrowType = 'standard' | 'explosive' | 'piercing' | 'fire' | 'lightning';

export interface ArrowInventory {
  explosive: number;
  piercing: number;
  fire: number;
  lightning: number;
}

export interface GameStateSnapshot {
  screen: 'title' | 'playing' | 'gameover';
  mode: GameScreen;
  gameMode: GameMode;
  weather: WeatherState;
  windIntensity: WindIntensityPreset;
  windIntensityMult: number;
  auroraRibbonOpacity: number;
  auroraPulse: number;
  auroraHueShift: number;
  level: number;
  maxLevels: number;
  chapter: AlpineChapter;
  isBossLevel: boolean;
  bossActive: boolean;
  bossHp: number;
  bossMaxHp: number;
  bossShieldActive: boolean;
  bossIncomingSnowballs: number;
  nightBlizzard: boolean;
  timeFreezeLeft: number;
  bonusWaveActive: boolean;
  bonusWaveLeft: number;
  crystalMultiplier: number;
  crystalMultiplierLeft: number;
  score: number;
  bestScore: number;
  timeAttackBest: number;
  enduranceBest: number;
  endlessBest: number;
  endlessWave: number;
  tournamentWeekKey: string;
  tournamentBest: number;
  tournamentRank: number;
  tournamentWave: number;
  frostCrystals: number;
  dailyDate: string;
  dailyCompletedCount: number;
  activeDailyId: string | null;
  activeDailyModifier: DailyModifierId | null;
  targetScore: number;
  hits: number;
  targetHits: number;
  shots: number;
  combo: number;
  bestCombo: number;
  bullseyeStreak: number;
  bestBullseyeStreak: number;
  timeLeft: number;
  enduranceElapsed: number;
  enduranceSpeedMult: number;
  wind: number;
  windGust: number;
  windPanX: number;
  windAudioLevel: number;
  arrowWhistleLevel: number;
  iceCrackCount: number;
  movingIcePlatform: boolean;
  icePlatformMode: IcePlatformMode;
  icePlatformPos: { x: number; y: number; z: number };
  charge: number;
  arrowType: ArrowType;
  arrowAmmo: ArrowInventory;
  equippedCarving: BowCarvingId;
  equippedGlove: ArcherGloveId;
  equippedString: BowstringId;
  equippedTrail: ArrowTrailId;
  lives: number;
  maxLives: number;
  misses: number;
  maxMisses: number;
  frostVignetteIntensity: number;
  breathActivePuffs: number;
  activeFrostRunes: number;
  activeShieldedTargets: number;
  runeBurstsTriggered: number;
  reverbActive: boolean;
  activeRigCount: number;
  targetsOnRigs: number;
  player: { aimX: number; aimY: number; drawing: boolean };
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startLevel(level: number): void;
  startMode(mode: GameMode): void;
  setWeather(weather: WeatherState, instant?: boolean): void;
  setBlizzardMode(enabled: boolean): void;
  setWindIntensity?(preset: WindIntensityPreset): void;
  setMovingIcePlatform?(enabled: boolean): void;
  setIcePlatformMode?(mode: IcePlatformMode): void;
  equipGlove?(id: ArcherGloveId): void;
  equipCarving?(id: BowCarvingId): void;
  setBullseyeStreak?(streak: number): void;
  triggerBonusWave?(): void;
  openWorkshop?(): void;
  openDailyBoard?(): void;
  openTournamentBoard?(): void;
  startTournament?(): void;
  startDailyChallenge?(slot: 0 | 1 | 2): void;
  selectArrowType?(type: ArrowType): void;
  grantSpecialArrows?(explosive: number, piercing: number, fire?: number, lightning?: number): void;
  spawnSpecialTarget?(kind: 'splitter' | 'timefreeze' | 'rareGoldenFrost' | 'crystalMultiplier'): void;
  spawnFrostRuneTarget?(): void;
  spawnShieldedTarget?(): void;
  triggerIceCrack?(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}

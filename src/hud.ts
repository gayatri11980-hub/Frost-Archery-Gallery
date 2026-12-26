import {
  ARCHER_GLOVES,
  ARROW_TRAILS,
  BOWSTRINGS,
  BOW_CARVINGS,
  UnlockedSkinNotification,
  getTotalStars,
} from './customisation';
import { getDailyChallenges, getDailyCompletedCount, getTimeUntilDailyRefresh, getTodayDateKey, isDailyChallengeCompleted } from './daily';
import { CHAPTER_ORDER, TOTAL_LEVELS, getDifficultyTierLabel, isBossLevelNumber } from './levels';
import { isTouchMode } from './platform';
import {
  buildWeeklyLeaderboard,
  getRankBadgeLabel,
  getWeeklyTournamentInfo,
  loadWeeklyTournamentBest,
} from './tournament';
import { ytPlayables } from './ytPlayables';
import {
  ArcherGloveId,
  ArrowInventory,
  ArrowTrailId,
  ArrowType,
  BowCarvingId,
  BowstringId,
  DailyChallengeDef,
  GameMode,
  GameScreen,
  IcePlatformMode,
  LevelConfig,
  SaveProgress,
  WeatherState,
  WindIntensityPreset,
} from './types';

export interface HudCallbacks {
  onStartContinue: () => void;
  onStartMode: (mode: GameMode) => void;
  onSelectLevel: (level: number) => void;
  onNextLevel: () => void;
  onReplay: () => void;
  onMainMenu: () => void;
  onPause: () => void;
  onResume: () => void;
  onToggleMute: () => void;
  onToggleBlizzard: () => void;
  onToggleIcePlatform: () => void;
  onSelectWindIntensity: (preset: WindIntensityPreset) => void;
  onSelectArrow: (type: ArrowType) => void;
  onOpenWorkshop: () => void;
  onCloseWorkshop: () => void;
  onWorkshopTabChange: (tab: WorkshopTab) => void;
  onOpenDailyBoard: () => void;
  onCloseDailyBoard: () => void;
  onStartDailyChallenge: (challenge: DailyChallengeDef) => void;
  onOpenTournamentBoard: () => void;
  onCloseTournamentBoard: () => void;
  onStartTournament: () => void;
  onEquipCarving: (id: BowCarvingId) => void;
  onEquipGlove: (id: ArcherGloveId) => void;
  onEquipString: (id: BowstringId) => void;
  onEquipTrail: (id: ArrowTrailId) => void;
  onUnlockWithCrystals: (
    itemKey: string,
    cost: number,
    category: 'carving' | 'glove' | 'string' | 'trail',
    id: string
  ) => void;
  onWorkshopRewardAd: () => void;
  onResultRewardAd: () => void;
}

interface ActivePopup {
  el: HTMLDivElement;
  x: number;
  y: number;
  age: number;
  duration: number;
}

export type WorkshopTab = 'carvings' | 'gloves' | 'strings' | 'trails';

export class AlpineHud {
  private canvas: HTMLCanvasElement;
  private hudEl: HTMLElement;
  private reticleEl: HTMLElement;
  private reticleOuter: SVGCircleElement;
  private reticleCharge: SVGCircleElement;
  private reticleWindDot: SVGCircleElement;
  private reticleDriftLine: SVGLineElement;
  private popupLayer: HTMLElement;
  private unlockToastEl: HTMLElement;
  private unlockToastSwatchEl: HTMLElement;
  private unlockToastEyebrowEl: HTMLElement;
  private unlockToastTitleEl: HTMLElement;
  private unlockToastSubEl: HTMLElement;
  private unlockToastQueue: UnlockedSkinNotification[] = [];
  private unlockToastTimer = 0;
  private frostVignetteEl: HTMLElement;
  private snowballImpactEl: HTMLElement;
  private snowballImpactAlpha = 0;
  private bossHudEl: HTMLElement;
  private bossNameEl: HTMLElement;
  private bossHpTextEl: HTMLElement;
  private bossHpBarEl: HTMLElement;
  private bossAlertEl: HTMLElement;
  private levelIntroBannerEl: HTMLElement;
  private levelIntroEyebrowEl: HTMLElement;
  private levelIntroTitleEl: HTMLElement;
  private levelIntroMetaEl: HTMLElement;
  private levelIntroTimer = 0;
  private edgeFrostGlowEl: HTMLElement;
  private edgeFrostCrystalsCanvas: HTMLCanvasElement;
  private edgeFrostCriticalEl: HTMLElement;
  private curFrostVignette = 0;
  private curCriticalVignette = 0;
  private frostPulseClock = 0;

  private levelEl: HTMLElement;
  private chapterEl: HTMLElement;
  private weatherBadgeEl: HTMLElement;
  private platformBadgeEl: HTMLElement;
  private blizzardBadgeEl: HTMLElement;
  private bonusWaveBadgeEl: HTMLElement;
  private modifierBadgeEl: HTMLElement;
  private livesRowEl: HTMLElement;
  private livesHeartsEl: HTMLElement;
  private speedTagEl: HTMLElement;
  private objTextEl: HTMLElement;
  private objTrackEl: HTMLElement;
  private objHitsEl: HTMLElement;
  private objScoreEl: HTMLElement;
  private objBarEl: HTMLElement;
  private timerLabelEl: HTMLElement;
  private timerEl: HTMLElement;
  private windLabelEl: HTMLElement;
  private windArrowWrapEl: HTMLElement;
  private windEl: HTMLElement;
  private windArrowSvg: SVGElement;
  private scoreEl: HTMLElement;
  private bestEl: HTMLElement;
  private comboEl: HTMLElement;
  private bullseyeStreakEl: HTMLElement;
  private crystalMultEl: HTMLElement;
  private muteBtn: HTMLButtonElement;
  private hintEl: HTMLElement;
  private quiverStandardBtn: HTMLButtonElement;
  private quiverExplosiveBtn: HTMLButtonElement;
  private quiverPiercingBtn: HTMLButtonElement;
  private quiverFireBtn: HTMLButtonElement;
  private quiverLightningBtn: HTMLButtonElement;
  private ammoExplosiveEl: HTMLElement;
  private ammoPiercingEl: HTMLElement;
  private ammoFireEl: HTMLElement;
  private ammoLightningEl: HTMLElement;

  private titleScreen: HTMLElement;
  private workshopScreen: HTMLElement;
  private dailyScreen: HTMLElement;
  private tournamentScreen: HTMLElement;
  private levelsScreen: HTMLElement;
  private pauseScreen: HTMLElement;
  private resultScreen: HTMLElement;

  private titleUnlockedEl: HTMLElement;
  private titleStarsEl: HTMLElement;
  private titleCrystalsEl: HTMLElement;
  private titleBestEl: HTMLElement;
  private titleTournamentMetaEl: HTMLElement;
  private titleEndlessMetaEl: HTMLElement;
  private titleTimeAttackMetaEl: HTMLElement;
  private titleEnduranceMetaEl: HTMLElement;
  private titleDailyMetaEl: HTMLElement;
  private startBtn: HTMLButtonElement;
  private platformTitleBtn: HTMLButtonElement;
  private platformPauseBtn: HTMLButtonElement;
  private blizzardTitleBtn: HTMLButtonElement;
  private blizzardLevelsBtn: HTMLButtonElement;
  private windPresetBtns: HTMLButtonElement[];
  private titleControlsEl: HTMLElement;
  private levelGridEl: HTMLElement;
  private pauseSubtitleEl: HTMLElement;

  private dailyRefreshNoteEl: HTMLElement;
  private dailyCrystalBalanceEl: HTMLElement;
  private dailyListEl: HTMLElement;

  private tournamentWeekNoteEl: HTMLElement;
  private tournamentEventNameEl: HTMLElement;
  private tournamentEventSubEl: HTMLElement;
  private tournamentRankBadgeEl: HTMLElement;
  private tournamentBestLabelEl: HTMLElement;
  private tournamentLeaderboardEl: HTMLElement;

  private workshopStarsSummaryEl: HTMLElement;
  private workshopListEl: HTMLElement;
  private workshopTabBtns: HTMLButtonElement[];
  private activeWorkshopTab: WorkshopTab = 'carvings';
  private lastProgress: SaveProgress | null = null;

  private resultEyebrowEl: HTMLElement;
  private resultTitleEl: HTMLElement;
  private resultStarsEl: HTMLElement;
  private resultUnlockBannerEl: HTMLElement;
  private resultLeaderboardEl: HTMLElement;
  private resScoreEl: HTMLElement;
  private resHitsEl: HTMLElement;
  private resComboEl: HTMLElement;
  private resAccEl: HTMLElement;
  private nextLevelBtn: HTMLButtonElement;
  private resLevelsBtn: HTMLButtonElement;
  private resDailyBtn: HTMLButtonElement;
  private resTournamentBtn: HTMLButtonElement;
  private workshopRewardAdBtn: HTMLButtonElement;
  private workshopAdNoticeEl: HTMLElement;
  private resultRewardAdBtn: HTMLButtonElement;
  private resultAdNoticeEl: HTMLElement;

  private callbacks: HudCallbacks;
  private popups: ActivePopup[] = [];
  private levelSelectReturnScreen: GameScreen = 'title';
  private blizzardEnabled = false;
  private windPreset: WindIntensityPreset = 'standard_gale';

  constructor(canvas: HTMLCanvasElement, callbacks: HudCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.hudEl = document.getElementById('hud')!;
    this.reticleEl = document.getElementById('reticle')!;
    this.reticleOuter = document.getElementById('reticle-outer') as unknown as SVGCircleElement;
    this.reticleCharge = document.getElementById('reticle-charge') as unknown as SVGCircleElement;
    this.reticleWindDot = document.getElementById('reticle-wind-dot') as unknown as SVGCircleElement;
    this.reticleDriftLine = document.getElementById('reticle-drift-line') as unknown as SVGLineElement;
    this.popupLayer = document.getElementById('popup-layer')!;
    this.unlockToastEl = document.getElementById('unlock-toast')!;
    this.unlockToastSwatchEl = document.getElementById('unlock-toast-swatch')!;
    this.unlockToastEyebrowEl = document.getElementById('unlock-toast-eyebrow')!;
    this.unlockToastTitleEl = document.getElementById('unlock-toast-title')!;
    this.unlockToastSubEl = document.getElementById('unlock-toast-sub')!;
    this.frostVignetteEl = document.getElementById('frost-vignette')!;
    this.snowballImpactEl = document.getElementById('snowball-impact-flash')!;
    this.bossHudEl = document.getElementById('boss-hud')!;
    this.bossNameEl = document.getElementById('boss-hud-name')!;
    this.bossHpTextEl = document.getElementById('boss-hud-hp')!;
    this.bossHpBarEl = document.getElementById('boss-hp-bar')!;
    this.bossAlertEl = document.getElementById('boss-alert-pill')!;
    this.levelIntroBannerEl = document.getElementById('level-intro-banner')!;
    this.levelIntroEyebrowEl = document.getElementById('level-intro-eyebrow')!;
    this.levelIntroTitleEl = document.getElementById('level-intro-title')!;
    this.levelIntroMetaEl = document.getElementById('level-intro-meta')!;
    this.edgeFrostGlowEl = document.getElementById('edge-frost-glow')!;
    this.edgeFrostCrystalsCanvas = document.getElementById('edge-frost-crystals') as HTMLCanvasElement;
    this.edgeFrostCriticalEl = document.getElementById('edge-frost-critical')!;

    this.levelEl = document.getElementById('hud-level')!;
    this.chapterEl = document.getElementById('hud-chapter')!;
    this.weatherBadgeEl = document.getElementById('hud-weather-badge')!;
    this.platformBadgeEl = document.getElementById('hud-platform-badge')!;
    this.blizzardBadgeEl = document.getElementById('hud-blizzard-badge')!;
    this.bonusWaveBadgeEl = document.getElementById('hud-bonus-wave-badge')!;
    this.modifierBadgeEl = document.getElementById('hud-modifier-badge')!;
    this.livesRowEl = document.getElementById('hud-lives-row')!;
    this.livesHeartsEl = document.getElementById('hud-lives-hearts')!;
    this.speedTagEl = document.getElementById('hud-speed-tag')!;
    this.objTextEl = document.getElementById('hud-obj-text')!;
    this.objTrackEl = document.getElementById('hud-obj-track')!;
    this.objHitsEl = document.getElementById('hud-obj-hits')!;
    this.objScoreEl = document.getElementById('hud-obj-score')!;
    this.objBarEl = document.getElementById('hud-obj-bar')!;
    this.timerLabelEl = document.getElementById('hud-timer-label')!;
    this.timerEl = document.getElementById('hud-timer')!;
    this.windLabelEl = document.getElementById('hud-wind-label')!;
    this.windArrowWrapEl = document.getElementById('wind-arrow-wrap')!;
    this.windEl = document.getElementById('hud-wind')!;
    this.windArrowSvg = document.getElementById('wind-arrow-svg') as unknown as SVGElement;
    this.scoreEl = document.getElementById('hud-score')!;
    this.bestEl = document.getElementById('hud-best')!;
    this.comboEl = document.getElementById('hud-combo')!;
    this.bullseyeStreakEl = document.getElementById('hud-bullseye-streak')!;
    this.crystalMultEl = document.getElementById('hud-crystal-mult')!;
    this.muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
    this.hintEl = document.getElementById('hud-hint')!;
    this.quiverStandardBtn = document.getElementById('quiver-standard') as HTMLButtonElement;
    this.quiverExplosiveBtn = document.getElementById('quiver-explosive') as HTMLButtonElement;
    this.quiverPiercingBtn = document.getElementById('quiver-piercing') as HTMLButtonElement;
    this.quiverFireBtn = document.getElementById('quiver-fire') as HTMLButtonElement;
    this.quiverLightningBtn = document.getElementById('quiver-lightning') as HTMLButtonElement;
    this.ammoExplosiveEl = document.getElementById('ammo-explosive')!;
    this.ammoPiercingEl = document.getElementById('ammo-piercing')!;
    this.ammoFireEl = document.getElementById('ammo-fire')!;
    this.ammoLightningEl = document.getElementById('ammo-lightning')!;

    this.titleScreen = document.getElementById('screen-title')!;
    this.workshopScreen = document.getElementById('screen-workshop')!;
    this.dailyScreen = document.getElementById('screen-daily')!;
    this.tournamentScreen = document.getElementById('screen-tournament')!;
    this.levelsScreen = document.getElementById('screen-levels')!;
    this.pauseScreen = document.getElementById('screen-pause')!;
    this.resultScreen = document.getElementById('screen-result')!;

    this.titleUnlockedEl = document.getElementById('title-unlocked')!;
    this.titleStarsEl = document.getElementById('title-stars')!;
    this.titleCrystalsEl = document.getElementById('title-crystals')!;
    this.titleBestEl = document.getElementById('title-best')!;
    this.titleTournamentMetaEl = document.getElementById('title-tournament-meta')!;
    this.titleEndlessMetaEl = document.getElementById('title-endless-meta')!;
    this.titleTimeAttackMetaEl = document.getElementById('title-timeattack-meta')!;
    this.titleEnduranceMetaEl = document.getElementById('title-endurance-meta')!;
    this.titleDailyMetaEl = document.getElementById('title-daily-meta')!;
    this.startBtn = document.getElementById('btn-start') as HTMLButtonElement;
    this.platformTitleBtn = document.getElementById('btn-platform-title') as HTMLButtonElement;
    this.platformPauseBtn = document.getElementById('btn-platform-pause') as HTMLButtonElement;
    this.blizzardTitleBtn = document.getElementById('btn-blizzard-title') as HTMLButtonElement;
    this.blizzardLevelsBtn = document.getElementById('btn-blizzard-levels') as HTMLButtonElement;
    this.windPresetBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.wind-preset-btn'));
    this.titleControlsEl = document.getElementById('title-controls')!;
    this.levelGridEl = document.getElementById('level-grid')!;
    this.pauseSubtitleEl = document.getElementById('pause-subtitle')!;

    this.dailyRefreshNoteEl = document.getElementById('daily-refresh-note')!;
    this.dailyCrystalBalanceEl = document.getElementById('daily-crystal-balance')!;
    this.dailyListEl = document.getElementById('daily-list')!;

    this.tournamentWeekNoteEl = document.getElementById('tournament-week-note')!;
    this.tournamentEventNameEl = document.getElementById('tournament-event-name')!;
    this.tournamentEventSubEl = document.getElementById('tournament-event-sub')!;
    this.tournamentRankBadgeEl = document.getElementById('tournament-rank-badge')!;
    this.tournamentBestLabelEl = document.getElementById('tournament-best-label')!;
    this.tournamentLeaderboardEl = document.getElementById('tournament-leaderboard')!;

    this.workshopStarsSummaryEl = document.getElementById('workshop-stars-summary')!;
    this.workshopListEl = document.getElementById('workshop-list')!;
    this.workshopTabBtns = [
      document.getElementById('tab-carvings') as HTMLButtonElement,
      document.getElementById('tab-gloves') as HTMLButtonElement,
      document.getElementById('tab-strings') as HTMLButtonElement,
      document.getElementById('tab-trails') as HTMLButtonElement,
    ];

    this.resultEyebrowEl = document.getElementById('result-eyebrow')!;
    this.resultTitleEl = document.getElementById('result-title')!;
    this.resultStarsEl = document.getElementById('result-stars')!;
    this.resultUnlockBannerEl = document.getElementById('result-unlock-banner')!;
    this.resultLeaderboardEl = document.getElementById('result-leaderboard')!;
    this.resScoreEl = document.getElementById('res-score')!;
    this.resHitsEl = document.getElementById('res-hits')!;
    this.resComboEl = document.getElementById('res-combo')!;
    this.resAccEl = document.getElementById('res-accuracy')!;
    this.nextLevelBtn = document.getElementById('btn-next-level') as HTMLButtonElement;
    this.resLevelsBtn = document.getElementById('btn-res-levels') as HTMLButtonElement;
    this.resDailyBtn = document.getElementById('btn-res-daily') as HTMLButtonElement;
    this.resTournamentBtn = document.getElementById('btn-res-tournament') as HTMLButtonElement;
    this.workshopRewardAdBtn = document.getElementById('btn-workshop-reward-ad') as HTMLButtonElement;
    this.workshopAdNoticeEl = document.getElementById('workshop-ad-notice')!;
    this.resultRewardAdBtn = document.getElementById('btn-result-reward-ad') as HTMLButtonElement;
    this.resultAdNoticeEl = document.getElementById('result-ad-notice')!;

    this.paintFrostCrystalOverlay();
    this.bindButtons();
    this.refreshControlCopy();
  }

  private paintFrostCrystalOverlay(): void {
    const canvas = this.edgeFrostCrystalsCanvas;
    const w = 1024;
    const h = 576;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);

    // Deterministic pseudo-random generator for delicate crystalline frost ferns
    let seed = 918273;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const drawCrystalBranch = (
      x: number,
      y: number,
      angle: number,
      length: number,
      width: number,
      depth: number
    ) => {
      if (depth <= 0 || length < 5) return;
      const ex = x + Math.cos(angle) * length;
      const ey = y + Math.sin(angle) * length;

      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.lineWidth = width;
      ctx.strokeStyle =
        depth >= 3
          ? 'rgba(218, 245, 255, 0.34)'
          : depth === 2
          ? 'rgba(195, 236, 255, 0.25)'
          : 'rgba(175, 228, 255, 0.16)';
      ctx.stroke();

      // Side crystalline needles at 52–62 degrees (classic ice dendrite geometry)
      const subSteps = depth >= 3 ? 4 : 3;
      for (let i = 1; i <= subSteps; i++) {
        const frac = i / (subSteps + 0.35);
        const bx = x + (ex - x) * frac;
        const by = y + (ey - y) * frac;
        const spread = 0.85 + rand() * 0.28;
        const childLen = length * (0.48 - frac * 0.18) * (0.85 + rand() * 0.3);
        drawCrystalBranch(bx, by, angle + spread, childLen, Math.max(0.6, width * 0.62), depth - 1);
        drawCrystalBranch(bx, by, angle - spread, childLen, Math.max(0.6, width * 0.62), depth - 1);
      }
    };

    ctx.lineCap = 'round';

    // 1. Soft icy rime cloud along corners and outer border
    const cornerSpots: [number, number, number][] = [
      [0, 0, 310],
      [w, 0, 310],
      [0, h, 310],
      [w, h, 310],
      [w * 0.5, 0, 190],
      [w * 0.5, h, 190],
      [0, h * 0.5, 190],
      [w, h * 0.5, 190],
    ];
    for (const [cx, cy, rad] of cornerSpots) {
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
      grad.addColorStop(0, 'rgba(210, 242, 255, 0.38)');
      grad.addColorStop(0.45, 'rgba(172, 224, 255, 0.16)');
      grad.addColorStop(1, 'rgba(150, 215, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Branching frost fern dendrites creeping inward from the 4 corners and perimeter
    const origins: { x: number; y: number; baseAngle: number; len: number }[] = [
      // Top-left corner
      { x: 0, y: 0, baseAngle: 0.45, len: 165 },
      { x: 0, y: 0, baseAngle: 0.92, len: 145 },
      { x: 95, y: 0, baseAngle: 1.25, len: 92 },
      { x: 0, y: 90, baseAngle: 0.22, len: 96 },
      // Top-right corner
      { x: w, y: 0, baseAngle: Math.PI - 0.45, len: 165 },
      { x: w, y: 0, baseAngle: Math.PI - 0.92, len: 145 },
      { x: w - 95, y: 0, baseAngle: Math.PI - 1.25, len: 92 },
      { x: w, y: 90, baseAngle: Math.PI - 0.22, len: 96 },
      // Bottom-left corner
      { x: 0, y: h, baseAngle: -0.45, len: 170 },
      { x: 0, y: h, baseAngle: -0.92, len: 148 },
      { x: 100, y: h, baseAngle: -1.28, len: 94 },
      { x: 0, y: h - 95, baseAngle: -0.22, len: 96 },
      // Bottom-right corner
      { x: w, y: h, baseAngle: -Math.PI + 0.45, len: 170 },
      { x: w, y: h, baseAngle: -Math.PI + 0.92, len: 148 },
      { x: w - 100, y: h, baseAngle: -Math.PI + 1.28, len: 94 },
      { x: w, y: h - 95, baseAngle: -Math.PI + 0.22, len: 96 },
      // Mid-edge delicate frost sprigs
      { x: w * 0.28, y: 0, baseAngle: Math.PI * 0.5 + 0.2, len: 64 },
      { x: w * 0.72, y: 0, baseAngle: Math.PI * 0.5 - 0.2, len: 64 },
      { x: w * 0.28, y: h, baseAngle: -Math.PI * 0.5 + 0.18, len: 64 },
      { x: w * 0.72, y: h, baseAngle: -Math.PI * 0.5 - 0.18, len: 64 },
      { x: 0, y: h * 0.48, baseAngle: 0.08, len: 74 },
      { x: w, y: h * 0.52, baseAngle: Math.PI - 0.08, len: 74 },
    ];

    for (const o of origins) {
      drawCrystalBranch(o.x, o.y, o.baseAngle + (rand() - 0.5) * 0.14, o.len, 2.1, 3);
    }

    // 3. Fine sparkling frost rime crystals scattered near the edges
    for (let i = 0; i < 420; i++) {
      const edgeSide = i % 4;
      let px = 0;
      let py = 0;
      const depth = Math.pow(rand(), 2.2) * 145;
      if (edgeSide === 0) {
        px = rand() * w;
        py = depth * 0.7;
      } else if (edgeSide === 1) {
        px = rand() * w;
        py = h - depth * 0.7;
      } else if (edgeSide === 2) {
        px = depth;
        py = rand() * h;
      } else {
        px = w - depth;
        py = rand() * h;
      }
      const r = 0.8 + rand() * 2.2;
      ctx.fillStyle = `rgba(225, 248, 255, ${(0.12 + rand() * 0.32).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Punch out a generous soft elliptical center mask so the aiming area stays 100% clear
    ctx.globalCompositeOperation = 'destination-out';
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(1.0, h / w);
    const clearGrad = ctx.createRadialGradient(0, 0, w * 0.28, 0, 0, w * 0.50);
    clearGrad.addColorStop(0, 'rgba(0,0,0,1)');
    clearGrad.addColorStop(0.68, 'rgba(0,0,0,0.94)');
    clearGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = clearGrad;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  }

  public updateFrostVignette(dt: number, targetFrost: number, targetCritical: number): number {
    const smooth = 1 - Math.exp(-dt * 3.8);
    this.curFrostVignette += (Math.max(0, Math.min(1, targetFrost)) - this.curFrostVignette) * smooth;
    this.curCriticalVignette += (Math.max(0, Math.min(1, targetCritical)) - this.curCriticalVignette) * smooth;

    if (this.curFrostVignette < 0.002 && targetFrost <= 0) this.curFrostVignette = 0;
    if (this.curCriticalVignette < 0.002 && targetCritical <= 0) this.curCriticalVignette = 0;

    this.frostPulseClock += dt;
    const critPulse = 0.78 + 0.22 * Math.sin(this.frostPulseClock * 5.2);

    const combinedFrost = Math.min(1, this.curFrostVignette + this.curCriticalVignette * 0.45);
    const glowOpacity = combinedFrost * 0.88;
    const crystalOpacity = Math.min(1, this.curFrostVignette * 0.85 + this.curCriticalVignette * 0.55);
    const critOpacity = this.curCriticalVignette * critPulse * 0.92;

    this.edgeFrostGlowEl.style.opacity = glowOpacity.toFixed(3);
    this.edgeFrostCrystalsCanvas.style.opacity = crystalOpacity.toFixed(3);
    this.edgeFrostCriticalEl.style.opacity = critOpacity.toFixed(3);

    return Math.round(Math.max(combinedFrost, critOpacity) * 1000) / 1000;
  }

  private bindButtons(): void {
    this.startBtn.addEventListener('click', () => this.callbacks.onStartContinue());
    document.getElementById('btn-mode-tournament')!.addEventListener('click', () => {
      this.callbacks.onOpenTournamentBoard();
    });
    document.getElementById('btn-tournament-close')!.addEventListener('click', () => {
      this.callbacks.onCloseTournamentBoard();
    });
    document.getElementById('btn-tournament-play')!.addEventListener('click', () => {
      this.callbacks.onStartTournament();
    });
    document.getElementById('btn-mode-endless')!.addEventListener('click', () => {
      this.callbacks.onStartMode('endless');
    });
    document.getElementById('btn-mode-timeattack')!.addEventListener('click', () => {
      this.callbacks.onStartMode('timeattack');
    });
    document.getElementById('btn-mode-endurance')!.addEventListener('click', () => {
      this.callbacks.onStartMode('endurance');
    });
    document.getElementById('btn-daily-board')!.addEventListener('click', () => {
      this.callbacks.onOpenDailyBoard();
    });
    document.getElementById('btn-daily-close')!.addEventListener('click', () => {
      this.callbacks.onCloseDailyBoard();
    });
    document.getElementById('btn-workshop')!.addEventListener('click', () => {
      this.callbacks.onOpenWorkshop();
    });
    document.getElementById('btn-workshop-close')!.addEventListener('click', () => {
      this.callbacks.onCloseWorkshop();
    });
    this.workshopRewardAdBtn.addEventListener('click', () => {
      this.callbacks.onWorkshopRewardAd();
    });
    this.resultRewardAdBtn.addEventListener('click', () => {
      this.callbacks.onResultRewardAd();
    });

    for (const tabBtn of this.workshopTabBtns) {
      tabBtn.addEventListener('click', () => {
        const tab = tabBtn.dataset.tab as WorkshopTab;
        if (!tab) return;
        this.activeWorkshopTab = tab;
        for (const b of this.workshopTabBtns) {
          b.classList.toggle('active', b === tabBtn);
        }
        this.callbacks.onWorkshopTabChange(tab);
        if (this.lastProgress) {
          this.renderWorkshopItems(this.lastProgress);
        }
      });
    }

    this.platformTitleBtn.addEventListener('click', () => this.callbacks.onToggleIcePlatform());
    this.platformPauseBtn.addEventListener('click', () => this.callbacks.onToggleIcePlatform());
    this.blizzardTitleBtn.addEventListener('click', () => this.callbacks.onToggleBlizzard());
    this.blizzardLevelsBtn.addEventListener('click', () => this.callbacks.onToggleBlizzard());
    for (const btn of this.windPresetBtns) {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.wind as WindIntensityPreset | undefined;
        if (preset) {
          this.callbacks.onSelectWindIntensity(preset);
        }
      });
    }
    document.getElementById('btn-levels')!.addEventListener('click', () => {
      this.openLevelSelect('title');
    });
    document.getElementById('btn-levels-close')!.addEventListener('click', () => {
      this.closeLevelSelect();
    });
    document.getElementById('btn-pause')!.addEventListener('click', () => this.callbacks.onPause());
    document.getElementById('btn-resume')!.addEventListener('click', () => this.callbacks.onResume());
    document.getElementById('btn-pause-retry')!.addEventListener('click', () => this.callbacks.onReplay());
    document.getElementById('btn-pause-menu')!.addEventListener('click', () => this.callbacks.onMainMenu());
    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.nextLevelBtn.addEventListener('click', () => this.callbacks.onNextLevel());
    document.getElementById('btn-retry')!.addEventListener('click', () => this.callbacks.onReplay());
    this.resLevelsBtn.addEventListener('click', () => {
      this.openLevelSelect('gameover');
    });
    this.resDailyBtn.addEventListener('click', () => {
      this.callbacks.onOpenDailyBoard();
    });
    this.resTournamentBtn.addEventListener('click', () => {
      this.callbacks.onOpenTournamentBoard();
    });
    document.getElementById('btn-res-menu')!.addEventListener('click', () => this.callbacks.onMainMenu());

    const bindQuiver = (btn: HTMLButtonElement, type: ArrowType): void => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectArrow(type);
      });
    };
    bindQuiver(this.quiverStandardBtn, 'standard');
    bindQuiver(this.quiverExplosiveBtn, 'explosive');
    bindQuiver(this.quiverPiercingBtn, 'piercing');
    bindQuiver(this.quiverFireBtn, 'fire');
    bindQuiver(this.quiverLightningBtn, 'lightning');
  }

  public getActiveWorkshopTab(): WorkshopTab {
    return this.activeWorkshopTab;
  }

  public syncIcePlatformUI(enabled: boolean): void {
    const label = enabled ? 'Ice Platform: ON' : 'Ice Platform: OFF';
    this.platformTitleBtn.classList.toggle('active', enabled);
    this.platformTitleBtn.setAttribute('aria-pressed', String(enabled));
    this.platformTitleBtn.textContent = label;

    this.platformPauseBtn.classList.toggle('active', enabled);
    this.platformPauseBtn.setAttribute('aria-pressed', String(enabled));
    this.platformPauseBtn.textContent = label;
  }

  public showSkinUnlockToast(item: UnlockedSkinNotification): void {
    this.unlockToastQueue.push(item);
    if (this.unlockToastTimer <= 0) {
      this.presentNextUnlockToast();
    }
  }

  private presentNextUnlockToast(): void {
    const next = this.unlockToastQueue.shift();
    if (!next) {
      this.unlockToastEl.classList.remove('visible');
      this.unlockToastTimer = 0;
      return;
    }
    this.unlockToastSwatchEl.style.background = `linear-gradient(135deg, ${next.swatchPrimary} 0%, ${next.swatchAccent} 100%)`;
    this.unlockToastEyebrowEl.textContent = `✦ ${next.categoryLabel}`;
    this.unlockToastTitleEl.textContent = next.name;
    this.unlockToastSubEl.textContent = next.milestoneText;
    this.unlockToastEl.classList.add('visible');
    this.unlockToastTimer = 4.2;
  }

  public syncWindIntensityUI(preset: WindIntensityPreset): void {
    this.windPreset = preset;
    for (const btn of this.windPresetBtns) {
      const isMatch = btn.dataset.wind === preset;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-pressed', String(isMatch));
    }
    this.windLabelEl.textContent =
      preset === 'gentle_breeze'
        ? 'Wind · Breeze'
        : preset === 'extreme_blizzard'
        ? 'Wind · Blizzard'
        : 'Wind · Gale';
  }

  public syncBlizzardUI(enabled: boolean): void {
    this.blizzardEnabled = enabled;
    this.blizzardTitleBtn.classList.toggle('active', enabled);
    this.blizzardTitleBtn.setAttribute('aria-pressed', String(enabled));
    this.blizzardTitleBtn.textContent = enabled ? 'Night Blizzard: ON' : 'Night Blizzard: OFF';

    this.blizzardLevelsBtn.classList.toggle('active', enabled);
    this.blizzardLevelsBtn.setAttribute('aria-pressed', String(enabled));
    this.blizzardLevelsBtn.textContent = enabled ? 'Night Blizzard: ON' : 'Night Blizzard: OFF';

    this.blizzardBadgeEl.classList.toggle('visible', enabled);
  }

  public syncModifierBadge(challenge: DailyChallengeDef | null): void {
    if (challenge) {
      this.modifierBadgeEl.textContent = `${challenge.modifierIcon} ${challenge.modifierLabel}`;
      this.modifierBadgeEl.classList.add('visible');
    } else {
      this.modifierBadgeEl.classList.remove('visible');
    }
  }

  public syncWeatherUI(weather: WeatherState): void {
    this.weatherBadgeEl.classList.remove('gentle_snow', 'heavy_blizzard', 'frosty_aurora');
    this.weatherBadgeEl.classList.add(weather);
    if (weather === 'heavy_blizzard') {
      this.weatherBadgeEl.textContent = '🌨 Heavy Blizzard';
    } else if (weather === 'frosty_aurora') {
      this.weatherBadgeEl.textContent = '✨ Frosty Aurora';
    } else {
      this.weatherBadgeEl.textContent = '❄ Gentle Snow';
    }
  }

  public syncQuiverUI(activeType: ArrowType, ammo: ArrowInventory): void {
    this.quiverStandardBtn.classList.toggle('active', activeType === 'standard');
    this.quiverExplosiveBtn.classList.toggle('active', activeType === 'explosive');
    this.quiverPiercingBtn.classList.toggle('active', activeType === 'piercing');
    this.quiverFireBtn.classList.toggle('active', activeType === 'fire');
    this.quiverLightningBtn.classList.toggle('active', activeType === 'lightning');

    this.quiverExplosiveBtn.classList.toggle('empty', ammo.explosive <= 0);
    this.quiverPiercingBtn.classList.toggle('empty', ammo.piercing <= 0);
    this.quiverFireBtn.classList.toggle('empty', ammo.fire <= 0);
    this.quiverLightningBtn.classList.toggle('empty', ammo.lightning <= 0);

    this.ammoExplosiveEl.textContent = String(ammo.explosive);
    this.ammoPiercingEl.textContent = String(ammo.piercing);
    this.ammoFireEl.textContent = String(ammo.fire);
    this.ammoLightningEl.textContent = String(ammo.lightning);
  }

  public refreshControlCopy(): void {
    if (isTouchMode()) {
      this.titleControlsEl.textContent = 'Drag Anywhere to Aim & Draw · Tap Quiver for Elemental Arrows';
      this.hintEl.textContent = 'Drag to Aim & Draw · Tap Quiver for Fire, Lightning, Frost Burst & Piercing';
    } else {
      this.titleControlsEl.textContent = 'Mouse / WASD to Aim · Click / Space to Shoot · 1–5 Elemental Arrows · M Audio';
      this.hintEl.textContent = 'Aim & Hold Click / Space to Shoot · 1–5, Q/E or Right-Click: Elemental Arrows · M Mute';
    }
  }

  public updateMuteIcon(muted: boolean): void {
    this.muteBtn.innerHTML = muted
      ? `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`
      : `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`;
  }

  private getEffectiveWeeklyBest(progress: SaveProgress, weekKey: string): number {
    const saved = progress.tournamentWeeklyBest?.[weekKey] ?? 0;
    const local = loadWeeklyTournamentBest(weekKey);
    return Math.max(saved, local);
  }

  public syncProgressUI(progress: SaveProgress): void {
    this.lastProgress = progress;
    this.syncWindIntensityUI(progress.windIntensity);
    this.syncIcePlatformUI(progress.movingIcePlatform);
    const totalStars = getTotalStars(progress);
    const dateKey = getTodayDateKey();
    const dailyDone = getDailyCompletedCount(progress, dateKey);
    const tourInfo = getWeeklyTournamentInfo();
    const weeklyBest = this.getEffectiveWeeklyBest(progress, tourInfo.weekKey);
    const lb = buildWeeklyLeaderboard(weeklyBest, tourInfo);

    this.titleUnlockedEl.textContent = `Level ${progress.unlockedLevel} / ${TOTAL_LEVELS}`;
    this.titleStarsEl.textContent = `★ ${totalStars}`;
    this.titleCrystalsEl.textContent = `💎 ${ytPlayables.formatNumber(progress.frostCrystals)}`;
    this.titleBestEl.textContent = ytPlayables.formatNumber(progress.bestScore);
    this.startBtn.textContent =
      progress.currentLevel > 1 ? `Play Level ${progress.currentLevel}` : 'Play Level 1';

    this.titleTournamentMetaEl.textContent =
      weeklyBest > 0
        ? `Week ${tourInfo.weekNumber} · Rank #${lb.playerRank} · Best ${ytPlayables.formatNumber(weeklyBest)}`
        : `Week ${tourInfo.weekNumber} · ${tourInfo.eventName} · 90s`;
    this.titleEndlessMetaEl.textContent =
      progress.endlessBest > 0
        ? `3 Misses · Best: ${ytPlayables.formatNumber(progress.endlessBest)}`
        : '3 Misses · Escalating Speed & Wind';
    this.titleTimeAttackMetaEl.textContent =
      progress.timeAttackBest > 0
        ? `45s Rapid Waves · Best: ${ytPlayables.formatNumber(progress.timeAttackBest)}`
        : '45s Rapid Waves · +Time on Bullseyes';
    this.titleEnduranceMetaEl.textContent =
      progress.enduranceBest > 0
        ? `5 Lives · Best: ${ytPlayables.formatNumber(progress.enduranceBest)}`
        : '5 Lives · Escalating Moving Targets';
    this.titleDailyMetaEl.textContent =
      dailyDone >= 3
        ? '3/3 Claimed · Replay'
        : `${dailyDone}/3 Today · +80 💎`;

    this.workshopStarsSummaryEl.textContent = `Stars: ★ ${totalStars} / ${TOTAL_LEVELS * 3} · 🎯 Best Bullseye Streak: ${progress.bestBullseyeStreak ?? 0} · 💎 ${progress.frostCrystals}`;
    this.buildLevelGrid(progress);
    this.renderWorkshopItems(progress);
    this.renderDailyBoard(progress);
    this.renderTournamentBoard(progress);
  }

  public renderTournamentBoard(progress: SaveProgress): void {
    const info = getWeeklyTournamentInfo();
    const weeklyBest = this.getEffectiveWeeklyBest(progress, info.weekKey);
    const { entries, playerRank, nextRivalGap } = buildWeeklyLeaderboard(weeklyBest, info);

    this.tournamentWeekNoteEl.textContent = `Week ${info.weekNumber}, ${info.year} (${info.weekKey}) · Resets in ${info.resetIn}`;
    this.tournamentEventNameEl.textContent = info.eventName;
    this.tournamentEventSubEl.textContent = info.subtitle;
    this.tournamentRankBadgeEl.textContent = getRankBadgeLabel(playerRank);
    this.tournamentBestLabelEl.textContent =
      nextRivalGap !== null
        ? `Your Best: ${ytPlayables.formatNumber(weeklyBest)} · +${ytPlayables.formatNumber(nextRivalGap)} for #${playerRank - 1}`
        : `Your Best: ${ytPlayables.formatNumber(weeklyBest)} · Leading the Gallery!`;

    this.tournamentLeaderboardEl.innerHTML = '';
    for (const entry of entries) {
      const row = document.createElement('div');
      const topClass = entry.rank === 1 ? ' top1' : entry.rank === 2 ? ' top2' : entry.rank === 3 ? ' top3' : '';
      row.className = 'lb-row' + (entry.isPlayer ? ' player' : '') + topClass;
      const medal = entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`;
      row.innerHTML = `
        <div class="lb-left">
          <span class="lb-rank">${medal}</span>
          <div class="lb-name-col">
            <span class="lb-name">${entry.name}</span>
            <span class="lb-title">${entry.title}</span>
          </div>
        </div>
        <span class="lb-score">${ytPlayables.formatNumber(entry.score)}</span>
      `;
      this.tournamentLeaderboardEl.appendChild(row);
    }
  }

  public renderDailyBoard(progress: SaveProgress): void {
    const dateKey = getTodayDateKey();
    const challenges = getDailyChallenges(dateKey);
    const resetIn = getTimeUntilDailyRefresh();

    this.dailyRefreshNoteEl.textContent = `${dateKey} · Refreshes daily (resets in ${resetIn})`;
    this.dailyCrystalBalanceEl.textContent = ytPlayables.formatNumber(progress.frostCrystals);
    this.dailyListEl.innerHTML = '';

    for (const ch of challenges) {
      const completed = isDailyChallengeCompleted(progress, ch.id, dateKey);
      const card = document.createElement('div');
      card.className = 'daily-card' + (completed ? ' completed' : '');

      const rewardHtml = completed
        ? `<span class="daily-claimed-badge">✓ Claimed (+${ch.crystalReward} 💎)</span>`
        : `<span class="daily-reward-badge">+${ch.crystalReward} 💎 Crystals</span>`;

      card.innerHTML = `
        <div class="daily-card-main">
          <div class="daily-card-top">
            <span class="daily-tier-pill">${ch.tierLabel}</span>
            <span class="daily-mod-pill">${ch.modifierIcon} ${ch.modifierLabel}</span>
          </div>
          <div class="daily-card-title">${ch.title}</div>
          <div class="daily-card-desc">${ch.description}</div>
          <div class="daily-card-goal">Goal: ${ch.goalSummary}</div>
        </div>
        <div class="daily-card-side">
          ${rewardHtml}
          <button class="btn ${completed ? 'btn-secondary' : 'btn-primary'} daily-play-btn">${completed ? 'Replay' : 'Play'}</button>
        </div>
      `;

      const playBtn = card.querySelector('.daily-play-btn') as HTMLButtonElement;
      playBtn.addEventListener('click', () => {
        this.callbacks.onStartDailyChallenge(ch);
      });
      this.dailyListEl.appendChild(card);
    }
  }

  private renderWorkshopItems(progress: SaveProgress): void {
    this.workshopListEl.innerHTML = '';

    const appendCard = (
      itemKey: string,
      category: 'carving' | 'glove' | 'string' | 'trail',
      id: string,
      name: string,
      subtitle: string,
      swatchA: string,
      swatchB: string,
      unlocked: boolean,
      equipped: boolean,
      crystalCost: number,
      reqText: string,
      progText: string,
      onEquip: () => void
    ) => {
      const canBuy = !unlocked && crystalCost > 0 && progress.frostCrystals >= crystalCost;
      const btn = document.createElement('button');
      btn.className =
        'workshop-item' +
        (equipped ? ' equipped' : '') +
        (!unlocked && !canBuy ? ' locked' : '') +
        (canBuy ? ' crystal-buyable' : '');
      btn.disabled = !unlocked && !canBuy;

      const statusText = equipped
        ? 'Equipped'
        : unlocked
        ? 'Equip'
        : canBuy
        ? `Unlock ${crystalCost} 💎`
        : `🔒 ${progText}`;
      const reqHtml = unlocked
        ? ''
        : `<span class="workshop-item-req">${reqText} (${progText}) or ${crystalCost} 💎</span>`;

      btn.innerHTML = `
        <div class="workshop-item-left">
          <span class="workshop-swatch" style="background: linear-gradient(135deg, ${swatchA} 0%, ${swatchB} 100%);"></span>
          <div class="workshop-item-info">
            <span class="workshop-item-name">${name}</span>
            <span class="workshop-item-desc">${subtitle}</span>
            ${reqHtml}
          </div>
        </div>
        <span class="workshop-status">${statusText}</span>
      `;
      if (unlocked) {
        btn.addEventListener('click', onEquip);
      } else if (canBuy) {
        btn.addEventListener('click', () => {
          this.callbacks.onUnlockWithCrystals(itemKey, crystalCost, category, id);
        });
      }
      this.workshopListEl.appendChild(btn);
    };

    if (this.activeWorkshopTab === 'carvings') {
      for (const item of BOW_CARVINGS) {
        appendCard(
          `carving:${item.id}`,
          'carving',
          item.id,
          item.name,
          item.subtitle,
          item.swatchPrimary,
          item.swatchAccent,
          item.isUnlocked(progress),
          progress.equippedCarving === item.id,
          item.crystalCost,
          item.requirementText,
          item.getProgressText(progress),
          () => this.callbacks.onEquipCarving(item.id)
        );
      }
    } else if (this.activeWorkshopTab === 'gloves') {
      for (const item of ARCHER_GLOVES) {
        appendCard(
          `glove:${item.id}`,
          'glove',
          item.id,
          item.name,
          item.subtitle,
          item.swatchPrimary,
          item.swatchAccent,
          item.isUnlocked(progress),
          progress.equippedGlove === item.id,
          item.crystalCost,
          item.requirementText,
          item.getProgressText(progress),
          () => this.callbacks.onEquipGlove(item.id)
        );
      }
    } else if (this.activeWorkshopTab === 'strings') {
      for (const item of BOWSTRINGS) {
        appendCard(
          `string:${item.id}`,
          'string',
          item.id,
          item.name,
          item.subtitle,
          item.swatchPrimary,
          item.swatchAccent,
          item.isUnlocked(progress),
          progress.equippedString === item.id,
          item.crystalCost,
          item.requirementText,
          item.getProgressText(progress),
          () => this.callbacks.onEquipString(item.id)
        );
      }
    } else {
      for (const item of ARROW_TRAILS) {
        appendCard(
          `trail:${item.id}`,
          'trail',
          item.id,
          item.name,
          item.subtitle,
          item.swatchPrimary,
          item.swatchAccent,
          item.isUnlocked(progress),
          progress.equippedTrail === item.id,
          item.crystalCost,
          item.requirementText,
          item.getProgressText(progress),
          () => this.callbacks.onEquipTrail(item.id)
        );
      }
    }
  }

  private buildLevelGrid(progress: SaveProgress): void {
    this.levelGridEl.innerHTML = '';
    for (const ch of CHAPTER_ORDER) {
      const header = document.createElement('div');
      header.className = 'level-chapter-header';
      header.style.borderLeftColor = ch.accent;
      const tier = getDifficultyTierLabel(ch.start);
      header.innerHTML = `
        <span class="level-chapter-name">${ch.chapter} <span style="opacity:0.7;font-size:12px;">(${ch.start}–${ch.end})</span></span>
        <span class="level-chapter-tier" style="color:${ch.accent};">${tier}</span>
      `;
      this.levelGridEl.appendChild(header);

      for (let lv = ch.start; lv <= ch.end; lv++) {
        const unlocked = lv <= progress.unlockedLevel;
        const stars = progress.levelStars[lv] ?? 0;
        const isBoss = isBossLevelNumber(lv);
        const btn = document.createElement('button');
        btn.className =
          'level-cell' +
          (unlocked ? '' : ' locked') +
          (lv === progress.currentLevel ? ' current' : '') +
          (isBoss ? ' boss-level' : '');
        btn.disabled = !unlocked;
        const starStr = unlocked ? (stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '☆☆☆') : '🔒';
        const bossTag = isBoss ? '<span class="level-boss-tag">❄ BOSS</span>' : '';
        btn.innerHTML = `<span class="level-num">${lv}</span>${bossTag}<span class="level-stars">${starStr}</span>`;
        if (unlocked) {
          btn.addEventListener('click', () => {
            this.levelsScreen.classList.remove('active');
            this.callbacks.onSelectLevel(lv);
          });
        }
        this.levelGridEl.appendChild(btn);
      }
    }
  }

  public showLevelIntroBanner(
    cfg: LevelConfig,
    gameMode: GameMode,
    activeDaily?: DailyChallengeDef | null
  ): void {
    if (gameMode === 'tournament') {
      const info = getWeeklyTournamentInfo();
      this.levelIntroEyebrowEl.textContent = `Week ${info.weekNumber} · Weekly Tournament`;
      this.levelIntroTitleEl.textContent = info.eventName;
      this.levelIntroMetaEl.textContent = '90s Escalating Waves · Compete for #1 on the Weekly Leaderboard!';
    } else if (gameMode === 'daily' && activeDaily) {
      this.levelIntroEyebrowEl.textContent = `${activeDaily.tierLabel} · ${activeDaily.modifierLabel}`;
      this.levelIntroTitleEl.textContent = activeDaily.title;
      this.levelIntroMetaEl.textContent = activeDaily.goalSummary;
    } else if (gameMode === 'endless') {
      this.levelIntroEyebrowEl.textContent = 'Endless Survival';
      this.levelIntroTitleEl.textContent = 'Endless 3-Miss Rush';
      this.levelIntroMetaEl.textContent = '3 Misses · Escalating Speed & Wind';
    } else if (gameMode === 'timeattack') {
      this.levelIntroEyebrowEl.textContent = 'Arcade Sprint';
      this.levelIntroTitleEl.textContent = 'Time-Attack Target Rush';
      this.levelIntroMetaEl.textContent = '45s · +2s on Bullseyes & Golden Snowflakes';
    } else if (gameMode === 'endurance') {
      this.levelIntroEyebrowEl.textContent = 'Precision Survival';
      this.levelIntroTitleEl.textContent = 'Moving Target Endurance';
      this.levelIntroMetaEl.textContent = '5 Lives · Targets Accelerate Continuously';
    } else {
      const tier = getDifficultyTierLabel(cfg.level);
      this.levelIntroEyebrowEl.textContent = `${cfg.chapter} · ${tier}`;
      this.levelIntroTitleEl.textContent = `Level ${cfg.level} · ${cfg.title}`;
      this.levelIntroMetaEl.textContent = `Goal: ${cfg.targetHits} Hits · ${ytPlayables.formatNumber(cfg.targetScore)} pts · ${cfg.timeLimit}s`;
    }
    this.levelIntroBannerEl.classList.add('visible');
    this.levelIntroTimer = 2.4;
  }

  public triggerSnowballImpactFlash(): void {
    this.snowballImpactAlpha = 1.0;
    this.snowballImpactEl.style.opacity = '1';
  }

  public updateBossHud(
    active: boolean,
    name: string,
    hp: number,
    maxHp: number,
    incomingSnowballs: number
  ): void {
    this.bossHudEl.classList.toggle('visible', active);
    if (!active) return;
    this.bossNameEl.textContent = `❄ ${name}`;
    this.bossHpTextEl.textContent = `HP ${Math.max(0, hp)} / ${Math.max(1, maxHp)}`;
    const pct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
    this.bossHpBarEl.style.width = `${pct.toFixed(1)}%`;
    this.bossHpBarEl.classList.toggle('low', pct <= 35);
    this.bossAlertEl.classList.toggle('visible', incomingSnowballs > 0);
  }

  public openLevelSelect(returnScreen: GameScreen): void {
    this.levelSelectReturnScreen = returnScreen;
    this.titleScreen.classList.remove('active');
    this.workshopScreen.classList.remove('active');
    this.dailyScreen.classList.remove('active');
    this.tournamentScreen.classList.remove('active');
    this.pauseScreen.classList.remove('active');
    this.resultScreen.classList.remove('active');
    this.levelsScreen.classList.add('active');
    this.canvas.classList.add('show-cursor');
  }

  public closeLevelSelect(): void {
    this.levelsScreen.classList.remove('active');
    if (this.levelSelectReturnScreen === 'title') {
      this.titleScreen.classList.add('active');
    } else if (this.levelSelectReturnScreen === 'paused') {
      this.pauseScreen.classList.add('active');
    } else {
      this.resultScreen.classList.add('active');
    }
  }

  public setScreen(
    screen: GameScreen,
    cfg?: LevelConfig,
    gameMode: GameMode = 'campaign',
    activeDaily?: DailyChallengeDef | null
  ): void {
    this.titleScreen.classList.toggle('active', screen === 'title');
    this.workshopScreen.classList.toggle('active', screen === 'workshop');
    this.dailyScreen.classList.toggle('active', screen === 'daily');
    this.tournamentScreen.classList.toggle('active', screen === 'tournament');
    this.pauseScreen.classList.toggle('active', screen === 'paused');
    this.resultScreen.classList.toggle('active', screen === 'levelclear' || screen === 'gameover');
    this.levelsScreen.classList.remove('active');

    const inPlay = screen === 'playing';
    this.hudEl.classList.toggle('visible', inPlay || screen === 'paused');
    this.reticleEl.classList.toggle('visible', inPlay);
    this.canvas.classList.toggle('show-cursor', !inPlay);

    if (!inPlay) {
      this.frostVignetteEl.classList.remove('active');
      this.levelIntroBannerEl.classList.remove('visible');
      this.levelIntroTimer = 0;
      if (screen !== 'paused') {
        this.bossHudEl.classList.remove('visible');
      }
    }
    if (screen !== 'workshop') {
      this.setWorkshopRewardAdState(false, '');
    }
    if (screen !== 'gameover' && screen !== 'levelclear') {
      this.setResultRewardAdState(false);
    }

    if (screen === 'paused' && cfg) {
      const modeTag = this.blizzardEnabled ? ' · Night Blizzard' : '';
      if (gameMode === 'tournament') {
        const info = getWeeklyTournamentInfo();
        this.pauseSubtitleEl.textContent = `Weekly Tournament · ${info.eventName} (Wave ${cfg.level})`;
      } else if (gameMode === 'daily' && activeDaily) {
        this.pauseSubtitleEl.textContent = `Daily Challenge · ${activeDaily.title} (${activeDaily.modifierLabel})`;
      } else if (gameMode === 'endless') {
        this.pauseSubtitleEl.textContent = `Endless 3-Miss Rush · Wave ${cfg.level}${modeTag}`;
      } else if (gameMode === 'timeattack') {
        this.pauseSubtitleEl.textContent = `Time-Attack Target Rush${modeTag}`;
      } else if (gameMode === 'endurance') {
        this.pauseSubtitleEl.textContent = `Moving Target Endurance${modeTag}`;
      } else {
        this.pauseSubtitleEl.textContent = `Level ${cfg.level} · ${cfg.title} (${cfg.chapter})${modeTag}`;
      }
    }
  }

  public setWorkshopRewardAdState(busy: boolean, notice = ''): void {
    this.workshopRewardAdBtn.disabled = busy;
    this.workshopRewardAdBtn.textContent = busy ? 'Loading Ad...' : '📺 +25 💎';
    this.workshopAdNoticeEl.textContent = notice;
    this.workshopAdNoticeEl.classList.toggle('visible', notice.length > 0);
  }

  public setResultRewardAdState(visible: boolean, label = '📺 Second Chance (Ad)', busy = false, notice = ''): void {
    this.resultRewardAdBtn.style.display = visible ? 'inline-block' : 'none';
    this.resultRewardAdBtn.disabled = busy;
    this.resultRewardAdBtn.textContent = busy ? 'Loading Ad...' : label;
    this.resultAdNoticeEl.textContent = notice;
    this.resultAdNoticeEl.classList.toggle('visible', notice.length > 0);
  }

  public showResult(
    cleared: boolean,
    cfg: LevelConfig,
    score: number,
    hits: number,
    shots: number,
    bestCombo: number,
    stars: number,
    gameMode: GameMode = 'campaign',
    isNewBest = false,
    newUnlocks: string[] = [],
    activeDaily: DailyChallengeDef | null = null,
    crystalsAwarded = 0,
    canWatchSecondChanceAd = false,
    secondChanceLabel = '📺 Second Chance (Ad)'
  ): void {
    const accuracy = shots > 0 ? Math.min(100, Math.round((hits / shots) * 100)) : 0;
    const modeTag = this.blizzardEnabled ? ' · Night Blizzard' : '';

    if (gameMode === 'tournament') {
      const info = getWeeklyTournamentInfo();
      const effectiveBest = this.lastProgress
        ? Math.max(score, this.getEffectiveWeeklyBest(this.lastProgress, info.weekKey))
        : score;
      const { entries, playerRank, nextRivalGap } = buildWeeklyLeaderboard(effectiveBest, info);

      this.resultEyebrowEl.textContent = `Week ${info.weekNumber} · ${info.eventName}`;
      this.resultTitleEl.textContent = isNewBest ? 'New Weekly Personal Best!' : 'Tournament Round Complete!';
      this.resultStarsEl.textContent = getRankBadgeLabel(playerRank);
      this.resHitsEl.textContent = `${hits} Targets`;

      // Show focused top/surrounding Weekly Leaderboard placement summary right on the result card
      const playerIdx = entries.findIndex((e) => e.isPlayer);
      const windowStart = Math.max(0, Math.min(entries.length - 4, playerIdx - 1));
      const slice = entries.slice(windowStart, windowStart + 4);
      const gapText =
        nextRivalGap !== null ? `+${ytPlayables.formatNumber(nextRivalGap)} pts to #${playerRank - 1}` : '🏆 #1 Overall!';
      const rowsHtml = slice
        .map((e) => {
          const medal = e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : `#${e.rank}`;
          const topClass = e.rank === 1 ? ' top1' : e.rank === 2 ? ' top2' : e.rank === 3 ? ' top3' : '';
          return `
            <div class="lb-row${e.isPlayer ? ' player' : ''}${topClass}" style="padding:6px 10px;">
              <div class="lb-left">
                <span class="lb-rank">${medal}</span>
                <span class="lb-name">${e.name}</span>
              </div>
              <span class="lb-score">${ytPlayables.formatNumber(e.score)}</span>
            </div>
          `;
        })
        .join('');
      this.resultLeaderboardEl.innerHTML = `
        <div class="result-lb-header">
          <span>Weekly Standings (${info.weekKey})</span>
          <span>${gapText}</span>
        </div>
        ${rowsHtml}
      `;
      this.resultLeaderboardEl.classList.add('visible');
    } else {
      this.resultLeaderboardEl.classList.remove('visible');
      this.resultLeaderboardEl.innerHTML = '';

      if (gameMode === 'daily' && activeDaily) {
        this.resultEyebrowEl.textContent = `Daily Challenge · ${activeDaily.modifierIcon} ${activeDaily.modifierLabel}`;
        this.resultTitleEl.textContent = cleared ? 'Daily Trial Cleared!' : 'Trial Incomplete';
        this.resultStarsEl.textContent =
          cleared && crystalsAwarded > 0
            ? `+${crystalsAwarded} 💎 CRYSTALS`
            : cleared
            ? '✓ TRIAL COMPLETE'
            : '❄ TRY AGAIN';
        this.resHitsEl.textContent = `${hits} / ${cfg.targetHits}`;
      } else if (gameMode === 'endless') {
        this.resultEyebrowEl.textContent = `Endless 3-Miss Rush · Wave ${cfg.level}${modeTag}`;
        this.resultTitleEl.textContent = isNewBest ? 'New Endless Record!' : '3 Misses — Run Over!';
        this.resultStarsEl.textContent = isNewBest ? '★ NEW BEST ★' : `❄ WAVE ${cfg.level}`;
        this.resHitsEl.textContent = `${hits} Targets`;
      } else if (gameMode === 'timeattack') {
        this.resultEyebrowEl.textContent = `Time-Attack Target Rush${modeTag}`;
        this.resultTitleEl.textContent = isNewBest ? 'New Rush Record!' : 'Rush Complete!';
        this.resultStarsEl.textContent = isNewBest ? '★ NEW BEST ★' : '⏱ RUSH FINISHED';
        this.resHitsEl.textContent = `${hits} Targets`;
      } else if (gameMode === 'endurance') {
        this.resultEyebrowEl.textContent = `Moving Target Endurance${modeTag}`;
        this.resultTitleEl.textContent = isNewBest ? 'New Endurance Record!' : 'Endurance Over!';
        this.resultStarsEl.textContent = isNewBest ? '★ NEW BEST ★' : '🏹 RUN COMPLETE';
        this.resHitsEl.textContent = `${hits} Moving Hits`;
      } else {
        this.resultEyebrowEl.textContent = cleared
          ? `Level ${cfg.level} / ${TOTAL_LEVELS} Cleared · ${cfg.chapter}${modeTag}`
          : `Level ${cfg.level} · ${cfg.title}${modeTag}`;
        this.resultTitleEl.textContent = cleared
          ? cfg.isBossLevel
            ? 'Frost Golem Defeated!'
            : cfg.level >= TOTAL_LEVELS
            ? 'Grand Frost Master!'
            : 'Level Complete!'
          : "Time's Up!";
        this.resultStarsEl.textContent = cleared ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '☆☆☆';
        this.resHitsEl.textContent = cfg.isBossLevel ? `${hits} Hits` : `${hits} / ${cfg.targetHits}`;
      }
    }

    const banners: string[] = [];
    if (crystalsAwarded > 0) {
      banners.push(`Claimed +${crystalsAwarded} 💎 Frost Crystals! Spend them in Bow Workshop.`);
    }
    if (newUnlocks.length > 0) {
      banners.push(`Workshop Unlocked: ${newUnlocks.join(' · ')}`);
    }
    if (banners.length > 0) {
      this.resultUnlockBannerEl.textContent = banners.join(' · ');
      this.resultUnlockBannerEl.classList.add('visible');
    } else {
      this.resultUnlockBannerEl.classList.remove('visible');
    }

    this.resScoreEl.textContent = ytPlayables.formatNumber(score);
    this.resComboEl.textContent = `x${bestCombo}`;
    this.resAccEl.textContent = `${accuracy}%`;

    this.nextLevelBtn.style.display =
      gameMode === 'campaign' && cleared && cfg.level < TOTAL_LEVELS ? 'inline-block' : 'none';
    this.resLevelsBtn.style.display = gameMode === 'campaign' ? 'inline-block' : 'none';
    this.resDailyBtn.style.display = gameMode === 'daily' ? 'inline-block' : 'none';
    this.resTournamentBtn.style.display = gameMode === 'tournament' ? 'inline-block' : 'none';
    this.setScreen(cleared ? 'levelclear' : 'gameover', cfg, gameMode, activeDaily);
    this.setResultRewardAdState(canWatchSecondChanceAd, secondChanceLabel, false, '');
  }

  public updateGameplayHud(
    cfg: LevelConfig,
    score: number,
    bestScore: number,
    hits: number,
    combo: number,
    timeLeft: number,
    windX: number,
    timeFreezeLeft = 0,
    gameMode: GameMode = 'campaign',
    lives = 5,
    maxLives = 5,
    enduranceElapsed = 0,
    enduranceSpeedMult = 1.0,
    activeDaily: DailyChallengeDef | null = null,
    bossHp = 0,
    bossMaxHp = 0,
    bonusWaveLeft = 0,
    crystalMultiplier = 1,
    crystalMultiplierLeft = 0
  ): void {
    const isFrozen = timeFreezeLeft > 0;

    if (gameMode === 'tournament') {
      const info = getWeeklyTournamentInfo();
      const lb = buildWeeklyLeaderboard(score, info);
      this.levelEl.textContent = '🏆 Tournament';
      this.chapterEl.textContent = `Wave ${cfg.level} · W${info.weekNumber}`;
      this.livesRowEl.classList.remove('visible', 'critical');
      this.objTextEl.style.display = 'flex';
      this.objTrackEl.style.display = 'block';
      this.objHitsEl.textContent = `Live Rank: #${lb.playerRank}`;
      this.objScoreEl.textContent =
        lb.nextRivalGap !== null
          ? `Next: +${ytPlayables.formatNumber(lb.nextRivalGap)}`
          : '🥇 #1 Leader!';
      const topScore = info.rivals[0]?.score ?? 20000;
      const pct = Math.min(100, Math.round((score / Math.max(1, topScore)) * 100));
      this.objBarEl.style.width = `${pct}%`;

      const sec = Math.max(0, Math.ceil(timeLeft));
      this.timerLabelEl.textContent = isFrozen ? `Frozen ${timeFreezeLeft.toFixed(1)}s` : 'Tournament';
      this.timerLabelEl.classList.toggle('frozen', isFrozen);
      this.timerEl.textContent = isFrozen ? `❄ ${sec}s` : `${sec}s`;
      this.timerEl.classList.toggle('frozen', isFrozen);
      this.timerEl.classList.toggle('urgent', !isFrozen && sec <= 12);
    } else if (gameMode === 'daily' && activeDaily) {
      this.levelEl.textContent = activeDaily.title;
      this.chapterEl.textContent = `+${activeDaily.crystalReward} 💎`;
      this.livesRowEl.classList.remove('visible', 'critical');
      this.objTextEl.style.display = 'flex';
      this.objTrackEl.style.display = 'block';
      this.objHitsEl.textContent = `Hits: ${hits} / ${cfg.targetHits}`;
      this.objScoreEl.textContent = `Goal: ${ytPlayables.formatNumber(cfg.targetScore)}`;

      const scoreProg = Math.min(1, score / Math.max(1, cfg.targetScore));
      const hitProg = Math.min(1, hits / Math.max(1, cfg.targetHits));
      const totalProg = Math.round(((scoreProg + hitProg) * 0.5) * 100);
      this.objBarEl.style.width = `${totalProg}%`;

      const sec = Math.max(0, Math.ceil(timeLeft));
      this.timerLabelEl.textContent = isFrozen ? `Frozen ${timeFreezeLeft.toFixed(1)}s` : 'Trial Time';
      this.timerLabelEl.classList.toggle('frozen', isFrozen);
      this.timerEl.textContent = isFrozen ? `❄ ${sec}s` : `${sec}s`;
      this.timerEl.classList.toggle('frozen', isFrozen);
      this.timerEl.classList.toggle('urgent', !isFrozen && sec <= 10);
    } else if (gameMode === 'endless') {
      this.levelEl.textContent = 'Endless Rush';
      this.chapterEl.textContent = `Wave ${cfg.level}`;
      this.livesRowEl.classList.add('visible');
      this.livesRowEl.classList.toggle('critical', lives <= 1);
      this.objTextEl.style.display = 'none';
      this.objTrackEl.style.display = 'none';
      const remaining = Math.max(0, lives);
      const misses = Math.max(0, maxLives - remaining);
      const filled = '♥'.repeat(remaining);
      const lost = '✕'.repeat(misses);
      const statusText = remaining === 1 ? 'LAST!' : `${remaining}/${maxLives}`;
      this.livesHeartsEl.innerHTML = `${filled}<span class="hud-lives-lost">${lost}</span><span class="hud-miss-label">${statusText}</span>`;
      this.speedTagEl.textContent = `${enduranceSpeedMult.toFixed(1)}x Speed`;

      const mins = Math.floor(enduranceElapsed / 60);
      const secs = Math.floor(enduranceElapsed % 60);
      this.timerLabelEl.textContent = isFrozen ? `Frozen ${timeFreezeLeft.toFixed(1)}s` : `Wave ${cfg.level}`;
      this.timerLabelEl.classList.toggle('frozen', isFrozen);
      this.timerEl.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
      this.timerEl.classList.toggle('frozen', isFrozen);
      this.timerEl.classList.remove('urgent');
    } else if (gameMode === 'endurance') {
      this.levelEl.textContent = 'Moving Endurance';
      this.chapterEl.textContent = 'Survival';
      this.livesRowEl.classList.add('visible');
      this.livesRowEl.classList.toggle('critical', lives <= 1);
      this.objTextEl.style.display = 'none';
      this.objTrackEl.style.display = 'none';
      const filled = '♥'.repeat(Math.max(0, lives));
      const lost = '♥'.repeat(Math.max(0, maxLives - lives));
      this.livesHeartsEl.innerHTML = `${filled}<span class="hud-lives-lost">${lost}</span>`;
      this.speedTagEl.textContent = `${enduranceSpeedMult.toFixed(1)}x Speed`;

      const mins = Math.floor(enduranceElapsed / 60);
      const secs = Math.floor(enduranceElapsed % 60);
      this.timerLabelEl.textContent = isFrozen ? `Frozen ${timeFreezeLeft.toFixed(1)}s` : 'Survived';
      this.timerLabelEl.classList.toggle('frozen', isFrozen);
      this.timerEl.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
      this.timerEl.classList.toggle('frozen', isFrozen);
      this.timerEl.classList.remove('urgent');
    } else if (gameMode === 'timeattack') {
      this.levelEl.textContent = 'Time-Attack Rush';
      this.chapterEl.textContent = '+Time Bullseye';
      this.livesRowEl.classList.remove('visible', 'critical');
      this.objTextEl.style.display = 'flex';
      this.objTrackEl.style.display = 'block';
      this.objHitsEl.textContent = `Hits: ${hits}`;
      this.objScoreEl.textContent = `Best: ${ytPlayables.formatNumber(bestScore)}`;
      const bestProg = bestScore > 0 ? Math.min(100, Math.round((score / bestScore) * 100)) : Math.min(100, hits * 5);
      this.objBarEl.style.width = `${bestProg}%`;

      const sec = Math.max(0, Math.ceil(timeLeft));
      this.timerLabelEl.textContent = isFrozen ? `Frozen ${timeFreezeLeft.toFixed(1)}s` : 'Rush Time';
      this.timerLabelEl.classList.toggle('frozen', isFrozen);
      this.timerEl.textContent = isFrozen ? `❄ ${sec}s` : `${sec}s`;
      this.timerEl.classList.toggle('frozen', isFrozen);
      this.timerEl.classList.toggle('urgent', !isFrozen && sec <= 10);
    } else if (cfg.isBossLevel) {
      this.levelEl.textContent = `Level ${cfg.level} · BOSS`;
      this.chapterEl.textContent = this.blizzardEnabled ? 'Night Blizzard' : cfg.chapter;
      this.livesRowEl.classList.remove('visible', 'critical');
      this.objTextEl.style.display = 'flex';
      this.objTrackEl.style.display = 'block';
      this.objHitsEl.textContent = 'Defeat Frost Golem';
      this.objScoreEl.textContent = `HP: ${Math.max(0, bossHp)} / ${Math.max(1, bossMaxHp)}`;
      const dealtProg = bossMaxHp > 0 ? Math.round(((bossMaxHp - bossHp) / bossMaxHp) * 100) : 0;
      this.objBarEl.style.width = `${Math.max(0, Math.min(100, dealtProg))}%`;

      const sec = Math.max(0, Math.ceil(timeLeft));
      this.timerLabelEl.textContent = isFrozen ? `Frozen ${timeFreezeLeft.toFixed(1)}s` : 'Boss Time';
      this.timerLabelEl.classList.toggle('frozen', isFrozen);
      this.timerEl.textContent = isFrozen ? `❄ ${sec}s` : `${sec}s`;
      this.timerEl.classList.toggle('frozen', isFrozen);
      this.timerEl.classList.toggle('urgent', !isFrozen && sec <= 10);
    } else {
      this.levelEl.textContent = `Level ${cfg.level} / ${TOTAL_LEVELS}`;
      this.chapterEl.textContent = this.blizzardEnabled ? 'Night Blizzard' : cfg.chapter;
      this.livesRowEl.classList.remove('visible', 'critical');
      this.objTextEl.style.display = 'flex';
      this.objTrackEl.style.display = 'block';
      this.objHitsEl.textContent = `Hits: ${hits} / ${cfg.targetHits}`;
      this.objScoreEl.textContent = `Goal: ${ytPlayables.formatNumber(cfg.targetScore)}`;

      const scoreProg = Math.min(1, score / Math.max(1, cfg.targetScore));
      const hitProg = Math.min(1, hits / Math.max(1, cfg.targetHits));
      const totalProg = Math.round(((scoreProg + hitProg) * 0.5) * 100);
      this.objBarEl.style.width = `${totalProg}%`;

      const sec = Math.max(0, Math.ceil(timeLeft));
      this.timerLabelEl.textContent = isFrozen ? `Frozen ${timeFreezeLeft.toFixed(1)}s` : 'Time';
      this.timerLabelEl.classList.toggle('frozen', isFrozen);
      this.timerEl.textContent = isFrozen ? `❄ ${sec}s` : `${sec}s`;
      this.timerEl.classList.toggle('frozen', isFrozen);
      this.timerEl.classList.toggle('urgent', !isFrozen && sec <= 10);
    }

    this.frostVignetteEl.classList.toggle('active', isFrozen);
    this.bonusWaveBadgeEl.classList.toggle('visible', bonusWaveLeft > 0);
    if (bonusWaveLeft > 0) {
      this.bonusWaveBadgeEl.textContent = `✨ Bonus Wave · ${Math.ceil(bonusWaveLeft)}s`;
    }

    const windAbs = Math.abs(windX);
    const dirLabel = windAbs < 0.15 ? 'Calm' : windX > 0 ? 'E' : 'W';
    this.windEl.textContent = windAbs < 0.15 ? 'Calm' : `${windAbs.toFixed(1)} m/s ${dirLabel}`;
    const isExtremeWind = this.windPreset === 'extreme_blizzard' || windAbs >= 4.8;
    this.windEl.classList.toggle('extreme', isExtremeWind);
    this.windArrowWrapEl.classList.toggle('extreme', isExtremeWind);
    const rotDeg = windX >= 0 ? 0 : 180;
    const scaleX = 0.75 + Math.min(0.65, windAbs * 0.11);
    this.windArrowSvg.style.transform = `rotate(${rotDeg}deg) scale(${scaleX.toFixed(2)}, 1)`;

    this.scoreEl.textContent = ytPlayables.formatNumber(score);
    this.bestEl.textContent = `Best ${ytPlayables.formatNumber(bestScore)}`;
    this.comboEl.textContent = `x${combo}`;
    this.comboEl.classList.toggle('inactive', combo <= 1);

    const hasCrystalBoost = crystalMultiplier > 1 && crystalMultiplierLeft > 0;
    this.crystalMultEl.classList.toggle('visible', hasCrystalBoost);
    if (hasCrystalBoost) {
      this.crystalMultEl.textContent = `💎 x${crystalMultiplier} · ${Math.ceil(crystalMultiplierLeft)}s`;
    }
  }

  public updatePlatformAndStreakHud(
    platformMoving: boolean,
    platformMode: IcePlatformMode,
    platformVelX: number,
    bullseyeStreak: number
  ): void {
    this.platformBadgeEl.classList.toggle('visible', platformMoving);
    if (platformMoving) {
      const dir = platformVelX > 0.15 ? '»' : platformVelX < -0.15 ? '«' : '«»';
      const modeName =
        platformMode === 'figure8'
          ? 'Ice Fig-8'
          : platformMode === 'drift_bob'
          ? 'Ice Swell'
          : 'Ice Glide';
      this.platformBadgeEl.textContent = `🧊 ${modeName} ${dir}`;
    }

    this.bullseyeStreakEl.classList.toggle('visible', bullseyeStreak >= 1);
    if (bullseyeStreak >= 1) {
      const nextMilestone = bullseyeStreak < 3 ? 3 : bullseyeStreak < 5 ? 5 : bullseyeStreak < 8 ? 8 : bullseyeStreak < 12 ? 12 : null;
      this.bullseyeStreakEl.textContent = nextMilestone
        ? `🎯 ${bullseyeStreak}/${nextMilestone}`
        : `🎯 ${bullseyeStreak}`;
    }
  }

  public updateReticle(
    screenX: number,
    screenY: number,
    charge: number,
    windX: number,
    arrowType: ArrowType = 'standard',
    weatherIntensity = 0.35
  ): void {
    this.reticleEl.style.left = `${screenX}px`;
    this.reticleEl.style.top = `${screenY}px`;

    const fullTension = charge >= 0.96;
    const outerRadius = 25 - charge * 10.5;
    this.reticleOuter.setAttribute('r', outerRadius.toFixed(1));
    const typeStroke =
      arrowType === 'explosive'
        ? '#b89eff'
        : arrowType === 'piercing'
        ? '#58f8ff'
        : arrowType === 'fire'
        ? '#ff8c38'
        : arrowType === 'lightning'
        ? '#88c8ff'
        : '';
    this.reticleOuter.style.stroke = fullTension ? '#ffe588' : typeStroke;

    const dashOffset = 113.1 * (1 - charge);
    this.reticleCharge.setAttribute('stroke-dashoffset', dashOffset.toFixed(1));
    this.reticleCharge.style.stroke = fullTension ? '#ffe588' : typeStroke;

    // Show intuitive predicted wind drift (X) & gravity drop (Y) on the reticle dot
    const isPierce = arrowType === 'piercing';
    const isLightning = arrowType === 'lightning';
    const weatherMult = 0.78 + weatherIntensity * 0.52;
    const windMult = (isPierce ? 0.9 : isLightning ? 1.6 : 3.4) * weatherMult;
    const leadX = Math.max(-20, Math.min(20, windX * windMult));
    const dropY = isPierce
      ? 1.5 + (1 - charge) * 3.0
      : isLightning
      ? 2.8 + (1 - charge) * 5.2
      : 4.5 + (1 - charge) * 9.5;
    const dotX = 34 + leadX;
    const dotY = 34 + dropY;
    this.reticleWindDot.setAttribute('cx', dotX.toFixed(1));
    this.reticleWindDot.setAttribute('cy', dotY.toFixed(1));
    this.reticleWindDot.setAttribute('opacity', Math.abs(windX) > 0.25 || charge > 0.05 ? '0.92' : '0.45');
    this.reticleDriftLine.setAttribute('x2', dotX.toFixed(1));
    this.reticleDriftLine.setAttribute('y2', dotY.toFixed(1));
    this.reticleDriftLine.setAttribute('opacity', Math.abs(windX) > 0.35 || charge > 0.05 ? '0.68' : '0.25');
  }

  public spawnPopup(
    screenX: number,
    screenY: number,
    text: string,
    style:
      | 'normal'
      | 'bullseye'
      | 'crystal'
      | 'golden'
      | 'rare-golden'
      | 'prismatic'
      | 'splitter'
      | 'timefreeze'
      | 'explosive'
      | 'piercing'
      | 'fire'
      | 'lightning'
      | 'miss'
  ): void {
    const el = document.createElement('div');
    el.className = 'score-popup' + (style !== 'normal' ? ` ${style}` : '');
    el.textContent = text;
    el.style.left = `${screenX}px`;
    el.style.top = `${screenY}px`;
    this.popupLayer.appendChild(el);
    this.popups.push({
      el,
      x: screenX,
      y: screenY,
      age: 0,
      duration:
        style === 'rare-golden' || style === 'prismatic'
          ? 1.75
          : style === 'golden' ||
            style === 'timefreeze' ||
            style === 'explosive' ||
            style === 'piercing' ||
            style === 'fire' ||
            style === 'lightning'
          ? 1.4
          : 0.98,
    });
  }

  public updatePopups(dt: number): void {
    if (this.levelIntroTimer > 0) {
      this.levelIntroTimer -= dt;
      if (this.levelIntroTimer <= 0) {
        this.levelIntroBannerEl.classList.remove('visible');
        this.levelIntroTimer = 0;
      }
    }
    if (this.unlockToastTimer > 0) {
      this.unlockToastTimer -= dt;
      if (this.unlockToastTimer <= 0) {
        this.presentNextUnlockToast();
      }
    }
    if (this.snowballImpactAlpha > 0) {
      this.snowballImpactAlpha = Math.max(0, this.snowballImpactAlpha - dt * 0.72);
      this.snowballImpactEl.style.opacity = this.snowballImpactAlpha.toFixed(3);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      if (p.age >= p.duration) {
        p.el.remove();
        this.popups.splice(i, 1);
        continue;
      }
      const t = p.age / p.duration;
      const lift = t * 56;
      const scale = t < 0.15 ? 0.8 + (t / 0.15) * 0.35 : 1.15 - (t - 0.15) * 0.2;
      const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      p.el.style.transform = `translate(-50%, calc(-50% - ${lift.toFixed(1)}px)) scale(${scale.toFixed(2)})`;
      p.el.style.opacity = alpha.toFixed(2);
    }
  }
}

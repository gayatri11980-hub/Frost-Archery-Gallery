import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ArrowAndEffectsManager } from './arrows';
import { WinterAudio } from './audio';
import { BossHitResult, FrostGolemBossManager } from './boss';
import { FirstPersonBow } from './bow';
import { findNewlyUnlockedNames, findNewlyUnlockedSkins, getUnlockedIds } from './customisation';
import { getDailyChallenges, getDailyCompletedCount, getTodayDateKey, isDailyChallengeCompleted } from './daily';
import { AlpineEnvironment } from './environment';
import { AlpineHud } from './hud';
import { IcePlatformSystem } from './icePlatform';
import {
  TOTAL_LEVELS,
  getEndlessRushConfig,
  getEnduranceConfig,
  getInitialWeatherForLevel,
  getLevelConfig,
  getTimeAttackConfig,
} from './levels';
import {
  DEFAULT_PROGRESS,
  loadProgress,
  markTouchInput,
  registerAutoSave,
  saveProgress,
  triggerHaptic,
} from './platform';
import { HitResult, TargetManager } from './targets';
import { TargetRigManager } from './targetRigs';
import { warmupShaders } from './shaderWarmup';
import { generateProceduralTextures } from './textures';
import {
  buildWeeklyLeaderboard,
  getTournamentWaveConfig,
  getTournamentWaveForElapsed,
  getWeeklyTournamentInfo,
  loadWeeklyTournamentBest,
  saveWeeklyTournamentBest,
} from './tournament';
import {
  ArcherGloveId,
  ArrowInventory,
  ArrowTrailId,
  ArrowType,
  ArrowWindContext,
  BowCarvingId,
  BowstringId,
  DailyChallengeDef,
  GameMode,
  GameScreen,
  GameStateSnapshot,
  IcePlatformMode,
  LevelConfig,
  SaveProgress,
  WeatherState,
  WindIntensityPreset,
} from './types';
import { REWARD_IDS, ytPlayables } from './ytPlayables';

const WEATHER_ORDER: WeatherState[] = ['gentle_snow', 'heavy_blizzard', 'frosty_aurora'];

const WIND_INTENSITY_MULT: Record<WindIntensityPreset, number> = {
  gentle_breeze: 0.45,
  standard_gale: 1.0,
  extreme_blizzard: 1.85,
};

class FrostArchery3D {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private timer = new THREE.Timer();

  private audio = new WinterAudio();
  private hud: AlpineHud;
  private environment!: AlpineEnvironment;
  private icePlatform!: IcePlatformSystem;
  private bow!: FirstPersonBow;
  private targetRigs!: TargetRigManager;
  private targets!: TargetManager;
  private boss!: FrostGolemBossManager;
  private arrows!: ArrowAndEffectsManager;

  private progress: SaveProgress = {
    ...DEFAULT_PROGRESS,
    levelStars: {},
    dailyCompleted: {},
    purchasedItems: [],
    tournamentWeeklyBest: {},
  };
  private levelCfg: LevelConfig = getLevelConfig(1);
  private screen: GameScreen = 'title';
  private gameMode: GameMode = 'campaign';
  private activeDaily: DailyChallengeDef | null = null;
  private preDailyBlizzard = false;
  private ready = false;
  private systemPaused = false;
  private adInProgress = false;
  private secondChanceUsedThisRound = false;
  private completedRounds = 0;
  private lastInterstitialMs = 0;
  private lastSentBestScore = 0;
  private rafId: number | null = null;
  private ytUnsubs: Array<() => void> = [];

  // Dynamic weather & screen-frost state
  private weather: WeatherState = 'gentle_snow';
  private weatherTimer = 18;
  private frostVignetteIntensity = 0;

  // Gameplay state
  private score = 0;
  private hits = 0;
  private shots = 0;
  private combo = 1;
  private bestCombo = 1;
  private bullseyeStreak = 0;
  private runeBurstsTriggered = 0;
  private timeLeft = 55;
  private timeFreezeLeft = 0;
  private nightBlizzard = false;
  private windX = 0.4;
  private windTargetX = 0.4;
  private windGust = 0;
  private windTimer = 0;
  private tmpListenerFwd = new THREE.Vector3();

  // Bonus Frost Wave & Crystal Multiplier boost state
  private bonusWaveTimer = 14;
  private bonusWaveLeft = 0;
  private crystalMultiplier = 1;
  private crystalMultiplierLeft = 0;

  // Endurance, Endless 3-Miss Rush & Weekly Tournament state
  private lives = 5;
  private maxLives = 5;
  private enduranceElapsed = 0;
  private enduranceSpeedMult = 1.0;
  private endlessWave = 1;
  private tournamentWave = 1;

  // Power-up elemental arrow quiver state
  private activeArrowType: ArrowType = 'standard';
  private arrowAmmo: ArrowInventory = { explosive: 2, piercing: 2, fire: 2, lightning: 2 };
  private readonly maxSpecialAmmo = 5;
  private comboStreakHits = 0;

  // Aim & draw state (normalized screen coords -1..1)
  private aimX = 0;
  private aimY = 0.08;
  private isDrawing = false;
  private charge = 0;
  private drawTime = 0;
  private fullDrawLocked = false;
  private activeTouchId: number | null = null;
  private keys = new Set<string>();
  private prevGamepadTrigger = false;
  private prevGamepadCycle = false;

  // Camera shake, FOV kickback & subtle title drift
  private shakeIntensity = 0;
  private fovRecoil = 0;
  private titleClock = 0;
  private readonly baseCamPos = new THREE.Vector3(0, 1.72, 0.25);

  private raycaster = new THREE.Raycaster();
  private tmpVec = new THREE.Vector3();
  private tmpMuzzle = new THREE.Vector3();

  constructor() {
    ytPlayables.installHealthHooks();
    this.audio.setSystemAudioEnabled(ytPlayables.isAudioEnabled());

    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const maxDpr = isCoarsePointer ? 2.0 : 2.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 420);
    this.camera.position.copy(this.baseCamPos);
    this.scene.add(this.camera);

    // HDR HalfFloat 4x MSAA post-processing pipeline for razor-sharp edges & clean selective bloom
    const initW = Math.max(1, window.innerWidth);
    const initH = Math.max(1, window.innerHeight);
    const composerRT = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, composerRT);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(initW * 0.5)), Math.max(1, Math.floor(initH * 0.5))),
      0.24,
      0.36,
      0.92
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.hud = new AlpineHud(this.canvas, {
      onStartContinue: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.startLevel(this.progress.currentLevel);
      },
      onStartMode: (mode) => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.startMode(mode);
      },
      onSelectLevel: (lv) => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.startLevel(lv);
      },
      onNextLevel: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        const next = Math.min(TOTAL_LEVELS, this.levelCfg.level + 1);
        void this.runWithOptionalInterstitial(() => this.startLevel(next));
      },
      onReplay: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        if (this.gameMode === 'daily' && this.activeDaily) {
          const ch = this.activeDaily;
          void this.runWithOptionalInterstitial(() => this.startDailyChallenge(ch));
        } else if (this.gameMode === 'campaign') {
          const lv = this.levelCfg.level;
          void this.runWithOptionalInterstitial(() => this.startLevel(lv));
        } else {
          const mode = this.gameMode;
          void this.runWithOptionalInterstitial(() => this.startMode(mode));
        }
      },
      onMainMenu: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.returnToTitle();
      },
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onToggleMute: () => {
        const muted = this.audio.toggleMute();
        this.hud.updateMuteIcon(muted);
      },
      onToggleBlizzard: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.setBlizzardMode(!this.nightBlizzard);
      },
      onToggleIcePlatform: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.setMovingIcePlatform(!this.progress.movingIcePlatform);
      },
      onSelectWindIntensity: (preset) => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.setWindIntensity(preset);
      },
      onSelectArrow: (type) => {
        this.audio.unlockAndStartBgm();
        this.selectArrowType(type);
      },
      onOpenWorkshop: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.openWorkshop();
      },
      onCloseWorkshop: () => {
        this.audio.playUiClick();
        this.closeWorkshop();
      },
      onWorkshopTabChange: (tab) => {
        if (this.ready && this.screen === 'workshop') {
          this.bow.setPreviewMode(true, tab === 'gloves');
        }
      },
      onOpenDailyBoard: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.openDailyBoard();
      },
      onCloseDailyBoard: () => {
        this.audio.playUiClick();
        this.closeDailyBoard();
      },
      onStartDailyChallenge: (challenge) => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.startDailyChallenge(challenge);
      },
      onOpenTournamentBoard: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.openTournamentBoard();
      },
      onCloseTournamentBoard: () => {
        this.audio.playUiClick();
        this.closeTournamentBoard();
      },
      onStartTournament: () => {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.startTournament();
      },
      onEquipCarving: (id) => this.equipCarving(id),
      onEquipGlove: (id) => this.equipGlove(id),
      onEquipString: (id) => this.equipString(id),
      onEquipTrail: (id) => this.equipTrail(id),
      onUnlockWithCrystals: (itemKey, cost, category, id) =>
        this.unlockWorkshopItemWithCrystals(itemKey, cost, category, id),
      onWorkshopRewardAd: () => {
        void this.handleWorkshopRewardAd();
      },
      onResultRewardAd: () => {
        void this.handleResultSecondChanceAd();
      },
    });

    this.hud.updateMuteIcon(this.audio.isMuted());
    this.ytUnsubs.push(
      ytPlayables.onAudioEnabledChange((isAudioEnabled) => {
        this.audio.setSystemAudioEnabled(isAudioEnabled);
        this.hud.updateMuteIcon(this.audio.isMuted());
        this.syncWindowState();
      }),
      ytPlayables.onPause(() => {
        this.handleSystemPause();
      }),
      ytPlayables.onResume(() => {
        this.handleSystemResume();
      })
    );

    this.handleResize();
    this.bindEvents();
    this.registerWindowHandle();
    void this.boot();
  }

  private async boot(): Promise<void> {
    try {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const textures = generateProceduralTextures(maxAniso);

      // Bake crisp alpine sky & snow PMREM environment map for realistic PBR specular reflections
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const envRT = pmrem.fromEquirectangular(textures.envEquirect);
      this.scene.environment = envRT.texture;
      this.scene.environmentIntensity = 0.68;
      pmrem.dispose();

      const loader = new GLTFLoader();

      const loadGlb = (url: string): Promise<THREE.Group> =>
        new Promise((resolve, reject) => {
          loader.load(
            url,
            (gltf) => resolve(gltf.scene),
            undefined,
            (err) => reject(err)
          );
        });

      const [bow, arrow, leftArm, rightArm, bullseye, snowman, crystal, golden, pineTree, lanternPost, frostGolem] =
        await Promise.all([
          loadGlb('assets/models/bow.glb'),
          loadGlb('assets/models/arrow.glb'),
          loadGlb('assets/models/archer_left_arm.glb'),
          loadGlb('assets/models/archer_right_arm.glb'),
          loadGlb('assets/models/bullseye_target.glb'),
          loadGlb('assets/models/snowman_target.glb'),
          loadGlb('assets/models/crystal_medallion.glb'),
          loadGlb('assets/models/golden_snowflake.glb'),
          loadGlb('assets/models/pine_tree.glb'),
          loadGlb('assets/models/lantern_post.glb'),
          loadGlb('assets/models/frost_golem.glb'),
        ]);

      this.environment = new AlpineEnvironment(
        this.scene,
        textures,
        { pineTree, lanternPost },
        this.renderer.capabilities.maxTextureSize
      );
      this.icePlatform = new IcePlatformSystem(this.scene, textures);
      this.bow = new FirstPersonBow(bow, arrow, leftArm, rightArm, textures);
      this.camera.add(this.bow.root);

      this.targetRigs = new TargetRigManager(this.scene, textures);
      this.targets = new TargetManager(
        this.scene,
        { bullseye, snowman, crystal, golden },
        textures
      );
      this.targets.setRigManager(this.targetRigs);
      this.boss = new FrostGolemBossManager(this.scene, frostGolem, textures);
      this.arrows = new ArrowAndEffectsManager(this.scene, arrow, textures);
      this.targets.onTargetSpawn = (pos, kind) => {
        this.arrows.spawnTargetEntranceEffect(pos, kind);
      };

      // Populate live scenic targets behind title screen
      this.levelCfg = getLevelConfig(1);
      this.weather = 'gentle_snow';
      this.environment.applyChapterTheme(this.levelCfg.chapter, this.nightBlizzard, this.weather, true);
      this.hud.syncWeatherUI(this.weather);
      this.targets.setBlizzardMode(this.nightBlizzard);
      this.targetRigs.configureForRound(this.levelCfg, this.gameMode);
      this.targets.spawnInitialWave(this.levelCfg);

      // Pre-compile WebGL2 PBR shaders & EffectComposer passes to avoid first-frame hitches
      await warmupShaders({
        renderer: this.renderer,
        scene: this.scene,
        camera: this.camera,
        composer: this.composer,
        textures: [
          textures.snowColor,
          textures.snowNormal,
          textures.snowRoughness,
          textures.woodColor,
          textures.woodNormal,
          textures.mountainColor,
          textures.pineBarkColor,
          textures.pineNeedleColor,
          textures.iceNormal,
          textures.bullseyeColor,
          textures.leatherColor,
          textures.leatherNormal,
          textures.parkaColor,
          textures.furColor,
          textures.frostRuneSprite,
        ],
      });

      // Notify YouTube strictly after the first frame is visibly rendered
      this.composer.render();
      ytPlayables.notifyFirstFrameReady();

      // Hydrate cloud save & YouTube language tag before signaling gameReady()
      const [saved] = await Promise.all([loadProgress(), ytPlayables.getLanguage()]);
      this.progress = saved;
      this.lastSentBestScore = saved.bestScore;
      this.ready = true;
      this.applyEquippedCustomisations();
      this.hud.syncProgressUI(this.progress);
      const cfg = getLevelConfig(this.progress.currentLevel);
      if (this.screen === 'title') {
        this.levelCfg = cfg;
        this.weather = getInitialWeatherForLevel(cfg.level);
        this.environment.applyChapterTheme(cfg.chapter, this.nightBlizzard, this.weather, true);
        this.hud.syncWeatherUI(this.weather);
      }
      registerAutoSave(() => this.progress);

      this.composer.render();
      this.syncWindowState();
      ytPlayables.notifyGameReady();
      this.startLoop();
    } catch {
      ytPlayables.logError();
    }
  }

  private startLoop(): void {
    if (this.systemPaused || this.adInProgress || this.rafId !== null) return;
    this.timer.reset();
    this.rafId = requestAnimationFrame(this.animate);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private sendBestScoreIfNeeded(): void {
    if (this.progress.bestScore > this.lastSentBestScore) {
      this.lastSentBestScore = this.progress.bestScore;
      void ytPlayables.sendScore(this.progress.bestScore);
    }
  }

  private handleSystemPause(): void {
    this.systemPaused = true;
    this.stopLoop();
    this.isDrawing = false;
    this.fullDrawLocked = false;
    this.charge = 0;
    this.activeTouchId = null;
    this.keys.clear();
    if (this.screen === 'playing') {
      this.pause();
    }
    this.audio.setSystemPaused(true);
    this.hud.updateMuteIcon(this.audio.isMuted());
    // Flush save immediately as YouTube may evict shortly after onPause
    saveProgress(this.progress);
    this.sendBestScoreIfNeeded();
    this.syncWindowState();
  }

  private handleSystemResume(): void {
    this.systemPaused = false;
    this.audio.setSystemPaused(false);
    this.hud.updateMuteIcon(this.audio.isMuted());
    this.timer.reset();
    if (this.ready && !this.adInProgress) {
      this.startLoop();
    }
    this.syncWindowState();
  }

  private async runWithOptionalInterstitial(action: () => void): Promise<void> {
    if (this.adInProgress) return;
    if (this.completedRounds >= 1 && Date.now() - this.lastInterstitialMs >= 45000) {
      this.adInProgress = true;
      this.stopLoop();
      this.audio.setAdPlaying(true);
      this.hud.updateMuteIcon(this.audio.isMuted());
      try {
        const ok = await ytPlayables.requestInterstitialAd();
        if (ok) {
          this.lastInterstitialMs = Date.now();
        }
      } finally {
        this.adInProgress = false;
        this.audio.setAdPlaying(false);
        this.hud.updateMuteIcon(this.audio.isMuted());
        this.timer.reset();
        if (this.ready && !this.systemPaused) {
          this.startLoop();
        }
      }
    }
    action();
  }

  private async handleWorkshopRewardAd(): Promise<void> {
    if (this.adInProgress) return;
    this.adInProgress = true;
    this.stopLoop();
    this.hud.setWorkshopRewardAdState(true, '');
    this.audio.setAdPlaying(true);
    this.hud.updateMuteIcon(this.audio.isMuted());

    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.FROST_CRYSTALS_25);
    } catch {
      earned = false;
    } finally {
      this.adInProgress = false;
      this.audio.setAdPlaying(false);
      this.hud.updateMuteIcon(this.audio.isMuted());
      this.timer.reset();
      if (this.ready && !this.systemPaused) {
        this.startLoop();
      }
    }

    if (!earned) {
      const notice = ytPlayables.isInPlayablesEnv()
        ? 'Ad closed early — watch the full ad to earn +25 💎.'
        : 'Rewarded ads are available when playing on YouTube Playables.';
      this.hud.setWorkshopRewardAdState(false, notice);
      return;
    }

    this.progress.frostCrystals += 25;
    saveProgress(this.progress);
    this.audio.playCrystalReward();
    this.hud.syncProgressUI(this.progress);
    this.hud.setWorkshopRewardAdState(false, '+25 💎 Frost Crystals added to your Workshop!');
    this.syncWindowState();
  }

  private async handleResultSecondChanceAd(): Promise<void> {
    if (
      this.adInProgress ||
      this.secondChanceUsedThisRound ||
      this.screen !== 'gameover' ||
      this.levelCfg.isBossLevel ||
      this.gameMode === 'tournament' ||
      this.gameMode === 'timeattack'
    ) {
      return;
    }

    const isLivesMode = this.gameMode === 'endless' || this.gameMode === 'endurance';
    const label = isLivesMode ? '📺 Revive +1 ♥ (Ad)' : '📺 +15s Retry (Ad)';

    this.adInProgress = true;
    this.stopLoop();
    this.hud.setResultRewardAdState(true, label, true, '');
    this.audio.setAdPlaying(true);
    this.hud.updateMuteIcon(this.audio.isMuted());

    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.SECOND_CHANCE);
    } catch {
      earned = false;
    } finally {
      this.adInProgress = false;
      this.audio.setAdPlaying(false);
      this.hud.updateMuteIcon(this.audio.isMuted());
      this.timer.reset();
      if (this.ready && !this.systemPaused) {
        this.startLoop();
      }
    }

    if (!earned) {
      const notice = ytPlayables.isInPlayablesEnv()
        ? 'Ad closed early — watch the full ad for a second chance.'
        : 'Rewarded ads are available when playing on YouTube Playables.';
      this.hud.setResultRewardAdState(true, label, false, notice);
      return;
    }

    // Grant second chance strictly because requestRewardedAd resolved to true
    this.secondChanceUsedThisRound = true;
    this.isDrawing = false;
    this.fullDrawLocked = false;
    this.charge = 0;
    if (isLivesMode) {
      this.lives = Math.min(this.maxLives, 1);
    } else {
      this.timeLeft = Math.max(this.timeLeft, 15);
    }
    this.screen = 'playing';
    this.hud.setScreen('playing', this.levelCfg, this.gameMode, this.activeDaily);
    this.hud.syncQuiverUI(this.activeArrowType, this.arrowAmmo);
    this.hud.updateBossHud(
      this.ready && this.boss.isActive(),
      this.ready ? this.boss.getBossName() : '',
      this.ready ? this.boss.getHp() : 0,
      this.ready ? this.boss.getMaxHp() : 0,
      this.ready ? this.boss.getIncomingSnowballCount() : 0
    );
    this.hud.updateGameplayHud(
      this.levelCfg,
      this.score,
      this.getCurrentModeBest(),
      this.hits,
      this.combo,
      this.timeLeft,
      this.windX,
      this.timeFreezeLeft,
      this.gameMode,
      this.lives,
      this.maxLives,
      this.enduranceElapsed,
      this.enduranceSpeedMult,
      this.activeDaily,
      this.ready ? this.boss.getHp() : 0,
      this.ready ? this.boss.getMaxHp() : 0,
      this.bonusWaveLeft,
      this.crystalMultiplier,
      this.crystalMultiplierLeft
    );
    this.audio.playRoundStart();
    this.syncWindowState();
  }

  private applyEquippedCustomisations(): void {
    if (!this.ready) return;
    this.bow.applyCarving(this.progress.equippedCarving);
    this.bow.applyGloveSkin(this.progress.equippedGlove);
    this.bow.applyBowstring(this.progress.equippedString);
    this.arrows.setArrowTrail(this.progress.equippedTrail);
  }

  public openWorkshop(): void {
    this.screen = 'workshop';
    if (this.ready) {
      this.bow.setPreviewMode(true, this.hud.getActiveWorkshopTab() === 'gloves');
    }
    this.hud.syncProgressUI(this.progress);
    this.hud.setScreen('workshop');
    this.syncWindowState();
  }

  public closeWorkshop(): void {
    this.screen = 'title';
    if (this.ready) {
      this.bow.setPreviewMode(false, false);
    }
    this.hud.setScreen('title');
    this.syncWindowState();
  }

  public openDailyBoard(): void {
    this.isDrawing = false;
    this.charge = 0;
    this.audio.stopWind();
    this.screen = 'daily';
    if (this.ready) {
      this.bow.setPreviewMode(false, false);
    }
    this.hud.syncProgressUI(this.progress);
    this.hud.setScreen('daily');
    this.syncWindowState();
  }

  public closeDailyBoard(): void {
    this.screen = 'title';
    this.hud.setScreen('title');
    this.syncWindowState();
  }

  public openTournamentBoard(): void {
    this.isDrawing = false;
    this.charge = 0;
    this.audio.stopWind();
    this.screen = 'tournament';
    if (this.ready) {
      this.bow.setPreviewMode(false, false);
      this.environment.setAuroraContext(40, false, true, false);
    }
    this.hud.syncProgressUI(this.progress);
    this.hud.setScreen('tournament');
    this.syncWindowState();
  }

  public closeTournamentBoard(): void {
    this.screen = 'title';
    if (this.ready) {
      this.environment.setAuroraContext(this.levelCfg.level, Boolean(this.levelCfg.isBossLevel), false, false);
    }
    this.hud.setScreen('title');
    this.syncWindowState();
  }

  public equipCarving(id: BowCarvingId): void {
    this.audio.unlockAndStartBgm();
    this.progress.equippedCarving = id;
    saveProgress(this.progress);
    if (this.ready) this.bow.applyCarving(id);
    this.audio.playEquipCarving(id);
    this.hud.syncProgressUI(this.progress);
    this.syncWindowState();
  }

  public equipGlove(id: ArcherGloveId): void {
    this.audio.unlockAndStartBgm();
    this.progress.equippedGlove = id;
    saveProgress(this.progress);
    if (this.ready) this.bow.applyGloveSkin(id);
    this.audio.playEquipGlove();
    this.hud.syncProgressUI(this.progress);
    this.syncWindowState();
  }

  private equipString(id: BowstringId): void {
    this.audio.unlockAndStartBgm();
    this.progress.equippedString = id;
    saveProgress(this.progress);
    if (this.ready) this.bow.applyBowstring(id);
    this.audio.playEquipString(id);
    this.hud.syncProgressUI(this.progress);
    this.syncWindowState();
  }

  private equipTrail(id: ArrowTrailId): void {
    this.audio.unlockAndStartBgm();
    this.progress.equippedTrail = id;
    saveProgress(this.progress);
    if (this.ready) this.arrows.setArrowTrail(id);
    this.audio.playEquipTrail(id);
    this.hud.syncProgressUI(this.progress);
    this.syncWindowState();
  }

  private unlockWorkshopItemWithCrystals(
    itemKey: string,
    cost: number,
    category: 'carving' | 'glove' | 'string' | 'trail',
    id: string
  ): void {
    if (this.progress.frostCrystals < cost) return;
    if (!this.progress.purchasedItems.includes(itemKey)) {
      this.progress.frostCrystals = Math.max(0, this.progress.frostCrystals - cost);
      this.progress.purchasedItems.push(itemKey);
    }
    this.audio.unlockAndStartBgm();
    this.audio.playCrystalReward();
    if (category === 'carving') {
      this.equipCarving(id as BowCarvingId);
    } else if (category === 'glove') {
      this.equipGlove(id as ArcherGloveId);
    } else if (category === 'string') {
      this.equipString(id as BowstringId);
    } else {
      this.equipTrail(id as ArrowTrailId);
    }
  }

  public setMovingIcePlatform(enabled: boolean): void {
    this.progress.movingIcePlatform = enabled;
    saveProgress(this.progress);
    this.hud.syncIcePlatformUI(enabled);
    if (this.ready) {
      this.icePlatform.configureForRound(enabled, this.gameMode, this.levelCfg.level);
    }
    this.syncWindowState();
  }

  public setIcePlatformMode(mode: IcePlatformMode): void {
    this.progress.movingIcePlatform = mode !== 'stationary';
    saveProgress(this.progress);
    this.hud.syncIcePlatformUI(this.progress.movingIcePlatform);
    if (this.ready) {
      this.icePlatform.setMode(mode);
    }
    this.syncWindowState();
  }

  public returnToTitle(): void {
    this.isDrawing = false;
    this.fullDrawLocked = false;
    this.charge = 0;
    this.timeFreezeLeft = 0;
    this.audio.stopWind();
    if (this.gameMode === 'daily') {
      this.nightBlizzard = this.preDailyBlizzard;
      this.hud.syncBlizzardUI(this.nightBlizzard);
    }
    this.activeDaily = null;
    this.hud.syncModifierBadge(null);
    this.screen = 'title';
    if (this.ready) {
      this.bow.setPreviewMode(false);
      this.arrows.clearAll();
      this.boss.clear();
      this.hud.updateBossHud(false, '', 0, 0, 0);
      this.levelCfg = getLevelConfig(this.progress.currentLevel);
      this.environment.setAuroraContext(this.levelCfg.level, false, false, false);
      this.environment.applyChapterTheme(this.levelCfg.chapter, this.nightBlizzard, this.weather, false);
      this.targets.setBlizzardMode(this.nightBlizzard);
      this.targetRigs.configureForRound(this.levelCfg, this.gameMode);
      this.targets.spawnInitialWave(this.levelCfg);
    }
    this.hud.syncProgressUI(this.progress);
    this.hud.setScreen('title');
    this.syncWindowState();
  }

  public setWeather(weather: WeatherState, instant = false): void {
    this.weather = weather;
    this.hud.syncWeatherUI(weather);
    if (this.ready) {
      this.environment.setWeather(weather, instant);
    }
    // Adjust bloom softly so aurora & glowing frost pop without washing out snow
    if (this.nightBlizzard) {
      this.bloomPass.strength = 0.44;
      this.bloomPass.threshold = 0.78;
    } else if (weather === 'frosty_aurora') {
      this.bloomPass.strength = 0.38;
      this.bloomPass.threshold = 0.84;
    } else {
      this.bloomPass.strength = 0.30;
      this.bloomPass.threshold = 0.92;
    }
    this.syncWindowState();
  }

  private advanceDynamicWeather(): void {
    const idx = WEATHER_ORDER.indexOf(this.weather);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.setWeather(next, false);

    if (this.screen === 'playing') {
      const label =
        next === 'heavy_blizzard'
          ? '🌨 HEAVY BLIZZARD INCOMING!'
          : next === 'frosty_aurora'
          ? '✨ CLEAR FROSTY AURORA'
          : '❄ GENTLE SNOWFALL';
      const style = next === 'frosty_aurora' ? 'timefreeze' : next === 'heavy_blizzard' ? 'crystal' : 'normal';
      this.hud.spawnPopup(window.innerWidth * 0.5, window.innerHeight * 0.22, label, style);
    }
  }

  public setBlizzardMode(enabled: boolean): void {
    this.nightBlizzard = enabled;
    this.hud.syncBlizzardUI(enabled);

    this.bloomPass.strength = enabled ? 0.44 : this.weather === 'frosty_aurora' ? 0.38 : 0.30;
    this.bloomPass.threshold = enabled ? 0.78 : this.weather === 'frosty_aurora' ? 0.84 : 0.92;

    if (this.ready) {
      if (enabled) {
        this.weather = 'heavy_blizzard';
        this.hud.syncWeatherUI(this.weather);
      }
      this.environment.applyChapterTheme(this.levelCfg.chapter, enabled, this.weather, false);
      this.targets.setBlizzardMode(enabled);
      this.boss.setBlizzardMode(enabled);
      if (enabled) {
        const sign = Math.sign(this.windX || 1);
        this.windTargetX = sign * Math.max(3.6, this.levelCfg.windBase * 1.45 + 1.8) * this.getWindIntensityMultiplier();
      }
    }
    this.syncWindowState();
  }

  private getWindIntensityMultiplier(): number {
    return WIND_INTENSITY_MULT[this.progress.windIntensity] ?? 1.0;
  }

  public setWindIntensity(preset: WindIntensityPreset): void {
    this.progress.windIntensity = preset;
    saveProgress(this.progress);
    this.hud.syncWindIntensityUI(preset);
    const mult = this.getWindIntensityMultiplier();
    const sign = Math.sign(this.windTargetX || this.windX || 1);
    const base = Math.max(0.6, this.levelCfg.windBase);
    this.windTargetX = sign * base * mult * (0.85 + Math.random() * 0.35);
    this.windTimer = Math.min(this.windTimer, 0.8);
    this.syncWindowState();
  }

  public triggerBonusWave(): void {
    if (!this.ready) return;
    this.bonusWaveLeft = 14.0;
    this.audio.playBonusWaveStart();
    if (this.screen === 'playing') {
      this.hud.spawnPopup(
        window.innerWidth * 0.5,
        window.innerHeight * 0.29,
        '✨ BONUS FROST WAVE!',
        'rare-golden'
      );
    }
    // Immediately guarantee an exciting rare target on wave start
    if (!this.targets.targets.some((t) => !t.hit && t.kind === 'rareGoldenFrost')) {
      this.targets.spawnSpecialTarget(this.levelCfg, 'rareGoldenFrost');
    }
    if (!this.targets.targets.some((t) => !t.hit && t.kind === 'crystalMultiplier')) {
      this.targets.spawnSpecialTarget(this.levelCfg, 'crystalMultiplier');
    }
    this.syncWindowState();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.screen === 'playing') {
        this.audio.unlockAndStartBgm();
        this.cycleArrowType();
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        markTouchInput();
        this.hud.refreshControlCopy();
      }
      this.audio.unlockAndStartBgm();
      if (this.screen !== 'playing') return;
      if (e.pointerType === 'touch') {
        if (this.activeTouchId !== null) return;
        this.activeTouchId = e.pointerId;
      } else if (e.button !== 0) {
        return;
      }
      this.updateAimFromClient(e.clientX, e.clientY);
      this.beginDraw();
    });

    window.addEventListener('pointermove', (e) => {
      if (this.screen !== 'playing') return;
      if (e.pointerType === 'touch' && e.pointerId !== this.activeTouchId) return;
      this.updateAimFromClient(e.clientX, e.clientY);
    });

    window.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') {
        if (e.pointerId !== this.activeTouchId) return;
        this.activeTouchId = null;
      }
      if (this.screen === 'playing' && this.isDrawing) {
        this.releaseShot();
      }
    });

    window.addEventListener('pointercancel', () => {
      this.activeTouchId = null;
      this.isDrawing = false;
      this.charge = 0;
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM') {
        const muted = this.audio.toggleMute();
        this.hud.updateMuteIcon(muted);
        this.syncWindowState();
        return;
      }
      if (e.code === 'KeyB' && this.screen === 'title') {
        this.audio.unlockAndStartBgm();
        this.audio.playUiClick();
        this.setBlizzardMode(!this.nightBlizzard);
        return;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (this.screen === 'playing') this.pause();
        else if (this.screen === 'paused') this.resume();
        else if (this.screen === 'workshop') this.closeWorkshop();
        else if (this.screen === 'daily') this.closeDailyBoard();
        else if (this.screen === 'tournament') this.closeTournamentBoard();
        return;
      }
      if (this.screen !== 'playing') return;

      if (e.code === 'Digit1') {
        this.selectArrowType('standard');
        return;
      }
      if (e.code === 'Digit2') {
        this.selectArrowType('explosive');
        return;
      }
      if (e.code === 'Digit3') {
        this.selectArrowType('piercing');
        return;
      }
      if (e.code === 'Digit4') {
        this.selectArrowType('fire');
        return;
      }
      if (e.code === 'Digit5') {
        this.selectArrowType('lightning');
        return;
      }
      if (e.code === 'KeyQ' && !e.repeat) {
        this.cycleArrowType(-1);
        return;
      }
      if (e.code === 'KeyE' && !e.repeat) {
        this.cycleArrowType(1);
        return;
      }

      this.keys.add(e.code);
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.audio.unlockAndStartBgm();
        this.beginDraw();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.screen === 'playing' && this.isDrawing) {
        e.preventDefault();
        this.releaseShot();
      }
    });
  }

  public selectArrowType(type: ArrowType): void {
    if (type === 'explosive' && this.arrowAmmo.explosive <= 0) return;
    if (type === 'piercing' && this.arrowAmmo.piercing <= 0) return;
    if (type === 'fire' && this.arrowAmmo.fire <= 0) return;
    if (type === 'lightning' && this.arrowAmmo.lightning <= 0) return;
    if (this.activeArrowType === type) return;
    this.activeArrowType = type;
    if (this.ready) {
      this.bow.setArrowType(type);
    }
    this.hud.syncQuiverUI(this.activeArrowType, this.arrowAmmo);
    this.audio.playUiClick();
    this.syncWindowState();
  }

  private cycleArrowType(dir: 1 | -1 = 1): void {
    const order: ArrowType[] = ['standard', 'explosive', 'piercing', 'fire', 'lightning'];
    const startIdx = order.indexOf(this.activeArrowType);
    for (let step = 1; step <= order.length; step++) {
      const idx = (startIdx + step * dir + order.length * 2) % order.length;
      const candidate = order[idx];
      if (
        candidate === 'standard' ||
        (candidate === 'explosive' && this.arrowAmmo.explosive > 0) ||
        (candidate === 'piercing' && this.arrowAmmo.piercing > 0) ||
        (candidate === 'fire' && this.arrowAmmo.fire > 0) ||
        (candidate === 'lightning' && this.arrowAmmo.lightning > 0)
      ) {
        this.selectArrowType(candidate);
        return;
      }
    }
  }

  public grantSpecialArrows(
    explosive: number,
    piercing: number,
    fire = 0,
    lightning = 0,
    popupWorldPos?: THREE.Vector3
  ): void {
    const prevExp = this.arrowAmmo.explosive;
    const prevPrc = this.arrowAmmo.piercing;
    const prevFire = this.arrowAmmo.fire;
    const prevBolt = this.arrowAmmo.lightning;
    this.arrowAmmo.explosive = Math.min(this.maxSpecialAmmo, this.arrowAmmo.explosive + explosive);
    this.arrowAmmo.piercing = Math.min(this.maxSpecialAmmo, this.arrowAmmo.piercing + piercing);
    this.arrowAmmo.fire = Math.min(this.maxSpecialAmmo, this.arrowAmmo.fire + fire);
    this.arrowAmmo.lightning = Math.min(this.maxSpecialAmmo, this.arrowAmmo.lightning + lightning);
    const addedExp = this.arrowAmmo.explosive - prevExp;
    const addedPrc = this.arrowAmmo.piercing - prevPrc;
    const addedFire = this.arrowAmmo.fire - prevFire;
    const addedBolt = this.arrowAmmo.lightning - prevBolt;
    if (addedExp <= 0 && addedPrc <= 0 && addedFire <= 0 && addedBolt <= 0) return;

    this.hud.syncQuiverUI(this.activeArrowType, this.arrowAmmo);
    this.audio.playPowerupEarned();

    const pos = popupWorldPos
      ? this.projectToScreen(popupWorldPos)
      : { x: window.innerWidth * 0.5, y: window.innerHeight * 0.62, inFront: true };
    if (pos.inFront) {
      const parts: string[] = [];
      if (addedExp > 0) parts.push(`+${addedExp} FROST BURST`);
      if (addedPrc > 0) parts.push(`+${addedPrc} PIERCING`);
      if (addedFire > 0) parts.push(`+${addedFire} 🔥 FIRE`);
      if (addedBolt > 0) parts.push(`+${addedBolt} ⚡ LIGHTNING`);
      const style =
        addedFire > 0 ? 'fire' : addedBolt > 0 ? 'lightning' : addedExp > 0 ? 'explosive' : 'piercing';
      this.hud.spawnPopup(pos.x, pos.y - 46, `${parts.join(' & ')}!`, style);
    }
    this.syncWindowState();
  }

  private handleResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const maxDpr = isCoarsePointer ? 2.0 : 2.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
  };

  private updateAimFromClient(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    this.aimX = Math.max(-0.92, Math.min(0.92, nx));
    this.aimY = Math.max(-0.72, Math.min(0.86, ny));
  }

  private beginDraw(): void {
    if (!this.ready || this.screen !== 'playing') return;
    this.isDrawing = true;
    this.drawTime = 0;
    this.fullDrawLocked = false;
    this.bow.showNockedArrow();
    this.audio.playDraw();
  }

  private releaseShot(): void {
    if (!this.isDrawing || !this.ready) return;
    this.isDrawing = false;
    this.fullDrawLocked = false;
    const releaseCharge = Math.max(0.28, this.charge);
    this.charge = 0;
    this.shots++;

    let firedType: ArrowType = this.activeArrowType;
    if (firedType === 'explosive') {
      if (this.arrowAmmo.explosive > 0) this.arrowAmmo.explosive--;
      else firedType = 'standard';
    } else if (firedType === 'piercing') {
      if (this.arrowAmmo.piercing > 0) this.arrowAmmo.piercing--;
      else firedType = 'standard';
    } else if (firedType === 'fire') {
      if (this.arrowAmmo.fire > 0) this.arrowAmmo.fire--;
      else firedType = 'standard';
    } else if (firedType === 'lightning') {
      if (this.arrowAmmo.lightning > 0) this.arrowAmmo.lightning--;
      else firedType = 'standard';
    }

    if (
      (this.activeArrowType === 'explosive' && this.arrowAmmo.explosive <= 0) ||
      (this.activeArrowType === 'piercing' && this.arrowAmmo.piercing <= 0) ||
      (this.activeArrowType === 'fire' && this.arrowAmmo.fire <= 0) ||
      (this.activeArrowType === 'lightning' && this.arrowAmmo.lightning <= 0)
    ) {
      this.activeArrowType = 'standard';
    }
    this.bow.setArrowType(this.activeArrowType);
    this.hud.syncQuiverUI(this.activeArrowType, this.arrowAmmo);

    this.raycaster.setFromCamera(new THREE.Vector2(this.aimX, this.aimY), this.camera);
    const aimPoint = this.raycaster.ray.origin
      .clone()
      .addScaledVector(this.raycaster.ray.direction, 32);

    this.bow.getMuzzleWorldPosition(this.tmpMuzzle);
    const shootDir = aimPoint.sub(this.tmpMuzzle).normalize();

    this.arrows.fireArrow(this.tmpMuzzle, shootDir, releaseCharge, firedType);
    this.bow.triggerReleaseSnap(releaseCharge);
    this.audio.playRelease(releaseCharge, firedType, this.tmpMuzzle);
    triggerHaptic(Math.round(12 + releaseCharge * 10));
    this.shakeIntensity = Math.max(
      this.shakeIntensity,
      (firedType === 'piercing' || firedType === 'lightning' ? 0.024 : 0.016) + 0.024 * releaseCharge
    );
    this.fovRecoil = (firedType === 'piercing' ? 2.4 : 1.6) + releaseCharge * 3.2;
    this.syncWindowState();
  }

  private getWeeklyBestScore(): number {
    const { weekKey } = getWeeklyTournamentInfo();
    const saved = this.progress.tournamentWeeklyBest?.[weekKey] ?? 0;
    const local = loadWeeklyTournamentBest(weekKey);
    return Math.max(saved, local);
  }

  private getCurrentModeBest(): number {
    if (this.gameMode === 'tournament') return Math.max(this.getWeeklyBestScore(), this.score);
    if (this.gameMode === 'endless') return Math.max(this.progress.endlessBest, this.score);
    if (this.gameMode === 'timeattack') return Math.max(this.progress.timeAttackBest, this.score);
    if (this.gameMode === 'endurance') return Math.max(this.progress.enduranceBest, this.score);
    return Math.max(this.progress.bestScore, this.score);
  }

  public startTournament(): void {
    if (!this.ready) return;
    if (this.gameMode === 'daily') {
      this.nightBlizzard = this.preDailyBlizzard;
      this.hud.syncBlizzardUI(this.nightBlizzard);
    }
    this.activeDaily = null;
    this.hud.syncModifierBadge(null);
    this.gameMode = 'tournament';
    this.tournamentWave = 1;
    this.enduranceElapsed = 0;
    this.enduranceSpeedMult = 1.0;
    this.endlessWave = 1;
    this.maxLives = 5;
    this.lives = this.maxLives;
    this.levelCfg = getTournamentWaveConfig(1);
    this.weather = 'frosty_aurora';
    this.weatherTimer = 999; // Keep shimmering aurora night sky throughout the tournament
    this.beginRound();
  }

  public startMode(mode: GameMode): void {
    if (!this.ready) return;
    if (mode === 'campaign') {
      this.startLevel(this.progress.currentLevel);
      return;
    }
    if (mode === 'daily') {
      this.openDailyBoard();
      return;
    }
    if (mode === 'tournament') {
      this.startTournament();
      return;
    }
    if (this.gameMode === 'daily') {
      this.nightBlizzard = this.preDailyBlizzard;
      this.hud.syncBlizzardUI(this.nightBlizzard);
    }
    this.activeDaily = null;
    this.hud.syncModifierBadge(null);
    this.gameMode = mode;
    this.enduranceElapsed = 0;
    this.enduranceSpeedMult = 1.0;
    this.endlessWave = 1;
    this.tournamentWave = 1;
    this.maxLives = mode === 'endless' ? 3 : 5;
    this.lives = this.maxLives;

    this.levelCfg =
      mode === 'endless'
        ? getEndlessRushConfig(1, 1.0)
        : mode === 'timeattack'
        ? getTimeAttackConfig()
        : getEnduranceConfig(1.0);
    this.weather = this.nightBlizzard
      ? 'heavy_blizzard'
      : mode === 'endurance'
      ? 'frosty_aurora'
      : 'gentle_snow';
    this.weatherTimer = mode === 'timeattack' ? 14 : mode === 'endless' ? 15 : 18;
    this.beginRound();
  }

  public startLevel(levelNum: number): void {
    if (!this.ready) return;
    if (this.gameMode === 'daily') {
      this.nightBlizzard = this.preDailyBlizzard;
      this.hud.syncBlizzardUI(this.nightBlizzard);
    }
    this.activeDaily = null;
    this.hud.syncModifierBadge(null);
    this.gameMode = 'campaign';
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(levelNum)));
    this.levelCfg = getLevelConfig(clamped);
    this.progress.currentLevel = clamped;
    saveProgress(this.progress);

    this.maxLives = 5;
    this.lives = this.maxLives;
    this.enduranceElapsed = 0;
    this.enduranceSpeedMult = 1.0;
    this.endlessWave = 1;
    this.tournamentWave = 1;
    this.weather = this.nightBlizzard
      ? 'heavy_blizzard'
      : this.levelCfg.isBossLevel || clamped >= 35
      ? 'frosty_aurora'
      : getInitialWeatherForLevel(clamped);
    this.weatherTimer = 17 + (clamped % 4) * 2;
    this.beginRound();
  }

  public startDailyChallenge(challenge: DailyChallengeDef): void {
    if (!this.ready) return;
    if (this.gameMode !== 'daily') {
      this.preDailyBlizzard = this.nightBlizzard;
    }
    this.gameMode = 'daily';
    this.activeDaily = challenge;
    this.levelCfg = { ...challenge.levelConfig };
    this.maxLives = 5;
    this.lives = this.maxLives;
    this.enduranceElapsed = 0;
    this.enduranceSpeedMult = 1.0;
    this.endlessWave = 1;
    this.tournamentWave = 1;

    this.nightBlizzard = challenge.nightBlizzard;
    this.weather = challenge.weather;
    this.weatherTimer = 999; // Keep challenge atmosphere consistent for the trial
    this.hud.syncBlizzardUI(this.nightBlizzard);
    this.hud.syncModifierBadge(challenge);
    this.bloomPass.strength = this.nightBlizzard ? 0.42 : this.weather === 'frosty_aurora' ? 0.36 : 0.28;
    this.bloomPass.threshold = this.nightBlizzard ? 0.78 : this.weather === 'frosty_aurora' ? 0.84 : 0.88;
    this.beginRound();
  }

  private beginRound(): void {
    this.score = 0;
    this.hits = 0;
    this.shots = 0;
    this.combo = 1;
    this.bestCombo = 1;
    this.comboStreakHits = 0;
    this.bullseyeStreak = 0;
    this.runeBurstsTriggered = 0;
    this.secondChanceUsedThisRound = false;
    this.timeLeft = this.levelCfg.timeLimit;
    this.timeFreezeLeft = 0;
    this.crystalMultiplier = 1;
    this.crystalMultiplierLeft = 0;
    const isBonusMode =
      this.gameMode === 'tournament' ||
      this.gameMode === 'timeattack' ||
      this.gameMode === 'endless' ||
      this.gameMode === 'endurance' ||
      this.gameMode === 'daily' ||
      this.levelCfg.isBossLevel ||
      this.levelCfg.level % 5 === 0;
    this.bonusWaveLeft = 0;
    this.bonusWaveTimer = isBonusMode ? 9 + Math.random() * 5 : 15 + Math.random() * 8;
    this.isDrawing = false;
    this.charge = 0;
    this.aimX = 0;
    this.aimY = 0.06;

    this.activeArrowType = 'standard';
    if (this.gameMode === 'daily' && this.activeDaily) {
      this.arrowAmmo = {
        explosive: this.activeDaily.startExplosiveAmmo,
        piercing: this.activeDaily.startPiercingAmmo,
        fire: 2,
        lightning: 2,
      };
    } else if (this.gameMode === 'tournament') {
      this.arrowAmmo = { explosive: 2, piercing: 2, fire: 3, lightning: 3 };
    } else {
      this.arrowAmmo = { explosive: 2, piercing: 2, fire: 2, lightning: 2 };
    }

    const sign = Math.random() < 0.5 ? 1 : -1;
    const windPresetMult = this.getWindIntensityMultiplier();
    const weatherWindBoost = this.weather === 'heavy_blizzard' ? 1.4 : this.weather === 'frosty_aurora' ? 0.85 : 1.0;
    const dailyWindBoost =
      this.gameMode === 'daily' && this.activeDaily?.modifier === 'gale_wind' ? 1.45 : 1.0;
    const baseWind = (this.nightBlizzard
      ? this.levelCfg.windBase * 1.45 + 1.8
      : this.levelCfg.windBase * weatherWindBoost * dailyWindBoost) * windPresetMult;
    this.windX = sign * baseWind * (0.65 + Math.random() * 0.45);
    this.windTargetX = this.windX;
    this.windTimer =
      this.nightBlizzard || dailyWindBoost > 1 || this.progress.windIntensity === 'extreme_blizzard' ? 1.6 : 3.5;

    if (this.ready) {
      this.bow.setPreviewMode(false, false);
      this.applyEquippedCustomisations();
      this.icePlatform.configureForRound(this.progress.movingIcePlatform, this.gameMode, this.levelCfg.level);
      const isNightAurora = this.gameMode === 'tournament' || Boolean(this.levelCfg.isBossLevel) || this.levelCfg.level >= 35;
      this.environment.setAuroraContext(this.levelCfg.level, Boolean(this.levelCfg.isBossLevel), isNightAurora, true);
      this.environment.applyChapterTheme(this.levelCfg.chapter, this.nightBlizzard, this.weather, true);
      this.targets.setBlizzardMode(this.nightBlizzard);
      this.arrows.clearAll();
      this.boss.clear();
      this.targetRigs.configureForRound(this.levelCfg, this.gameMode);
      this.targets.spawnInitialWave(this.levelCfg);
      if (this.gameMode === 'campaign' && this.levelCfg.isBossLevel) {
        this.boss.spawnForLevel(this.levelCfg.level, this.levelCfg.title, this.nightBlizzard);
        this.hud.spawnPopup(
          window.innerWidth * 0.5,
          window.innerHeight * 0.28,
          '❄ FROST GOLEM AWAKENS! USE 🔥 FIRE TO MELT ICE SHIELD!',
          'timefreeze'
        );
      }
      this.bow.setArrowType(this.activeArrowType);
      this.bow.showNockedArrow();
    }

    this.screen = 'playing';
    this.hud.syncWeatherUI(this.weather);
    this.hud.syncWindIntensityUI(this.progress.windIntensity);
    this.hud.syncIcePlatformUI(this.progress.movingIcePlatform);
    this.hud.setScreen('playing', this.levelCfg, this.gameMode, this.activeDaily);
    this.hud.syncQuiverUI(this.activeArrowType, this.arrowAmmo);
    this.hud.updatePlatformAndStreakHud(
      this.ready ? this.icePlatform.isMoving() : false,
      this.ready ? this.icePlatform.getMode() : 'stationary',
      0,
      this.bullseyeStreak
    );
    this.hud.updateBossHud(
      this.ready && this.boss.isActive(),
      this.ready ? this.boss.getBossName() : '',
      this.ready ? this.boss.getHp() : 0,
      this.ready ? this.boss.getMaxHp() : 0,
      this.ready ? this.boss.getIncomingSnowballCount() : 0
    );
    this.hud.updateGameplayHud(
      this.levelCfg,
      this.score,
      this.getCurrentModeBest(),
      this.hits,
      this.combo,
      this.timeLeft,
      this.windX,
      this.timeFreezeLeft,
      this.gameMode,
      this.lives,
      this.maxLives,
      this.enduranceElapsed,
      this.enduranceSpeedMult,
      this.activeDaily,
      this.ready ? this.boss.getHp() : 0,
      this.ready ? this.boss.getMaxHp() : 0,
      this.bonusWaveLeft,
      this.crystalMultiplier,
      this.crystalMultiplierLeft
    );
    if (!this.levelCfg.isBossLevel) {
      this.hud.showLevelIntroBanner(this.levelCfg, this.gameMode, this.activeDaily);
    }
    this.audio.playRoundStart();
    this.syncWindowState();
  }

  public pause(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'paused';
    this.isDrawing = false;
    this.charge = 0;
    this.audio.stopWind();
    this.hud.setScreen('paused', this.levelCfg, this.gameMode, this.activeDaily);
    this.syncWindowState();
  }

  public resume(): void {
    if (this.screen !== 'paused') return;
    this.screen = 'playing';
    this.hud.setScreen('playing', this.levelCfg, this.gameMode, this.activeDaily);
    this.syncWindowState();
  }

  private handleExplosion = (worldPos: THREE.Vector3, hitCount: number): void => {
    this.audio.playFrostExplosion(hitCount, worldPos);
    this.shakeIntensity = Math.max(this.shakeIntensity, hitCount >= 2 ? 0.085 : 0.055);
    triggerHaptic(hitCount >= 2 ? 45 : 28);
    if (hitCount >= 2) {
      const screenPt = this.projectToScreen(worldPos);
      if (screenPt.inFront) {
        this.hud.spawnPopup(screenPt.x, screenPt.y - 44, `FROST BLAST x${hitCount}!`, 'explosive');
      }
    }
  };

  private handleLightningChain = (worldPos: THREE.Vector3, chainCount: number): void => {
    this.audio.playLightningChain(chainCount, worldPos);
    this.shakeIntensity = Math.max(this.shakeIntensity, chainCount >= 2 ? 0.072 : 0.042);
    triggerHaptic(chainCount >= 2 ? 40 : 24);
    if (chainCount >= 2) {
      const screenPt = this.projectToScreen(worldPos);
      if (screenPt.inFront) {
        this.hud.spawnPopup(screenPt.x, screenPt.y - 48, `⚡ CHAIN LIGHTNING x${chainCount}!`, 'lightning');
      }
    }
  };

  private handleRuneBurst = (worldPos: THREE.Vector3, splashCount: number): void => {
    this.runeBurstsTriggered++;
    this.audio.playFrostRuneBurst(worldPos, splashCount);
    const bonus = Math.round((120 + splashCount * 150) * this.combo * this.crystalMultiplier);
    this.score += bonus;
    if ((this.gameMode === 'campaign' || this.gameMode === 'daily') && this.score > this.progress.bestScore) {
      this.progress.bestScore = this.score;
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, splashCount >= 1 ? 0.082 : 0.058);
    triggerHaptic(splashCount >= 1 ? 42 : 30);

    const screenPt = this.projectToScreen(worldPos);
    if (screenPt.inFront) {
      const msg =
        splashCount >= 1
          ? `❄ FROST RUNE NOVA x${splashCount + 1}! +${bonus}`
          : `❄ FROST RUNE BURST! +${bonus}`;
      this.hud.spawnPopup(screenPt.x, screenPt.y - 48, msg, 'timefreeze');
    }
  };

  private handleBossHit = (hit: BossHitResult, arrowType: ArrowType): void => {
    if (this.screen !== 'playing') return;

    this.hits++;
    this.comboStreakHits++;
    this.combo = Math.min(8, this.combo + (hit.kind === 'weakpoint' || hit.shieldMelted ? 2 : 1));
    this.bestCombo = Math.max(this.bestCombo, this.combo);

    const blizzardMult = this.nightBlizzard ? 1.25 : 1.0;
    const earned = Math.round(hit.points * this.combo * blizzardMult * this.crystalMultiplier) + hit.defeatBonus;
    this.score += earned;
    if (this.score > this.progress.bestScore) {
      this.progress.bestScore = this.score;
    }

    if (hit.kind === 'snowball') {
      this.audio.playSnowballIntercept(hit.worldPoint);
      triggerHaptic(24);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.032);
    } else if (hit.defeated) {
      this.audio.playGolemDefeat(hit.worldPoint);
      this.arrows.spawnFrostExplosion(hit.worldPoint);
      triggerHaptic(55);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.11);
    } else {
      if (arrowType === 'fire') {
        this.audio.playFireImpact(Boolean(hit.shieldMelted), hit.worldPoint);
      } else if (hit.shieldBroken) {
        this.audio.playShieldCrack(hit.worldPoint);
      } else if (arrowType === 'piercing') {
        this.audio.playPiercingHit(2);
      }
      this.audio.playGolemHit(hit.kind === 'weakpoint' || Boolean(hit.shieldMelted), hit.worldPoint);
      triggerHaptic(hit.kind === 'weakpoint' || hit.shieldMelted ? 36 : 20);
      this.shakeIntensity = Math.max(this.shakeIntensity, hit.shieldMelted ? 0.068 : hit.kind === 'weakpoint' ? 0.052 : 0.03);
    }

    const screenPt = this.projectToScreen(hit.worldPoint);
    if (screenPt.inFront) {
      const style = hit.defeated
        ? 'golden'
        : hit.shieldMelted || arrowType === 'fire'
        ? 'fire'
        : arrowType === 'lightning'
        ? 'lightning'
        : hit.kind === 'weakpoint'
        ? 'timefreeze'
        : hit.kind === 'snowball'
        ? 'crystal'
        : 'bullseye';
      const suffix = hit.defeated ? ` · +${hit.defeatBonus} BOSS BONUS!` : this.combo >= 2 ? ` · x${this.combo}` : '';
      this.hud.spawnPopup(screenPt.x, screenPt.y - 22, `+${earned} ${hit.label}${suffix}`, style);
    }
  };

  private applyBullseyeStreak(newStreak: number): void {
    this.bullseyeStreak = Math.max(0, Math.floor(newStreak));
    if (this.bullseyeStreak > this.progress.bestBullseyeStreak) {
      const unlockedBefore = getUnlockedIds(this.progress);
      this.progress.bestBullseyeStreak = this.bullseyeStreak;
      const newlyUnlocked = findNewlyUnlockedSkins(unlockedBefore, this.progress);
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
      if (newlyUnlocked.length > 0) {
        this.audio.playSkinUnlock();
        for (const item of newlyUnlocked) {
          this.hud.showSkinUnlockToast(item);
        }
      }
    }
    this.syncWindowState();
  }

  private grantLowestSpecialArrow(worldPos: THREE.Vector3): void {
    const entries: { key: keyof ArrowInventory; val: number }[] = [
      { key: 'fire', val: this.arrowAmmo.fire },
      { key: 'lightning', val: this.arrowAmmo.lightning },
      { key: 'explosive', val: this.arrowAmmo.explosive },
      { key: 'piercing', val: this.arrowAmmo.piercing },
    ];
    entries.sort((a, b) => a.val - b.val);
    const pick = entries[0].key;
    this.grantSpecialArrows(
      pick === 'explosive' ? 1 : 0,
      pick === 'piercing' ? 1 : 0,
      pick === 'fire' ? 1 : 0,
      pick === 'lightning' ? 1 : 0,
      worldPos
    );
  }

  private handleHit = (hit: HitResult, arrowType: ArrowType, multiHitIndex: number): void => {
    if (this.screen !== 'playing') return;

    this.hits++;
    this.comboStreakHits++;
    if (hit.isBullseye) {
      this.applyBullseyeStreak(this.bullseyeStreak + 1);
    } else if (!hit.shieldDeflected) {
      this.bullseyeStreak = 0;
    }
    const isComboMaster = this.gameMode === 'daily' && this.activeDaily?.modifier === 'combo_master';
    const bonusCombo =
      hit.target.kind === 'golden' || hit.target.kind === 'rareGoldenFrost' || hit.shieldMelted || isComboMaster
        ? 2
        : 1;
    this.combo = Math.min(8, this.combo + bonusCombo);
    this.bestCombo = Math.max(this.bestCombo, this.combo);

    // Activate or stack Crystal Multiplier boost before computing earned score
    if (hit.activatesCrystalMultiplier) {
      this.crystalMultiplier = this.crystalMultiplierLeft > 0 ? Math.min(3, this.crystalMultiplier + 1) : 2;
      this.crystalMultiplierLeft = 12.0;
    }

    // Grant direct Frost Crystals from Rare Golden Frost & Crystal Multiplier targets
    if (hit.bonusCrystals && hit.bonusCrystals > 0) {
      this.progress.frostCrystals += hit.bonusCrystals;
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
    }

    const blizzardMult = this.nightBlizzard && this.gameMode !== 'daily' ? 1.25 : 1.0;
    const dailyMult = this.gameMode === 'daily' && this.activeDaily ? this.activeDaily.scoreMultiplier : 1.0;
    const pierceBonus = arrowType === 'piercing' && multiHitIndex >= 2 ? 1.25 : 1.0;
    const earned = Math.round(
      hit.points * this.combo * blizzardMult * dailyMult * pierceBonus * this.crystalMultiplier
    );
    this.score += earned;
    if ((this.gameMode === 'campaign' || this.gameMode === 'daily') && this.score > this.progress.bestScore) {
      this.progress.bestScore = this.score;
    }

    // Time-Attack Rush bonuses: +2s on Bullseye / Golden / Rare Golden Frost, +1s every 4-hit streak
    let bonusTimeAdded = 0;
    if (this.gameMode === 'timeattack') {
      if (
        hit.isBullseye ||
        hit.target.kind === 'golden' ||
        hit.target.kind === 'rareGoldenFrost' ||
        hit.label === 'TOP HAT HIT!'
      ) {
        bonusTimeAdded = hit.target.kind === 'rareGoldenFrost' ? 3 : 2;
      } else if (this.comboStreakHits > 0 && this.comboStreakHits % 4 === 0) {
        bonusTimeAdded = 1;
      }
      if (bonusTimeAdded > 0) {
        this.timeLeft = Math.min(60, this.timeLeft + bonusTimeAdded);
      }
    }

    // Moving Endurance: Golden / Rare Golden Frost restores +1 life (up to maxLives)
    let healedLife = false;
    if (
      this.gameMode === 'endurance' &&
      (hit.target.kind === 'golden' || hit.target.kind === 'rareGoldenFrost') &&
      this.lives < this.maxLives
    ) {
      this.lives++;
      healedLife = true;
    }

    if (hit.triggersTimeFreeze) {
      this.timeFreezeLeft = Math.min(6.0, Math.max(4.5, this.timeFreezeLeft + 3.0));
    }

    // Earn elemental & power-up arrows via Golden Snowflakes, Time-Freeze Crystals, or 4-hit streaks
    if (hit.target.kind === 'golden' || hit.target.kind === 'rareGoldenFrost') {
      this.grantSpecialArrows(1, 1, 1, 1, hit.worldPoint);
    } else if (hit.triggersTimeFreeze) {
      this.grantLowestSpecialArrow(hit.worldPoint);
    } else if (this.comboStreakHits > 0 && this.comboStreakHits % 4 === 0) {
      this.grantLowestSpecialArrow(hit.worldPoint);
    }

    // Reward hot streaks (every 5 consecutive hits) by triggering an unpredictable Bonus Frost Wave
    if (this.comboStreakHits > 0 && this.comboStreakHits % 5 === 0 && this.bonusWaveLeft <= 0) {
      this.triggerBonusWave();
    }

    if (arrowType === 'fire') {
      this.audio.playFireImpact(Boolean(hit.shieldMelted), hit.worldPoint);
    } else if (hit.shieldDeflected) {
      this.audio.playShieldCrack(hit.worldPoint);
    } else if (arrowType === 'piercing') {
      this.audio.playPiercingHit(multiHitIndex);
    }
    if (!hit.shieldDeflected) {
      this.audio.playHit(hit.sfxKind, this.combo, hit.worldPoint);
    }
    triggerHaptic(
      hit.shieldMelted ||
        hit.triggeredFrostRune ||
        hit.target.kind === 'rareGoldenFrost' ||
        hit.target.kind === 'crystalMultiplier' ||
        hit.target.kind === 'golden' ||
        hit.target.kind === 'timefreeze'
        ? 36
        : 18
    );
    this.shakeIntensity = Math.max(
      this.shakeIntensity,
      hit.shieldMelted || hit.target.kind === 'rareGoldenFrost' || hit.target.kind === 'crystalMultiplier'
        ? 0.056
        : hit.triggeredFrostRune || hit.target.kind === 'golden' || hit.target.kind === 'timefreeze'
        ? 0.045
        : 0.025
    );

    const screenPt = this.projectToScreen(hit.worldPoint);
    const popupStyle =
      hit.shieldMelted || arrowType === 'fire'
        ? 'fire'
        : arrowType === 'lightning'
        ? 'lightning'
        : hit.target.kind === 'rareGoldenFrost'
        ? 'rare-golden'
        : hit.target.kind === 'crystalMultiplier'
        ? 'prismatic'
        : hit.target.kind === 'golden'
        ? 'golden'
        : hit.target.kind === 'timefreeze' || hit.triggeredFrostRune
        ? 'timefreeze'
        : arrowType === 'piercing' && multiHitIndex >= 2
        ? 'piercing'
        : arrowType === 'explosive' && multiHitIndex >= 2
        ? 'explosive'
        : hit.target.kind === 'splitter' || hit.target.kind === 'splitterMini'
        ? 'splitter'
        : hit.isBullseye
        ? 'bullseye'
        : hit.target.kind === 'crystal' || hit.shieldDeflected
        ? 'crystal'
        : 'normal';

    const labelText =
      arrowType === 'piercing' && multiHitIndex >= 2 ? `PIERCE x${multiHitIndex}!` : hit.label;
    const bonusSuffix =
      hit.target.kind === 'rareGoldenFrost'
        ? ` · +${hit.bonusCrystals ?? 10} 💎!`
        : hit.target.kind === 'crystalMultiplier'
        ? ` · x${this.crystalMultiplier} SCORE (12s) · +${hit.bonusCrystals ?? 5} 💎!`
        : bonusTimeAdded > 0
        ? ` · +${bonusTimeAdded}s!`
        : healedLife
        ? ' · +1 ♥!'
        : hit.target.kind === 'golden'
        ? ' · +2 COMBO!'
        : hit.triggersTimeFreeze
        ? ' · 4.5s'
        : this.combo >= 2
        ? ` · x${this.combo}`
        : '';
    this.hud.spawnPopup(screenPt.x, screenPt.y - 16, `+${earned} ${labelText}${bonusSuffix}`, popupStyle);

    // Campaign or Daily Challenge immediate clear check (Boss levels clear when Frost Golem is defeated!)
    if (
      (this.gameMode === 'campaign' || this.gameMode === 'daily') &&
      !this.levelCfg.isBossLevel &&
      this.score >= this.levelCfg.targetScore &&
      this.hits >= this.levelCfg.targetHits
    ) {
      this.finishLevel(true);
    }
  };

  private handleMiss = (worldPos: THREE.Vector3): void => {
    this.comboStreakHits = 0;
    this.bullseyeStreak = 0;
    if (this.combo > 1) {
      this.combo = 1;
    }
    this.audio.playMiss();
    const screenPt = this.projectToScreen(worldPos);

    if (this.gameMode === 'daily' && this.activeDaily?.modifier === 'combo_master' && this.screen === 'playing') {
      this.score = Math.max(0, this.score - 150);
      if (screenPt.inFront) {
        this.hud.spawnPopup(screenPt.x, screenPt.y, 'MISS · -150', 'miss');
      }
      return;
    }

    if (this.gameMode === 'endless' && this.screen === 'playing') {
      this.lives = Math.max(0, this.lives - 1);
      const misses = Math.max(0, this.maxLives - this.lives);
      if (screenPt.inFront) {
        const msg =
          this.lives <= 0
            ? `MISS (${misses}/${this.maxLives}) · RUN OVER!`
            : this.lives === 1
            ? `MISS (${misses}/${this.maxLives}) · LAST CHANCE!`
            : `MISS (${misses}/${this.maxLives})`;
        this.hud.spawnPopup(screenPt.x, screenPt.y, msg, 'miss');
      }
      if (this.lives <= 0) {
        this.finishLevel(false);
      }
      return;
    }

    if (this.gameMode === 'endurance' && this.screen === 'playing') {
      this.lives = Math.max(0, this.lives - 1);
      if (screenPt.inFront) {
        this.hud.spawnPopup(screenPt.x, screenPt.y, 'MISS · -1 ♥', 'miss');
      }
      if (this.lives <= 0) {
        this.finishLevel(false);
      }
      return;
    }

    if (screenPt.inFront) {
      this.hud.spawnPopup(screenPt.x, screenPt.y, 'MISS', 'miss');
    }
  };

  private finishLevel(cleared: boolean): void {
    this.isDrawing = false;
    this.fullDrawLocked = false;
    this.charge = 0;
    this.timeFreezeLeft = 0;
    this.audio.stopWind();
    if (this.ready) {
      this.boss.clear();
      this.hud.updateBossHud(false, '', 0, 0, 0);
    }
    this.audio.playRoundEnd();

    const unlockedBefore = getUnlockedIds(this.progress);
    let stars = 0;
    let isNewBest = false;
    let crystalsAwarded = 0;

    if (this.gameMode === 'tournament') {
      const { weekKey } = getWeeklyTournamentInfo();
      const prevWeeklyBest = this.getWeeklyBestScore();
      if (this.score > prevWeeklyBest) {
        isNewBest = true;
        this.audio.playLevelClearCelebration();
      }
      const nextBest = Math.max(prevWeeklyBest, this.score);
      if (!this.progress.tournamentWeeklyBest) {
        this.progress.tournamentWeeklyBest = {};
      }
      this.progress.tournamentWeeklyBest[weekKey] = nextBest;
      saveWeeklyTournamentBest(weekKey, nextBest);
      if (this.score > this.progress.bestScore) {
        this.progress.bestScore = this.score;
      }
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
      this.screen = 'gameover';
    } else if (this.gameMode === 'daily' && this.activeDaily) {
      if (cleared) {
        const dateKey = this.activeDaily.dateKey;
        const alreadyDone = isDailyChallengeCompleted(this.progress, this.activeDaily.id, dateKey);
        if (!alreadyDone) {
          if (!this.progress.dailyCompleted[dateKey]) {
            this.progress.dailyCompleted[dateKey] = [];
          }
          this.progress.dailyCompleted[dateKey].push(this.activeDaily.id);
          crystalsAwarded = this.activeDaily.crystalReward;
          this.progress.frostCrystals += crystalsAwarded;
          this.audio.playCrystalReward();
        } else {
          this.audio.playLevelClearCelebration();
        }
        const timeBonus = Math.round(this.timeLeft * 10);
        this.score += timeBonus;
        if (this.score > this.progress.bestScore) {
          this.progress.bestScore = this.score;
        }
        saveProgress(this.progress);
        this.hud.syncProgressUI(this.progress);
        this.screen = 'levelclear';
      } else {
        saveProgress(this.progress);
        this.hud.syncProgressUI(this.progress);
        this.screen = 'gameover';
      }
    } else if (this.gameMode === 'endless') {
      if (this.score > this.progress.endlessBest) {
        this.progress.endlessBest = this.score;
        isNewBest = true;
        this.audio.playLevelClearCelebration();
      }
      if (this.score > this.progress.bestScore) {
        this.progress.bestScore = this.score;
      }
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
      this.screen = 'gameover';
    } else if (this.gameMode === 'timeattack') {
      if (this.score > this.progress.timeAttackBest) {
        this.progress.timeAttackBest = this.score;
        isNewBest = true;
        this.audio.playLevelClearCelebration();
      }
      if (this.score > this.progress.bestScore) {
        this.progress.bestScore = this.score;
      }
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
      this.screen = 'gameover';
    } else if (this.gameMode === 'endurance') {
      if (this.score > this.progress.enduranceBest) {
        this.progress.enduranceBest = this.score;
        isNewBest = true;
        this.audio.playLevelClearCelebration();
      }
      if (this.score > this.progress.bestScore) {
        this.progress.bestScore = this.score;
      }
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
      this.screen = 'gameover';
    } else if (cleared) {
      this.audio.playLevelClearCelebration();
      const scoreRatio = this.score / Math.max(1, this.levelCfg.targetScore);
      const timeBonus = Math.round(this.timeLeft * 12);
      this.score += timeBonus;
      if (this.score > this.progress.bestScore) {
        this.progress.bestScore = this.score;
      }

      stars = scoreRatio >= 1.55 || this.timeLeft >= 16 ? 3 : scoreRatio >= 1.2 || this.timeLeft >= 8 ? 2 : 1;
      const prevStars = this.progress.levelStars[this.levelCfg.level] ?? 0;
      this.progress.levelStars[this.levelCfg.level] = Math.max(prevStars, stars);
      if (this.levelCfg.level < TOTAL_LEVELS) {
        this.progress.unlockedLevel = Math.max(this.progress.unlockedLevel, this.levelCfg.level + 1);
        this.progress.currentLevel = this.levelCfg.level + 1;
      }
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
      this.screen = 'levelclear';
    } else {
      saveProgress(this.progress);
      this.hud.syncProgressUI(this.progress);
      this.screen = 'gameover';
    }

    const newUnlocks = findNewlyUnlockedNames(unlockedBefore, this.progress);
    this.completedRounds++;
    this.sendBestScoreIfNeeded();
    const canOfferSecondChance =
      !cleared &&
      !this.secondChanceUsedThisRound &&
      !this.levelCfg.isBossLevel &&
      (this.gameMode === 'campaign' ||
        this.gameMode === 'daily' ||
        this.gameMode === 'endless' ||
        this.gameMode === 'endurance');
    const secondChanceLabel =
      this.gameMode === 'endless' || this.gameMode === 'endurance'
        ? '📺 Revive +1 ♥ (Ad)'
        : '📺 +15s Retry (Ad)';
    this.hud.showResult(
      cleared,
      this.levelCfg,
      this.score,
      this.hits,
      this.shots,
      this.bestCombo,
      stars,
      this.gameMode,
      isNewBest,
      newUnlocks,
      this.activeDaily,
      crystalsAwarded,
      canOfferSecondChance,
      secondChanceLabel
    );
    this.syncWindowState();
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; inFront: boolean } {
    this.tmpVec.copy(worldPos).project(this.camera);
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      x: (this.tmpVec.x * 0.5 + 0.5) * w,
      y: (-this.tmpVec.y * 0.5 + 0.5) * h,
      inFront: this.tmpVec.z < 1,
    };
  }

  private pollKeyboardAndGamepad(dt: number): void {
    const aimSpeed = 1.25;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) this.aimX -= aimSpeed * dt;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) this.aimX += aimSpeed * dt;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) this.aimY += aimSpeed * dt;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) this.aimY -= aimSpeed * dt;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads[0];
    if (pad) {
      const lx = Math.abs(pad.axes[0] ?? 0) > 0.14 ? pad.axes[0] : 0;
      const ly = Math.abs(pad.axes[1] ?? 0) > 0.14 ? pad.axes[1] : 0;
      const rx = Math.abs(pad.axes[2] ?? 0) > 0.14 ? pad.axes[2] : 0;
      const ry = Math.abs(pad.axes[3] ?? 0) > 0.14 ? pad.axes[3] : 0;
      this.aimX += (lx + rx) * 1.45 * dt;
      this.aimY -= (ly + ry) * 1.45 * dt;

      const triggerDown = Boolean(pad.buttons[7]?.pressed || pad.buttons[0]?.pressed);
      if (triggerDown && !this.prevGamepadTrigger) {
        this.audio.unlockAndStartBgm();
        this.beginDraw();
      } else if (!triggerDown && this.prevGamepadTrigger && this.isDrawing) {
        this.releaseShot();
      }
      this.prevGamepadTrigger = triggerDown;

      const cycleDown = Boolean(pad.buttons[4]?.pressed || pad.buttons[5]?.pressed);
      if (cycleDown && !this.prevGamepadCycle) {
        this.cycleArrowType();
      }
      this.prevGamepadCycle = cycleDown;
    }

    this.aimX = Math.max(-0.92, Math.min(0.92, this.aimX));
    this.aimY = Math.max(-0.72, Math.min(0.86, this.aimY));
  }

  private stepSimulation(dt: number): void {
    if (!this.ready) return;
    if (this.screen === 'paused') return;

    const isPlaying = this.screen === 'playing';

    // Dynamic weather progression during active gameplay (unless locked in Night Blizzard or Daily Trial)
    if (isPlaying && !this.nightBlizzard && this.gameMode !== 'daily') {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.advanceDynamicWeather();
        this.weatherTimer = this.gameMode === 'timeattack' ? 14 : 18;
      }
    }

    // Smoothly scale wind by user wind intensity preset, current weather blizzard factor, Night Blizzard mode, & Endless Rush waves
    const windPresetMult = this.getWindIntensityMultiplier();
    const envBlizzardFactor = this.environment.getBlizzardFactor();
    this.windTimer -= dt;
    if (this.windTimer <= 0) {
      const isGaleDaily = this.gameMode === 'daily' && this.activeDaily?.modifier === 'gale_wind';
      const isEndlessGust = this.gameMode === 'endless' && this.endlessWave >= 2;
      const isExtremePreset = this.progress.windIntensity === 'extreme_blizzard';
      const strongWeather = this.nightBlizzard || this.weather === 'heavy_blizzard' || isGaleDaily || isExtremePreset;
      if (strongWeather || isEndlessGust) {
        const waveFactor = isEndlessGust ? Math.min(1.0, (this.endlessWave - 1) * 0.22) : 0;
        this.windTimer = strongWeather
          ? (isExtremePreset ? 1.3 : 1.6) + Math.random() * 2.0
          : Math.max(1.5, 2.8 - waveFactor * 1.1) + Math.random() * 2.0;
        const flipChance = strongWeather ? 0.45 : 0.35 + waveFactor * 0.25;
        const gustSign =
          Math.random() < flipChance
            ? -Math.sign(this.windTargetX || 1)
            : Math.sign(this.windTargetX || 1);
        const blizzBase = strongWeather
          ? this.levelCfg.windBase * (isGaleDaily ? 1.55 : 1.45) + 1.6
          : this.levelCfg.windBase * (1.05 + waveFactor * 0.35) + 0.5;
        const blizzGust = strongWeather
          ? this.levelCfg.windGust * 1.6 + 1.2
          : this.levelCfg.windGust * (1.15 + waveFactor * 0.45) + 0.6;
        this.windTargetX =
          gustSign * windPresetMult * (blizzBase * 0.55 + Math.random() * (blizzBase * 0.45 + blizzGust));
      } else {
        const calmMult = this.weather === 'frosty_aurora' ? 0.78 : 1.0;
        this.windTimer = (this.progress.windIntensity === 'gentle_breeze' ? 4.2 : 3.2) + Math.random() * 3.8;
        const gustSign =
          Math.random() < 0.25
            ? -Math.sign(this.windTargetX || 1)
            : Math.sign(this.windTargetX || 1);
        this.windTargetX =
          gustSign *
          windPresetMult *
          calmMult *
          (this.levelCfg.windBase * 0.6 +
            Math.random() * (this.levelCfg.windBase * 0.4 + this.levelCfg.windGust));
      }
    }
    const windLerp =
      1.1 +
      envBlizzardFactor * 1.0 +
      (this.progress.windIntensity === 'extreme_blizzard' ? 0.65 : 0) +
      (this.gameMode === 'endless' ? 0.35 : 0);
    const gustDelta = this.windTargetX - this.windX;
    this.windX += gustDelta * Math.min(1, dt * windLerp);
    this.windGust =
      (Math.abs(gustDelta) + envBlizzardFactor * 1.35 + (this.nightBlizzard ? 0.85 : 0)) *
      Math.max(0.45, windPresetMult);

    const weatherIntensity = this.nightBlizzard
      ? 1.0
      : Math.max(
          envBlizzardFactor,
          this.progress.windIntensity === 'extreme_blizzard' ? 0.82 : 0,
          this.weather === 'heavy_blizzard' ? 0.92 : this.weather === 'gentle_snow' ? 0.35 : 0.14
        );

    const isFrozen = isPlaying && this.timeFreezeLeft > 0;
    const envDt = isFrozen ? dt * 0.35 : dt;
    this.environment.update(envDt, this.windX, this.camera, windPresetMult);

    // Sync Web Audio 3D listener with archer's camera position & view direction
    this.camera.getWorldDirection(this.tmpListenerFwd);
    this.audio.updateListener(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      this.tmpListenerFwd.x,
      this.tmpListenerFwd.y,
      this.tmpListenerFwd.z
    );

    // Dynamic frosty screen-edge vignette & crystalline ice intensity (blizzards + low-health/critical moments)
    const weatherFrostBase = this.nightBlizzard
      ? 0.76 + Math.min(0.20, Math.abs(this.windX) * 0.025)
      : Math.max(
          envBlizzardFactor * 0.68 + (this.weather === 'frosty_aurora' ? 0.14 : 0),
          this.progress.windIntensity === 'extreme_blizzard' ? 0.46 : 0
        );
    const targetFrost = isPlaying ? weatherFrostBase : weatherFrostBase * 0.45;
    let targetCritical = 0;
    if (isPlaying) {
      if (this.gameMode === 'endless' || this.gameMode === 'endurance') {
        if (this.lives <= 1) {
          targetCritical = 1.0;
        } else if (this.gameMode === 'endless' && this.lives === 2) {
          targetCritical = 0.28;
        }
      } else if (!isFrozen && this.timeLeft > 0 && this.timeLeft <= 10) {
        targetCritical = Math.min(1.0, (10.5 - this.timeLeft) / 9.5);
      }
    }
    this.frostVignetteIntensity = this.hud.updateFrostVignette(dt, targetFrost, targetCritical);

    this.audio.updateDynamicWind(
      dt,
      isPlaying,
      this.windX,
      gustDelta,
      Math.max(
        this.nightBlizzard ? 1.0 : 0.0,
        envBlizzardFactor,
        this.progress.windIntensity === 'extreme_blizzard' ? 0.75 : 0.0
      ),
      isFrozen,
      this.nightBlizzard
    );
    this.hud.updatePopups(dt);

    if (
      this.screen === 'title' ||
      this.screen === 'workshop' ||
      this.screen === 'daily' ||
      this.screen === 'tournament' ||
      this.screen === 'levelclear' ||
      this.screen === 'gameover'
    ) {
      this.audio.stopArrowWhistle();
      this.icePlatform.update(dt, false);
      this.titleClock += dt;
      this.camera.position.set(
        Math.sin(this.titleClock * 0.22) * 0.45,
        this.baseCamPos.y + Math.sin(this.titleClock * 0.35) * 0.06,
        this.baseCamPos.z
      );
      this.camera.rotation.set(
        0.04 + Math.sin(this.titleClock * 0.28) * 0.015,
        Math.sin(this.titleClock * 0.18) * 0.07,
        0
      );
      this.targetRigs.update(dt);
      this.targets.update(dt, this.levelCfg, true, undefined, this.windX, false);
      this.bow.update(dt, 0, 0, 0, false);
      this.syncWindowState();
      return;
    }

    // Active gameplay step
    this.pollKeyboardAndGamepad(dt);

    if (this.isDrawing) {
      this.drawTime += dt;
      const rawDraw = Math.min(1, this.drawTime / 0.42);
      this.charge = 1 - Math.pow(1 - rawDraw, 1.55);
      if (!this.fullDrawLocked && this.charge >= 0.98) {
        this.fullDrawLocked = true;
        this.audio.playFullDrawLock();
        triggerHaptic(7);
      }
    } else {
      this.charge = Math.max(0, this.charge - dt * 8.5);
    }

    this.fovRecoil *= Math.exp(-14 * dt);
    if (this.fovRecoil < 0.01) this.fovRecoil = 0;
    const targetFov = 56 - this.charge * 11.5 + this.fovRecoil;
    if (Math.abs(this.camera.fov - targetFov) > 0.015) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 16);
      this.camera.updateProjectionMatrix();
    }

    if (this.timeFreezeLeft > 0) {
      this.timeFreezeLeft = Math.max(0, this.timeFreezeLeft - dt);
    }
    const targetDt = this.timeFreezeLeft > 0 ? dt * 0.22 : dt;

    // Update moving crystalline ice platform beneath the archer & move camera smoothly with it
    const platformStep = this.icePlatform.update(targetDt, true);
    if (platformStep.reversedDirection) {
      this.audio.playPlatformCreak(platformStep.offsetX);
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 0.18);
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * this.shakeIntensity;

    this.camera.position.set(
      this.baseCamPos.x + platformStep.offsetX + sx,
      this.baseCamPos.y + platformStep.offsetY + sy,
      this.baseCamPos.z + platformStep.offsetZ
    );
    const targetYaw = -this.aimX * 0.22;
    const targetPitch = this.aimY * 0.16 + 0.04;
    this.camera.rotation.y += (targetYaw - this.camera.rotation.y) * Math.min(1, dt * 10);
    this.camera.rotation.x += (targetPitch - this.camera.rotation.x) * Math.min(1, dt * 10);
    this.camera.rotation.z = platformStep.tiltZ;

    // Update Crystal Multiplier boost countdown
    if (this.crystalMultiplierLeft > 0) {
      this.crystalMultiplierLeft = Math.max(0, this.crystalMultiplierLeft - dt);
      if (this.crystalMultiplierLeft <= 0) {
        this.crystalMultiplier = 1;
      }
    }

    // Update unpredictable Bonus Frost Wave timer & active window
    if (this.bonusWaveLeft > 0) {
      this.bonusWaveLeft = Math.max(0, this.bonusWaveLeft - dt);
    } else {
      this.bonusWaveTimer -= dt;
      if (this.bonusWaveTimer <= 0) {
        this.triggerBonusWave();
        const isBonusMode =
          this.gameMode === 'tournament' ||
          this.gameMode === 'timeattack' ||
          this.gameMode === 'endless' ||
          this.gameMode === 'endurance' ||
          this.gameMode === 'daily';
        this.bonusWaveTimer = isBonusMode ? 18 + Math.random() * 8 : 24 + Math.random() * 10;
      }
    }

    // Weekly Tournament 90-second escalating wave progression (Wave 1 -> Wave 5 Final Frenzy)
    if (this.gameMode === 'tournament') {
      const elapsed = Math.max(0, 90 - this.timeLeft);
      const nextWave = getTournamentWaveForElapsed(elapsed);
      if (nextWave > this.tournamentWave) {
        this.tournamentWave = nextWave;
        this.levelCfg = getTournamentWaveConfig(nextWave);
        const waveLabel =
          nextWave === 5
            ? '🏆 FINAL FRENZY! MAX SPEED & BONUS TARGETS!'
            : `🏆 TOURNAMENT WAVE ${nextWave} · TARGETS ACCELERATE!`;
        this.hud.spawnPopup(window.innerWidth * 0.5, window.innerHeight * 0.24, waveLabel, 'golden');
        this.grantSpecialArrows(0, 0, 1, 1);
      }
    } else if (this.gameMode === 'endurance') {
      if (this.timeFreezeLeft <= 0) {
        this.enduranceElapsed += dt;
      }
      this.enduranceSpeedMult = Math.min(2.8, 1.0 + this.enduranceElapsed / 45 + this.hits * 0.018);
      this.levelCfg = getEnduranceConfig(this.enduranceSpeedMult);
    } else if (this.gameMode === 'endless') {
      if (this.timeFreezeLeft <= 0) {
        this.enduranceElapsed += dt;
      }
      const nextWave = 1 + Math.floor(this.hits / 6);
      this.enduranceSpeedMult = Math.min(3.2, 1.0 + this.enduranceElapsed / 40 + this.hits * 0.024);
      if (nextWave > this.endlessWave) {
        this.endlessWave = nextWave;
        this.hud.spawnPopup(
          window.innerWidth * 0.5,
          window.innerHeight * 0.24,
          `WAVE ${this.endlessWave} · SPEED & WIND UP!`,
          'golden'
        );
        this.windTimer = Math.min(this.windTimer, 0.35);
      }
      this.levelCfg = getEndlessRushConfig(this.endlessWave, this.enduranceSpeedMult);
    }

    const bonusRoundActive =
      this.bonusWaveLeft > 0 ||
      this.gameMode === 'tournament' ||
      this.gameMode === 'timeattack' ||
      this.gameMode === 'endless' ||
      this.levelCfg.level % 5 === 0;

    this.bow.update(dt, this.charge, this.aimX, this.aimY, this.isDrawing);
    this.targetRigs.update(targetDt);
    this.targets.update(targetDt, this.levelCfg, true, undefined, this.windX, bonusRoundActive);

    if (this.boss.isActive()) {
      this.boss.update(targetDt, this.camera.position, {
        onWindup: (pos) => {
          this.audio.playGolemRoar(pos);
        },
        onSnowballThrow: (pos) => {
          this.audio.playSnowballThrow(pos);
          this.arrows.spawnBurst(pos, 'snow', 18);
        },
        onSnowballHitPlayer: () => {
          // Clear visual/audio frost splat impact without soft-locking the level
          this.audio.playSnowballHitPlayer();
          this.hud.triggerSnowballImpactFlash();
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.12);
          triggerHaptic(50);
          this.combo = 1;
          this.comboStreakHits = 0;
          this.bullseyeStreak = 0;
          if (this.timeLeft > 6) {
            this.timeLeft = Math.max(3, this.timeLeft - 3);
            this.hud.spawnPopup(
              window.innerWidth * 0.5,
              window.innerHeight * 0.42,
              '❄ FROST HIT! COMBO RESET · -3s',
              'miss'
            );
          } else {
            this.score = Math.max(0, this.score - 150);
            this.hud.spawnPopup(
              window.innerWidth * 0.5,
              window.innerHeight * 0.42,
              '❄ FROST HIT! COMBO RESET · -150',
              'miss'
            );
          }
        },
        onBossDefeatedFinish: (pos) => {
          this.arrows.spawnFrostExplosion(pos);
          if (this.screen === 'playing') {
            this.finishLevel(true);
          }
        },
      });
    }

    const windCtx: ArrowWindContext = {
      windX: this.windX,
      windGust: this.windGust,
      weatherIntensity,
      windIntensityMult: windPresetMult,
    };
    this.arrows.update(
      dt,
      windCtx,
      this.targets,
      this.handleHit,
      this.handleMiss,
      this.handleExplosion,
      this.boss,
      this.handleBossHit,
      this.handleRuneBurst,
      this.handleLightningChain
    );

    // Update dynamic aerodynamic whistling sound for fast-moving arrows cutting through strong crosswinds
    const arrowTel = this.arrows.getFastestFlyingArrowTelemetry();
    if (arrowTel) {
      this.audio.updateArrowWhistle(
        true,
        arrowTel.speed,
        this.windX,
        arrowTel.pos,
        arrowTel.isPiercing,
        isFrozen
      );
    } else {
      this.audio.stopArrowWhistle();
    }

    // Countdown timer for Campaign, Time-Attack Rush, Weekly Tournament, & Daily Challenges (paused during Time Freeze)
    if (this.gameMode !== 'endurance' && this.gameMode !== 'endless') {
      if (this.timeFreezeLeft <= 0) {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
      }
      if (this.timeLeft <= 0 && this.screen === 'playing') {
        const cleared = this.levelCfg.isBossLevel
          ? !this.boss.isAlive()
          : (this.gameMode === 'campaign' || this.gameMode === 'daily') &&
            this.score >= this.levelCfg.targetScore &&
            this.hits >= this.levelCfg.targetHits;
        this.finishLevel(cleared);
      }
    }

    const retX = (this.aimX * 0.5 + 0.5) * window.innerWidth;
    const retY = (-this.aimY * 0.5 + 0.5) * window.innerHeight;
    this.hud.updateReticle(retX, retY, this.charge, this.windX, this.activeArrowType, weatherIntensity);
    this.hud.updatePlatformAndStreakHud(
      this.icePlatform.isMoving(),
      this.icePlatform.getMode(),
      platformStep.velX,
      this.bullseyeStreak
    );
    this.hud.updateBossHud(
      this.boss.isActive(),
      this.boss.getBossName(),
      this.boss.getHp(),
      this.boss.getMaxHp(),
      this.boss.getIncomingSnowballCount()
    );
    this.hud.updateGameplayHud(
      this.levelCfg,
      this.score,
      this.getCurrentModeBest(),
      this.hits,
      this.combo,
      this.timeLeft,
      this.windX,
      this.timeFreezeLeft,
      this.gameMode,
      this.lives,
      this.maxLives,
      this.enduranceElapsed,
      this.enduranceSpeedMult,
      this.activeDaily,
      this.boss.getHp(),
      this.boss.getMaxHp(),
      this.bonusWaveLeft,
      this.crystalMultiplier,
      this.crystalMultiplierLeft
    );

    this.syncWindowState();
  }

  private animate = (now: number): void => {
    this.rafId = null;
    if (this.systemPaused || this.adInProgress) return;
    this.timer.update(now);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    this.stepSimulation(dt);
    this.composer.render();
    this.rafId = requestAnimationFrame(this.animate);
  };

  private buildStateSnapshot(): GameStateSnapshot {
    const publicScreen: GameStateSnapshot['screen'] =
      this.screen === 'title' ||
      this.screen === 'workshop' ||
      this.screen === 'daily' ||
      this.screen === 'tournament'
        ? 'title'
        : this.screen === 'levelclear' || this.screen === 'gameover'
        ? 'gameover'
        : 'playing';
    const todayKey = getTodayDateKey();
    const tourInfo = getWeeklyTournamentInfo();
    const tourBest = this.getWeeklyBestScore();
    const tourScoreForRank = this.gameMode === 'tournament' ? Math.max(tourBest, this.score) : tourBest;
    const tourLb = buildWeeklyLeaderboard(tourScoreForRank, tourInfo);

    return {
      screen: publicScreen,
      mode: this.screen,
      gameMode: this.gameMode,
      weather: this.weather,
      windIntensity: this.progress.windIntensity,
      windIntensityMult: this.getWindIntensityMultiplier(),
      auroraRibbonOpacity: this.ready ? this.environment.getAuroraRibbonOpacity() : 0,
      auroraPulse: this.ready ? this.environment.getAuroraPulse() : 1,
      auroraHueShift: this.ready ? this.environment.getAuroraHueShift() : 0,
      level: this.levelCfg.level,
      maxLevels: TOTAL_LEVELS,
      chapter: this.levelCfg.chapter,
      isBossLevel: Boolean(this.levelCfg.isBossLevel),
      bossActive: this.ready ? this.boss.isActive() : false,
      bossHp: this.ready ? this.boss.getHp() : 0,
      bossMaxHp: this.ready ? this.boss.getMaxHp() : 0,
      bossShieldActive: this.ready ? this.boss.isShieldActive() : false,
      bossIncomingSnowballs: this.ready ? this.boss.getIncomingSnowballCount() : 0,
      nightBlizzard: this.nightBlizzard,
      timeFreezeLeft: Math.round(this.timeFreezeLeft * 10) / 10,
      bonusWaveActive: this.bonusWaveLeft > 0,
      bonusWaveLeft: Math.round(this.bonusWaveLeft * 10) / 10,
      crystalMultiplier: this.crystalMultiplier,
      crystalMultiplierLeft: Math.round(this.crystalMultiplierLeft * 10) / 10,
      score: this.score,
      bestScore: this.progress.bestScore,
      timeAttackBest: this.progress.timeAttackBest,
      enduranceBest: this.progress.enduranceBest,
      endlessBest: this.progress.endlessBest,
      endlessWave: this.endlessWave,
      tournamentWeekKey: tourInfo.weekKey,
      tournamentBest: tourBest,
      tournamentRank: tourLb.playerRank,
      tournamentWave: this.tournamentWave,
      frostCrystals: this.progress.frostCrystals,
      dailyDate: todayKey,
      dailyCompletedCount: getDailyCompletedCount(this.progress, todayKey),
      activeDailyId: this.activeDaily?.id ?? null,
      activeDailyModifier: this.activeDaily?.modifier ?? null,
      targetScore: this.levelCfg.targetScore,
      hits: this.hits,
      targetHits: this.levelCfg.targetHits,
      shots: this.shots,
      combo: this.combo,
      bestCombo: this.bestCombo,
      bullseyeStreak: this.bullseyeStreak,
      bestBullseyeStreak: this.progress.bestBullseyeStreak,
      timeLeft: Math.round(this.timeLeft * 10) / 10,
      enduranceElapsed: Math.round(this.enduranceElapsed * 10) / 10,
      enduranceSpeedMult: Math.round(this.enduranceSpeedMult * 100) / 100,
      wind: Math.round(this.windX * 100) / 100,
      windGust: Math.round(this.windGust * 100) / 100,
      windPanX: this.audio.getWindPanX(),
      windAudioLevel: this.audio.getWindAudioLevel(),
      arrowWhistleLevel: this.audio.getArrowWhistleLevel(),
      iceCrackCount: this.audio.getIceCrackCount(),
      movingIcePlatform: this.progress.movingIcePlatform,
      icePlatformMode: this.ready ? this.icePlatform.getMode() : 'stationary',
      icePlatformPos: this.ready ? this.icePlatform.getPosition() : { x: 0, y: 0, z: 0 },
      charge: Math.round(this.charge * 100) / 100,
      arrowType: this.activeArrowType,
      arrowAmmo: { ...this.arrowAmmo },
      equippedCarving: this.progress.equippedCarving,
      equippedGlove: this.progress.equippedGlove,
      equippedString: this.progress.equippedString,
      equippedTrail: this.progress.equippedTrail,
      lives: this.gameMode === 'endurance' || this.gameMode === 'endless' ? this.lives : 1,
      maxLives: this.maxLives,
      misses: this.gameMode === 'endless' ? Math.max(0, this.maxLives - this.lives) : 0,
      maxMisses: this.gameMode === 'endless' ? this.maxLives : 0,
      frostVignetteIntensity: this.frostVignetteIntensity,
      breathActivePuffs: this.ready ? this.environment.getBreathActivePuffs() : 0,
      activeFrostRunes: this.ready ? this.targets.getActiveFrostRuneCount() : 0,
      activeShieldedTargets: this.ready ? this.targets.getActiveShieldedTargetCount() : 0,
      runeBurstsTriggered: this.runeBurstsTriggered,
      reverbActive: this.audio.isReverbActive(),
      activeRigCount: this.ready ? this.targetRigs.getActiveRigCount() : 0,
      targetsOnRigs: this.ready ? this.targetRigs.getOccupiedRigCount() : 0,
      player: {
        aimX: Math.round(this.aimX * 1000) / 1000,
        aimY: Math.round(this.aimY * 1000) / 1000,
        drawing: this.isDrawing,
      },
    };
  }

  private syncWindowState(): void {
    if (window.game) {
      window.game.state = this.buildStateSnapshot();
    }
  }

  private registerWindowHandle(): void {
    window.game = {
      state: this.buildStateSnapshot(),
      sim: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds * 60));
        const fixedDt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          this.stepSimulation(Math.min(fixedDt, 0.05));
        }
        this.composer.render();
      },
      pause: () => this.pause(),
      resume: () => this.resume(),
      startLevel: (lv: number) => this.startLevel(lv),
      startMode: (mode: GameMode) => this.startMode(mode),
      setWeather: (weather: WeatherState, instant = false) => this.setWeather(weather, instant),
      setBlizzardMode: (enabled: boolean) => this.setBlizzardMode(enabled),
      setWindIntensity: (preset: WindIntensityPreset) => this.setWindIntensity(preset),
      setMovingIcePlatform: (enabled: boolean) => this.setMovingIcePlatform(enabled),
      setIcePlatformMode: (mode: IcePlatformMode) => this.setIcePlatformMode(mode),
      equipGlove: (id: ArcherGloveId) => this.equipGlove(id),
      equipCarving: (id: BowCarvingId) => this.equipCarving(id),
      setBullseyeStreak: (streak: number) => this.applyBullseyeStreak(streak),
      triggerBonusWave: () => this.triggerBonusWave(),
      openWorkshop: () => this.openWorkshop(),
      openDailyBoard: () => this.openDailyBoard(),
      openTournamentBoard: () => this.openTournamentBoard(),
      startTournament: () => this.startTournament(),
      startDailyChallenge: (slot: 0 | 1 | 2) => {
        const challenges = getDailyChallenges();
        const ch = challenges[slot] ?? challenges[0];
        if (ch) this.startDailyChallenge(ch);
      },
      selectArrowType: (type: ArrowType) => this.selectArrowType(type),
      grantSpecialArrows: (explosive: number, piercing: number, fire = 0, lightning = 0) =>
        this.grantSpecialArrows(explosive, piercing, fire, lightning),
      spawnSpecialTarget: (kind: 'splitter' | 'timefreeze' | 'rareGoldenFrost' | 'crystalMultiplier') => {
        if (this.ready) {
          this.targets.spawnSpecialTarget(this.levelCfg, kind);
        }
      },
      spawnFrostRuneTarget: () => {
        if (this.ready) {
          this.targets.spawnFrostRuneTarget(this.levelCfg);
          this.syncWindowState();
        }
      },
      spawnShieldedTarget: () => {
        if (this.ready) {
          this.targets.spawnShieldedTarget(this.levelCfg);
          this.syncWindowState();
        }
      },
      triggerIceCrack: () => {
        this.audio.playPositionalIceCrack(0.95, this.nightBlizzard);
        this.syncWindowState();
      },
    };
  }
}

const fontsReady =
  document.fonts && typeof document.fonts.ready?.then === 'function'
    ? Promise.race([
        document.fonts.ready.catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ])
    : Promise.resolve();

fontsReady.finally(() => {
  new FrostArchery3D();
});

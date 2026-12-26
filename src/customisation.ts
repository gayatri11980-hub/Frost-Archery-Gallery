import { ArcherGloveId, ArrowTrailId, BowCarvingId, BowstringId, SaveProgress } from './types';

export interface BowCarvingDef {
  id: BowCarvingId;
  name: string;
  subtitle: string;
  swatchPrimary: string;
  swatchAccent: string;
  woodTint: number;
  accentColor: number;
  accentEmissive: number;
  accentEmissiveIntensity: number;
  roughness: number;
  metalness: number;
  grainDark: [number, number, number];
  grainLight: [number, number, number];
  runeGlow: boolean;
  bullseyeStreakReq?: number;
  crystalCost: number;
  requirementText: string;
  isUnlocked: (progress: SaveProgress) => boolean;
  getProgressText: (progress: SaveProgress) => string;
}

export interface ArcherGloveDef {
  id: ArcherGloveId;
  name: string;
  subtitle: string;
  swatchPrimary: string;
  swatchAccent: string;
  gloveColor: number;
  bracerColor: number;
  furColor: number;
  parkaColor: number;
  hardwareColor: number;
  emissiveColor: number;
  emissiveIntensity: number;
  gloveRoughness: number;
  gloveMetalness: number;
  auroraShimmer: boolean;
  bullseyeStreakReq: number;
  crystalCost: number;
  requirementText: string;
  isUnlocked: (progress: SaveProgress) => boolean;
  getProgressText: (progress: SaveProgress) => string;
}

export interface BowstringDef {
  id: BowstringId;
  name: string;
  subtitle: string;
  swatchPrimary: string;
  swatchAccent: string;
  baseColor: number;
  emissiveColor: number;
  emissiveIntensity: number;
  tautColor: number;
  shimmerHue: boolean;
  crystalCost: number;
  requirementText: string;
  isUnlocked: (progress: SaveProgress) => boolean;
  getProgressText: (progress: SaveProgress) => string;
}

export interface ArrowTrailDef {
  id: ArrowTrailId;
  name: string;
  subtitle: string;
  swatchPrimary: string;
  swatchAccent: string;
  crystalCost: number;
  requirementText: string;
  isUnlocked: (progress: SaveProgress) => boolean;
  getProgressText: (progress: SaveProgress) => string;
}

export interface UnlockedSkinNotification {
  categoryLabel: string;
  name: string;
  milestoneText: string;
  swatchPrimary: string;
  swatchAccent: string;
}

function isPurchased(progress: SaveProgress, key: string): boolean {
  return Array.isArray(progress.purchasedItems) && progress.purchasedItems.includes(key);
}

export function getTotalStars(progress: SaveProgress): number {
  let sum = 0;
  for (const val of Object.values(progress.levelStars)) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      sum += val;
    }
  }
  return sum;
}

export function getThreeStarCount(progress: SaveProgress): number {
  let count = 0;
  for (const val of Object.values(progress.levelStars)) {
    if (val >= 3) count++;
  }
  return count;
}

export const ARCHER_GLOVES: ArcherGloveDef[] = [
  {
    id: 'alpine_leather',
    name: 'Alpine Leather Gloves',
    subtitle: 'Hand-stitched warm tan winter archery gloves',
    swatchPrimary: '#c2926e',
    swatchAccent: '#efe9e1',
    gloveColor: 0xc2926e,
    bracerColor: 0x855c42,
    furColor: 0xefe9e1,
    parkaColor: 0xdce6f2,
    hardwareColor: 0xdab25c,
    emissiveColor: 0x000000,
    emissiveIntensity: 0,
    gloveRoughness: 0.54,
    gloveMetalness: 0.04,
    auroraShimmer: false,
    bullseyeStreakReq: 0,
    crystalCost: 0,
    requirementText: 'Starter Gloves',
    isUnlocked: () => true,
    getProgressText: () => 'Unlocked',
  },
  {
    id: 'crimson_mittens',
    name: 'Fur-Trimmed Crimson Mittens',
    subtitle: 'Cozy cranberry-red winter gloves with plush snow-fur cuffs',
    swatchPrimary: '#a82234',
    swatchAccent: '#fff6ee',
    gloveColor: 0xb8263a,
    bracerColor: 0x6e1824,
    furColor: 0xfff8f2,
    parkaColor: 0x8c2432,
    hardwareColor: 0xf2c96b,
    emissiveColor: 0x3b0810,
    emissiveIntensity: 0.14,
    gloveRoughness: 0.62,
    gloveMetalness: 0.03,
    auroraShimmer: false,
    bullseyeStreakReq: 3,
    crystalCost: 30,
    requirementText: '3 Consecutive Bullseyes',
    isUnlocked: (p) => isPurchased(p, 'glove:crimson_mittens') || (p.bestBullseyeStreak ?? 0) >= 3,
    getProgressText: (p) => `${Math.min(3, p.bestBullseyeStreak ?? 0)} / 3 🎯`,
  },
  {
    id: 'frosted_stag',
    name: 'Frosted Stag-Leather Gloves',
    subtitle: 'Glacier-tinted stag leather with silver frost-dusted cuffs',
    swatchPrimary: '#6ca4c8',
    swatchAccent: '#d6f4ff',
    gloveColor: 0x7cb6d8,
    bracerColor: 0x3b5f7d,
    furColor: 0xdcf4ff,
    parkaColor: 0x527da0,
    hardwareColor: 0xd4ecff,
    emissiveColor: 0x2ea6e8,
    emissiveIntensity: 0.24,
    gloveRoughness: 0.36,
    gloveMetalness: 0.18,
    auroraShimmer: false,
    bullseyeStreakReq: 5,
    crystalCost: 50,
    requirementText: '5 Consecutive Bullseyes',
    isUnlocked: (p) => isPurchased(p, 'glove:frosted_stag') || (p.bestBullseyeStreak ?? 0) >= 5,
    getProgressText: (p) => `${Math.min(5, p.bestBullseyeStreak ?? 0)} / 5 🎯`,
  },
  {
    id: 'aurora_gauntlets',
    name: 'Aurora-Threaded Gauntlets',
    subtitle: 'Midnight gauntlets woven with shimmering northern-lights thread',
    swatchPrimary: '#24305c',
    swatchAccent: '#3cf5b8',
    gloveColor: 0x263566,
    bracerColor: 0x192042,
    furColor: 0xb6fff0,
    parkaColor: 0x1d2b52,
    hardwareColor: 0x62ffd4,
    emissiveColor: 0x28f0b8,
    emissiveIntensity: 0.55,
    gloveRoughness: 0.30,
    gloveMetalness: 0.32,
    auroraShimmer: true,
    bullseyeStreakReq: 8,
    crystalCost: 75,
    requirementText: '8 Consecutive Bullseyes',
    isUnlocked: (p) => isPurchased(p, 'glove:aurora_gauntlets') || (p.bestBullseyeStreak ?? 0) >= 8,
    getProgressText: (p) => `${Math.min(8, p.bestBullseyeStreak ?? 0)} / 8 🎯`,
  },
];

export const BOW_CARVINGS: BowCarvingDef[] = [
  {
    id: 'classic_pine',
    name: 'Classic Pine',
    subtitle: 'Handcrafted warm alpine pine',
    swatchPrimary: '#b57b45',
    swatchAccent: '#e2c08d',
    woodTint: 0xffffff,
    accentColor: 0xd9b37c,
    accentEmissive: 0x000000,
    accentEmissiveIntensity: 0,
    roughness: 0.68,
    metalness: 0.05,
    grainDark: [96, 58, 30],
    grainLight: [168, 114, 64],
    runeGlow: false,
    crystalCost: 0,
    requirementText: 'Starter Bow',
    isUnlocked: () => true,
    getProgressText: () => 'Unlocked',
  },
  {
    id: 'carved_birchwood',
    name: 'Carved Birchwood',
    subtitle: 'Pale winter birch with hand-carved Nordic filigree',
    swatchPrimary: '#e4dfd2',
    swatchAccent: '#d6a660',
    woodTint: 0xf7f2e8,
    accentColor: 0xe6be78,
    accentEmissive: 0xc28a38,
    accentEmissiveIntensity: 0.45,
    roughness: 0.46,
    metalness: 0.12,
    grainDark: [176, 162, 140],
    grainLight: [238, 231, 218],
    runeGlow: true,
    bullseyeStreakReq: 3,
    crystalCost: 30,
    requirementText: '3 Consecutive Bullseyes',
    isUnlocked: (p) => isPurchased(p, 'carving:carved_birchwood') || (p.bestBullseyeStreak ?? 0) >= 3,
    getProgressText: (p) => `${Math.min(3, p.bestBullseyeStreak ?? 0)} / 3 🎯`,
  },
  {
    id: 'burnished_walnut',
    name: 'Burnished Walnut',
    subtitle: 'Rich hand-rubbed dark walnut with antique gold inlays',
    swatchPrimary: '#4d2b18',
    swatchAccent: '#f0be59',
    woodTint: 0xbfa08a,
    accentColor: 0xffd268,
    accentEmissive: 0xd9921e,
    accentEmissiveIntensity: 0.72,
    roughness: 0.36,
    metalness: 0.18,
    grainDark: [44, 22, 12],
    grainLight: [104, 60, 32],
    runeGlow: true,
    bullseyeStreakReq: 8,
    crystalCost: 60,
    requirementText: '8 Consecutive Bullseyes',
    isUnlocked: (p) => isPurchased(p, 'carving:burnished_walnut') || (p.bestBullseyeStreak ?? 0) >= 8,
    getProgressText: (p) => `${Math.min(8, p.bestBullseyeStreak ?? 0)} / 8 🎯`,
  },
  {
    id: 'frost_inlaid_cedar',
    name: 'Frost-Inlaid Cedar',
    subtitle: 'Highland red cedar inlaid with luminous glacial crystal',
    swatchPrimary: '#7d3928',
    swatchAccent: '#5cf0ff',
    woodTint: 0xe3b8a6,
    accentColor: 0x8ef8ff,
    accentEmissive: 0x26e2ff,
    accentEmissiveIntensity: 1.55,
    roughness: 0.34,
    metalness: 0.24,
    grainDark: [78, 30, 20],
    grainLight: [148, 68, 46],
    runeGlow: true,
    bullseyeStreakReq: 12,
    crystalCost: 85,
    requirementText: '12 Consecutive Bullseyes',
    isUnlocked: (p) => isPurchased(p, 'carving:frost_inlaid_cedar') || (p.bestBullseyeStreak ?? 0) >= 12,
    getProgressText: (p) => `${Math.min(12, p.bestBullseyeStreak ?? 0)} / 12 🎯`,
  },
  {
    id: 'nordic_oak',
    name: 'Nordic Rune Oak',
    subtitle: 'Aged oak etched with glowing frost runes',
    swatchPrimary: '#5d4029',
    swatchAccent: '#64e8ff',
    woodTint: 0xd4b698,
    accentColor: 0x8ef2ff,
    accentEmissive: 0x38d8ff,
    accentEmissiveIntensity: 1.35,
    roughness: 0.58,
    metalness: 0.14,
    grainDark: [54, 34, 22],
    grainLight: [112, 76, 48],
    runeGlow: true,
    crystalCost: 25,
    requirementText: 'Earn 3 ★ in Campaign',
    isUnlocked: (p) => isPurchased(p, 'carving:nordic_oak') || getTotalStars(p) >= 3 || p.unlockedLevel >= 3,
    getProgressText: (p) => `${Math.min(3, getTotalStars(p))} / 3 ★`,
  },
  {
    id: 'frost_birch',
    name: 'Frost-Gilded Birch',
    subtitle: 'Silver winter birch with gilded gold bands',
    swatchPrimary: '#dce8f2',
    swatchAccent: '#ffd46a',
    woodTint: 0xeaf4ff,
    accentColor: 0xffe082,
    accentEmissive: 0xffb830,
    accentEmissiveIntensity: 1.15,
    roughness: 0.42,
    metalness: 0.22,
    grainDark: [158, 178, 198],
    grainLight: [232, 242, 250],
    runeGlow: true,
    crystalCost: 45,
    requirementText: 'Earn 12 ★ in Campaign',
    isUnlocked: (p) => isPurchased(p, 'carving:frost_birch') || getTotalStars(p) >= 12 || p.unlockedLevel >= 7,
    getProgressText: (p) => `${Math.min(12, getTotalStars(p))} / 12 ★`,
  },
  {
    id: 'obsidian_cedar',
    name: 'Obsidian-Inlaid Cedar',
    subtitle: 'Dark cedar inlaid with aurora obsidian',
    swatchPrimary: '#242234',
    swatchAccent: '#c47cff',
    woodTint: 0x9c96b8,
    accentColor: 0xd29bff,
    accentEmissive: 0x9b4dff,
    accentEmissiveIntensity: 1.55,
    roughness: 0.34,
    metalness: 0.36,
    grainDark: [26, 22, 38],
    grainLight: [68, 52, 86],
    runeGlow: true,
    crystalCost: 70,
    requirementText: 'Earn 24 ★ or 5 Three-Star Clears',
    isUnlocked: (p) => isPurchased(p, 'carving:obsidian_cedar') || getTotalStars(p) >= 24 || getThreeStarCount(p) >= 5,
    getProgressText: (p) => `${Math.min(24, getTotalStars(p))} / 24 ★`,
  },
];

export const BOWSTRINGS: BowstringDef[] = [
  {
    id: 'hemp_twine',
    name: 'Hemp Twine',
    subtitle: 'Traditional waxed alpine bowstring',
    swatchPrimary: '#d8cfb8',
    swatchAccent: '#f5efe0',
    baseColor: 0xb2a58c,
    emissiveColor: 0x000000,
    emissiveIntensity: 0.0,
    tautColor: 0xdfd3b4,
    shimmerHue: false,
    crystalCost: 0,
    requirementText: 'Starter Bowstring',
    isUnlocked: () => true,
    getProgressText: () => 'Unlocked',
  },
  {
    id: 'ice_blue',
    name: 'Ice-Blue Glow',
    subtitle: 'Crystalline frost-infused luminous cord',
    swatchPrimary: '#4be8ff',
    swatchAccent: '#b8faff',
    baseColor: 0x9ef6ff,
    emissiveColor: 0x26dcff,
    emissiveIntensity: 1.65,
    tautColor: 0xe6ffff,
    shimmerHue: false,
    crystalCost: 30,
    requirementText: 'Earn 6 ★ or Reach Level 4',
    isUnlocked: (p) => isPurchased(p, 'string:ice_blue') || getTotalStars(p) >= 6 || p.unlockedLevel >= 4,
    getProgressText: (p) => `${Math.min(6, getTotalStars(p))} / 6 ★`,
  },
  {
    id: 'aurora_emerald',
    name: 'Aurora Emerald Glow',
    subtitle: 'Shimmering northern-lights energy string',
    swatchPrimary: '#36f5a8',
    swatchAccent: '#78b8ff',
    baseColor: 0x86ffd2,
    emissiveColor: 0x1ee89a,
    emissiveIntensity: 1.85,
    tautColor: 0xb8ffea,
    shimmerHue: true,
    crystalCost: 55,
    requirementText: 'Earn 18 ★ in Campaign',
    isUnlocked: (p) => isPurchased(p, 'string:aurora_emerald') || getTotalStars(p) >= 18 || getThreeStarCount(p) >= 4,
    getProgressText: (p) => `${Math.min(18, getTotalStars(p))} / 18 ★`,
  },
  {
    id: 'golden_starlight',
    name: 'Golden Starlight',
    subtitle: 'Radiant solstice gold-spun bowstring',
    swatchPrimary: '#ffd65c',
    swatchAccent: '#fff6cc',
    baseColor: 0xffe999,
    emissiveColor: 0xffb824,
    emissiveIntensity: 1.9,
    tautColor: 0xffffff,
    shimmerHue: false,
    crystalCost: 80,
    requirementText: 'Earn 30 ★ or Score 5,000+',
    isUnlocked: (p) => isPurchased(p, 'string:golden_starlight') || getTotalStars(p) >= 30 || p.bestScore >= 5000,
    getProgressText: (p) => `${Math.min(30, getTotalStars(p))} / 30 ★`,
  },
];

export const ARROW_TRAILS: ArrowTrailDef[] = [
  {
    id: 'standard_frost',
    name: 'Standard Frost',
    subtitle: 'Crisp icy-blue winter sparkle wake',
    swatchPrimary: '#8ce2ff',
    swatchAccent: '#e6f9ff',
    crystalCost: 0,
    requirementText: 'Starter Trail',
    isUnlocked: () => true,
    getProgressText: () => 'Unlocked',
  },
  {
    id: 'peppermint_swirl',
    name: 'Peppermint Swirl',
    subtitle: 'Festive crimson & snow-white ribbon swirl',
    swatchPrimary: '#ff4b6b',
    swatchAccent: '#ffffff',
    crystalCost: 35,
    requirementText: 'Earn 9 ★ or Reach Level 5',
    isUnlocked: (p) => isPurchased(p, 'trail:peppermint_swirl') || getTotalStars(p) >= 9 || p.unlockedLevel >= 5,
    getProgressText: (p) => `${Math.min(9, getTotalStars(p))} / 9 ★`,
  },
  {
    id: 'golden_sparkle',
    name: 'Golden Sparkle',
    subtitle: 'Glittering champagne-gold stardust trail',
    swatchPrimary: '#ffd24d',
    swatchAccent: '#fff3b8',
    crystalCost: 60,
    requirementText: 'Earn 21 ★ or 3 Three-Star Clears',
    isUnlocked: (p) => isPurchased(p, 'trail:golden_sparkle') || getTotalStars(p) >= 21 || getThreeStarCount(p) >= 3,
    getProgressText: (p) => `${Math.min(21, getTotalStars(p))} / 21 ★`,
  },
  {
    id: 'aurora_ribbon',
    name: 'Aurora Ribbon',
    subtitle: 'Prismatic emerald, cyan & violet wake',
    swatchPrimary: '#36f5b0',
    swatchAccent: '#b478ff',
    crystalCost: 85,
    requirementText: 'Earn 36 ★ or Score 10,000+',
    isUnlocked: (p) => isPurchased(p, 'trail:aurora_ribbon') || getTotalStars(p) >= 36 || p.bestScore >= 10000,
    getProgressText: (p) => `${Math.min(36, getTotalStars(p))} / 36 ★`,
  },
];

export function getCarvingDef(id: BowCarvingId): BowCarvingDef {
  return BOW_CARVINGS.find((c) => c.id === id) ?? BOW_CARVINGS[0];
}

export function getGloveDef(id: ArcherGloveId): ArcherGloveDef {
  return ARCHER_GLOVES.find((g) => g.id === id) ?? ARCHER_GLOVES[0];
}

export function getBowstringDef(id: BowstringId): BowstringDef {
  return BOWSTRINGS.find((s) => s.id === id) ?? BOWSTRINGS[0];
}

export function getArrowTrailDef(id: ArrowTrailId): ArrowTrailDef {
  return ARROW_TRAILS.find((t) => t.id === id) ?? ARROW_TRAILS[0];
}

export function getUnlockedIds(progress: SaveProgress): Set<string> {
  const unlocked = new Set<string>();
  for (const c of BOW_CARVINGS) {
    if (c.isUnlocked(progress)) unlocked.add(`carving:${c.id}`);
  }
  for (const g of ARCHER_GLOVES) {
    if (g.isUnlocked(progress)) unlocked.add(`glove:${g.id}`);
  }
  for (const s of BOWSTRINGS) {
    if (s.isUnlocked(progress)) unlocked.add(`string:${s.id}`);
  }
  for (const t of ARROW_TRAILS) {
    if (t.isUnlocked(progress)) unlocked.add(`trail:${t.id}`);
  }
  return unlocked;
}

export function findNewlyUnlockedNames(before: Set<string>, afterProgress: SaveProgress): string[] {
  const newly: string[] = [];
  for (const c of BOW_CARVINGS) {
    if (!before.has(`carving:${c.id}`) && c.isUnlocked(afterProgress)) {
      newly.push(`${c.name} (Bow)`);
    }
  }
  for (const g of ARCHER_GLOVES) {
    if (!before.has(`glove:${g.id}`) && g.isUnlocked(afterProgress)) {
      newly.push(`${g.name} (Gloves)`);
    }
  }
  for (const s of BOWSTRINGS) {
    if (!before.has(`string:${s.id}`) && s.isUnlocked(afterProgress)) {
      newly.push(`${s.name} (String)`);
    }
  }
  for (const t of ARROW_TRAILS) {
    if (!before.has(`trail:${t.id}`) && t.isUnlocked(afterProgress)) {
      newly.push(`${t.name} (Trail)`);
    }
  }
  return newly;
}

export function findNewlyUnlockedSkins(
  before: Set<string>,
  afterProgress: SaveProgress
): UnlockedSkinNotification[] {
  const unlocked: UnlockedSkinNotification[] = [];
  for (const g of ARCHER_GLOVES) {
    if (!before.has(`glove:${g.id}`) && g.isUnlocked(afterProgress)) {
      unlocked.push({
        categoryLabel: 'Archer Gloves Unlocked',
        name: g.name,
        milestoneText: `${g.requirementText} · Equip in Bow Workshop`,
        swatchPrimary: g.swatchPrimary,
        swatchAccent: g.swatchAccent,
      });
    }
  }
  for (const c of BOW_CARVINGS) {
    if (!before.has(`carving:${c.id}`) && c.isUnlocked(afterProgress)) {
      unlocked.push({
        categoryLabel: 'Wooden Bow Skin Unlocked',
        name: c.name,
        milestoneText: `${c.requirementText} · Equip in Bow Workshop`,
        swatchPrimary: c.swatchPrimary,
        swatchAccent: c.swatchAccent,
      });
    }
  }
  return unlocked;
}

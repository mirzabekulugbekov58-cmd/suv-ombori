export type GenderOption = 'male' | 'female';
export type HairStyleId = 'short_wave' | 'slick_back' | 'side_part' | 'ponytail' | 'long_flow' | 'bob_cut';
export type FaceVariantId = 'warm' | 'sharp' | 'gentle' | 'athletic';
export type ShirtStyleId = 'field_jacket' | 'linen_shirt' | 'diver_vest' | 'coastal_hoodie';
export type AccessoryId = 'none' | 'cap' | 'sunglasses' | 'aquapack' | 'visor';

export interface CharacterAppearance {
  gender: GenderOption;
  hairStyle: HairStyleId;
  hairColor: string;
  faceVariant: FaceVariantId;
  eyeColor: string;
  skinTone: string;
  shirtStyle: ShirtStyleId;
  shirtColor: string;
  pantsColor: string;
  shoeColor: string;
  accessory: AccessoryId;
  accentColor: string;
}

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  gender: 'male',
  hairStyle: 'short_wave',
  hairColor: '#241811',
  faceVariant: 'warm',
  eyeColor: '#2b6cb0',
  skinTone: '#e0b08c',
  shirtStyle: 'field_jacket',
  shirtColor: '#1d4e6b',
  pantsColor: '#293545',
  shoeColor: '#d97706',
  accessory: 'aquapack',
  accentColor: '#38bdf8',
};

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type WeatherMode = 'clear' | 'breeze' | 'overcast' | 'rain';
export type TimeMode = 'auto' | 'dawn' | 'noon' | 'golden' | 'night';
export type GameMode = 'solo' | 'coop' | 'vs';

export interface GameSettings {
  quality: GraphicsQuality;
  weather: WeatherMode;
  timeMode: TimeMode;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  masterVolume: number;
  mouseSensitivity: number;
  controlHintMode: 'auto' | 'desktop' | 'mobile';
}

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'high',
  weather: 'clear',
  timeMode: 'auto',
  musicEnabled: true,
  sfxEnabled: true,
  masterVolume: 0.65,
  mouseSensitivity: 1.0,
  controlHintMode: 'auto',
};

export interface BucketItem {
  id: string;
  name: string;
  capacityLiters: number;
  price: number;
  kind: 'bucket' | 'container';
  collectRateLps: number;
  pourRateLps: number;
  color: string;
  description: string;
}

export const BUCKET_CATALOG: BucketItem[] = [
  {
    id: 'bucket_5',
    name: '5 L Timber & Copper Pail',
    capacityLiters: 5,
    price: 0,
    kind: 'bucket',
    collectRateLps: 5,
    pourRateLps: 6,
    color: '#b45309',
    description: 'Handcrafted lakeside pail for your first water runs.',
  },
  {
    id: 'bucket_10',
    name: '10 L Brushed Copper Bucket',
    capacityLiters: 10,
    price: 45,
    kind: 'bucket',
    collectRateLps: 9,
    pourRateLps: 11,
    color: '#d97706',
    description: 'Double volume with reinforced brass rim.',
  },
  {
    id: 'bucket_25',
    name: '25 L Marine Steel Vat',
    capacityLiters: 25,
    price: 180,
    kind: 'bucket',
    collectRateLps: 18,
    pourRateLps: 22,
    color: '#64748b',
    description: 'Heavy-duty brushed steel drum with wide intake lip.',
  },
  {
    id: 'bucket_50',
    name: '50 L Hydro-Seal Drum',
    capacityLiters: 50,
    price: 520,
    kind: 'bucket',
    collectRateLps: 32,
    pourRateLps: 38,
    color: '#0284c7',
    description: 'Pressurized alloy barrel built for rapid pouring.',
  },
  {
    id: 'bucket_100',
    name: '100 L Twin-Chamber Tank',
    capacityLiters: 100,
    price: 1400,
    kind: 'bucket',
    collectRateLps: 55,
    pourRateLps: 68,
    color: '#0d9488',
    description: 'Balanced twin-cylinder rig with swift discharge valve.',
  },
  {
    id: 'bucket_250',
    name: '250 L Industrial Aquavat',
    capacityLiters: 250,
    price: 3800,
    kind: 'bucket',
    collectRateLps: 110,
    pourRateLps: 135,
    color: '#2563eb',
    description: 'High-capacity commercial hauler with titanium handles.',
  },
  {
    id: 'container_500',
    name: '500 L Pressurized Container',
    capacityLiters: 500,
    price: 9500,
    kind: 'container',
    collectRateLps: 210,
    pourRateLps: 260,
    color: '#7c3aed',
    description: 'Stabilized expedition water pod with turbine intake.',
  },
  {
    id: 'container_1000',
    name: '1000 L Leviathan Cryo-Tank',
    capacityLiters: 1000,
    price: 22000,
    kind: 'container',
    collectRateLps: 420,
    pourRateLps: 500,
    color: '#f59e0b',
    description: 'Flagship thousand-liter reservoir engineered for megatanks.',
  },
];

export interface PumpItem {
  id: string;
  name: string;
  price: number;
  litersPerSecond: number;
  description: string;
}

export const PUMP_CATALOG: PumpItem[] = [
  {
    id: 'pump_hand',
    name: 'Shoreline Syphon Pump',
    price: 320,
    litersPerSecond: 1.5,
    description: 'Steady shoreline intake feeding your aquarium automatically.',
  },
  {
    id: 'pump_turbine',
    name: 'Lake Turbine Extractor',
    price: 1600,
    litersPerSecond: 6,
    description: 'Submerged impeller station drawing continuous alpine water.',
  },
  {
    id: 'pump_auto_rig',
    name: 'Autonomous Hydro-Rig',
    price: 6500,
    litersPerSecond: 18,
    description: 'Automated dockside manifold with dual filtration pipes.',
  },
  {
    id: 'pump_quantum',
    name: 'Deep-Core Pipeline Array',
    price: 19500,
    litersPerSecond: 48,
    description: 'High-pressure deep-lake conduit pumping 48 L every second.',
  },
];

export interface TransportItem {
  id: string;
  name: string;
  price: number;
  speedBonus: number;
  collectBoost: number;
  autoLps: number;
  description: string;
}

export const TRANSPORT_CATALOG: TransportItem[] = [
  {
    id: 'trans_boots',
    name: 'Grip Deck Boots',
    price: 220,
    speedBonus: 0.18,
    collectBoost: 0.1,
    autoLps: 0,
    description: 'All-terrain shoreline traction boots (+18% walk & run speed).',
  },
  {
    id: 'trans_cart',
    name: 'Aluminum Pier Cart',
    price: 1100,
    speedBonus: 0.35,
    collectBoost: 0.25,
    autoLps: 2,
    description: 'Balanced carrier chassis (+35% speed, +25% pump intake).',
  },
  {
    id: 'trans_hover',
    name: 'Hydro-Skiff Rover',
    price: 4800,
    speedBonus: 0.55,
    collectBoost: 0.45,
    autoLps: 6,
    description: 'Compact electric shoreline glider (+55% speed, +6 L/s shuttle).',
  },
  {
    id: 'trans_drone',
    name: 'Aqua-Haul Sky Drone',
    price: 14500,
    speedBonus: 0.75,
    collectBoost: 0.75,
    autoLps: 16,
    description: 'Aerial tanker companion (+75% speed, +16 L/s airlift).',
  },
];

export interface TankTier {
  level: number;
  id: string;
  name: string;
  maxLiters: number;
  price: number;
  dimensions: [number, number, number]; // width, height, depth in meters
  description: string;
}

export const TANK_TIERS: TankTier[] = [
  {
    level: 1,
    id: 'tank_1',
    name: 'Coastal Glass Tank',
    maxLiters: 500,
    price: 0,
    dimensions: [6.4, 3.6, 4.4],
    description: 'Tempered starter viewing tank overlooking the bay.',
  },
  {
    level: 2,
    id: 'tank_2',
    name: 'Gallery Panorama Tank',
    maxLiters: 2500,
    price: 750,
    dimensions: [8.8, 4.6, 5.6],
    description: 'Wide panoramic exhibit with brass stanchions.',
  },
  {
    level: 3,
    id: 'tank_3',
    name: 'Atrium Reef Pavilion',
    maxLiters: 12000,
    price: 3500,
    dimensions: [11.6, 5.8, 7.2],
    description: 'Deep reef hall ready for rare pelagic swimmers.',
  },
  {
    level: 4,
    id: 'tank_4',
    name: 'Oceanic Cathedral Hall',
    maxLiters: 50000,
    price: 14000,
    dimensions: [15.0, 7.2, 9.2],
    description: 'Monumental glass sanctuary illuminated by reef beams.',
  },
  {
    level: 5,
    id: 'tank_5',
    name: 'Grand Lake Biosphere',
    maxLiters: 250000,
    price: 55000,
    dimensions: [19.2, 8.8, 11.4],
    description: 'Flagship open-air marine conservatory of unprecedented scale.',
  },
];

export type FishRarity = 'tropical' | 'rare' | 'legendary';

export interface FishSpecies {
  id: string;
  name: string;
  rarity: FishRarity;
  price: number;
  bodyColor: string;
  finColor: string;
  stripeColor: string;
  scale: number;
  speed: number;
  minTankLevel: number;
  passiveCoinsPerSec: number;
  description: string;
}

export const FISH_CATALOG: FishSpecies[] = [
  {
    id: 'fish_clown',
    name: 'Coral Clownfish',
    rarity: 'tropical',
    price: 90,
    bodyColor: '#f97316',
    finColor: '#ffffff',
    stripeColor: '#fff7ed',
    scale: 0.72,
    speed: 1.35,
    minTankLevel: 1,
    passiveCoinsPerSec: 1,
    description: 'Playful tangerine reef swimmer with bold white bands.',
  },
  {
    id: 'fish_tang',
    name: 'Regal Blue Tang',
    rarity: 'tropical',
    price: 160,
    bodyColor: '#2563eb',
    finColor: '#facc15',
    stripeColor: '#0f172a',
    scale: 0.85,
    speed: 1.55,
    minTankLevel: 1,
    passiveCoinsPerSec: 2,
    description: 'Cobalt swimmer accented with bright saffron tail fins.',
  },
  {
    id: 'fish_butterfly',
    name: 'Sunburst Butterflyfish',
    rarity: 'tropical',
    price: 260,
    bodyColor: '#fde047',
    finColor: '#fb923c',
    stripeColor: '#1e293b',
    scale: 0.88,
    speed: 1.25,
    minTankLevel: 1,
    passiveCoinsPerSec: 3,
    description: 'Graceful golden disc glider that shimmers near glass.',
  },
  {
    id: 'fish_angel',
    name: 'Emperor Angelfish',
    rarity: 'rare',
    price: 720,
    bodyColor: '#1d4ed8',
    finColor: '#38bdf8',
    stripeColor: '#fde047',
    scale: 1.08,
    speed: 1.18,
    minTankLevel: 2,
    passiveCoinsPerSec: 8,
    description: 'Regal banded reef sovereign prized by collectors.',
  },
  {
    id: 'fish_lion',
    name: 'Crimson Lionfish',
    rarity: 'rare',
    price: 1250,
    bodyColor: '#dc2626',
    finColor: '#fecaca',
    stripeColor: '#fef2f2',
    scale: 1.15,
    speed: 0.95,
    minTankLevel: 2,
    passiveCoinsPerSec: 14,
    description: 'Fan-plumed predator gliding majestically above corals.',
  },
  {
    id: 'fish_discus',
    name: 'Electric Turquoise Discus',
    rarity: 'rare',
    price: 2100,
    bodyColor: '#06b6d4',
    finColor: '#0ea5e9',
    stripeColor: '#f43f5e',
    scale: 1.12,
    speed: 1.1,
    minTankLevel: 3,
    passiveCoinsPerSec: 22,
    description: 'Iridescent neon-veined jewel of deep freshwater lakes.',
  },
  {
    id: 'fish_arowana',
    name: 'Golden Emperor Arowana',
    rarity: 'legendary',
    price: 5400,
    bodyColor: '#f59e0b',
    finColor: '#fef08a',
    stripeColor: '#b45309',
    scale: 1.65,
    speed: 1.32,
    minTankLevel: 3,
    passiveCoinsPerSec: 55,
    description: 'Sleek metallic-gold dragonfish of immense prestige.',
  },
  {
    id: 'fish_manta',
    name: 'Abyssal Manta Ray',
    rarity: 'legendary',
    price: 11800,
    bodyColor: '#1e3a5f',
    finColor: '#7dd3fc',
    stripeColor: '#e0f2fe',
    scale: 2.05,
    speed: 0.92,
    minTankLevel: 4,
    passiveCoinsPerSec: 120,
    description: 'Winged oceanic giant sweeping smoothly across deep tanks.',
  },
  {
    id: 'fish_leviathan',
    name: 'Celestial Bioluminescent Koi',
    rarity: 'legendary',
    price: 26000,
    bodyColor: '#e0f2fe',
    finColor: '#38bdf8',
    stripeColor: '#f472b6',
    scale: 2.2,
    speed: 1.15,
    minTankLevel: 4,
    passiveCoinsPerSec: 260,
    description: 'Radiant star-scaled leviathan glowing softly at dusk.',
  },
];

export type DecorCategory = 'plant' | 'coral' | 'stone' | 'lighting';

export interface DecorItem {
  id: string;
  name: string;
  category: DecorCategory;
  price: number;
  color: string;
  accentColor: string;
  passiveBonusPct: number;
  description: string;
}

export const DECOR_CATALOG: DecorItem[] = [
  {
    id: 'plant_sword',
    name: 'Emerald Amazon Swords',
    category: 'plant',
    price: 120,
    color: '#15803d',
    accentColor: '#4ade80',
    passiveBonusPct: 5,
    description: 'Lush swaying ribbon foliage oxygenating the sandbed.',
  },
  {
    id: 'plant_kelp',
    name: 'Giant Alpine Kelp Grove',
    category: 'plant',
    price: 380,
    color: '#166534',
    accentColor: '#22c55e',
    passiveBonusPct: 10,
    description: 'Tall undulating kelp stalks reaching toward the surface.',
  },
  {
    id: 'coral_staghorn',
    name: 'Rose Staghorn Coral',
    category: 'coral',
    price: 420,
    color: '#f43f5e',
    accentColor: '#fda4af',
    passiveBonusPct: 12,
    description: 'Branching warm reef formation welcoming tropical schools.',
  },
  {
    id: 'coral_anemone',
    name: 'Violet Sea Anemone Cluster',
    category: 'coral',
    price: 960,
    color: '#a855f7',
    accentColor: '#e879f9',
    passiveBonusPct: 18,
    description: 'Bioluminescent violet tendrils swaying in tank currents.',
  },
  {
    id: 'stone_basalt',
    name: 'Glacial Basalt Spires',
    category: 'stone',
    price: 280,
    color: '#475569',
    accentColor: '#94a3b8',
    passiveBonusPct: 8,
    description: 'Sculpted volcanic rock pillars anchoring the reef floor.',
  },
  {
    id: 'stone_arch',
    name: 'Sunken Marble Archway',
    category: 'stone',
    price: 1450,
    color: '#cbd5e1',
    accentColor: '#38bdf8',
    passiveBonusPct: 22,
    description: 'Classical carved stone ruins covered in moss.',
  },
  {
    id: 'light_lagoon',
    name: 'Lagoon Crystal Spotlights',
    category: 'lighting',
    price: 540,
    color: '#38bdf8',
    accentColor: '#bae6fd',
    passiveBonusPct: 15,
    description: 'Crisp aqua overhead spotlights illuminating every ripple.',
  },
  {
    id: 'light_aurora',
    name: 'Aurora Reef Spectrum Array',
    category: 'lighting',
    price: 2200,
    color: '#2dd4bf',
    accentColor: '#c084fc',
    passiveBonusPct: 30,
    description: 'Dynamic reef spectrum bar bathing the aquarium in twilight glow.',
  },
];

export interface PlayerProgress {
  coins: number;
  totalLitersPoured: number;
  xp: number;
  level: number;
  equippedBucketId: string;
  ownedBuckets: string[];
  ownedPumps: string[];
  ownedTransports: string[];
  tankLevel: number;
  aquariumLiters: number;
  fishCounts: Record<string, number>;
  ownedDecor: string[];
  vsWins: number;
  vsMatches: number;
}

export function createInitialProgress(): PlayerProgress {
  return {
    coins: 0,
    totalLitersPoured: 0,
    xp: 0,
    level: 1,
    equippedBucketId: 'bucket_5',
    ownedBuckets: ['bucket_5'],
    ownedPumps: [],
    ownedTransports: [],
    tankLevel: 1,
    aquariumLiters: 0,
    fishCounts: {},
    ownedDecor: [],
    vsWins: 0,
    vsMatches: 0,
  };
}

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 120)) + 1);
}

export function getBucketById(id: string): BucketItem {
  return BUCKET_CATALOG.find((b) => b.id === id) ?? BUCKET_CATALOG[0];
}

export function getTankTier(level: number): TankTier {
  return TANK_TIERS.find((t) => t.level === level) ?? TANK_TIERS[0];
}

export function computeAutoLps(progress: PlayerProgress): number {
  let lps = 0;
  for (const pid of progress.ownedPumps) {
    const p = PUMP_CATALOG.find((x) => x.id === pid);
    if (p) lps += p.litersPerSecond;
  }
  for (const tid of progress.ownedTransports) {
    const t = TRANSPORT_CATALOG.find((x) => x.id === tid);
    if (t) lps += t.autoLps;
  }
  return lps;
}

export function computeMoveMultiplier(progress: PlayerProgress): number {
  let best = 0;
  for (const tid of progress.ownedTransports) {
    const t = TRANSPORT_CATALOG.find((x) => x.id === tid);
    if (t && t.speedBonus > best) best = t.speedBonus;
  }
  return 1 + best;
}

export function computeCollectMultiplier(progress: PlayerProgress): number {
  let best = 0;
  for (const tid of progress.ownedTransports) {
    const t = TRANSPORT_CATALOG.find((x) => x.id === tid);
    if (t && t.collectBoost > best) best = t.collectBoost;
  }
  return 1 + best;
}

export function computeFishPassiveCps(progress: PlayerProgress): number {
  let base = 0;
  for (const [fishId, count] of Object.entries(progress.fishCounts)) {
    const fish = FISH_CATALOG.find((f) => f.id === fishId);
    if (fish && count > 0) base += fish.passiveCoinsPerSec * count;
  }
  let bonusPct = 0;
  for (const decId of progress.ownedDecor) {
    const dec = DECOR_CATALOG.find((d) => d.id === decId);
    if (dec) bonusPct += dec.passiveBonusPct;
  }
  return base * (1 + bonusPct / 100);
}

export const COINS_PER_LITER = 2;
export const VS_MATCH_DURATION_SEC = 180;
export const VS_WIN_REWARD_COINS = 400;
export const VS_WIN_REWARD_XP = 250;

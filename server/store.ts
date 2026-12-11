import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CharacterAppearance, PlayerProgress } from '../src/shared/catalog.ts';
import {
  DEFAULT_APPEARANCE,
  computeLevelFromXp,
  createInitialProgress,
} from '../src/shared/catalog.ts';

export interface StoredPlayer {
  id: string;
  nickname: string;
  createdAt: number;
  lastSeenAt: number;
  appearance: CharacterAppearance;
  progress: PlayerProgress;
  friends: string[];
  incomingRequests: string[];
  outgoingRequests: string[];
}

interface PersistedDb {
  players: Record<string, StoredPlayer>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'aquarium_db.json');
const KEY_PATH = path.join(DATA_DIR, '.session_secret');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadOrCreateSessionSecret(): string {
  ensureDataDir();
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (fs.existsSync(KEY_PATH)) {
    const existing = fs.readFileSync(KEY_PATH, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(KEY_PATH, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

export function sanitizeNickname(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[^\p{L}\p{N}\s._-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return cleaned;
}

export function normalizePlayerId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const upper = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^AQ\d{6}$/.test(upper)) return upper;
  return '';
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_GENDERS = new Set(['male', 'female']);
const VALID_HAIRS = new Set([
  'short_wave',
  'slick_back',
  'side_part',
  'ponytail',
  'long_flow',
  'bob_cut',
]);
const VALID_FACES = new Set(['warm', 'sharp', 'gentle', 'athletic']);
const VALID_SHIRTS = new Set([
  'field_jacket',
  'linen_shirt',
  'diver_vest',
  'coastal_hoodie',
]);
const VALID_ACCESSORIES = new Set([
  'none',
  'cap',
  'sunglasses',
  'aquapack',
  'visor',
]);

export function sanitizeAppearance(
  raw: unknown,
  fallback: CharacterAppearance = DEFAULT_APPEARANCE,
): CharacterAppearance {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const r = raw as Record<string, unknown>;
  const pickColor = (val: unknown, def: string) =>
    typeof val === 'string' && HEX_COLOR_RE.test(val) ? val : def;

  return {
    gender:
      typeof r.gender === 'string' && VALID_GENDERS.has(r.gender)
        ? (r.gender as CharacterAppearance['gender'])
        : fallback.gender,
    hairStyle:
      typeof r.hairStyle === 'string' && VALID_HAIRS.has(r.hairStyle)
        ? (r.hairStyle as CharacterAppearance['hairStyle'])
        : fallback.hairStyle,
    hairColor: pickColor(r.hairColor, fallback.hairColor),
    faceVariant:
      typeof r.faceVariant === 'string' && VALID_FACES.has(r.faceVariant)
        ? (r.faceVariant as CharacterAppearance['faceVariant'])
        : fallback.faceVariant,
    eyeColor: pickColor(r.eyeColor, fallback.eyeColor),
    skinTone: pickColor(r.skinTone, fallback.skinTone),
    shirtStyle:
      typeof r.shirtStyle === 'string' && VALID_SHIRTS.has(r.shirtStyle)
        ? (r.shirtStyle as CharacterAppearance['shirtStyle'])
        : fallback.shirtStyle,
    shirtColor: pickColor(r.shirtColor, fallback.shirtColor),
    pantsColor: pickColor(r.pantsColor, fallback.pantsColor),
    shoeColor: pickColor(r.shoeColor, fallback.shoeColor),
    accessory:
      typeof r.accessory === 'string' && VALID_ACCESSORIES.has(r.accessory)
        ? (r.accessory as CharacterAppearance['accessory'])
        : fallback.accessory,
    accentColor: pickColor(r.accentColor, fallback.accentColor),
  };
}

export class PlayerStore {
  private db: PersistedDb = { players: Object.create(null) };
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    ensureDataDir();
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(DB_PATH)) return;
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PersistedDb;
      if (parsed && parsed.players && typeof parsed.players === 'object') {
        const cleanMap: Record<string, StoredPlayer> = Object.create(null);
        for (const [k, v] of Object.entries(parsed.players)) {
          const normId = normalizePlayerId(k);
          if (!normId || !v || typeof v !== 'object') continue;
          cleanMap[normId] = {
            ...v,
            id: normId,
            appearance: sanitizeAppearance(v.appearance),
            progress: {
              ...createInitialProgress(),
              ...(v.progress ?? {}),
            },
            friends: Array.isArray(v.friends) ? v.friends : [],
            incomingRequests: Array.isArray(v.incomingRequests)
              ? v.incomingRequests
              : [],
            outgoingRequests: Array.isArray(v.outgoingRequests)
              ? v.outgoingRequests
              : [],
          };
          cleanMap[normId].progress.level = computeLevelFromXp(
            cleanMap[normId].progress.xp,
          );
        }
        this.db.players = cleanMap;
      }
    } catch (err) {
      console.error('Failed to load aquarium_db.json:', err);
    }
  }

  public scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 350);
  }

  public saveNow(): void {
    try {
      ensureDataDir();
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), 'utf8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      console.error('Failed to persist aquarium_db.json:', err);
    }
  }

  private generateUniqueId(): string {
    for (let i = 0; i < 64; i++) {
      const num = crypto.randomInt(100000, 999999);
      const id = `AQ${num}`;
      if (!this.db.players[id]) return id;
    }
    return `AQ${Date.now().toString().slice(-6)}`;
  }

  public getPlayer(id: string): StoredPlayer | undefined {
    const norm = normalizePlayerId(id);
    if (!norm) return undefined;
    return this.db.players[norm];
  }

  public createPlayer(
    nickname: string,
    appearance?: CharacterAppearance,
  ): StoredPlayer {
    const cleanName = sanitizeNickname(nickname) || 'Aquarist';
    const id = this.generateUniqueId();
    const now = Date.now();
    const player: StoredPlayer = {
      id,
      nickname: cleanName,
      createdAt: now,
      lastSeenAt: now,
      appearance: sanitizeAppearance(appearance),
      progress: createInitialProgress(),
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
    };
    this.db.players[id] = player;
    this.scheduleSave();
    return player;
  }

  public searchByIdOrName(query: string, excludeId: string): StoredPlayer[] {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const normId = normalizePlayerId(trimmed);
    const results: StoredPlayer[] = [];
    if (normId && normId !== excludeId && this.db.players[normId]) {
      results.push(this.db.players[normId]);
      return results;
    }
    const qLower = trimmed.toLowerCase();
    for (const p of Object.values(this.db.players)) {
      if (p.id === excludeId) continue;
      if (
        p.id.toLowerCase().includes(qLower) ||
        p.nickname.toLowerCase().includes(qLower)
      ) {
        results.push(p);
        if (results.length >= 12) break;
      }
    }
    return results;
  }
}

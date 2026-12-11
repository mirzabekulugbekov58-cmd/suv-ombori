import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import type { GameMode, PlayerProgress } from '../src/shared/catalog.ts';
import {
  BUCKET_CATALOG,
  COINS_PER_LITER,
  DECOR_CATALOG,
  FISH_CATALOG,
  PUMP_CATALOG,
  TANK_TIERS,
  TRANSPORT_CATALOG,
  VS_MATCH_DURATION_SEC,
  VS_WIN_REWARD_COINS,
  VS_WIN_REWARD_XP,
  computeAutoLps,
  computeFishPassiveCps,
  computeLevelFromXp,
  createInitialProgress,
  getBucketById,
  getTankTier,
} from '../src/shared/catalog.ts';
import type {
  ClientWsMessage,
  FriendRequestSummary,
  FriendSummary,
  PlayerActivity,
  PublicProfile,
  RemotePlayerState,
  RoomInvite,
  RoomStateSnapshot,
  ServerWsMessage,
  VsResultSummary,
} from '../src/shared/protocol.ts';
import type { PlayerStore } from './store.ts';
import { normalizePlayerId } from './store.ts';

interface RoomMember {
  playerId: string;
  pose: RemotePlayerState;
  ownedBucketsVs: string[];
}

interface GameRoom {
  roomId: string;
  mode: GameMode;
  hostId: string;
  maxPlayers: number;
  progress: PlayerProgress;
  members: Map<string, RoomMember>;
  vsStatus: 'waiting' | 'active' | 'finished';
  vsRemainingSec: number;
  vsResult: VsResultSummary | null;
  lastTickMs: number;
}

export class RoomCoordinator {
  private store: PlayerStore;
  private sockets = new Map<string, Set<WebSocket>>();
  private rooms = new Map<string, GameRoom>();
  private playerRoom = new Map<string, string>();
  private invites = new Map<string, RoomInvite[]>();
  private tickHandle: ReturnType<typeof setInterval>;

  constructor(store: PlayerStore) {
    this.store = store;
    this.tickHandle = setInterval(() => this.tickAll(), 1000);
  }

  public dispose(): void {
    clearInterval(this.tickHandle);
  }

  public registerSocket(playerId: string, ws: WebSocket): void {
    let set = this.sockets.get(playerId);
    if (!set) {
      set = new Set();
      this.sockets.set(playerId, set);
    }
    set.add(ws);
    const p = this.store.getPlayer(playerId);
    if (p) {
      p.lastSeenAt = Date.now();
    }
    this.sendToPlayer(playerId, {
      type: 'profile:sync',
      profile: this.buildPublicProfile(playerId),
    });
    this.notifyFriendsStatus(playerId);
  }

  public unregisterSocket(playerId: string, ws: WebSocket): void {
    const set = this.sockets.get(playerId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        this.sockets.delete(playerId);
        const p = this.store.getPlayer(playerId);
        if (p) p.lastSeenAt = Date.now();
        this.leaveRoom(playerId);
        this.notifyFriendsStatus(playerId);
      }
    }
  }

  public isOnline(playerId: string): boolean {
    const set = this.sockets.get(playerId);
    return !!set && set.size > 0;
  }

  public getActivity(playerId: string): {
    activity: PlayerActivity;
    roomId: string | null;
    roomMode: GameMode | null;
  } {
    const rId = this.playerRoom.get(playerId);
    if (!rId) return { activity: 'In Menu', roomId: null, roomMode: null };
    const room = this.rooms.get(rId);
    if (!room) return { activity: 'In Menu', roomId: null, roomMode: null };
    if (room.mode === 'solo')
      return { activity: 'Solo Aquarium', roomId: rId, roomMode: 'solo' };
    if (room.mode === 'coop')
      return { activity: 'Co-op Session', roomId: rId, roomMode: 'coop' };
    return { activity: 'VS Competition', roomId: rId, roomMode: 'vs' };
  }

  public sendToPlayer(playerId: string, msg: ServerWsMessage): void {
    const set = this.sockets.get(playerId);
    if (!set || set.size === 0) return;
    const raw = JSON.stringify(msg);
    for (const ws of set) {
      if (ws.readyState === 1) {
        ws.send(raw);
      }
    }
  }

  private broadcastRoom(room: GameRoom, msg: ServerWsMessage, exceptId?: string): void {
    const raw = JSON.stringify(msg);
    for (const memberId of room.members.keys()) {
      if (exceptId && memberId === exceptId) continue;
      const set = this.sockets.get(memberId);
      if (!set) continue;
      for (const ws of set) {
        if (ws.readyState === 1) ws.send(raw);
      }
    }
  }

  public buildPublicProfile(playerId: string): PublicProfile {
    const p = this.store.getPlayer(playerId);
    if (!p) {
      throw new Error(`Player ${playerId} not found`);
    }
    const friends: FriendSummary[] = [];
    for (const fid of p.friends) {
      const fp = this.store.getPlayer(fid);
      if (!fp) continue;
      const act = this.getActivity(fid);
      friends.push({
        id: fp.id,
        nickname: fp.nickname,
        level: computeLevelFromXp(fp.progress.xp),
        online: this.isOnline(fid),
        activity: act.activity,
        roomId: act.roomId,
        roomMode: act.roomMode,
        appearance: fp.appearance,
      });
    }

    const incomingRequests: FriendRequestSummary[] = [];
    for (const reqId of p.incomingRequests) {
      const rp = this.store.getPlayer(reqId);
      if (!rp) continue;
      incomingRequests.push({
        fromId: rp.id,
        fromNickname: rp.nickname,
        fromLevel: computeLevelFromXp(rp.progress.xp),
        fromAppearance: rp.appearance,
      });
    }

    return {
      id: p.id,
      nickname: p.nickname,
      level: computeLevelFromXp(p.progress.xp),
      xp: p.progress.xp,
      appearance: p.appearance,
      progress: p.progress,
      friends,
      incomingRequests,
      outgoingRequestIds: [...p.outgoingRequests],
    };
  }

  public notifyFriendsStatus(playerId: string): void {
    const p = this.store.getPlayer(playerId);
    if (!p) return;
    for (const fid of p.friends) {
      if (this.isOnline(fid)) {
        this.sendToPlayer(fid, {
          type: 'profile:sync',
          profile: this.buildPublicProfile(fid),
        });
      }
    }
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars[crypto.randomInt(0, chars.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `AQ${Date.now().toString().slice(-4)}`;
  }

  private createMemberState(playerId: string, mode: GameMode): RoomMember {
    const p = this.store.getPlayer(playerId)!;
    const equippedId =
      mode === 'vs' ? 'bucket_10' : p.progress.equippedBucketId;
    const bucket = getBucketById(equippedId);
    return {
      playerId,
      ownedBucketsVs: ['bucket_10'],
      pose: {
        id: p.id,
        nickname: p.nickname,
        level: computeLevelFromXp(p.progress.xp),
        appearance: p.appearance,
        x: 0,
        y: 1.4,
        z: 10,
        rotY: 0,
        animState: 'idle',
        bucketLiters: 0,
        bucketCapacity: bucket.capacityLiters,
        bucketColor: bucket.color,
        equippedBucketId: bucket.id,
        vsLiters: 0,
        vsCoins: 0,
        ready: mode !== 'vs',
      },
    };
  }

  private snapshotRoom(room: GameRoom): RoomStateSnapshot {
    return {
      roomId: room.roomId,
      mode: room.mode,
      hostId: room.hostId,
      maxPlayers: room.maxPlayers,
      progress: room.progress,
      players: Array.from(room.members.values()).map((m) => m.pose),
      vsStatus: room.vsStatus,
      vsRemainingSec: room.vsRemainingSec,
      vsResult: room.vsResult,
    };
  }

  public createRoom(playerId: string, mode: GameMode): void {
    const p = this.store.getPlayer(playerId);
    if (!p) return;
    this.leaveRoom(playerId);

    const roomId = this.generateRoomCode();
    const maxPlayers = mode === 'solo' ? 1 : 4;
    let progress: PlayerProgress;
    if (mode === 'solo') {
      progress = p.progress;
    } else if (mode === 'coop') {
      progress = structuredClone(p.progress);
    } else {
      progress = {
        ...createInitialProgress(),
        tankLevel: 3,
        equippedBucketId: 'bucket_10',
        ownedBuckets: ['bucket_10'],
      };
    }

    const room: GameRoom = {
      roomId,
      mode,
      hostId: playerId,
      maxPlayers,
      progress,
      members: new Map(),
      vsStatus: mode === 'vs' ? 'waiting' : 'active',
      vsRemainingSec: VS_MATCH_DURATION_SEC,
      vsResult: null,
      lastTickMs: Date.now(),
    };

    room.members.set(playerId, this.createMemberState(playerId, mode));
    this.rooms.set(roomId, room);
    this.playerRoom.set(playerId, roomId);

    this.broadcastRoom(room, {
      type: 'room:state',
      room: this.snapshotRoom(room),
    });
    this.notifyFriendsStatus(playerId);
  }

  public joinRoom(playerId: string, rawRoomId: string): void {
    const roomId = rawRoomId.trim().toUpperCase();
    const room = this.rooms.get(roomId);
    if (!room) {
      this.sendToPlayer(playerId, {
        type: 'notice',
        level: 'error',
        message: `Session "${roomId}" was not found or has ended.`,
      });
      return;
    }
    if (room.mode === 'solo') {
      this.sendToPlayer(playerId, {
        type: 'notice',
        level: 'error',
        message: 'Cannot join a private Solo session.',
      });
      return;
    }
    if (room.members.has(playerId)) {
      this.sendToPlayer(playerId, {
        type: 'room:state',
        room: this.snapshotRoom(room),
      });
      return;
    }
    if (room.members.size >= room.maxPlayers) {
      this.sendToPlayer(playerId, {
        type: 'notice',
        level: 'error',
        message: 'That room is already full (4/4 players).',
      });
      return;
    }
    if (room.mode === 'vs' && room.vsStatus === 'active') {
      this.sendToPlayer(playerId, {
        type: 'notice',
        level: 'error',
        message: 'That VS match is already underway.',
      });
      return;
    }

    this.leaveRoom(playerId);
    const member = this.createMemberState(playerId, room.mode);
    // Offset spawn slightly so players don't overlap
    member.pose.x = (room.members.size - 1) * 2.2;
    room.members.set(playerId, member);
    this.playerRoom.set(playerId, roomId);

    this.broadcastRoom(room, {
      type: 'room:state',
      room: this.snapshotRoom(room),
    });
    this.notifyFriendsStatus(playerId);
  }

  public leaveRoom(playerId: string): void {
    const roomId = this.playerRoom.get(playerId);
    if (!roomId) return;
    this.playerRoom.delete(playerId);
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.members.delete(playerId);
    this.sendToPlayer(playerId, { type: 'room:left' });

    if (room.members.size === 0) {
      this.rooms.delete(roomId);
      this.store.saveNow();
    } else {
      if (room.hostId === playerId) {
        const nextHost = room.members.keys().next().value;
        if (nextHost) room.hostId = nextHost;
      }
      this.broadcastRoom(room, {
        type: 'room:state',
        room: this.snapshotRoom(room),
      });
    }
    this.notifyFriendsStatus(playerId);
  }

  private handleWaterPour(playerId: string, rawLiters: number): void {
    const roomId = this.playerRoom.get(playerId);
    if (!roomId) return;
    const room = this.rooms.get(roomId);
    if (!room) return;
    const member = room.members.get(playerId);
    if (!member) return;
    if (room.mode === 'vs' && room.vsStatus !== 'active') return;

    if (!Number.isFinite(rawLiters) || rawLiters <= 0) return;
    const bucket = getBucketById(member.pose.equippedBucketId);
    const poured = Math.min(rawLiters, bucket.capacityLiters * 1.05);
    if (poured <= 0.01) return;

    const coinsEarned = Math.max(1, Math.round(poured * COINS_PER_LITER));
    const xpEarned = Math.max(1, Math.round(poured * 0.8));
    const tankTier = getTankTier(room.progress.tankLevel);

    room.progress.aquariumLiters = Math.min(
      tankTier.maxLiters,
      Number((room.progress.aquariumLiters + poured).toFixed(2)),
    );
    room.progress.totalLitersPoured = Number(
      (room.progress.totalLitersPoured + poured).toFixed(2),
    );
    room.progress.coins += coinsEarned;
    room.progress.xp += xpEarned;
    room.progress.level = computeLevelFromXp(room.progress.xp);

    if (room.mode === 'vs') {
      member.pose.vsLiters = Number((member.pose.vsLiters + poured).toFixed(2));
      member.pose.vsCoins += coinsEarned;
    } else if (room.mode === 'coop') {
      // Credit personal account progress as well so Co-op rewards every teammate
      const p = this.store.getPlayer(playerId);
      if (p && playerId !== room.hostId) {
        p.progress.coins += Math.round(coinsEarned * 0.5);
        p.progress.totalLitersPoured = Number(
          (p.progress.totalLitersPoured + poured).toFixed(2),
        );
        p.progress.xp += xpEarned;
        p.progress.level = computeLevelFromXp(p.progress.xp);
      } else if (p && playerId === room.hostId) {
        p.progress.coins = room.progress.coins;
        p.progress.totalLitersPoured = Number(
          (p.progress.totalLitersPoured + poured).toFixed(2),
        );
        p.progress.xp += xpEarned;
        p.progress.level = computeLevelFromXp(p.progress.xp);
      }
    }

    member.pose.bucketLiters = Math.max(0, member.pose.bucketLiters - poured);
    this.store.scheduleSave();

    this.broadcastRoom(room, {
      type: 'room:pour_fx',
      playerId,
      liters: poured,
    });
    this.broadcastRoom(room, {
      type: 'room:state',
      room: this.snapshotRoom(room),
    });
    if (room.mode === 'solo') {
      this.sendToPlayer(playerId, {
        type: 'profile:sync',
        profile: this.buildPublicProfile(playerId),
      });
    }
  }

  private handleShopBuy(
    playerId: string,
    category: 'bucket' | 'pump' | 'transport' | 'tank' | 'fish' | 'decor',
    itemId: string,
  ): void {
    const roomId = this.playerRoom.get(playerId);
    if (!roomId) return;
    const room = this.rooms.get(roomId);
    if (!room) return;
    const member = room.members.get(playerId);
    if (!member) return;

    const isVs = room.mode === 'vs';
    if (isVs && room.vsStatus !== 'active') {
      this.sendToPlayer(playerId, {
        type: 'notice',
        level: 'error',
        message: 'Wait for the VS match to start before buying gear.',
      });
      return;
    }

    if (category === 'bucket') {
      const item = BUCKET_CATALOG.find((b) => b.id === itemId);
      if (!item) return;
      const ownedList = isVs ? member.ownedBucketsVs : room.progress.ownedBuckets;
      if (ownedList.includes(item.id)) {
        member.pose.equippedBucketId = item.id;
        member.pose.bucketCapacity = item.capacityLiters;
        member.pose.bucketColor = item.color;
        if (!isVs) room.progress.equippedBucketId = item.id;
      } else {
        const wallet = isVs ? member.pose.vsCoins : room.progress.coins;
        if (wallet < item.price) {
          this.sendToPlayer(playerId, {
            type: 'notice',
            level: 'error',
            message: `Need ${item.price} coins for ${item.name}.`,
          });
          return;
        }
        if (isVs) {
          member.pose.vsCoins -= item.price;
          member.ownedBucketsVs.push(item.id);
        } else {
          room.progress.coins -= item.price;
          room.progress.ownedBuckets.push(item.id);
          room.progress.equippedBucketId = item.id;
        }
        member.pose.equippedBucketId = item.id;
        member.pose.bucketCapacity = item.capacityLiters;
        member.pose.bucketColor = item.color;
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'success',
          message: `Equipped ${item.name}!`,
        });
      }
    } else if (category === 'pump') {
      if (isVs) return;
      const item = PUMP_CATALOG.find((p) => p.id === itemId);
      if (!item || room.progress.ownedPumps.includes(item.id)) return;
      if (room.progress.coins < item.price) {
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'error',
          message: `Need ${item.price} coins for ${item.name}.`,
        });
        return;
      }
      room.progress.coins -= item.price;
      room.progress.ownedPumps.push(item.id);
      this.broadcastRoom(room, {
        type: 'notice',
        level: 'success',
        message: `${item.name} is now pumping lake water!`,
      });
    } else if (category === 'transport') {
      if (isVs) return;
      const item = TRANSPORT_CATALOG.find((t) => t.id === itemId);
      if (!item || room.progress.ownedTransports.includes(item.id)) return;
      if (room.progress.coins < item.price) {
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'error',
          message: `Need ${item.price} coins for ${item.name}.`,
        });
        return;
      }
      room.progress.coins -= item.price;
      room.progress.ownedTransports.push(item.id);
      this.broadcastRoom(room, {
        type: 'notice',
        level: 'success',
        message: `Unlocked ${item.name}!`,
      });
    } else if (category === 'tank') {
      if (isVs) return;
      const item = TANK_TIERS.find((t) => t.id === itemId);
      if (!item || item.level <= room.progress.tankLevel) return;
      if (room.progress.coins < item.price) {
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'error',
          message: `Need ${item.price} coins for ${item.name}.`,
        });
        return;
      }
      room.progress.coins -= item.price;
      room.progress.tankLevel = item.level;
      this.broadcastRoom(room, {
        type: 'notice',
        level: 'success',
        message: `Aquarium expanded to ${item.name} (${item.maxLiters.toLocaleString()} L)!`,
      });
    } else if (category === 'fish') {
      if (isVs) return;
      const item = FISH_CATALOG.find((f) => f.id === itemId);
      if (!item) return;
      if (room.progress.tankLevel < item.minTankLevel) {
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'error',
          message: `Upgrade aquarium to Tier ${item.minTankLevel} for ${item.name}.`,
        });
        return;
      }
      if (room.progress.aquariumLiters < 25) {
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'error',
          message: 'Pour at least 25 L of lake water before releasing fish!',
        });
        return;
      }
      if (room.progress.coins < item.price) {
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'error',
          message: `Need ${item.price} coins for ${item.name}.`,
        });
        return;
      }
      room.progress.coins -= item.price;
      room.progress.fishCounts[item.id] =
        (room.progress.fishCounts[item.id] ?? 0) + 1;
      this.broadcastRoom(room, {
        type: 'notice',
        level: 'success',
        message: `Released ${item.name} into the aquarium!`,
      });
    } else if (category === 'decor') {
      if (isVs) return;
      const item = DECOR_CATALOG.find((d) => d.id === itemId);
      if (!item || room.progress.ownedDecor.includes(item.id)) return;
      if (room.progress.coins < item.price) {
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'error',
          message: `Need ${item.price} coins for ${item.name}.`,
        });
        return;
      }
      room.progress.coins -= item.price;
      room.progress.ownedDecor.push(item.id);
      this.broadcastRoom(room, {
        type: 'notice',
        level: 'success',
        message: `Installed ${item.name}!`,
      });
    }

    this.store.scheduleSave();
    this.broadcastRoom(room, {
      type: 'room:state',
      room: this.snapshotRoom(room),
    });
    if (room.mode === 'solo') {
      this.sendToPlayer(playerId, {
        type: 'profile:sync',
        profile: this.buildPublicProfile(playerId),
      });
    }
  }

  private finishVsMatch(room: GameRoom): void {
    if (room.vsStatus === 'finished') return;
    room.vsStatus = 'finished';
    room.vsRemainingSec = 0;

    const sorted = Array.from(room.members.values())
      .map((m) => m.pose)
      .sort((a, b) => b.vsLiters - a.vsLiters || b.vsCoins - a.vsCoins);

    const top = sorted[0];
    const second = sorted[1];
    const isDraw = !!(
      top &&
      second &&
      Math.abs(top.vsLiters - second.vsLiters) < 0.05
    );

    const standings = sorted.map((p, idx) => {
      const isWinner = !isDraw && idx === 0;
      const rewardCoins = isWinner
        ? VS_WIN_REWARD_COINS
        : isDraw
          ? Math.round(VS_WIN_REWARD_COINS * 0.5)
          : Math.round(p.vsLiters * 0.5);
      const rewardXp = isWinner ? VS_WIN_REWARD_XP : 100;

      const stored = this.store.getPlayer(p.id);
      if (stored) {
        stored.progress.coins += rewardCoins + Math.round(p.vsCoins * 0.25);
        stored.progress.xp += rewardXp;
        stored.progress.level = computeLevelFromXp(stored.progress.xp);
        stored.progress.vsMatches += 1;
        if (isWinner) stored.progress.vsWins += 1;
        stored.progress.totalLitersPoured = Number(
          (stored.progress.totalLitersPoured + p.vsLiters).toFixed(2),
        );
      }
      return {
        id: p.id,
        nickname: p.nickname,
        liters: p.vsLiters,
        coins: p.vsCoins,
        rewardCoins,
        rewardXp,
      };
    });

    room.vsResult = {
      winnerId: !isDraw && top ? top.id : null,
      winnerNickname: !isDraw && top ? top.nickname : 'Draw',
      isDraw,
      standings,
    };

    this.store.saveNow();
    this.broadcastRoom(room, {
      type: 'room:state',
      room: this.snapshotRoom(room),
    });
    for (const memberId of room.members.keys()) {
      this.sendToPlayer(memberId, {
        type: 'profile:sync',
        profile: this.buildPublicProfile(memberId),
      });
    }
  }

  private tickAll(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      const dt = Math.min(2, (now - room.lastTickMs) / 1000);
      room.lastTickMs = now;
      let changed = false;

      if (room.mode === 'vs') {
        if (room.vsStatus === 'active') {
          room.vsRemainingSec = Math.max(0, room.vsRemainingSec - 1);
          changed = true;
          if (room.vsRemainingSec <= 0) {
            this.finishVsMatch(room);
            continue;
          }
        }
      } else {
        const autoLps = computeAutoLps(room.progress);
        const fishCps = computeFishPassiveCps(room.progress);
        if (autoLps > 0 || fishCps > 0) {
          const addedLiters = autoLps * dt;
          const addedCoins = Math.floor(addedLiters * COINS_PER_LITER + fishCps * dt);
          if (addedLiters > 0) {
            const tier = getTankTier(room.progress.tankLevel);
            room.progress.aquariumLiters = Math.min(
              tier.maxLiters,
              Number((room.progress.aquariumLiters + addedLiters).toFixed(2)),
            );
            room.progress.totalLitersPoured = Number(
              (room.progress.totalLitersPoured + addedLiters).toFixed(2),
            );
          }
          if (addedCoins > 0) {
            room.progress.coins += addedCoins;
            room.progress.xp += Math.max(1, Math.round(addedCoins * 0.15));
            room.progress.level = computeLevelFromXp(room.progress.xp);
          }
          changed = addedLiters > 0 || addedCoins > 0;
        }
      }

      if (changed) {
        this.broadcastRoom(room, {
          type: 'room:state',
          room: this.snapshotRoom(room),
        });
      }
    }
    this.store.scheduleSave();
  }

  public handleFriendRequest(senderId: string, rawTargetId: string): void {
    const targetId = normalizePlayerId(rawTargetId);
    if (!targetId) {
      this.sendToPlayer(senderId, {
        type: 'notice',
        level: 'error',
        message: 'Enter a valid Player ID like AQ739251.',
      });
      return;
    }
    if (targetId === senderId) {
      this.sendToPlayer(senderId, {
        type: 'notice',
        level: 'error',
        message: 'You cannot add yourself as a friend.',
      });
      return;
    }
    const sender = this.store.getPlayer(senderId);
    const target = this.store.getPlayer(targetId);
    if (!sender || !target) {
      this.sendToPlayer(senderId, {
        type: 'notice',
        level: 'error',
        message: `Player ${targetId} does not exist.`,
      });
      return;
    }
    if (sender.friends.includes(targetId)) {
      this.sendToPlayer(senderId, {
        type: 'notice',
        level: 'info',
        message: `${target.nickname} is already in your friends list.`,
      });
      return;
    }
    // If target already sent us a request, auto-accept
    if (sender.incomingRequests.includes(targetId)) {
      this.respondFriendRequest(senderId, targetId, true);
      return;
    }
    if (!target.incomingRequests.includes(senderId)) {
      target.incomingRequests.push(senderId);
    }
    if (!sender.outgoingRequests.includes(targetId)) {
      sender.outgoingRequests.push(targetId);
    }
    this.store.scheduleSave();
    this.sendToPlayer(senderId, {
      type: 'notice',
      level: 'success',
      message: `Friend request sent to ${target.nickname} (${target.id}).`,
    });
    this.sendToPlayer(senderId, {
      type: 'profile:sync',
      profile: this.buildPublicProfile(senderId),
    });
    if (this.isOnline(targetId)) {
      this.sendToPlayer(targetId, {
        type: 'notice',
        level: 'info',
        message: `${sender.nickname} (${sender.id}) sent you a friend request!`,
      });
      this.sendToPlayer(targetId, {
        type: 'profile:sync',
        profile: this.buildPublicProfile(targetId),
      });
    }
  }

  public respondFriendRequest(
    playerId: string,
    rawFromId: string,
    accept: boolean,
  ): void {
    const fromId = normalizePlayerId(rawFromId);
    const player = this.store.getPlayer(playerId);
    const fromPlayer = this.store.getPlayer(fromId);
    if (!player || !fromPlayer) return;

    player.incomingRequests = player.incomingRequests.filter(
      (id) => id !== fromId,
    );
    fromPlayer.outgoingRequests = fromPlayer.outgoingRequests.filter(
      (id) => id !== playerId,
    );

    if (accept) {
      if (!player.friends.includes(fromId)) player.friends.push(fromId);
      if (!fromPlayer.friends.includes(playerId))
        fromPlayer.friends.push(playerId);
      this.sendToPlayer(playerId, {
        type: 'notice',
        level: 'success',
        message: `You and ${fromPlayer.nickname} are now friends!`,
      });
      if (this.isOnline(fromId)) {
        this.sendToPlayer(fromId, {
          type: 'notice',
          level: 'success',
          message: `${player.nickname} accepted your friend request!`,
        });
      }
    }

    this.store.scheduleSave();
    this.sendToPlayer(playerId, {
      type: 'profile:sync',
      profile: this.buildPublicProfile(playerId),
    });
    if (this.isOnline(fromId)) {
      this.sendToPlayer(fromId, {
        type: 'profile:sync',
        profile: this.buildPublicProfile(fromId),
      });
    }
  }

  public removeFriend(playerId: string, rawTargetId: string): void {
    const targetId = normalizePlayerId(rawTargetId);
    const player = this.store.getPlayer(playerId);
    const target = this.store.getPlayer(targetId);
    if (!player) return;

    player.friends = player.friends.filter((id) => id !== targetId);
    if (target) {
      target.friends = target.friends.filter((id) => id !== playerId);
    }
    this.store.scheduleSave();
    this.sendToPlayer(playerId, {
      type: 'profile:sync',
      profile: this.buildPublicProfile(playerId),
    });
    if (target && this.isOnline(targetId)) {
      this.sendToPlayer(targetId, {
        type: 'profile:sync',
        profile: this.buildPublicProfile(targetId),
      });
    }
  }

  public handleMessage(playerId: string, msg: ClientWsMessage): void {
    switch (msg.type) {
      case 'ping':
        this.sendToPlayer(playerId, { type: 'pong' });
        break;
      case 'room:create':
        this.createRoom(playerId, msg.mode);
        break;
      case 'room:join':
        this.joinRoom(playerId, msg.roomId);
        break;
      case 'room:leave':
        this.leaveRoom(playerId);
        break;
      case 'room:ready': {
        const roomId = this.playerRoom.get(playerId);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        const member = room?.members.get(playerId);
        if (room && member) {
          member.pose.ready = !!msg.ready;
          this.broadcastRoom(room, {
            type: 'room:state',
            room: this.snapshotRoom(room),
          });
        }
        break;
      }
      case 'room:vs_start': {
        const roomId = this.playerRoom.get(playerId);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        if (!room || room.mode !== 'vs' || room.hostId !== playerId) return;
        if (room.members.size < 2) {
          this.sendToPlayer(playerId, {
            type: 'notice',
            level: 'error',
            message: 'Invite at least 1 friend to start VS Competition!',
          });
          return;
        }
        room.vsStatus = 'active';
        room.vsRemainingSec = VS_MATCH_DURATION_SEC;
        room.vsResult = null;
        room.progress.aquariumLiters = 0;
        room.progress.coins = 0;
        for (const m of room.members.values()) {
          m.ownedBucketsVs = ['bucket_10'];
          const starter = getBucketById('bucket_10');
          m.pose.equippedBucketId = starter.id;
          m.pose.bucketCapacity = starter.capacityLiters;
          m.pose.bucketColor = starter.color;
          m.pose.bucketLiters = 0;
          m.pose.vsLiters = 0;
          m.pose.vsCoins = 0;
        }
        this.broadcastRoom(room, {
          type: 'room:state',
          room: this.snapshotRoom(room),
        });
        this.broadcastRoom(room, {
          type: 'notice',
          level: 'success',
          message: 'VS Competition started! Collect & pour as much water as possible!',
        });
        break;
      }
      case 'room:vs_rematch': {
        const roomId = this.playerRoom.get(playerId);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        if (!room || room.mode !== 'vs' || room.hostId !== playerId) return;
        room.vsStatus = 'waiting';
        room.vsRemainingSec = VS_MATCH_DURATION_SEC;
        room.vsResult = null;
        this.broadcastRoom(room, {
          type: 'room:state',
          room: this.snapshotRoom(room),
        });
        break;
      }
      case 'room:invite': {
        const targetId = normalizePlayerId(msg.targetPlayerId);
        const roomId = this.playerRoom.get(playerId);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        const sender = this.store.getPlayer(playerId);
        if (!room || !sender || !targetId || room.mode === 'solo') return;
        if (!this.isOnline(targetId)) {
          this.sendToPlayer(playerId, {
            type: 'notice',
            level: 'error',
            message: 'That friend is currently offline.',
          });
          return;
        }
        const invite: RoomInvite = {
          inviteId: crypto.randomUUID(),
          fromId: sender.id,
          fromNickname: sender.nickname,
          roomId: room.roomId,
          mode: room.mode,
          createdAt: Date.now(),
        };
        const list = this.invites.get(targetId) ?? [];
        list.push(invite);
        this.invites.set(targetId, list.slice(-10));
        this.sendToPlayer(targetId, { type: 'room:invite_received', invite });
        this.sendToPlayer(playerId, {
          type: 'notice',
          level: 'success',
          message: `Invited friend to ${room.mode.toUpperCase()} room ${room.roomId}!`,
        });
        break;
      }
      case 'player:move': {
        const roomId = this.playerRoom.get(playerId);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        const member = room?.members.get(playerId);
        if (!room || !member) return;
        member.pose.x = Math.max(-5000, Math.min(5000, Number(msg.x) || 0));
        member.pose.y = Math.max(-120, Math.min(200, Number(msg.y) || 0));
        member.pose.z = Math.max(-5000, Math.min(5000, Number(msg.z) || 0));
        member.pose.rotY = Number(msg.rotY) || 0;
        member.pose.animState = msg.animState;
        member.pose.bucketLiters = Math.max(
          0,
          Math.min(member.pose.bucketCapacity, Number(msg.bucketLiters) || 0),
        );
        if (room.members.size > 1) {
          this.broadcastRoom(
            room,
            { type: 'room:player_pose', player: member.pose },
            playerId,
          );
        }
        break;
      }
      case 'water:pour':
        this.handleWaterPour(playerId, msg.liters);
        break;
      case 'shop:buy':
        this.handleShopBuy(playerId, msg.category, msg.itemId);
        break;
      case 'bucket:equip':
        this.handleShopBuy(playerId, 'bucket', msg.bucketId);
        break;
      case 'friend:request':
        this.handleFriendRequest(playerId, msg.targetId);
        break;
      case 'friend:respond':
        this.respondFriendRequest(playerId, msg.fromId, msg.accept);
        break;
      case 'friend:remove':
        this.removeFriend(playerId, msg.targetId);
        break;
    }
  }
}

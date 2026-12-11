import type {
  CharacterAppearance,
  GameMode,
  PlayerProgress,
} from './catalog.ts';

export type PlayerActivity =
  | 'In Menu'
  | 'Solo Aquarium'
  | 'Co-op Session'
  | 'VS Competition';

export interface FriendSummary {
  id: string;
  nickname: string;
  level: number;
  online: boolean;
  activity: PlayerActivity;
  roomId: string | null;
  roomMode: GameMode | null;
  appearance: CharacterAppearance;
}

export interface FriendRequestSummary {
  fromId: string;
  fromNickname: string;
  fromLevel: number;
  fromAppearance: CharacterAppearance;
}

export interface RoomInvite {
  inviteId: string;
  fromId: string;
  fromNickname: string;
  roomId: string;
  mode: GameMode;
  createdAt: number;
}

export interface PublicProfile {
  id: string;
  nickname: string;
  level: number;
  xp: number;
  appearance: CharacterAppearance;
  progress: PlayerProgress;
  friends: FriendSummary[];
  incomingRequests: FriendRequestSummary[];
  outgoingRequestIds: string[];
}

export interface RemotePlayerState {
  id: string;
  nickname: string;
  level: number;
  appearance: CharacterAppearance;
  x: number;
  y: number;
  z: number;
  rotY: number;
  animState: 'idle' | 'walk' | 'run' | 'jump' | 'swim' | 'collect' | 'pour';
  bucketLiters: number;
  bucketCapacity: number;
  bucketColor: string;
  equippedBucketId: string;
  vsLiters: number;
  vsCoins: number;
  ready: boolean;
}

export interface VsResultSummary {
  winnerId: string | null;
  winnerNickname: string;
  isDraw: boolean;
  standings: Array<{
    id: string;
    nickname: string;
    liters: number;
    coins: number;
    rewardCoins: number;
    rewardXp: number;
  }>;
}

export interface RoomStateSnapshot {
  roomId: string;
  mode: GameMode;
  hostId: string;
  maxPlayers: number;
  progress: PlayerProgress;
  players: RemotePlayerState[];
  vsStatus: 'waiting' | 'active' | 'finished';
  vsRemainingSec: number;
  vsResult: VsResultSummary | null;
}

export type ClientWsMessage =
  | { type: 'ping' }
  | { type: 'room:create'; mode: GameMode }
  | { type: 'room:join'; roomId: string }
  | { type: 'room:leave' }
  | { type: 'room:ready'; ready: boolean }
  | { type: 'room:vs_start' }
  | { type: 'room:vs_rematch' }
  | { type: 'room:invite'; targetPlayerId: string }
  | {
      type: 'player:move';
      x: number;
      y: number;
      z: number;
      rotY: number;
      animState: RemotePlayerState['animState'];
      bucketLiters: number;
    }
  | { type: 'water:pour'; liters: number }
  | {
      type: 'shop:buy';
      category: 'bucket' | 'pump' | 'transport' | 'tank' | 'fish' | 'decor';
      itemId: string;
    }
  | { type: 'bucket:equip'; bucketId: string }
  | { type: 'friend:request'; targetId: string }
  | { type: 'friend:respond'; fromId: string; accept: boolean }
  | { type: 'friend:remove'; targetId: string };

export type ServerWsMessage =
  | { type: 'pong' }
  | { type: 'profile:sync'; profile: PublicProfile }
  | { type: 'room:state'; room: RoomStateSnapshot }
  | { type: 'room:left' }
  | { type: 'room:player_pose'; player: RemotePlayerState }
  | { type: 'room:pour_fx'; playerId: string; liters: number }
  | { type: 'room:invite_received'; invite: RoomInvite }
  | { type: 'notice'; level: 'info' | 'success' | 'error'; message: string };

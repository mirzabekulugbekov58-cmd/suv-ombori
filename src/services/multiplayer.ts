import type { CharacterAppearance, GameMode } from '../shared/catalog.ts';
import type {
  ClientWsMessage,
  PublicProfile,
  RoomInvite,
  RoomStateSnapshot,
  ServerWsMessage,
} from '../shared/protocol.ts';

export interface SearchPlayerHit {
  id: string;
  nickname: string;
  level: number;
  online: boolean;
  activity: string;
  appearance: CharacterAppearance;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private wsToken: string | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private intentionalClose = false;

  public onProfile?: (profile: PublicProfile) => void;
  public onRoomState?: (room: RoomStateSnapshot | null) => void;
  public onRemotePose?: (player: RoomStateSnapshot['players'][number]) => void;
  public onPourFx?: (playerId: string, liters: number) => void;
  public onInvite?: (invite: RoomInvite) => void;
  public onNotice?: (level: 'info' | 'success' | 'error', message: string) => void;
  public onConnectionChange?: (connected: boolean) => void;

  public async restoreSession(): Promise<PublicProfile | null> {
    try {
      const res = await fetch('/api/profile/me', {
        credentials: 'include',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        profile: PublicProfile;
        wsToken: string;
      };
      this.wsToken = data.wsToken;
      this.connectWs();
      return data.profile;
    } catch {
      return null;
    }
  }

  public async createProfile(
    nickname: string,
    appearance: CharacterAppearance,
  ): Promise<PublicProfile> {
    const res = await fetch('/api/profile/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ nickname, appearance }),
    });
    const data = (await res.json()) as {
      profile?: PublicProfile;
      wsToken?: string;
      error?: string;
    };
    if (!res.ok || !data.profile || !data.wsToken) {
      throw new Error(data.error || 'Unable to create profile');
    }
    this.wsToken = data.wsToken;
    this.connectWs();
    return data.profile;
  }

  public async loginProfile(
    playerId: string,
    nickname: string,
  ): Promise<PublicProfile> {
    const res = await fetch('/api/profile/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ playerId, nickname }),
    });
    const data = (await res.json()) as {
      profile?: PublicProfile;
      wsToken?: string;
      error?: string;
    };
    if (!res.ok || !data.profile || !data.wsToken) {
      throw new Error(data.error || 'Account not found');
    }
    this.wsToken = data.wsToken;
    this.connectWs();
    return data.profile;
  }

  public async updateProfile(payload: {
    nickname?: string;
    appearance?: CharacterAppearance;
  }): Promise<PublicProfile> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.wsToken) headers.Authorization = `Bearer ${this.wsToken}`;
    const res = await fetch('/api/profile/update', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      profile?: PublicProfile;
      error?: string;
    };
    if (!res.ok || !data.profile) {
      throw new Error(data.error || 'Failed to save profile');
    }
    return data.profile;
  }

  public async searchPlayers(query: string): Promise<SearchPlayerHit[]> {
    const headers: Record<string, string> = {};
    if (this.wsToken) headers.Authorization = `Bearer ${this.wsToken}`;
    const res = await fetch(
      `/api/players/search?q=${encodeURIComponent(query)}`,
      { headers, credentials: 'include' },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: SearchPlayerHit[] };
    return data.results ?? [];
  }

  private connectWs(): void {
    if (!this.wsToken) return;
    if (this.ws && this.ws.readyState <= 1) {
      this.intentionalClose = true;
      this.ws.close();
    }
    this.intentionalClose = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(this.wsToken)}`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.onConnectionChange?.(true);
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        this.send({ type: 'ping' });
      }, 20000);
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as ServerWsMessage;
        switch (msg.type) {
          case 'profile:sync':
            this.onProfile?.(msg.profile);
            break;
          case 'room:state':
            this.onRoomState?.(msg.room);
            break;
          case 'room:left':
            this.onRoomState?.(null);
            break;
          case 'room:player_pose':
            this.onRemotePose?.(msg.player);
            break;
          case 'room:pour_fx':
            this.onPourFx?.(msg.playerId, msg.liters);
            break;
          case 'room:invite_received':
            this.onInvite?.(msg.invite);
            break;
          case 'notice':
            this.onNotice?.(msg.level, msg.message);
            break;
        }
      } catch {
        // Ignore malformed server messages
      }
    };

    ws.onclose = () => {
      this.onConnectionChange?.(false);
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (!this.intentionalClose && this.wsToken) {
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => this.connectWs(), 2000);
      }
    };
  }

  public send(msg: ClientWsMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public createRoom(mode: GameMode): void {
    this.send({ type: 'room:create', mode });
  }

  public joinRoom(roomId: string): void {
    this.send({ type: 'room:join', roomId });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
  }

  public dispose(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.ws?.close();
  }
}

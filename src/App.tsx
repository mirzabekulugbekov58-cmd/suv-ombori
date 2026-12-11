import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CharacterAppearance,
  GameMode,
  GameSettings,
} from './shared/catalog.ts';
import {
  DEFAULT_APPEARANCE,
  DEFAULT_SETTINGS,
} from './shared/catalog.ts';
import type {
  PublicProfile,
  RoomInvite,
  RoomStateSnapshot,
} from './shared/protocol.ts';
import { GameAudio } from './game/audio.ts';
import type { HudLiveTelemetry } from './game/engine.ts';
import { GameEngine, TRAILER_CHAPTERS } from './game/engine.ts';
import { MultiplayerClient } from './services/multiplayer.ts';
import { GameHUD } from './components/GameHUD.tsx';
import type { MenuPanel } from './components/MainMenu.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { ShopModal } from './components/ShopModal.tsx';

const SETTINGS_STORAGE_KEY = 'aq_tycoon_ui_settings_v1';

function loadSavedSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const audioRef = useRef<GameAudio | null>(null);
  const netRef = useRef<MultiplayerClient | null>(null);

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [room, setRoom] = useState<RoomStateSnapshot | null>(null);
  const [menuPanel, setMenuPanel] = useState<MenuPanel>('home');
  const [appearance, setAppearance] = useState<CharacterAppearance>(DEFAULT_APPEARANCE);
  const [settings, setSettings] = useState<GameSettings>(loadSavedSettings);
  const [shopOpen, setShopOpen] = useState(false);
  const [invites, setInvites] = useState<RoomInvite[]>([]);
  const [notice, setNotice] = useState<{ level: string; message: string } | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [trailerPaused, setTrailerPaused] = useState(false);
  const [trailerRecording, setTrailerRecording] = useState(false);
  const [trailerConverting, setTrailerConverting] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const [telemetry, setTelemetry] = useState<HudLiveTelemetry>({
    bucketLiters: 0,
    bucketCapacity: 5,
    nearWater: false,
    nearAquarium: false,
    nearBucketRack: false,
    isSwimming: false,
    waterDepthMeters: 0,
    distanceKmFromOrigin: 0,
    trailerChapterIndex: 0,
    trailerChapterTitle: TRAILER_CHAPTERS[0],
    trailerProgress: 0,
    contextAction: null,
  });

  const showNotice = useCallback((level: string, message: string) => {
    setNotice({ level, message });
    setTimeout(() => {
      setNotice((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  useEffect(() => {
    setIsTouchDevice(
      'ontouchstart' in window || navigator.maxTouchPoints > 0,
    );
  }, []);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const audio = new GameAudio();
    audioRef.current = audio;

    const net = new MultiplayerClient();
    netRef.current = net;

    const engine = new GameEngine(container, settings, audio, {
      onHudUpdate: (hud) => setTelemetry(hud),
      onPourLiters: (liters) => net.send({ type: 'water:pour', liters }),
      onEmitPose: (pose) => net.send({ type: 'player:move', ...pose }),
      onRequestShopOpen: () => {
        audio.playUiClick();
        setShopOpen((v) => !v);
      },
      onRequestMenuToggle: () => {
        setShopOpen((wasOpen) => {
          if (wasOpen) return false;
          net.leaveRoom();
          return false;
        });
      },
      onWebglError: (msg) => setWebglError(msg),
    });
    engineRef.current = engine;

    net.onProfile = (p) => {
      setProfile(p);
      setAppearance(p.appearance);
      engine.setAppearance(p.appearance);
    };

    net.onRoomState = (nextRoom) => {
      setRoom(nextRoom);
      if (nextRoom) {
        engine.setViewMode('play');
      } else {
        setShopOpen(false);
        engine.setViewMode(menuPanel === 'trailer' ? 'trailer' : 'menu');
      }
    };

    net.onRemotePose = (remotePlayer) => {
      setRoom((prev) => {
        if (!prev) return prev;
        const players = prev.players.map((p) =>
          p.id === remotePlayer.id ? remotePlayer : p,
        );
        return { ...prev, players };
      });
    };

    net.onPourFx = (playerId) => {
      engine.triggerRemotePourFx(playerId);
    };

    net.onInvite = (inv) => {
      setInvites((prev) => [...prev.slice(-3), inv]);
      audio.playCoinChime();
    };

    net.onNotice = (level, msg) => {
      showNotice(level, msg);
    };

    void net.restoreSession().then((restored) => {
      if (restored) {
        setProfile(restored);
        setAppearance(restored.appearance);
        engine.setAppearance(restored.appearance);
        engine.syncRoomProgress(
          restored.progress,
          restored.progress.equippedBucketId,
        );
      }
    });

    return () => {
      engine.dispose();
      net.dispose();
      audio.dispose();
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync engine view mode when menuPanel or room changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (room) {
      engine.setViewMode('play');
      const me = profile ? room.players.find((p) => p.id === profile.id) : undefined;
      engine.syncRoomProgress(
        room.progress,
        me?.equippedBucketId ?? room.progress.equippedBucketId,
      );
      if (profile) {
        engine.syncRemotePlayers(room.players, profile.id);
      }
    } else if (menuPanel === 'trailer') {
      engine.setViewMode('trailer');
    } else if (menuPanel === 'customizer') {
      engine.setViewMode('customizer');
    } else {
      engine.setViewMode('menu');
    }
  }, [room, menuPanel, profile]);

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
    engineRef.current?.applySettings(next);
  };

  const handleAppearanceChange = (next: CharacterAppearance) => {
    setAppearance(next);
    engineRef.current?.setAppearance(next);
  };

  const handleCreateAccount = async (nickname: string) => {
    setAuthError(null);
    audioRef.current?.unlock();
    try {
      const p = await netRef.current!.createProfile(nickname, appearance);
      setProfile(p);
      setAppearance(p.appearance);
      engineRef.current?.setAppearance(p.appearance);
      showNotice('success', `Welcome ${p.nickname}! Your Player ID is ${p.id}`);
    } catch (err) {
      setAuthError((err as Error).message);
    }
  };

  const handleLoginAccount = async (playerId: string, nickname: string) => {
    setAuthError(null);
    audioRef.current?.unlock();
    try {
      const p = await netRef.current!.loginProfile(playerId, nickname);
      setProfile(p);
      setAppearance(p.appearance);
      engineRef.current?.setAppearance(p.appearance);
      showNotice('success', `Welcome back, ${p.nickname} (${p.id})!`);
    } catch (err) {
      setAuthError((err as Error).message);
    }
  };

  const handleSaveProfile = async (
    nickname: string,
    nextAppearance: CharacterAppearance,
  ) => {
    try {
      const updated = await netRef.current!.updateProfile({
        nickname,
        appearance: nextAppearance,
      });
      setProfile(updated);
      showNotice('success', 'Character appearance & profile saved.');
    } catch (err) {
      showNotice('error', (err as Error).message);
    }
  };

  const handleStartMode = (mode: GameMode) => {
    audioRef.current?.unlock();
    audioRef.current?.playUiClick();
    netRef.current?.createRoom(mode);
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleToggleTrailerRecord = () => {
    const engine = engineRef.current;
    if (!engine || trailerConverting) return;

    if (trailerRecording) {
      setTrailerRecording(false);
      engine.stopTrailerRecording();
      return;
    }

    setTrailerPaused(false);
    const started = engine.startTrailerRecording(
      async (blob, mimeType) => {
        setTrailerRecording(false);
        if (mimeType.includes('mp4')) {
          triggerBlobDownload(blob, 'aquarium-tycoon-3d-gameplay.mp4');
          showNotice('success', 'Gameplay video (.mp4) saved!');
          return;
        }
        setTrailerConverting(true);
        showNotice('info', 'Converting gameplay video to .mp4...');
        try {
          const res = await fetch('/api/convert-trailer-mp4', {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: blob,
          });
          if (!res.ok) throw new Error('Conversion failed');
          const mp4Blob = await res.blob();
          triggerBlobDownload(mp4Blob, 'aquarium-tycoon-3d-gameplay.mp4');
          showNotice('success', 'Gameplay video (.mp4) ready for Play Market!');
        } catch {
          triggerBlobDownload(blob, 'aquarium-tycoon-3d-gameplay.webm');
          showNotice('info', 'Saved gameplay video (.webm).');
        } finally {
          setTrailerConverting(false);
        }
      },
      (msg) => {
        setTrailerRecording(false);
        showNotice('error', msg);
      },
    );
    if (started) {
      setTrailerRecording(true);
      showNotice('info', 'Recording 27s gameplay trailer...');
    }
  };

  const localMember =
    room && profile ? room.players.find((p) => p.id === profile.id) : undefined;
  const localCoins = room
    ? room.mode === 'vs'
      ? localMember?.vsCoins ?? 0
      : room.progress.coins
    : 0;
  const localEquippedBucket =
    localMember?.equippedBucketId ?? room?.progress.equippedBucketId ?? 'bucket_5';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#071520] select-none">
      {/* Live 3D WebGL Viewport */}
      <div ref={viewportRef} className="game-canvas-wrap absolute inset-0" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#071520] p-6 text-center">
          <div className="max-w-md bg-[#0b2032] border border-rose-400/40 rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-2xl text-white">3D Renderer Unavailable</h2>
            <p className="text-sm text-sky-100/80">{webglError}</p>
          </div>
        </div>
      )}

      {/* Toast Notice */}
      {notice && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold border shadow-xl ${
            notice.level === 'error'
              ? 'bg-rose-950/95 border-rose-400/50 text-rose-100'
              : notice.level === 'success'
                ? 'bg-emerald-950/95 border-emerald-400/50 text-emerald-100'
                : 'bg-[#081b2b]/95 border-sky-400/50 text-sky-100'
          }`}
        >
          {notice.message}
        </div>
      )}

      {/* Main Menu / Trailer / Customizer when NOT inside a room */}
      {!room && (
        <MainMenu
          profile={profile}
          activePanel={menuPanel}
          onChangePanel={(panel) => {
            audioRef.current?.unlock();
            audioRef.current?.playUiClick();
            setMenuPanel(panel);
          }}
          appearance={appearance}
          onChangeAppearance={handleAppearanceChange}
          onSaveProfile={handleSaveProfile}
          onCreateAccount={handleCreateAccount}
          onLoginAccount={handleLoginAccount}
          onStartMode={handleStartMode}
          onJoinRoomCode={(code) => {
            audioRef.current?.unlock();
            netRef.current?.joinRoom(code);
          }}
          onSearchPlayers={(q) => netRef.current!.searchPlayers(q)}
          onSendFriendRequest={(targetId) =>
            netRef.current?.send({ type: 'friend:request', targetId })
          }
          onRespondFriendRequest={(fromId, accept) =>
            netRef.current?.send({ type: 'friend:respond', fromId, accept })
          }
          onRemoveFriend={(targetId) =>
            netRef.current?.send({ type: 'friend:remove', targetId })
          }
          invites={invites}
          onAcceptInvite={(inv) => {
            setInvites((prev) => prev.filter((x) => x.inviteId !== inv.inviteId));
            netRef.current?.joinRoom(inv.roomId);
          }}
          onDismissInvite={(id) =>
            setInvites((prev) => prev.filter((x) => x.inviteId !== id))
          }
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          trailerChapterIndex={telemetry.trailerChapterIndex}
          trailerChapterTitle={telemetry.trailerChapterTitle}
          trailerProgress={telemetry.trailerProgress}
          trailerPaused={trailerPaused}
          onToggleTrailerPause={() => {
            const next = !trailerPaused;
            setTrailerPaused(next);
            engineRef.current?.setTrailerPaused(next);
          }}
          onSeekTrailerChapter={(idx) => {
            engineRef.current?.seekTrailerChapter(idx);
          }}
          trailerRecording={trailerRecording}
          trailerConverting={trailerConverting}
          onToggleTrailerRecord={handleToggleTrailerRecord}
          authError={authError}
        />
      )}

      {/* Active Gameplay HUD & Shop */}
      {room && profile && (
        <>
          <GameHUD
            profile={profile}
            room={room}
            telemetry={telemetry}
            settings={settings}
            isTouchDevice={isTouchDevice}
            onOpenShop={() => {
              audioRef.current?.playUiClick();
              setShopOpen(true);
            }}
            onLeaveSession={() => {
              audioRef.current?.playUiClick();
              netRef.current?.leaveRoom();
            }}
            onInviteFriend={(targetPlayerId) =>
              netRef.current?.send({ type: 'room:invite', targetPlayerId })
            }
            onSetReady={(ready) =>
              netRef.current?.send({ type: 'room:ready', ready })
            }
            onStartVs={() => netRef.current?.send({ type: 'room:vs_start' })}
            onRematchVs={() => netRef.current?.send({ type: 'room:vs_rematch' })}
            onUpdateSettings={handleUpdateSettings}
            onJoystickMove={(x, y) => engineRef.current?.setJoystick(x, y)}
            onJump={() => engineRef.current?.triggerJump()}
            onHoldAction={(act) => engineRef.current?.setTouchHoldAction(act)}
          />

          <ShopModal
            isOpen={shopOpen}
            onClose={() => setShopOpen(false)}
            mode={room.mode}
            progress={room.progress}
            localCoins={localCoins}
            localEquippedBucketId={localEquippedBucket}
            onBuy={(category, itemId) => {
              audioRef.current?.playCoinChime();
              netRef.current?.send({ type: 'shop:buy', category, itemId });
            }}
          />
        </>
      )}
    </div>
  );
}

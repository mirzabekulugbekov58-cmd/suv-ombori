import React, { useRef, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Droplets,
  LogOut,
  ShoppingBag,
  SlidersHorizontal,
  Trophy,
  UserPlus,
  Waves,
} from 'lucide-react';
import type { GameMode, GameSettings, GraphicsQuality, WeatherMode } from '../shared/catalog.ts';
import {
  computeAutoLps,
  computeFishPassiveCps,
  getTankTier,
} from '../shared/catalog.ts';
import type { PublicProfile, RoomStateSnapshot } from '../shared/protocol.ts';
import type { HudLiveTelemetry } from '../game/engine.ts';

interface GameHUDProps {
  profile: PublicProfile;
  room: RoomStateSnapshot;
  telemetry: HudLiveTelemetry;
  settings: GameSettings;
  isTouchDevice: boolean;
  onOpenShop: () => void;
  onLeaveSession: () => void;
  onInviteFriend: (friendId: string) => void;
  onSetReady: (ready: boolean) => void;
  onStartVs: () => void;
  onRematchVs: () => void;
  onUpdateSettings: (next: GameSettings) => void;
  onJoystickMove: (x: number, y: number) => void;
  onJump: () => void;
  onHoldAction: (action: 'collect' | 'pour' | null) => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  profile,
  room,
  telemetry,
  settings,
  isTouchDevice,
  onOpenShop,
  onLeaveSession,
  onInviteFriend,
  onSetReady,
  onStartVs,
  onRematchVs,
  onUpdateSettings,
  onJoystickMove,
  onJump,
  onHoldAction,
}) => {
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showQuickSettings, setShowQuickSettings] = useState(false);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  const localMember = room.players.find((p) => p.id === profile.id);
  const displayCoins =
    room.mode === 'vs' ? localMember?.vsCoins ?? 0 : room.progress.coins;
  const tankTier = getTankTier(room.progress.tankLevel);
  const autoLps = room.mode === 'vs' ? 0 : computeAutoLps(room.progress);
  const fishCps = room.mode === 'vs' ? 0 : computeFishPassiveCps(room.progress);
  const bucketPct = Math.min(
    100,
    Math.round((telemetry.bucketLiters / Math.max(1, telemetry.bucketCapacity)) * 100),
  );
  const tankPct = Math.min(
    100,
    Math.round((room.progress.aquariumLiters / Math.max(1, tankTier.maxLiters)) * 100),
  );

  const showTouchControls =
    settings.controlHintMode === 'mobile' ||
    (settings.controlHintMode === 'auto' && isTouchDevice);

  const handleJoyPointer = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    onJoystickMove(dx / maxR, dy / maxR);
  };

  const resetJoy = () => {
    setJoyKnob({ x: 0, y: 0 });
    onJoystickMove(0, 0);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const onlineFriends = profile.friends.filter((f) => f.online);
  const modeLabel: Record<GameMode, string> = {
    solo: 'Solo Sanctuary',
    coop: `Co-op (${room.players.length}/4)`,
    vs: 'VS Competition',
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        {/* Core Economy & Gauges */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 sm:gap-5 bg-[#071520]/88 border border-sky-300/25 rounded-xl px-4 py-2.5">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-amber-200/75">
              {room.mode === 'vs' ? 'Match Coins' : 'Treasury'}
            </div>
            <div className="flex items-center gap-1.5 text-amber-300 font-mono-num font-bold text-base sm:text-lg">
              <Coins className="w-4 h-4" />
              <span>{displayCoins.toLocaleString()}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-sky-300/15" />

          <div className="min-w-[110px]">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-sky-200/75">
              <span>Vessel</span>
              <span className="font-mono-num text-white">
                {telemetry.bucketLiters}/{telemetry.bucketCapacity} L
              </span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-full mt-1 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-100"
                style={{ width: `${bucketPct}%` }}
              />
            </div>
          </div>

          <div className="h-7 w-px bg-sky-300/15" />

          <div className="min-w-[125px]">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-teal-200/75">
              <span>Tank Lv.{tankTier.level}</span>
              <span className="font-mono-num text-white">
                {Math.round(room.progress.aquariumLiters).toLocaleString()}/
                {tankTier.maxLiters.toLocaleString()} L
              </span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-full mt-1 overflow-hidden">
              <div
                className="h-full bg-teal-400 transition-all duration-150"
                style={{ width: `${tankPct}%` }}
              />
            </div>
          </div>

          {(autoLps > 0 || fishCps > 0) && (
            <>
              <div className="h-7 w-px bg-sky-300/15 hidden md:block" />
              <div className="hidden md:block text-[11px] font-mono-num text-emerald-300">
                +{autoLps.toFixed(1)} L/s · +{Math.round(fishCps)} c/s
              </div>
            </>
          )}
        </div>

        {/* Right Session Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-2 bg-[#071520]/88 border border-sky-300/20 rounded-xl px-3.5 py-2 text-xs text-sky-100">
            <span className="font-semibold">{modeLabel[room.mode]}</span>
            <span className="text-sky-300/60">·</span>
            <span className="font-mono-num text-sky-300">Lv.{profile.level}</span>
            {telemetry.waterDepthMeters > 0.2 && (
              <>
                <span className="text-sky-300/60">·</span>
                <span className="font-mono-num text-cyan-300">
                  Depth {telemetry.waterDepthMeters} m
                </span>
              </>
            )}
          </div>

          <button
            onClick={onOpenShop}
            className="px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Shop</span>
          </button>

          {room.mode !== 'solo' && (
            <button
              onClick={() => setShowInviteModal((v) => !v)}
              className="px-3 py-2.5 rounded-xl bg-[#071520]/90 border border-sky-300/25 text-sky-100 hover:bg-sky-500/20 text-xs font-semibold flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              <span className="hidden sm:inline">Invite</span>
            </button>
          )}

          <button
            onClick={() => setShowQuickSettings((v) => !v)}
            className="p-2.5 rounded-xl bg-[#071520]/90 border border-sky-300/25 text-sky-100 hover:bg-sky-500/20"
            aria-label="Quick settings"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            onClick={onLeaveSession}
            className="px-3 py-2.5 rounded-xl bg-[#071520]/90 border border-sky-300/25 text-rose-200 hover:bg-rose-500/25 text-xs font-semibold flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {/* VS Mode Scoreboard OR Co-op Party Status */}
      {room.mode !== 'solo' && (
        <div className="pointer-events-auto self-start mt-2 bg-[#071520]/90 border border-sky-300/25 rounded-xl p-3 max-w-xs w-full space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">
              Room{' '}
              <span className="font-mono-num text-sky-300">{room.roomId}</span>
            </span>
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(room.roomId);
                setCopiedRoom(true);
                setTimeout(() => setCopiedRoom(false), 1600);
              }}
              className="text-sky-300 hover:text-white flex items-center gap-1 text-[11px]"
            >
              {copiedRoom ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              Copy Code
            </button>
          </div>

          {room.mode === 'vs' && (
            <div className="flex items-center justify-between bg-[#0b1f30] rounded-lg px-3 py-1.5 border border-amber-300/25">
              <span className="text-[11px] uppercase tracking-wider text-amber-200">
                {room.vsStatus === 'waiting'
                  ? 'Waiting Lobby'
                  : room.vsStatus === 'active'
                    ? 'Time Left'
                    : 'Match Complete'}
              </span>
              <span className="font-mono-num font-bold text-base text-amber-300">
                {formatTimer(room.vsRemainingSec)}
              </span>
            </div>
          )}

          <div className="space-y-1">
            {room.players
              .slice()
              .sort((a, b) => b.vsLiters - a.vsLiters)
              .map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-xs px-2 py-1 rounded bg-white/5"
                >
                  <span className="text-white truncate">
                    {p.nickname}
                    {p.id === room.hostId ? ' (Host)' : ''}
                  </span>
                  {room.mode === 'vs' ? (
                    <span className="font-mono-num text-sky-300 font-semibold">
                      {p.vsLiters.toFixed(1)} L
                    </span>
                  ) : (
                    <span className="font-mono-num text-[11px] text-emerald-300">
                      {p.bucketLiters.toFixed(0)}/{p.bucketCapacity} L
                    </span>
                  )}
                </div>
              ))}
          </div>

          {room.mode === 'vs' && room.vsStatus === 'waiting' && (
            <div className="flex gap-2 pt-1">
              {room.hostId === profile.id ? (
                <button
                  onClick={onStartVs}
                  disabled={room.players.length < 2}
                  className="w-full py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs disabled:opacity-50"
                >
                  {room.players.length < 2
                    ? 'Invite Friend to Start VS'
                    : 'Start 3-Minute VS Match'}
                </button>
              ) : (
                <button
                  onClick={() => onSetReady(!(localMember?.ready ?? false))}
                  className="w-full py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold text-xs"
                >
                  {localMember?.ready ? 'Ready!' : 'Mark Ready'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick Settings Popover */}
      {showQuickSettings && (
        <div className="pointer-events-auto fixed top-20 right-4 z-30 w-64 bg-[#071520]/95 border border-sky-300/25 rounded-xl p-4 space-y-3 text-xs">
          <div className="font-semibold text-white">Quick Graphics &amp; Weather</div>
          <div className="grid grid-cols-4 gap-1">
            {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                onClick={() => onUpdateSettings({ ...settings, quality: q })}
                className={`py-1.5 rounded uppercase font-semibold ${
                  settings.quality === q
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-[#0b1f30] text-sky-100'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(['clear', 'breeze', 'overcast', 'rain'] as WeatherMode[]).map((w) => (
              <button
                key={w}
                onClick={() => onUpdateSettings({ ...settings, weather: w })}
                className={`py-1.5 rounded capitalize font-semibold ${
                  settings.weather === w
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-[#0b1f30] text-sky-100'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() =>
                onUpdateSettings({ ...settings, musicEnabled: !settings.musicEnabled })
              }
              className="py-1.5 rounded bg-[#0b1f30] text-sky-100"
            >
              Music: {settings.musicEnabled ? 'On' : 'Off'}
            </button>
            <button
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  controlHintMode:
                    settings.controlHintMode === 'mobile' ? 'desktop' : 'mobile',
                })
              }
              className="py-1.5 rounded bg-[#0b1f30] text-sky-100"
            >
              Pad: {showTouchControls ? 'Touch' : 'PC'}
            </button>
          </div>
        </div>
      )}

      {/* Invite Online Friend Modal */}
      {showInviteModal && (
        <div className="pointer-events-auto fixed top-20 right-4 z-30 w-72 bg-[#071520]/96 border border-sky-300/25 rounded-xl p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">Invite Friends to {room.roomId}</span>
            <button
              onClick={() => setShowInviteModal(false)}
              className="text-sky-200 hover:text-white"
            >
              Close
            </button>
          </div>
          {onlineFriends.length === 0 ? (
            <p className="text-sky-200/70">
              No friends online right now. Share Room Code{' '}
              <span className="font-mono-num text-white">{room.roomId}</span>!
            </p>
          ) : (
            onlineFriends.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between p-2 rounded-lg bg-[#0b1f30]"
              >
                <div>
                  <div className="font-semibold text-white">{f.nickname}</div>
                  <div className="text-[11px] text-sky-300/75">{f.activity}</div>
                </div>
                <button
                  onClick={() => onInviteFriend(f.id)}
                  className="px-2.5 py-1 rounded bg-sky-500 text-slate-950 font-semibold"
                >
                  Invite
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* VS Match Final Result Modal */}
      {room.mode === 'vs' && room.vsStatus === 'finished' && room.vsResult && (
        <div className="fixed inset-0 z-40 pointer-events-auto flex items-center justify-center p-4 bg-[#040d14]/75">
          <div className="w-full max-w-md bg-[#081724] border border-amber-300/40 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
            <Trophy className="w-10 h-10 text-amber-300 mx-auto" />
            <div>
              <div className="text-xs uppercase tracking-widest text-amber-300">
                VS Competition Result
              </div>
              <h2 className="font-display text-2xl text-white mt-1">
                {room.vsResult.isDraw
                  ? 'Tie Match!'
                  : `${room.vsResult.winnerNickname} Wins!`}
              </h2>
            </div>
            <div className="space-y-2 text-left">
              {room.vsResult.standings.map((s, idx) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-3 rounded-xl bg-[#0b1f30] border border-sky-300/15 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">
                      #{idx + 1} {s.nickname}
                    </div>
                    <div className="text-[11px] text-emerald-300 font-mono-num">
                      +{s.rewardCoins} bonus coins · +{s.rewardXp} XP
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-sky-300 font-bold">{s.liters.toFixed(1)} L</div>
                    <div className="text-[11px] text-amber-300">{s.coins} c</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-2.5">
              {room.hostId === profile.id && (
                <button
                  onClick={onRematchVs}
                  className="flex-1 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs"
                >
                  Play Rematch
                </button>
              )}
              <button
                onClick={onLeaveSession}
                className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs"
              >
                Return to Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Area: Contextual Action Prompt + Desktop Hints OR Mobile Virtual Controls */}
      <div className="flex items-end justify-between gap-3">
        {showTouchControls ? (
          <div
            ref={joyRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              handleJoyPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0 || e.pointerType === 'touch') {
                handleJoyPointer(e.clientX, e.clientY);
              }
            }}
            onPointerUp={resetJoy}
            onPointerCancel={resetJoy}
            className="pointer-events-auto relative w-28 h-28 rounded-full bg-[#071520]/80 border-2 border-sky-300/35 flex items-center justify-center touch-none"
          >
            <div
              className="w-11 h-11 rounded-full bg-sky-400/85 border border-white/50 shadow"
              style={{
                transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              }}
            />
          </div>
        ) : (
          <div className="bg-[#071520]/80 border border-sky-300/15 rounded-lg px-3 py-1.5 text-[11px] text-sky-100/80">
            WASD Move · Shift Sprint · Space Jump · Drag Look · Hold Left-Click Collect/Pour · B Shop
          </div>
        )}

        {/* Center Context Prompt */}
        {telemetry.contextAction && (
          <div className="pointer-events-auto mx-auto bg-[#071520]/90 border border-sky-400/50 rounded-xl px-4 py-2 text-xs font-semibold text-white flex items-center gap-2">
            {telemetry.contextAction === 'collect' && (
              <>
                <Waves className="w-4 h-4 text-sky-300" />
                <span>Hold Left-Click or Tap Collect to Fill Bucket</span>
              </>
            )}
            {telemetry.contextAction === 'pour' && (
              <>
                <Droplets className="w-4 h-4 text-teal-300" />
                <span>Hold Left-Click or Tap Pour (1 L = 2 Coins)</span>
              </>
            )}
            {telemetry.contextAction === 'shop' && (
              <>
                <ShoppingBag className="w-4 h-4 text-amber-300" />
                <span>Press E or Tap Shop to Upgrade Vessels &amp; Fish</span>
              </>
            )}
          </div>
        )}

        {showTouchControls ? (
          <div className="pointer-events-auto grid grid-cols-2 gap-2">
            <button
              onPointerDown={() => onHoldAction('collect')}
              onPointerUp={() => onHoldAction(null)}
              onPointerCancel={() => onHoldAction(null)}
              className="w-14 h-14 rounded-xl bg-sky-500/90 active:bg-sky-400 text-slate-950 font-bold text-[11px] flex flex-col items-center justify-center"
            >
              <Waves className="w-4 h-4" />
              Collect
            </button>
            <button
              onPointerDown={() => onHoldAction('pour')}
              onPointerUp={() => onHoldAction(null)}
              onPointerCancel={() => onHoldAction(null)}
              className="w-14 h-14 rounded-xl bg-teal-400/90 active:bg-teal-300 text-slate-950 font-bold text-[11px] flex flex-col items-center justify-center"
            >
              <Droplets className="w-4 h-4" />
              Pour
            </button>
            <button
              onClick={onJump}
              className="w-14 h-12 rounded-xl bg-[#071520]/90 border border-sky-300/35 text-white font-semibold text-xs"
            >
              Jump
            </button>
            <button
              onClick={onOpenShop}
              className="w-14 h-12 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs"
            >
              Shop
            </button>
          </div>
        ) : (
          <div className="hidden sm:block text-[11px] font-mono-num text-sky-200/75 bg-[#071520]/80 border border-sky-300/15 rounded-lg px-3 py-1.5">
            {telemetry.isSwimming
              ? `Swimming · ${telemetry.waterDepthMeters} m depth`
              : `2000 km² Basin · ${telemetry.distanceKmFromOrigin} km`}
          </div>
        )}
      </div>
    </div>
  );
};

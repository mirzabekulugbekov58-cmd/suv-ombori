import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Coins,
  Copy,
  Film,
  Pause,
  Play,
  Settings as SettingsIcon,
  Shield,
  Sliders,
  Sparkles,
  Square,
  Swords,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  AccessoryId,
  CharacterAppearance,
  FaceVariantId,
  GameMode,
  GameSettings,
  GraphicsQuality,
  HairStyleId,
  ShirtStyleId,
  TimeMode,
  WeatherMode,
} from '../shared/catalog.ts';
import type { PublicProfile, RoomInvite } from '../shared/protocol.ts';
import type { SearchPlayerHit } from '../services/multiplayer.ts';
import { TRAILER_CHAPTERS } from '../game/engine.ts';

export type MenuPanel =
  | 'home'
  | 'multiplayer'
  | 'friends'
  | 'customizer'
  | 'settings'
  | 'howto'
  | 'trailer';

interface MainMenuProps {
  profile: PublicProfile | null;
  activePanel: MenuPanel;
  onChangePanel: (panel: MenuPanel) => void;
  appearance: CharacterAppearance;
  onChangeAppearance: (next: CharacterAppearance) => void;
  onSaveProfile: (nickname: string, appearance: CharacterAppearance) => Promise<void>;
  onCreateAccount: (nickname: string) => Promise<void>;
  onLoginAccount: (playerId: string, nickname: string) => Promise<void>;
  onStartMode: (mode: GameMode) => void;
  onJoinRoomCode: (code: string) => void;
  onSearchPlayers: (q: string) => Promise<SearchPlayerHit[]>;
  onSendFriendRequest: (targetId: string) => void;
  onRespondFriendRequest: (fromId: string, accept: boolean) => void;
  onRemoveFriend: (targetId: string) => void;
  invites: RoomInvite[];
  onAcceptInvite: (invite: RoomInvite) => void;
  onDismissInvite: (inviteId: string) => void;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  trailerChapterIndex: number;
  trailerChapterTitle: string;
  trailerProgress: number;
  trailerPaused: boolean;
  onToggleTrailerPause: () => void;
  onSeekTrailerChapter: (idx: number) => void;
  trailerRecording: boolean;
  trailerConverting: boolean;
  onToggleTrailerRecord: () => void;
  authError: string | null;
}

const SKIN_SWATCHES = ['#f5d0b5', '#e0b08c', '#c68b63', '#8d5524', '#5c3818'];
const HAIR_SWATCHES = ['#1a1412', '#4a2c18', '#8b5a2b', '#d4a359', '#b91c1c', '#cbd5e1'];
const EYE_SWATCHES = ['#2b6cb0', '#15803d', '#6b4226', '#475569', '#0ea5e9'];
const CLOTH_SWATCHES = ['#1d4e6b', '#0f766e', '#b91c1c', '#334155', '#d97706', '#f8fafc', '#4338ca'];

export const MainMenu: React.FC<MainMenuProps> = ({
  profile,
  activePanel,
  onChangePanel,
  appearance,
  onChangeAppearance,
  onSaveProfile,
  onCreateAccount,
  onLoginAccount,
  onStartMode,
  onJoinRoomCode,
  onSearchPlayers,
  onSendFriendRequest,
  onRespondFriendRequest,
  onRemoveFriend,
  invites,
  onAcceptInvite,
  onDismissInvite,
  settings,
  onUpdateSettings,
  trailerChapterIndex,
  trailerChapterTitle,
  trailerProgress,
  trailerPaused,
  onToggleTrailerPause,
  onSeekTrailerChapter,
  trailerRecording,
  trailerConverting,
  onToggleTrailerRecord,
  authError,
}) => {
  const [authTab, setAuthTab] = useState<'new' | 'existing'>('new');
  const [nicknameInput, setNicknameInput] = useState(profile?.nickname ?? '');
  const [loginIdInput, setLoginIdInput] = useState('');
  const [busyAuth, setBusyAuth] = useState(false);

  const [editNickname, setEditNickname] = useState(profile?.nickname ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const [joinCode, setJoinCode] = useState('');
  const [friendQuery, setFriendQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchPlayerHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [howtoStep, setHowtoStep] = useState(0);

  const handleCopyId = () => {
    if (!profile) return;
    void navigator.clipboard?.writeText(profile.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendQuery.trim()) return;
    setSearching(true);
    try {
      const hits = await onSearchPlayers(friendQuery.trim());
      setSearchHits(hits);
    } finally {
      setSearching(false);
    }
  };

  // Trailer overlay mode
  if (activePanel === 'trailer') {
    return (
      <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-4 sm:p-8">
        <div className="flex items-start justify-between gap-4 pointer-events-auto">
          <div className="bg-[#071520]/90 border border-sky-300/25 rounded-xl px-5 py-3.5 max-w-xl">
            <div className="text-[11px] uppercase tracking-[0.22em] text-sky-300 font-semibold">
              In-Engine Showcase · Scene {trailerChapterIndex + 1} of {TRAILER_CHAPTERS.length}
            </div>
            <h2 className="font-display text-xl sm:text-2xl text-white mt-0.5">
              {trailerChapterTitle}
            </h2>
          </div>
          <button
            onClick={() => onChangePanel('home')}
            className="px-4 py-2.5 rounded-xl bg-[#071520]/92 border border-sky-300/30 text-white hover:bg-sky-500 hover:text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors"
          >
            <X className="w-4 h-4" /> Exit Trailer
          </button>
        </div>

        <div className="pointer-events-auto bg-[#071520]/92 border border-sky-300/25 rounded-xl p-4 max-w-3xl w-full mx-auto">
          <div className="flex items-center gap-3 mb-3">
            <button
              onClick={onToggleTrailerPause}
              className="p-2 rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors"
              aria-label={trailerPaused ? 'Play trailer' : 'Pause trailer'}
            >
              {trailerPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${Math.min(100, Math.round(trailerProgress * 100))}%` }}
              />
            </div>
            <span className="font-mono-num text-xs text-sky-200/80">
              {Math.round(trailerProgress * 27)}s / 27s
            </span>
            <button
              onClick={onToggleTrailerRecord}
              disabled={trailerConverting}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
                trailerRecording
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
              }`}
            >
              {trailerRecording ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" /> Stop &amp; Save
                </>
              ) : trailerConverting ? (
                <span>Saving .mp4...</span>
              ) : (
                <>
                  <Video className="w-3.5 h-3.5" /> Record .mp4
                </>
              )}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5">
            {TRAILER_CHAPTERS.map((title, idx) => (
              <button
                key={title}
                onClick={() => onSeekTrailerChapter(idx)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-left truncate transition-colors ${
                  idx === trailerChapterIndex
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {idx + 1}. {title}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // First-time Account / Nickname Creation Overlay
  if (!profile) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center sm:justify-start p-4 sm:p-10 pointer-events-none">
        <div className="pointer-events-auto w-full max-w-md bg-[#071520]/94 border border-sky-300/25 rounded-2xl p-6 sm:p-7 shadow-2xl">
          <div className="text-[11px] uppercase tracking-[0.22em] text-sky-300 font-semibold">
            2000 km² Open-World Simulator
          </div>
          <h1 className="font-display text-3xl sm:text-4xl text-white mt-1 tracking-tight">
            Aquarium Tycoon 3D
          </h1>
          <p className="text-sm text-sky-100/75 mt-2">
            Create your persistent Aquarist profile to receive a unique Player ID, customize your 3D character, and play Solo, Co-op, or VS online.
          </p>

          <div className="grid grid-cols-2 gap-2 mt-5 p-1 bg-[#0b1f30] rounded-xl border border-sky-300/15">
            <button
              onClick={() => setAuthTab('new')}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                authTab === 'new' ? 'bg-sky-500 text-slate-950' : 'text-sky-100/80 hover:text-white'
              }`}
            >
              New Player Profile
            </button>
            <button
              onClick={() => setAuthTab('existing')}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                authTab === 'existing' ? 'bg-sky-500 text-slate-950' : 'text-sky-100/80 hover:text-white'
              }`}
            >
              Sign In With ID
            </button>
          </div>

          <form
            className="mt-4 space-y-3.5"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusyAuth(true);
              try {
                if (authTab === 'new') {
                  await onCreateAccount(nicknameInput.trim() || 'Aquarist');
                } else {
                  await onLoginAccount(loginIdInput.trim(), nicknameInput.trim());
                }
              } finally {
                setBusyAuth(false);
              }
            }}
          >
            {authTab === 'existing' && (
              <div>
                <label className="block text-xs text-sky-200/80 mb-1">
                  Player ID (example: AQ739251)
                </label>
                <input
                  type="text"
                  value={loginIdInput}
                  onChange={(e) => setLoginIdInput(e.target.value.toUpperCase())}
                  placeholder="AQ739251"
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0b1f30] border border-sky-300/25 text-white font-mono-num text-sm focus:outline-none focus:border-sky-400"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-sky-200/80 mb-1">
                Unique Nickname
              </label>
              <input
                type="text"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder="Enter nickname..."
                minLength={2}
                maxLength={20}
                required
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0b1f30] border border-sky-300/25 text-white text-sm focus:outline-none focus:border-sky-400"
              />
            </div>

            {authError && (
              <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-400/30 rounded-lg px-3 py-2">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={busyAuth}
              className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm transition-colors disabled:opacity-60"
            >
              {busyAuth
                ? 'Preparing Profile...'
                : authTab === 'new'
                  ? 'Generate ID & Enter Lakeside'
                  : 'Restore Profile'}
            </button>
          </form>

          <button
            onClick={() => onChangePanel('trailer')}
            className="w-full mt-3 py-2.5 rounded-xl bg-[#0b2032] hover:bg-sky-500/20 border border-sky-300/25 text-sky-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Film className="w-4 h-4" /> Watch Live Gameplay Trailer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-4 sm:p-7">
      {/* Top Bar: Title & Player Identity */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto">
          <div className="text-[11px] uppercase tracking-[0.22em] text-sky-200 font-semibold">
            Open-World Lake &amp; Marine Sanctuary
          </div>
          <h1 className="font-display text-3xl sm:text-5xl text-white tracking-tight drop-shadow">
            Aquarium Tycoon 3D
          </h1>
        </div>

        <div className="pointer-events-auto bg-[#071520]/90 border border-sky-300/25 rounded-xl px-4 py-2.5 flex items-center gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white text-sm">{profile.nickname}</span>
              <span className="text-xs text-sky-300 font-mono-num">Lv.{profile.level}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-sky-200/75 font-mono-num mt-0.5">
              <span>ID: {profile.id}</span>
              <button
                onClick={handleCopyId}
                className="text-sky-300 hover:text-white transition-colors"
                title="Copy Player ID"
              >
                {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          <div className="h-7 w-px bg-sky-300/20" />
          <div className="flex items-center gap-1.5 text-amber-300 font-mono-num font-semibold text-sm">
            <Coins className="w-4 h-4" />
            <span>{profile.progress.coins.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Incoming Room Invites Banner */}
      {invites.length > 0 && (
        <div className="pointer-events-auto fixed top-20 right-4 sm:right-7 z-40 space-y-2 max-w-xs w-full">
          {invites.map((inv) => (
            <div
              key={inv.inviteId}
              className="bg-[#081b2b] border border-amber-400/50 rounded-xl p-3.5 shadow-xl"
            >
              <div className="text-xs font-semibold text-amber-300">
                {inv.mode === 'coop' ? 'Friend Co-op Invite' : 'VS Competition Challenge'}
              </div>
              <p className="text-xs text-white mt-1">
                {inv.fromNickname} ({inv.fromId}) invited you to Room <span className="font-mono-num">{inv.roomId}</span>
              </p>
              <div className="flex gap-2 mt-2.5">
                <button
                  onClick={() => onAcceptInvite(inv)}
                  className="flex-1 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-semibold text-xs hover:bg-emerald-300"
                >
                  Join Session
                </button>
                <button
                  onClick={() => onDismissInvite(inv.inviteId)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-sky-100 text-xs hover:bg-white/20"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Content Area: Left Menu Rail + Right Context Drawer */}
      <div className="flex-1 flex flex-col lg:flex-row items-start lg:items-end justify-between gap-4 mt-4 overflow-hidden">
        {/* Left Navigation Column */}
        <div className="pointer-events-auto w-full max-w-xs bg-[#071520]/90 border border-sky-300/25 rounded-2xl p-3.5 space-y-2 shrink-0">
          <button
            onClick={() => onStartMode('solo')}
            className="w-full py-3.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm flex items-center justify-between transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <Play className="w-4 h-4 fill-current" /> Play Solo
            </span>
            <span className="text-[11px] font-mono-num uppercase">2000 km² Lake</span>
          </button>

          <button
            onClick={() =>
              onChangePanel(activePanel === 'multiplayer' ? 'home' : 'multiplayer')
            }
            className={`w-full py-3 px-4 rounded-xl border text-sm font-semibold flex items-center justify-between transition-colors ${
              activePanel === 'multiplayer'
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-[#0b2032] text-white border-sky-300/20 hover:bg-sky-500/20'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Swords className="w-4 h-4" /> Multiplayer (Co-op / VS)
            </span>
          </button>

          <button
            onClick={() =>
              onChangePanel(activePanel === 'friends' ? 'home' : 'friends')
            }
            className={`w-full py-2.5 px-4 rounded-xl border text-sm font-medium flex items-center justify-between transition-colors ${
              activePanel === 'friends'
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-[#0b2032] text-sky-100 border-sky-300/15 hover:bg-sky-500/15'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Users className="w-4 h-4" /> Friends
            </span>
            <span className="text-xs font-mono-num">
              {profile.friends.filter((f) => f.online).length}/{profile.friends.length}
              {profile.incomingRequests.length > 0
                ? ` · ${profile.incomingRequests.length} req`
                : ''}
            </span>
          </button>

          <button
            onClick={() => {
              setEditNickname(profile.nickname);
              onChangePanel(activePanel === 'customizer' ? 'home' : 'customizer');
            }}
            className={`w-full py-2.5 px-4 rounded-xl border text-sm font-medium flex items-center gap-2.5 transition-colors ${
              activePanel === 'customizer'
                ? 'bg-sky-500 text-slate-950 border-sky-400'
                : 'bg-[#0b2032] text-sky-100 border-sky-300/15 hover:bg-sky-500/15'
            }`}
          >
            <Sparkles className="w-4 h-4" /> Character Customization
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={() =>
                onChangePanel(activePanel === 'settings' ? 'home' : 'settings')
              }
              className={`py-2.5 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                activePanel === 'settings'
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-[#0b2032] text-sky-100 border-sky-300/15 hover:bg-sky-500/15'
              }`}
            >
              <SettingsIcon className="w-3.5 h-3.5" /> Settings
            </button>
            <button
              onClick={() =>
                onChangePanel(activePanel === 'howto' ? 'home' : 'howto')
              }
              className={`py-2.5 px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                activePanel === 'howto'
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-[#0b2032] text-sky-100 border-sky-300/15 hover:bg-sky-500/15'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" /> How to Play
            </button>
          </div>

          <button
            onClick={() => onChangePanel('trailer')}
            className="w-full py-2.5 px-4 rounded-xl bg-transparent hover:bg-white/10 border border-sky-300/20 text-sky-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Film className="w-4 h-4" /> Watch Gameplay Trailer
          </button>
        </div>

        {/* Right Contextual Drawer when a Sub-Panel is Active */}
        {activePanel !== 'home' && (
          <div className="pointer-events-auto w-full max-w-md max-h-[68vh] lg:max-h-[76vh] bg-[#071520]/94 border border-sky-300/25 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-sky-300/15 bg-[#0b2032]">
              <h2 className="font-display text-lg text-white">
                {activePanel === 'multiplayer' && 'Multiplayer Modes'}
                {activePanel === 'friends' && 'Friends & Player Directory'}
                {activePanel === 'customizer' && 'Customize Character'}
                {activePanel === 'settings' && 'World, Graphics & Audio'}
                {activePanel === 'howto' && 'Aquarium Tycoon Guide'}
              </h2>
              <button
                onClick={() => onChangePanel('home')}
                className="p-1.5 rounded-lg text-sky-200 hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto aq-scroll space-y-4">
              {activePanel === 'multiplayer' && (
                <>
                  <div className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/20 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-white text-sm">Friend Co-op Mode</h3>
                      <span className="font-mono-num text-xs text-sky-300">2–4 Players</span>
                    </div>
                    <p className="text-xs text-sky-100/75">
                      Collect lake water side-by-side, fill a shared aquarium complex, pool coins, and build upgrades together.
                    </p>
                    <button
                      onClick={() => onStartMode('coop')}
                      className="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
                    >
                      Host Co-op Session
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-[#0b1f30] border border-amber-300/25 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-white text-sm">VS Competition Mode</h3>
                      <span className="font-mono-num text-xs text-amber-300">180s Sprint</span>
                    </div>
                    <p className="text-xs text-sky-100/75">
                      Equal starter gear. Compete to pour the most water in 3 minutes (2 coins/L). Live scoreboard &amp; +400 coin winner prize!
                    </p>
                    <button
                      onClick={() => onStartMode('vs')}
                      className="w-full py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs transition-colors"
                    >
                      Host VS Match
                    </button>
                  </div>

                  <form
                    className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/15 space-y-2.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (joinCode.trim()) onJoinRoomCode(joinCode.trim());
                    }}
                  >
                    <label className="block text-xs font-semibold text-sky-200">
                      Join Friend&apos;s Session by Room Code
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="ROOM CODE"
                        maxLength={8}
                        className="flex-1 px-3 py-2 rounded-lg bg-[#071520] border border-sky-300/25 text-white font-mono-num text-xs focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs"
                      >
                        Join
                      </button>
                    </div>
                  </form>
                </>
              )}

              {activePanel === 'friends' && (
                <>
                  <form onSubmit={handleSearchSubmit} className="space-y-2">
                    <label className="block text-xs font-semibold text-sky-200">
                      Find Player by ID (e.g. AQ739251) or Nickname
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={friendQuery}
                        onChange={(e) => setFriendQuery(e.target.value)}
                        placeholder="AQ739251 or nickname"
                        className="flex-1 px-3 py-2 rounded-lg bg-[#0b1f30] border border-sky-300/25 text-white text-xs focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="submit"
                        disabled={searching}
                        className="px-3.5 py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold text-xs hover:bg-sky-400"
                      >
                        {searching ? '...' : 'Search'}
                      </button>
                    </div>
                  </form>

                  {searchHits.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] uppercase tracking-wider text-sky-300/75">
                        Search Results
                      </div>
                      {searchHits.map((hit) => {
                        const alreadyFriend = profile.friends.some((f) => f.id === hit.id);
                        const pendingOut = profile.outgoingRequestIds.includes(hit.id);
                        return (
                          <div
                            key={hit.id}
                            className="flex items-center justify-between p-2.5 rounded-lg bg-[#0b1f30] border border-sky-300/15"
                          >
                            <div>
                              <div className="text-xs font-semibold text-white">
                                {hit.nickname}{' '}
                                <span className="font-mono-num text-sky-300">{hit.id}</span>
                              </div>
                              <div className="text-[11px] text-sky-200/70">
                                Lv.{hit.level} · {hit.online ? hit.activity : 'Offline'}
                              </div>
                            </div>
                            <button
                              onClick={() => onSendFriendRequest(hit.id)}
                              disabled={alreadyFriend || pendingOut}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 text-sky-200 hover:bg-sky-500/35 text-xs font-medium disabled:opacity-50 flex items-center gap-1"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              {alreadyFriend ? 'Friend' : pendingOut ? 'Sent' : 'Add'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {profile.incomingRequests.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] uppercase tracking-wider text-amber-300">
                        Friend Requests ({profile.incomingRequests.length})
                      </div>
                      {profile.incomingRequests.map((req) => (
                        <div
                          key={req.fromId}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-[#0b1f30] border border-amber-300/30"
                        >
                          <div>
                            <div className="text-xs font-semibold text-white">
                              {req.fromNickname}{' '}
                              <span className="font-mono-num text-sky-300">{req.fromId}</span>
                            </div>
                            <div className="text-[11px] text-sky-200/70">Lv.{req.fromLevel}</div>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => onRespondFriendRequest(req.fromId, true)}
                              className="px-2.5 py-1 rounded bg-emerald-400 text-slate-950 text-xs font-semibold"
                            >
                              Accept
                            </button>
                            <button
                              onClick={() => onRespondFriendRequest(req.fromId, false)}
                              className="px-2.5 py-1 rounded bg-white/10 text-sky-100 text-xs"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-[11px] uppercase tracking-wider text-sky-300/80">
                      Friends ({profile.friends.length})
                    </div>
                    {profile.friends.length === 0 ? (
                      <p className="text-xs text-sky-200/60">
                        No friends added yet. Share your ID <span className="font-mono-num text-white">{profile.id}</span> or search above!
                      </p>
                    ) : (
                      profile.friends.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between p-3 rounded-lg bg-[#0b1f30] border border-sky-300/15"
                        >
                          <div>
                            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  f.online ? 'bg-emerald-400' : 'bg-slate-500'
                                }`}
                              />
                              {f.nickname}
                              <span className="font-mono-num text-sky-300/80">{f.id}</span>
                            </div>
                            <div className="text-[11px] text-sky-200/70 mt-0.5">
                              Lv.{f.level} · {f.online ? f.activity : 'Offline'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {f.online && f.roomId && f.roomMode !== 'solo' && (
                              <button
                                onClick={() => onJoinRoomCode(f.roomId!)}
                                className="px-2.5 py-1 rounded bg-emerald-400 text-slate-950 font-semibold text-xs"
                              >
                                Join
                              </button>
                            )}
                            <button
                              onClick={() => onRemoveFriend(f.id)}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-300 hover:bg-white/10"
                              title="Remove friend"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {activePanel === 'customizer' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs text-sky-200/80 mb-1">Nickname</label>
                    <input
                      type="text"
                      value={editNickname}
                      onChange={(e) => setEditNickname(e.target.value)}
                      maxLength={20}
                      className="w-full px-3 py-2 rounded-lg bg-[#0b1f30] border border-sky-300/25 text-white text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-sky-200/80 mb-1.5">Build</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['male', 'female'] as const).map((g) => (
                        <button
                          key={g}
                          onClick={() => onChangeAppearance({ ...appearance, gender: g })}
                          className={`py-2 rounded-lg text-xs font-semibold capitalize ${
                            appearance.gender === g
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-[#0b1f30] text-sky-100 border border-sky-300/15'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-sky-200/80 mb-1">Hairstyle</label>
                      <select
                        value={appearance.hairStyle}
                        onChange={(e) =>
                          onChangeAppearance({
                            ...appearance,
                            hairStyle: e.target.value as HairStyleId,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0b1f30] border border-sky-300/20 text-white text-xs"
                      >
                        <option value="short_wave">Short Wave</option>
                        <option value="slick_back">Slick Back</option>
                        <option value="side_part">Side Part</option>
                        <option value="ponytail">Ponytail</option>
                        <option value="long_flow">Long Flow</option>
                        <option value="bob_cut">Bob Cut</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-sky-200/80 mb-1">Face</label>
                      <select
                        value={appearance.faceVariant}
                        onChange={(e) =>
                          onChangeAppearance({
                            ...appearance,
                            faceVariant: e.target.value as FaceVariantId,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0b1f30] border border-sky-300/20 text-white text-xs"
                      >
                        <option value="warm">Warm</option>
                        <option value="sharp">Sharp</option>
                        <option value="gentle">Gentle</option>
                        <option value="athletic">Athletic</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-sky-200/80 mb-1">Clothing</label>
                      <select
                        value={appearance.shirtStyle}
                        onChange={(e) =>
                          onChangeAppearance({
                            ...appearance,
                            shirtStyle: e.target.value as ShirtStyleId,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0b1f30] border border-sky-300/20 text-white text-xs"
                      >
                        <option value="field_jacket">Field Jacket</option>
                        <option value="linen_shirt">Linen Shirt</option>
                        <option value="diver_vest">Diver Vest</option>
                        <option value="coastal_hoodie">Coastal Hoodie</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-sky-200/80 mb-1">Accessory</label>
                      <select
                        value={appearance.accessory}
                        onChange={(e) =>
                          onChangeAppearance({
                            ...appearance,
                            accessory: e.target.value as AccessoryId,
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-[#0b1f30] border border-sky-300/20 text-white text-xs"
                      >
                        <option value="none">None</option>
                        <option value="aquapack">Hydro-Pack</option>
                        <option value="cap">Explorer Cap</option>
                        <option value="sunglasses">Sunglasses</option>
                        <option value="visor">Aqua Visor</option>
                      </select>
                    </div>
                  </div>

                  {[
                    { label: 'Skin Tone', key: 'skinTone' as const, swatches: SKIN_SWATCHES },
                    { label: 'Hair Color', key: 'hairColor' as const, swatches: HAIR_SWATCHES },
                    { label: 'Eye Color', key: 'eyeColor' as const, swatches: EYE_SWATCHES },
                    { label: 'Shirt Color', key: 'shirtColor' as const, swatches: CLOTH_SWATCHES },
                    { label: 'Pants Color', key: 'pantsColor' as const, swatches: CLOTH_SWATCHES },
                    { label: 'Shoes Color', key: 'shoeColor' as const, swatches: CLOTH_SWATCHES },
                    { label: 'Accent Color', key: 'accentColor' as const, swatches: CLOTH_SWATCHES },
                  ].map((row) => (
                    <div key={row.key}>
                      <div className="text-xs text-sky-200/80 mb-1">{row.label}</div>
                      <div className="flex flex-wrap gap-2">
                        {row.swatches.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              onChangeAppearance({ ...appearance, [row.key]: hex })
                            }
                            className={`w-6 h-6 rounded-md border-2 transition-transform ${
                              appearance[row.key] === hex
                                ? 'border-white scale-110'
                                : 'border-white/20'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}

                  <button
                    disabled={savingProfile}
                    onClick={async () => {
                      setSavingProfile(true);
                      try {
                        await onSaveProfile(editNickname.trim() || profile.nickname, appearance);
                      } finally {
                        setSavingProfile(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
                  >
                    <UserCheck className="w-4 h-4" />
                    {savingProfile ? 'Saving...' : 'Save Character & Profile'}
                  </button>
                </div>
              )}

              {activePanel === 'settings' && (
                <div className="space-y-4 text-xs">
                  <div>
                    <div className="text-sky-200/80 font-medium mb-1.5 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5" /> Graphics Quality
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                        <button
                          key={q}
                          onClick={() => onUpdateSettings({ ...settings, quality: q })}
                          className={`py-2 rounded-lg uppercase font-semibold ${
                            settings.quality === q
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-[#0b1f30] text-sky-100 border border-sky-300/15'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-sky-200/80 font-medium mb-1.5">Weather</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['clear', 'breeze', 'overcast', 'rain'] as WeatherMode[]).map((w) => (
                        <button
                          key={w}
                          onClick={() => onUpdateSettings({ ...settings, weather: w })}
                          className={`py-2 rounded-lg capitalize font-semibold ${
                            settings.weather === w
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-[#0b1f30] text-sky-100 border border-sky-300/15'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-sky-200/80 font-medium mb-1.5">Day &amp; Night Cycle</div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {(['auto', 'dawn', 'noon', 'golden', 'night'] as TimeMode[]).map((t) => (
                        <button
                          key={t}
                          onClick={() => onUpdateSettings({ ...settings, timeMode: t })}
                          className={`py-2 rounded-lg capitalize font-semibold ${
                            settings.timeMode === t
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-[#0b1f30] text-sky-100 border border-sky-300/15'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() =>
                        onUpdateSettings({ ...settings, musicEnabled: !settings.musicEnabled })
                      }
                      className={`py-2.5 rounded-lg font-semibold ${
                        settings.musicEnabled
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-[#0b1f30] text-slate-400'
                      }`}
                    >
                      Music: {settings.musicEnabled ? 'On' : 'Off'}
                    </button>
                    <button
                      onClick={() =>
                        onUpdateSettings({ ...settings, sfxEnabled: !settings.sfxEnabled })
                      }
                      className={`py-2.5 rounded-lg font-semibold ${
                        settings.sfxEnabled
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-[#0b1f30] text-slate-400'
                      }`}
                    >
                      Sound FX: {settings.sfxEnabled ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div>
                    <div className="flex justify-between text-sky-200/80 mb-1">
                      <span>Master Volume</span>
                      <span className="font-mono-num">{Math.round(settings.masterVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.masterVolume}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, masterVolume: Number(e.target.value) })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div>
                    <div className="text-sky-200/80 font-medium mb-1.5">Input Controls</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['auto', 'desktop', 'mobile'] as const).map((c) => (
                        <button
                          key={c}
                          onClick={() => onUpdateSettings({ ...settings, controlHintMode: c })}
                          className={`py-2 rounded-lg capitalize font-semibold ${
                            settings.controlHintMode === c
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-[#0b1f30] text-sky-100 border border-sky-300/15'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activePanel === 'howto' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-4 gap-1.5">
                    {['Move', 'Water & Coins', 'Shop & Fish', 'Multiplayer'].map((lbl, idx) => (
                      <button
                        key={lbl}
                        onClick={() => setHowtoStep(idx)}
                        className={`py-2 rounded-lg text-[11px] font-semibold ${
                          howtoStep === idx
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-[#0b1f30] text-sky-200/80'
                        }`}
                      >
                        {idx + 1}. {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/20 space-y-2 text-xs text-sky-100/85 leading-relaxed">
                    {howtoStep === 0 && (
                      <>
                        <h3 className="font-semibold text-white text-sm">Movement, Swimming &amp; Camera</h3>
                        <p><strong>Desktop:</strong> Move with W A S D or Arrow keys, hold Shift to Sprint, press Space to Jump, drag Mouse to look around, Scroll to zoom, and press B or E near the rack to open the Shop.</p>
                        <p><strong>Mobile:</strong> Use the left thumbstick to walk or swim into the deep 100 m lake, drag the right side of the screen to rotate camera, and tap Jump, Collect, Pour, or Shop.</p>
                      </>
                    )}
                    {howtoStep === 1 && (
                      <>
                        <h3 className="font-semibold text-white text-sm">Collecting &amp; Pouring Water</h3>
                        <p>Walk onto the wooden pier or into the shoreline. Hold <strong>Left-Click</strong> (or the <strong>Collect</strong> button) to scoop crystal water into your bucket.</p>
                        <p>Walk back to the glass Aquarium on the plaza and hold <strong>Left-Click</strong> (or <strong>Pour</strong>) to release a real-time water stream. Every <strong>1 liter poured = 2 coins</strong> (1000 L = 2,000 coins)!</p>
                      </>
                    )}
                    {howtoStep === 2 && (
                      <>
                        <h3 className="font-semibold text-white text-sm">Upgrades, Pumps &amp; Marine Sanctuary</h3>
                        <p>Upgrade from your starter 5 L pail all the way up to 250 L vats and 500 L / 1000 L pressurized containers. Install shoreline pumps and hydro-drones for automatic passive liters and coins.</p>
                        <p>Expand your aquarium through 5 monumental tiers and populate it with Tropical, Rare, and Legendary fish plus corals, kelp, stones, and reef lighting.</p>
                      </>
                    )}
                    {howtoStep === 3 && (
                      <>
                        <h3 className="font-semibold text-white text-sm">Friends, Co-op &amp; VS Competition</h3>
                        <p>Share your unique <span className="font-mono-num text-white">{profile.id}</span> ID to add friends, track who is online, and send session invites.</p>
                        <p><strong>Friend Co-op (2–4P):</strong> Share one giant aquarium, work together, and unlock upgrades faster. <strong>VS Competition:</strong> Equal starter gear in a 3-minute water-pouring race with a live scoreboard and +400 coin prize!</p>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Subtle Bottom Helper Strip */}
      <div className="flex items-center justify-between text-[11px] text-sky-100/70">
        <span>Drag screen to inspect · 1 Liter = 2 Coins · Up to 100 m Lake Depth</span>
        <span className="hidden sm:inline font-mono-num flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-sky-300" /> Server Sync Active
        </span>
      </div>
    </div>
  );
};

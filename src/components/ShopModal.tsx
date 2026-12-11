import React, { useState } from 'react';
import {
  Check,
  Coins,
  Droplets,
  Fish,
  Layers,
  Sparkles,
  Truck,
  Waves,
  X,
} from 'lucide-react';
import type { GameMode, PlayerProgress } from '../shared/catalog.ts';
import {
  BUCKET_CATALOG,
  DECOR_CATALOG,
  FISH_CATALOG,
  PUMP_CATALOG,
  TANK_TIERS,
  TRANSPORT_CATALOG,
} from '../shared/catalog.ts';

interface ShopModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: GameMode;
  progress: PlayerProgress;
  localCoins: number;
  localEquippedBucketId: string;
  onBuy: (
    category: 'bucket' | 'pump' | 'transport' | 'tank' | 'fish' | 'decor',
    itemId: string,
  ) => void;
}

type ShopTab = 'buckets' | 'pumps' | 'transport' | 'aquarium' | 'fish';

export const ShopModal: React.FC<ShopModalProps> = ({
  isOpen,
  onClose,
  mode,
  progress,
  localCoins,
  localEquippedBucketId,
  onBuy,
}) => {
  const [tab, setTab] = useState<ShopTab>('buckets');
  if (!isOpen) return null;

  const isVs = mode === 'vs';
  const tabs: Array<{ id: ShopTab; label: string; icon: React.ReactNode }> = [
    { id: 'buckets', label: 'Buckets & Tanks', icon: <Droplets className="w-4 h-4" /> },
    ...(!isVs
      ? [
          { id: 'pumps' as const, label: 'Pumps', icon: <Waves className="w-4 h-4" /> },
          { id: 'transport' as const, label: 'Transport', icon: <Truck className="w-4 h-4" /> },
          { id: 'aquarium' as const, label: 'Aquarium & Reef', icon: <Layers className="w-4 h-4" /> },
          { id: 'fish' as const, label: 'Fish', icon: <Fish className="w-4 h-4" /> },
        ]
      : []),
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-[#040d14]/75">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl bg-[#081724] border border-sky-400/25 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-sky-300/15 bg-[#0b2032]">
          <div>
            <h2 className="font-display text-xl sm:text-2xl text-white tracking-tight">
              Aquarium Supply & Marine Exchange
            </h2>
            <p className="text-xs text-sky-200/70 mt-0.5">
              {isVs
                ? 'VS Competition Shop · Upgrade your bucket using match coins'
                : 'Equip bigger vessels, automated pumps, tank expansions & marine life'}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-amber-300 font-mono-num font-semibold text-base">
              <Coins className="w-4 h-4" />
              <span>{localCoins.toLocaleString()}</span>
            </div>
            <button
              onClick={onClose}
              aria-label="Close shop"
              className="p-2 rounded-lg text-sky-200/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex gap-1.5 px-5 py-2.5 border-b border-sky-300/10 bg-[#071520] overflow-x-auto aq-scroll">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-sky-100/80 hover:bg-white/10'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 aq-scroll">
          {tab === 'buckets' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {BUCKET_CATALOG.map((b) => {
                const owned = !isVs && progress.ownedBuckets.includes(b.id);
                const equipped = localEquippedBucketId === b.id;
                const affordable = localCoins >= b.price;
                return (
                  <div
                    key={b.id}
                    className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                      equipped
                        ? 'bg-sky-950/60 border-sky-400/60'
                        : 'bg-[#0b1f30] border-sky-300/15'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-4 h-4 rounded-sm shrink-0 border border-white/25"
                            style={{ backgroundColor: b.color }}
                          />
                          <h3 className="font-semibold text-white text-sm sm:text-base">
                            {b.name}
                          </h3>
                        </div>
                        <span className="font-mono-num text-xs font-bold text-sky-300">
                          {b.capacityLiters} L
                        </span>
                      </div>
                      <p className="text-xs text-sky-100/70 mt-1.5">{b.description}</p>
                      <div className="text-[11px] text-sky-200/60 font-mono-num mt-2">
                        Intake {b.collectRateLps} L/s · Pour {b.pourRateLps} L/s
                      </div>
                    </div>

                    <button
                      onClick={() => onBuy('bucket', b.id)}
                      disabled={!owned && !equipped && !affordable}
                      className={`w-full py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        equipped
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : owned
                            ? 'bg-sky-500/20 text-sky-200 hover:bg-sky-500/30 border border-sky-400/35'
                            : affordable
                              ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> Equipped
                        </>
                      ) : owned ? (
                        'Equip Vessel'
                      ) : (
                        <>
                          <Coins className="w-3.5 h-3.5" /> Buy for {b.price.toLocaleString()}
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'pumps' && !isVs && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {PUMP_CATALOG.map((p) => {
                const owned = progress.ownedPumps.includes(p.id);
                const affordable = localCoins >= p.price;
                return (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/15 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-semibold text-white text-sm sm:text-base">{p.name}</h3>
                        <span className="font-mono-num text-xs font-semibold text-emerald-300">
                          +{p.litersPerSecond} L/s
                        </span>
                      </div>
                      <p className="text-xs text-sky-100/70 mt-1.5">{p.description}</p>
                      <div className="text-[11px] text-amber-200/80 font-mono-num mt-2">
                        Auto-yield: +{(p.litersPerSecond * 2).toFixed(0)} coins/s
                      </div>
                    </div>
                    <button
                      onClick={() => onBuy('pump', p.id)}
                      disabled={owned || !affordable}
                      className={`w-full py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        owned
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : affordable
                            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {owned ? 'Active on Shoreline' : `Install · ${p.price.toLocaleString()} coins`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'transport' && !isVs && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {TRANSPORT_CATALOG.map((t) => {
                const owned = progress.ownedTransports.includes(t.id);
                const affordable = localCoins >= t.price;
                return (
                  <div
                    key={t.id}
                    className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/15 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-semibold text-white text-sm sm:text-base">{t.name}</h3>
                        <span className="font-mono-num text-xs font-semibold text-sky-300">
                          +{Math.round(t.speedBonus * 100)}% SPD
                        </span>
                      </div>
                      <p className="text-xs text-sky-100/70 mt-1.5">{t.description}</p>
                      <div className="text-[11px] text-sky-200/65 font-mono-num mt-2">
                        Collect boost +{Math.round(t.collectBoost * 100)}%
                        {t.autoLps > 0 ? ` · Shuttle +${t.autoLps} L/s` : ''}
                      </div>
                    </div>
                    <button
                      onClick={() => onBuy('transport', t.id)}
                      disabled={owned || !affordable}
                      className={`w-full py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                        owned
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : affordable
                            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {owned ? 'Unlocked' : `Purchase · ${t.price.toLocaleString()} coins`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'aquarium' && !isVs && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xs uppercase tracking-wider text-sky-300/80 font-semibold mb-3">
                  Aquarium Sanctuary Expansions
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {TANK_TIERS.map((tier) => {
                    const unlocked = progress.tankLevel >= tier.level;
                    const isNext = tier.level === progress.tankLevel + 1;
                    const affordable = localCoins >= tier.price;
                    return (
                      <div
                        key={tier.id}
                        className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/15 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white text-sm">
                              Tier {tier.level} · {tier.name}
                            </span>
                            <span className="font-mono-num text-xs text-sky-300">
                              {tier.maxLiters.toLocaleString()} L
                            </span>
                          </div>
                          <p className="text-xs text-sky-100/70 mt-1">{tier.description}</p>
                        </div>
                        <button
                          onClick={() => onBuy('tank', tier.id)}
                          disabled={unlocked || !isNext || !affordable}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                            unlocked
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              : isNext && affordable
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {unlocked
                            ? 'Constructed'
                            : isNext
                              ? `Build Expansion · ${tier.price.toLocaleString()} coins`
                              : `Unlock Tier ${tier.level - 1} First`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="text-xs uppercase tracking-wider text-sky-300/80 font-semibold mb-3">
                  Plants, Corals, Stones & Aquarium Lighting
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {DECOR_CATALOG.map((d) => {
                    const owned = progress.ownedDecor.includes(d.id);
                    const affordable = localCoins >= d.price;
                    return (
                      <div
                        key={d.id}
                        className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/15 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white text-sm flex items-center gap-2">
                              <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                              {d.name}
                            </span>
                            <span className="text-[11px] uppercase tracking-wider text-sky-200/70">
                              {d.category} · +{d.passiveBonusPct}%
                            </span>
                          </div>
                          <p className="text-xs text-sky-100/70 mt-1">{d.description}</p>
                        </div>
                        <button
                          onClick={() => onBuy('decor', d.id)}
                          disabled={owned || !affordable}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                            owned
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              : affordable
                                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {owned ? 'Installed' : `Install · ${d.price.toLocaleString()} coins`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'fish' && !isVs && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {FISH_CATALOG.map((f) => {
                const count = progress.fishCounts[f.id] ?? 0;
                const lockedTank = progress.tankLevel < f.minTankLevel;
                const needsWater = progress.aquariumLiters < 25;
                const affordable = localCoins >= f.price;
                const rarityColor =
                  f.rarity === 'legendary'
                    ? 'text-amber-300'
                    : f.rarity === 'rare'
                      ? 'text-fuchsia-300'
                      : 'text-sky-300';
                return (
                  <div
                    key={f.id}
                    className="p-4 rounded-xl bg-[#0b1f30] border border-sky-300/15 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: f.bodyColor }}
                          />
                          <h3 className="font-semibold text-white text-sm">{f.name}</h3>
                        </div>
                        <span className={`text-[11px] font-semibold uppercase tracking-wider ${rarityColor}`}>
                          {f.rarity}
                        </span>
                      </div>
                      <p className="text-xs text-sky-100/70 mt-1.5">{f.description}</p>
                      <div className="flex items-center justify-between text-[11px] font-mono-num text-sky-200/70 mt-2">
                        <span>+{f.passiveCoinsPerSec} coins/sec</span>
                        <span>In tank: {count}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => onBuy('fish', f.id)}
                      disabled={lockedTank || needsWater || !affordable}
                      className={`w-full py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors ${
                        !lockedTank && !needsWater && affordable
                          ? 'bg-sky-400 text-slate-950 hover:bg-sky-300'
                          : 'bg-slate-800 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {lockedTank
                        ? `Requires Tank Tier ${f.minTankLevel}`
                        : needsWater
                          ? 'Pour 25 L into Tank First'
                          : `Release Fish · ${f.price.toLocaleString()} coins`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

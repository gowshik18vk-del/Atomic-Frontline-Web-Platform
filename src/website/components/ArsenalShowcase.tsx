import React, { useMemo, useState } from 'react';
import { ChevronRight, Crosshair, Shield, Sliders, Truck } from 'lucide-react';
import { Reveal } from '../motion/Reveal';
import { Gun3DViewer } from './Gun3DViewer';

interface WeaponSpec {
  id: string;
  model: string;
  /** Display name of the 3D platform shown in the viewer (some roster weapons share a platform mesh). */
  platform: string;
  name: string;
  cls: string;
  modes: string;
  rpm: number;
  damage: [number, number];
  range: [number, number];
  headMult: number;
}

// Verified firearms from src/game/weapons/WeaponDefs.js
const VERIFIED_WEAPONS: WeaponSpec[] = [
  { id: 'ar7', model: 'm4a1', platform: 'M4A1 platform', name: 'AR-7 Ranger', cls: 'Assault Rifle', modes: 'Auto / Semi', rpm: 800, damage: [29, 22], range: [36, 78], headMult: 1.55 },
  { id: 'mcx7', model: 'scarl', platform: 'SCAR-L platform', name: 'MCX-7 Spearhead', cls: 'Assault Rifle', modes: 'Auto / Semi', rpm: 820, damage: [33, 25], range: [42, 90], headMult: 1.65 },
  { id: 'kr47', model: 'ak47', platform: 'AK-47 platform', name: 'KR-47 Redline', cls: 'Assault Rifle', modes: 'Auto / Semi', rpm: 600, damage: [34, 24], range: [25, 55], headMult: 1.5 },
  { id: 'mk16', model: 'scarl', platform: 'SCAR-L platform', name: 'MK-16 Scarab', cls: 'Battle Rifle', modes: 'Burst / Auto / Semi', rpm: 625, damage: [33, 25], range: [35, 70], headMult: 1.5 },
  { id: 'vx9', model: 'mp5a5', platform: 'MP5A5 platform', name: 'VX-9 Hornet SMG', cls: 'SMG', modes: 'Auto / Burst / Semi', rpm: 850, damage: [25, 16], range: [12, 30], headMult: 1.5 },
  { id: 'sv9', model: 'vss', platform: 'VSS platform', name: 'SV-9 Whisper', cls: 'Marksman SMG', modes: 'Semi / Auto', rpm: 750, damage: [38, 28], range: [25, 55], headMult: 1.8 },
  { id: 'pr24', model: 'm24', platform: 'M24 platform', name: 'PR-24 Phantom', cls: 'Marksman Rifle', modes: 'Bolt', rpm: 60, damage: [95, 80], range: [50, 120], headMult: 2.5 },
  { id: 'wm338', model: 'awm', platform: 'AWM platform', name: 'WM-338 Apex', cls: 'Sniper Rifle', modes: 'Bolt', rpm: 45, damage: [130, 105], range: [70, 160], headMult: 3.0 },
  { id: 'rk74', model: 'ak47', platform: 'AK-47 platform', name: 'RK-74 Titan LMG', cls: 'LMG', modes: 'Auto', rpm: 650, damage: [32, 24], range: [35, 70], headMult: 1.5 },
  { id: 'br870', model: 'shotgun', platform: 'Pump shotgun platform', name: 'BR-870 Breacher', cls: 'Shotgun (8 Pellets)', modes: 'Pump', rpm: 70, damage: [144, 48], range: [6, 20], headMult: 1.4 },
  { id: 'kp26', model: 'p226', platform: 'P226 platform', name: 'KP-26 Sidearm', cls: 'Pistol', modes: 'Semi', rpm: 420, damage: [34, 22], range: [15, 35], headMult: 1.6 },
  { id: 'at45', model: 'm1911', platform: 'M1911 platform', name: 'AT-45 Enforcer', cls: 'Pistol', modes: 'Semi', rpm: 360, damage: [42, 30], range: [14, 32], headMult: 1.7 },
];

// Verified 6 Gunsmith attachment slots from src/game/weapons/WeaponDefs.js
const GUNSMITH_SLOTS = [
  { slot: 'Optic', options: ['Iron Sights (1.15x)', 'Red Dot Sight (1.25x)', 'Holographic (1.4x)', '3.5x Combat Scope', '8x Sniper Scope'] },
  { slot: 'Muzzle', options: ['Standard', 'Suppressor', 'Compensator', 'Flash Hider', 'Muzzle Brake'] },
  { slot: 'Barrel', options: ['Standard', 'Long Barrel (+20% Range)', 'Short Barrel (+5% Move)'] },
  { slot: 'Underbarrel', options: ['None', 'Vertical Foregrip', 'Angled Grip', 'Bipod'] },
  { slot: 'Magazine', options: ['Standard', 'Extended Mag (1.5x)', 'Fast Mag (-25% Reload)'] },
  { slot: 'Tac Laser', options: ['None', 'Tac Laser (-25% Hip Spread)'] },
];

// Verified vehicles & aircraft from VehiclePhysics.js & Airdrop.js
const VERIFIED_VEHICLES = [
  {
    name: '4x4 ARMORED MRAP',
    role: 'Heavy Tactical Transport',
    specs: [
      ['Curb Mass', '1,780 kg'],
      ['Top Forward Speed', '29 m/s'],
      ['Engine Force', '5,400 N'],
      ['Suspension', '4-Wheel Raycast · Anti-Roll 5,800'],
    ],
    summary: 'Sloped armor panels, roof turret mount, spare tyre & jerrycan detailing. Built for armored squad pushes across Ashfall Island roads.',
  },
  {
    name: 'FAST ATTACK RECON BUGGY',
    role: 'High-Speed Off-Road Scout',
    specs: [
      ['Curb Mass', '1,180 kg'],
      ['Top Forward Speed', '34 m/s'],
      ['Engine Force', '4,900 N'],
      ['Chassis', 'Tubular Exoskeleton Rollcage'],
    ],
    summary: 'Lightweight open-frame recon vehicle with coilover suspension, handbrake drift, and rapid flank capability.',
  },
  {
    name: 'C-130 TACTICAL TRANSPORT & AF-29 PEREGRINE',
    role: 'Aerial Insertion & Airframe',
    specs: [
      ['Insertion', 'C-130 Skydive & Parachute'],
      ['Runway Jet', 'AF-29 Peregrine (Northstar Airport)'],
      ['Controls', 'Optional Pilot Mode [P] / [F]'],
      ['Theatre', 'Ashfall Island 2,400m²'],
    ],
    summary: 'Deploy every Battle Royale match from C-130 aerial insertion, or locate the parked AF-29 Peregrine on Northstar Airport’s 460m runway.',
  },
];

export const ArsenalShowcase: React.FC = () => {
  const [tab, setTab] = useState<'weapons' | 'vehicles'>('weapons');
  const [selectedId, setSelectedId] = useState<string>('mcx7');
  const [attachments, setAttachments] = useState<Record<string, number>>({
    Optic: 1,
    Muzzle: 1,
    Barrel: 1,
    Underbarrel: 1,
    Magazine: 1,
    'Tac Laser': 1,
  });

  const weapon = useMemo(
    () => VERIFIED_WEAPONS.find((w) => w.id === selectedId) ?? VERIFIED_WEAPONS[0],
    [selectedId],
  );

  // Derived visual percentages from verified base stats + selected Gunsmith modifiers
  const rangeBonus = attachments.Barrel === 1 ? 1.2 : attachments.Barrel === 2 ? 0.85 : 1;
  const muzzleRange = attachments.Muzzle === 1 ? 0.9 : 1;
  const effectiveMaxRange = Math.round(weapon.range[1] * rangeBonus * muzzleRange);

  const bars = [
    { label: 'Close Damage', value: `${weapon.damage[0]} HP`, pct: Math.min(100, (weapon.damage[0] / 144) * 100) },
    { label: 'Headshot Multiplier', value: `${weapon.headMult}x`, pct: Math.min(100, (weapon.headMult / 3.0) * 100) },
    { label: 'Fire Rate', value: `${weapon.rpm} RPM`, pct: Math.min(100, (weapon.rpm / 850) * 100) },
    { label: 'Effective Range', value: `${effectiveMaxRange} m`, pct: Math.min(100, (effectiveMaxRange / 192) * 100) },
  ];

  return (
    <section className="relative py-24 sm:py-32 bg-[#0C0D10] border-t border-[#F3F3F3]/10">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-12">
        <Reveal variant="mask">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-3">
                <span className="h-[2px] w-10 bg-[#D6A34A]" />
                <span className="font-tactical text-xs font-bold tracking-[0.24em] uppercase text-[#D6A34A]">
                  VERIFIED ARSENAL &amp; COMBINED ARMS
                </span>
              </div>
              <h2 className="font-display text-5xl sm:text-6xl font-extrabold uppercase leading-[0.88] text-[#F3F3F3]">
                12 FIREARMS · 6-SLOT GUNSMITH · VEHICLES
              </h2>
              <p className="text-base sm:text-lg text-[#A0A3A8] leading-relaxed">
                Every statistic below is pulled directly from the game’s ballistic definitions and vehicle physics simulation.
              </p>
            </div>

            <div className="inline-flex border border-[#F3F3F3]/15 bg-[#14161B] p-1 self-start" role="tablist" aria-label="Arsenal showcase">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'weapons'}
                onClick={() => setTab('weapons')}
                className={`px-4 py-2 font-tactical text-xs font-bold uppercase tracking-[0.18em] inline-flex items-center gap-2 transition-colors ${
                  tab === 'weapons' ? 'bg-[#D6A34A] text-[#0C0D10]' : 'text-[#A0A3A8] hover:text-[#F3F3F3]'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                WEAPONS &amp; GUNSMITH
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'vehicles'}
                onClick={() => setTab('vehicles')}
                className={`px-4 py-2 font-tactical text-xs font-bold uppercase tracking-[0.18em] inline-flex items-center gap-2 transition-colors ${
                  tab === 'vehicles' ? 'bg-[#D6A34A] text-[#0C0D10]' : 'text-[#A0A3A8] hover:text-[#F3F3F3]'
                }`}
              >
                <Truck className="w-3.5 h-3.5" />
                VEHICLES &amp; AIRCRAFT
              </button>
            </div>
          </div>
        </Reveal>

        {tab === 'weapons' ? (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Weapon Roster Selector */}
            <div className="lg:col-span-4 bg-[#14161B] border border-[#F3F3F3]/10 p-4 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto lg:max-h-[540px] af-scroll snap-x snap-mandatory lg:snap-none">
              <div className="hidden lg:flex px-2 pb-2 border-b border-[#F3F3F3]/10 items-center justify-between text-[11px] font-tactical uppercase tracking-[0.2em] text-[#A0A3A8] shrink-0">
                <span>FIREARM ROSTER (12)</span>
                <span>+ COMBAT KNIFE</span>
              </div>
              {VERIFIED_WEAPONS.map((w) => {
                const active = w.id === weapon.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={`View ${w.name}, ${w.cls}, ${w.rpm} RPM`}
                    onClick={() => setSelectedId(w.id)}
                    className={`shrink-0 snap-start min-w-[196px] lg:min-w-0 lg:w-full text-left px-3.5 py-3 border transition-colors flex items-center justify-between ${
                      active
                        ? 'bg-[#D6A34A]/14 border-[#D6A34A] text-[#F3F3F3]'
                        : 'bg-[#0C0D10]/65 border-[#F3F3F3]/8 text-[#A0A3A8] hover:text-[#F3F3F3] hover:border-[#F3F3F3]/25'
                    }`}
                  >
                    <div>
                      <div className="font-display text-xl font-bold uppercase tracking-wide">
                        {w.name}
                      </div>
                      <div className="font-tactical text-[11px] uppercase tracking-[0.16em] text-[#A0A3A8]">
                        {w.cls} · {w.modes}
                      </div>
                    </div>
                    <span className={`font-tactical text-xs font-bold tabular-nums ${active ? 'text-[#EBC06D]' : 'text-[#A0A3A8]'}`}>
                      {w.rpm} RPM
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Weapon Telemetry & 6-Slot Gunsmith */}
            <div className="lg:col-span-8 bg-[#14161B] border border-[#D6A34A]/30 p-6 sm:p-8 space-y-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F3F3F3]/10 pb-6">
                <div>
                  <div className="inline-flex items-center gap-2 font-tactical text-xs font-bold uppercase tracking-[0.2em] text-[#D6A34A]">
                    <Crosshair className="w-3.5 h-3.5" />
                    {weapon.cls.toUpperCase()} // {weapon.modes.toUpperCase()}
                  </div>
                  <h3 className="font-display text-4xl sm:text-5xl font-extrabold uppercase text-[#F3F3F3] mt-1">
                    {weapon.name}
                  </h3>
                </div>
                <div className="text-right font-tactical text-xs uppercase tracking-[0.16em] text-[#A0A3A8]">
                  <div>Drop-Off Window</div>
                  <div className="text-lg font-bold text-[#F3F3F3] tabular-nums">
                    {weapon.range[0]}m – {effectiveMaxRange}m
                  </div>
                </div>
              </div>

              {/* 3D Interactive Weapon Model */}
              <Gun3DViewer
                modelKey={weapon.model}
                weaponName={weapon.name}
                attachments={attachments}
              />
              <p className="-mt-4 font-tactical text-[11px] uppercase tracking-[0.18em] text-[#A0A3A8]/80">
                Showcase model // {weapon.platform} — {weapon.name} ballistic profile
              </p>

              {/* Animated Ballistic Stat Bars */}
              <div className="grid sm:grid-cols-2 gap-5">
                {bars.map((bar) => (
                  <div key={bar.label} className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-tactical uppercase tracking-[0.16em]">
                      <span className="text-[#A0A3A8]">{bar.label}</span>
                      <span className="font-bold text-[#EBC06D] tabular-nums">{bar.value}</span>
                    </div>
                    <div
                      className="h-2 bg-[#0C0D10] border border-[#F3F3F3]/10 overflow-hidden"
                      role="progressbar"
                      aria-label={bar.label}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.max(8, Math.round(bar.pct))}
                      aria-valuetext={bar.value}
                    >
                      <div
                        className="h-full bg-gradient-to-r from-[#D6A34A] to-[#EBC06D] transition-all duration-500 ease-out"
                        style={{ width: `${Math.max(8, Math.round(bar.pct))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* 6-Slot Gunsmith Interactive Toggles */}
              <div className="space-y-3 pt-2 border-t border-[#F3F3F3]/10">
                <div className="font-tactical text-xs font-bold uppercase tracking-[0.2em] text-[#D6A34A]">
                  6-SLOT GUNSMITH CONFIGURATION (CLICK TO CYCLE)
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {GUNSMITH_SLOTS.map((g) => {
                    const idx = attachments[g.slot] ?? 0;
                    const label = g.options[idx % g.options.length];
                    return (
                      <button
                        key={g.slot}
                        type="button"
                        aria-label={`${g.slot} attachment, current selection ${label}. Activate to cycle to the next option.`}
                        onClick={() =>
                          setAttachments((prev) => ({
                            ...prev,
                            [g.slot]: ((prev[g.slot] ?? 0) + 1) % g.options.length,
                          }))
                        }
                        className="group text-left p-3 bg-[#0C0D10] border border-[#F3F3F3]/12 hover:border-[#D6A34A]/70 transition-colors"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-tactical text-[10px] uppercase tracking-[0.2em] text-[#A0A3A8]">
                            {g.slot}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#D6A34A]/50 transition-transform group-hover:translate-x-0.5 group-hover:text-[#D6A34A]" aria-hidden="true" />
                        </div>
                        <div className="font-display text-lg font-bold uppercase text-[#F3F3F3] mt-0.5 truncate">
                          {label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Verified Vehicles & Aircraft Grid */
          <div className="grid md:grid-cols-3 gap-6 af-wipe-in">
            {VERIFIED_VEHICLES.map((v) => (
              <article key={v.name} className="bg-[#14161B] border border-[#F3F3F3]/12 p-6 sm:p-7 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 font-tactical text-xs font-bold uppercase tracking-[0.2em] text-[#D6A34A]">
                    <Shield className="w-3.5 h-3.5" />
                    {v.role}
                  </div>
                  <h3 className="font-display text-3xl font-extrabold uppercase text-[#F3F3F3]">
                    {v.name}
                  </h3>
                  <p className="text-sm text-[#A0A3A8] leading-relaxed">{v.summary}</p>
                </div>

                <dl className="space-y-2.5 pt-4 border-t border-[#F3F3F3]/10 text-xs">
                  {v.specs.map(([k, val]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <dt className="font-tactical uppercase tracking-[0.14em] text-[#A0A3A8]">{k}</dt>
                      <dd className="font-semibold text-[#F3F3F3] text-right">{val}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

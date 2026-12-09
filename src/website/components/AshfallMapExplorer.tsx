import React, { useState } from 'react';
import { Compass, Crosshair, MapPin, Navigation } from 'lucide-react';
import { Reveal } from '../motion/Reveal';

interface SectorDef {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  kind: 'city' | 'ridge' | 'port' | 'military' | 'forest' | 'dam' | 'village' | 'airport' | 'industrial' | 'tech' | 'coast' | 'fort';
  intel: string;
}

// Verified 14 regions from src/world/Level.js (ASHFALL_REGIONS)
const ASHFALL_SECTORS: SectorDef[] = [
  { id: 'ashfall-city', name: 'ASHFALL CITY', x: 110, z: -45, r: 120, kind: 'city', intel: 'Central urban core with multi-story compounds, street sightlines, and high-density loot.' },
  { id: 'blackridge', name: 'BLACKRIDGE PEAKS', x: -320, z: -420, r: 155, kind: 'ridge', intel: 'High-altitude alpine ridge featuring the Summit Radar Observatory (y = 66m) and long-range sniper overwatch.' },
  { id: 'ironport', name: 'IRONPORT HARBOR', x: 485, z: -80, r: 130, kind: 'port', intel: 'Eastern industrial shipyard with container stacks, quays, and a docked cargo freighter.' },
  { id: 'sentinel', name: 'SENTINEL BASE', x: -420, z: 40, r: 120, kind: 'military', intel: 'Fortified western military installation with barracks, perimeter towers, and heavy armor spawns.' },
  { id: 'redwood', name: 'REDWOOD VALLEY', x: -380, z: 420, r: 165, kind: 'forest', intel: 'Dense southern timberland offering natural foliage cover for squad rotations and ambushes.' },
  { id: 'eclipse-dam', name: 'ECLIPSE DAM', x: 210, z: -480, r: 95, kind: 'dam', intel: 'Hydroelectric chokepoint spanning the northern river gorge with elevated catwalk control.' },
  { id: 'sandstone', name: 'SANDSTONE VILLAGE', x: 545, z: 425, r: 115, kind: 'village', intel: 'Southeastern settlement with tight courtyard engagements and vehicle road access.' },
  { id: 'northstar', name: 'NORTHSTAR AIRPORT', x: 150, z: 330, r: 180, kind: 'airport', intel: '460m runway, 4 aircraft hangars, ATC tower, terminal, and parked flyable AF-29 Peregrine jet.' },
  { id: 'crimson-refinery', name: 'CRIMSON REFINERY', x: 560, z: -420, r: 115, kind: 'industrial', intel: 'Northeastern fuel & pipeline complex built for vertical catwalk and tank-yard skirmishes.' },
  { id: 'solar-research', name: 'SOLAR RESEARCH', x: -580, z: -180, r: 110, kind: 'tech', intel: 'Western clean-energy array and research domes with open sightlines.' },
  { id: 'southern-resort', name: 'SOUTHERN RESORT', x: 120, z: 760, r: 115, kind: 'coast', intel: 'Coastal southern compounds suited for early-circle looting and waterfront vehicle exits.' },
  { id: 'westport', name: 'WESTPORT DOCKS', x: -740, z: 220, r: 110, kind: 'port', intel: 'Western maritime piers and warehouse staging grounds.' },
  { id: 'frostline', name: 'FROSTLINE OUTPOST', x: -40, z: -760, r: 95, kind: 'ridge', intel: 'Northernmost cold-weather outpost overlooking the alpine perimeter.' },
  { id: 'crimson-fortress', name: 'CRIMSON FORTRESS', x: 820, z: 100, r: 95, kind: 'fort', intel: 'Eastern coastal bastion guarding the outer perimeter approaches.' },
];

// Verified Dockyard Harbor callouts from src/world/Level.js
const DOCKYARD_ZONES = [
  { name: 'EAST MARKET', tag: 'CQB / FLANK' },
  { name: 'FREIGHT TERMINAL', tag: 'CENTRAL LANE' },
  { name: 'OLD TOWN', tag: 'MID COVER' },
  { name: 'POWER SUBSTATION', tag: 'HIGH GROUND' },
  { name: 'RIVERFRONT', tag: 'PERIMETER' },
  { name: 'WEST RESIDENCES', tag: 'SPAWN / ROTATION' },
  { name: 'OVERPASS', tag: 'CATWALK' },
];

// Map world [-1050..1050] into SVG [0..1000]
const toSvg = (val: number) => ((val + 1050) / 2100) * 1000;

export const AshfallMapExplorer: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string>('ashfall-city');
  const [theatre, setTheatre] = useState<'ashfall' | 'dockyard'>('ashfall');
  const selected = ASHFALL_SECTORS.find((s) => s.id === selectedId) ?? ASHFALL_SECTORS[0];

  return (
    <section className="relative py-24 sm:py-32 bg-[#0E1014] border-t border-[#F3F3F3]/10 af-grid-bg overflow-hidden">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-12">
        <Reveal variant="mask">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-3">
                <span className="h-[2px] w-10 bg-[#D6A34A]" />
                <span className="font-tactical text-xs font-bold tracking-[0.24em] uppercase text-[#D6A34A]">
                  THEATRES OF OPERATION // TACTICAL RECON
                </span>
              </div>
              <h2 className="font-display text-5xl sm:text-6xl font-extrabold uppercase leading-[0.88] text-[#F3F3F3]">
                ASHFALL ISLAND &amp; DOCKYARD HARBOR
              </h2>
              <p className="text-base sm:text-lg text-[#A0A3A8] leading-relaxed">
                Inspect all 14 verified sectors across the 2,400m × 2,400m Ashfall Island warzone, or switch to the tight close-quarters callouts of Dockyard Harbor.
              </p>
            </div>

            <div className="inline-flex border border-[#F3F3F3]/15 bg-[#14161B] p-1 self-start">
              <button
                type="button"
                onClick={() => setTheatre('ashfall')}
                className={`px-4 py-2 font-tactical text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                  theatre === 'ashfall'
                    ? 'bg-[#D6A34A] text-[#0C0D10]'
                    : 'text-[#A0A3A8] hover:text-[#F3F3F3]'
                }`}
              >
                ASHFALL ISLAND (14 SECTORS)
              </button>
              <button
                type="button"
                onClick={() => setTheatre('dockyard')}
                className={`px-4 py-2 font-tactical text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                  theatre === 'dockyard'
                    ? 'bg-[#D6A34A] text-[#0C0D10]'
                    : 'text-[#A0A3A8] hover:text-[#F3F3F3]'
                }`}
              >
                DOCKYARD HARBOR (4V4)
              </button>
            </div>
          </div>
        </Reveal>

        {theatre === 'ashfall' ? (
          <div className="grid lg:grid-cols-12 gap-8 items-stretch">
            {/* Interactive Topographic SVG Radar Map */}
            <Reveal variant="scale" className="lg:col-span-7">
              <div className="relative aspect-square sm:aspect-[16/13] bg-[#0B0C0F] border border-[#D6A34A]/30 overflow-hidden shadow-[0_24px_70px_rgba(0,0,0,0.75)]">
                {/* Subtle Ashfall Rubble / Terrain Texture Backdrop */}
                <img
                  src="/assets/maps/ashfall/rubble_diff_1k.webp"
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover opacity-12 mix-blend-overlay pointer-events-none"
                />

                <svg
                  viewBox="0 0 1000 1000"
                  className="relative z-10 w-full h-full select-none"
                  role="img"
                  aria-label="Ashfall Island 14-sector interactive tactical map"
                >
                  {/* Coordinate Grid */}
                  {[200, 400, 600, 800].map((pos) => (
                    <g key={pos} stroke="rgba(243,243,243,0.06)" strokeWidth="1">
                      <line x1={pos} y1={0} x2={pos} y2={1000} />
                      <line x1={0} y1={pos} x2={1000} y2={pos} />
                    </g>
                  ))}

                  {/* Topographic Elevation Contours */}
                  <g fill="none" stroke="rgba(214,163,74,0.12)" strokeWidth="1.2">
                    <path d="M 160 520 C 170 280, 360 130, 560 150 C 790 170, 890 360, 860 600 C 830 810, 620 900, 410 870 C 220 840, 150 700, 160 520 Z" />
                    <path d="M 240 500 C 255 320, 400 210, 560 225 C 730 245, 795 390, 770 570 C 745 730, 590 795, 430 770 C 295 750, 230 640, 240 500 Z" />
                    <path d="M 330 490 C 345 370, 445 300, 560 315 C 665 330, 710 430, 690 540 C 670 645, 570 695, 460 675 C 370 660, 325 580, 330 490 Z" />
                  </g>

                  {/* Animated C-130 Insertion Vector */}
                  <line
                    x1="90"
                    y1="860"
                    x2="910"
                    y2="140"
                    stroke="rgba(235,192,109,0.55)"
                    strokeWidth="2"
                    strokeDasharray="8 8"
                    className="af-path-draw"
                  />

                  {/* Dynamic Zone Circle */}
                  <circle
                    cx={toSvg(110)}
                    cy={toSvg(-45)}
                    r="290"
                    fill="rgba(214,163,74,0.03)"
                    stroke="rgba(214,163,74,0.45)"
                    strokeWidth="1.5"
                    strokeDasharray="6 6"
                  />

                  {/* 14 Verified Sector Markers */}
                  {ASHFALL_SECTORS.map((sector) => {
                    const cx = toSvg(sector.x);
                    const cy = toSvg(sector.z);
                    const isSelected = sector.id === selected.id;
                    const sr = Math.max(18, (sector.r / 2100) * 1000);
                    return (
                      <g
                        key={sector.id}
                        className="cursor-pointer group"
                        onClick={() => setSelectedId(sector.id)}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isSelected ? sr * 1.15 : sr * 0.85}
                          fill={isSelected ? 'rgba(214,163,74,0.16)' : 'rgba(243,243,243,0.02)'}
                          stroke={isSelected ? '#EBC06D' : 'rgba(243,243,243,0.18)'}
                          strokeWidth={isSelected ? '2' : '1'}
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isSelected ? 7 : 4.5}
                          fill={isSelected ? '#D6A34A' : '#F3F3F3'}
                        />
                        <text
                          x={cx}
                          y={cy - 14}
                          textAnchor="middle"
                          fill={isSelected ? '#EBC06D' : 'rgba(243,243,243,0.72)'}
                          fontSize={isSelected ? '15' : '12'}
                          fontWeight="700"
                          fontFamily="Rajdhani, sans-serif"
                          letterSpacing="1.5"
                        >
                          {sector.name}
                        </text>
                      </g>
                    );
                  })}

                  {/* Active Targeting Reticle */}
                  <g
                    transform={`translate(${toSvg(selected.x)}, ${toSvg(selected.z)})`}
                    className="transition-transform duration-500 ease-out pointer-events-none"
                  >
                    <circle r="24" fill="none" stroke="#D6A34A" strokeWidth="1.5" />
                    <line x1="-34" y1="0" x2="-18" y2="0" stroke="#D6A34A" strokeWidth="1.5" />
                    <line x1="18" y1="0" x2="34" y2="0" stroke="#D6A34A" strokeWidth="1.5" />
                    <line x1="0" y1="-34" x2="0" y2="-18" stroke="#D6A34A" strokeWidth="1.5" />
                    <line x1="0" y1="18" x2="0" y2="34" stroke="#D6A34A" strokeWidth="1.5" />
                  </g>
                </svg>

                {/* Radar Overlay Header */}
                <div className="absolute top-3 inset-x-4 flex items-center justify-between text-[11px] font-tactical uppercase tracking-[0.18em] text-[#A0A3A8] pointer-events-none">
                  <span className="inline-flex items-center gap-1.5 bg-[#0C0D10]/85 px-2.5 py-1 border border-[#F3F3F3]/10">
                    <Compass className="w-3.5 h-3.5 text-[#D6A34A]" />
                    2,400M × 2,400M CONNECTED WORLD
                  </span>
                  <span className="bg-[#0C0D10]/85 px-2.5 py-1 border border-[#D6A34A]/35 text-[#EBC06D]">
                    C-130 FLIGHT VECTOR
                  </span>
                </div>
              </div>
            </Reveal>

            {/* Right Sector Intelligence & List */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-6">
              <div key={selected.id} className="bg-[#14161B] border border-[#D6A34A]/35 p-6 sm:p-7 space-y-5 af-wipe-in">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 font-tactical text-xs font-bold uppercase tracking-[0.2em] text-[#D6A34A]">
                    <Crosshair className="w-3.5 h-3.5" />
                    SECTOR INTEL // {selected.kind.toUpperCase()}
                  </span>
                  <span className="font-tactical text-xs text-[#A0A3A8] tabular-nums">
                    X:{selected.x} · Z:{selected.z} · R:{selected.r}M
                  </span>
                </div>

                <h3 className="font-display text-4xl font-extrabold uppercase tracking-wide text-[#F3F3F3]">
                  {selected.name}
                </h3>

                <p className="text-sm sm:text-base text-[#D0D3D8] leading-relaxed">
                  {selected.intel}
                </p>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#F3F3F3]/10 text-xs font-tactical uppercase tracking-[0.16em]">
                  <div>
                    <div className="text-[#A0A3A8]">Sector Radius</div>
                    <div className="text-base font-bold text-[#F3F3F3] mt-0.5">{selected.r} Meters</div>
                  </div>
                  <div>
                    <div className="text-[#A0A3A8]">Classification</div>
                    <div className="text-base font-bold text-[#EBC06D] mt-0.5">{selected.kind}</div>
                  </div>
                </div>
              </div>

              {/* Quick 14-Sector Grid Selector */}
              <div className="bg-[#14161B] border border-[#F3F3F3]/10 p-5 space-y-3">
                <div className="flex items-center justify-between text-xs font-tactical uppercase tracking-[0.18em] text-[#A0A3A8]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#D6A34A]" />
                    ALL 14 ASHFALL SECTORS
                  </span>
                  <span>SELECT TO TARGET</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pr-1">
                  {ASHFALL_SECTORS.map((sec) => {
                    const active = sec.id === selected.id;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => setSelectedId(sec.id)}
                        className={`text-left px-3 py-2 text-xs font-tactical font-semibold uppercase tracking-[0.12em] border transition-colors ${
                          active
                            ? 'bg-[#D6A34A]/15 border-[#D6A34A] text-[#EBC06D]'
                            : 'bg-[#0C0D10]/70 border-[#F3F3F3]/10 text-[#A0A3A8] hover:text-[#F3F3F3] hover:border-[#F3F3F3]/25'
                        }`}
                      >
                        {sec.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Dockyard Harbor 4v4 Tactical View */
          <div className="grid lg:grid-cols-12 gap-8 items-center bg-[#14161B] border border-[#F3F3F3]/12 p-6 sm:p-10 af-wipe-in">
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 font-tactical text-xs font-bold uppercase tracking-[0.2em] text-[#D6A34A]">
                <Navigation className="w-3.5 h-3.5" />
                STRIKE SQUAD 4V4 &amp; CQB THEATRE
              </div>
              <h3 className="font-display text-4xl sm:text-5xl font-extrabold uppercase text-[#F3F3F3]">
                DOCKYARD HARBOR &amp; AIRDROP WARZONE
              </h3>
              <p className="text-base text-[#A0A3A8] leading-relaxed">
                Compact industrial depot engineered for best-of-7 Strike Squad economy rounds, TDM, Gun Game, and 1v1 Duels. Built with PVS occlusion culling across multi-tier catwalks, container lanes, and interior office sightlines.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                {DOCKYARD_ZONES.map((z) => (
                  <div key={z.name} className="bg-[#0C0D10] border border-[#F3F3F3]/10 p-3">
                    <div className="font-tactical text-[10px] uppercase tracking-[0.18em] text-[#D6A34A]">
                      {z.tag}
                    </div>
                    <div className="font-display text-lg font-bold uppercase text-[#F3F3F3] mt-0.5">
                      {z.name}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="lg:col-span-6">
              <div className="relative aspect-video overflow-hidden border border-[#D6A34A]/30">
                <img
                  src="/assets/loading-firefight-poster.jpg"
                  alt="Dockyard Harbor close quarters firefight"
                  className="w-full h-full object-cover af-frame-settle"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0C0D10]/85 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs font-tactical uppercase tracking-[0.18em]">
                  <span className="text-[#EBC06D]">DOCKYARD HARBOR // 7 CALLOUT ZONES</span>
                  <span className="text-[#A0A3A8]">PVS OCCLUSION CULLED</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

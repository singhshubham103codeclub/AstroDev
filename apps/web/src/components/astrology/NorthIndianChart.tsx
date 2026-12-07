'use client';

import React, { useMemo, useState } from 'react';
import type { PlanetaryPosition } from '@astrodev/types';

const SHORT_NAMES: Record<string, string> = {
  Sun: 'Su',
  Moon: 'Mo',
  Mars: 'Ma',
  Mercury: 'Me',
  Jupiter: 'Ju',
  Venus: 'Ve',
  Saturn: 'Sa',
  Rahu: 'Ra',
  Ketu: 'Ke',
};

const HOUSE_COORDS: Record<number, { x: number; y: number }> = {
  1: { x: 200, y: 95 },
  2: { x: 105, y: 45 },
  3: { x: 45, y: 105 },
  4: { x: 100, y: 200 },
  5: { x: 45, y: 295 },
  6: { x: 105, y: 355 },
  7: { x: 200, y: 305 },
  8: { x: 295, y: 355 },
  9: { x: 355, y: 295 },
  10: { x: 300, y: 200 },
  11: { x: 355, y: 105 },
  12: { x: 295, y: 45 },
};

// South Indian chart places fixed Rashis 0..11 (Aries..Pisces) around the outer 12 boxes
const SOUTH_GRID_POSITIONS: Array<{ signIndex: number; x: number; y: number; name: string }> = [
  { signIndex: 11, x: 0, y: 0, name: 'Meena' },
  { signIndex: 0, x: 1, y: 0, name: 'Mesha' },
  { signIndex: 1, x: 2, y: 0, name: 'Vrishabha' },
  { signIndex: 2, x: 3, y: 0, name: 'Mithuna' },
  { signIndex: 3, x: 3, y: 1, name: 'Karka' },
  { signIndex: 4, x: 3, y: 2, name: 'Simha' },
  { signIndex: 5, x: 3, y: 3, name: 'Kanya' },
  { signIndex: 6, x: 2, y: 3, name: 'Tula' },
  { signIndex: 7, x: 1, y: 3, name: 'Vrishchika' },
  { signIndex: 8, x: 0, y: 3, name: 'Dhanu' },
  { signIndex: 9, x: 0, y: 2, name: 'Makara' },
  { signIndex: 10, x: 0, y: 1, name: 'Kumbha' },
];

function computeNavamshaSignIndex(longitude: number): number {
  const norm = ((longitude % 360) + 360) % 360;
  const navamshaSpan = 360 / 108; // 3°20'
  return Math.floor(norm / navamshaSpan) % 12;
}

export function NorthIndianChart({
  planets,
  ascendantSignIndex = 0,
  ascendantLongitude,
  showControls = false,
}: {
  planets: PlanetaryPosition[];
  ascendantSignIndex?: number;
  ascendantLongitude?: number;
  showControls?: boolean;
}) {
  const [style, setStyle] = useState<'north' | 'south'>('north');
  const [division, setDivision] = useState<'D1' | 'D9'>('D1');
  const [selectedHouse, setSelectedHouse] = useState<number | null>(null);

  const effectiveAscIndex = useMemo(() => {
    if (division === 'D1') return ascendantSignIndex;
    const lon = ascendantLongitude ?? ascendantSignIndex * 30 + 15;
    return computeNavamshaSignIndex(lon);
  }, [division, ascendantSignIndex, ascendantLongitude]);

  const effectivePlanets = useMemo(() => {
    if (division === 'D1') return planets;
    return planets.map((p) => {
      const d9Sign = computeNavamshaSignIndex(p.longitude);
      const house = ((d9Sign - effectiveAscIndex + 12) % 12) + 1;
      return { ...p, signIndex: d9Sign, house };
    });
  }, [division, planets, effectiveAscIndex]);

  const byHouse = new Map<number, PlanetaryPosition[]>();
  for (let h = 1; h <= 12; h++) byHouse.set(h, []);
  for (const p of effectivePlanets) {
    const list = byHouse.get(p.house) ?? [];
    list.push(p);
    byHouse.set(p.house, list);
  }

  const bySign = new Map<number, PlanetaryPosition[]>();
  for (let s = 0; s < 12; s++) bySign.set(s, []);
  for (const p of effectivePlanets) {
    const list = bySign.get(p.signIndex) ?? [];
    list.push(p);
    bySign.set(p.signIndex, list);
  }

  const selectedPlanets = selectedHouse ? byHouse.get(selectedHouse) ?? [] : [];

  return (
    <div className="space-y-3">
      {showControls ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-full bg-[#150d01] border border-[#3f301d] p-1">
            <button
              type="button"
              onClick={() => setStyle('north')}
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                style === 'north' ? 'bg-[#f7ee7a] text-[#1c1304]' : 'text-[#c5b49d]'
              }`}
            >
              North Indian
            </button>
            <button
              type="button"
              onClick={() => setStyle('south')}
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                style === 'south' ? 'bg-[#f7ee7a] text-[#1c1304]' : 'text-[#c5b49d]'
              }`}
            >
              South Indian
            </button>
          </div>
          <div className="inline-flex rounded-full bg-[#150d01] border border-[#3f301d] p-1">
            <button
              type="button"
              onClick={() => setDivision('D1')}
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                division === 'D1' ? 'bg-[#d9961a] text-[#1c1304]' : 'text-[#c5b49d]'
              }`}
            >
              D-1 Lagna
            </button>
            <button
              type="button"
              onClick={() => setDivision('D9')}
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                division === 'D9' ? 'bg-[#d9961a] text-[#1c1304]' : 'text-[#c5b49d]'
              }`}
            >
              D-9 Navamsha
            </button>
          </div>
        </div>
      ) : null}

      {style === 'north' ? (
        <svg
          viewBox="0 0 400 400"
          className="w-full max-w-[380px] mx-auto bg-[#150d01] rounded-xl border border-[#514535]"
          role="img"
          aria-label={`North Indian ${division} Kundli Chart`}
        >
          <rect x="8" y="8" width="384" height="384" fill="none" stroke="#d9961a" strokeWidth="1.5" />
          <line x1="8" y1="8" x2="392" y2="392" stroke="#d9961a" strokeWidth="1.2" />
          <line x1="392" y1="8" x2="8" y2="392" stroke="#d9961a" strokeWidth="1.2" />
          <polygon
            points="200,8 392,200 200,392 8,200"
            fill="none"
            stroke="#ffba49"
            strokeWidth="1.5"
          />
          {Array.from({ length: 12 }, (_, idx) => {
            const house = idx + 1;
            const coord = HOUSE_COORDS[house]!;
            const rashiNum = ((effectiveAscIndex + idx) % 12) + 1;
            const items = byHouse.get(house) ?? [];
            const label = items
              .map((p) => `${SHORT_NAMES[p.planet] ?? p.planet.slice(0, 2)}${p.isRetrograde ? '*' : ''}`)
              .join(' ');
            const isSel = selectedHouse === house;
            return (
              <g
                key={house}
                onClick={() => setSelectedHouse(isSel ? null : house)}
                className="cursor-pointer"
              >
                <text
                  x={coord.x}
                  y={coord.y - 12}
                  textAnchor="middle"
                  fill={isSel ? '#f08a2c' : '#9e8e7b'}
                  fontSize="10"
                  fontWeight="600"
                >
                  {rashiNum}
                </text>
                <text
                  x={coord.x}
                  y={coord.y + 8}
                  textAnchor="middle"
                  fill="#f7ee7a"
                  fontSize="12"
                  fontWeight="700"
                >
                  {label || '—'}
                </text>
              </g>
            );
          })}
        </svg>
      ) : (
        <svg
          viewBox="0 0 400 400"
          className="w-full max-w-[380px] mx-auto bg-[#150d01] rounded-xl border border-[#514535]"
          role="img"
          aria-label={`South Indian ${division} Kundli Chart`}
        >
          <rect x="8" y="8" width="384" height="384" fill="none" stroke="#d9961a" strokeWidth="1.5" />
          <rect x="104" y="104" width="192" height="192" fill="#191004" stroke="#ffba49" strokeWidth="1.5" />
          <text x="200" y="194" textAnchor="middle" fill="#f7ee7a" fontSize="14" fontWeight="700">
            {division === 'D1' ? 'Rashi (D-1)' : 'Navamsha (D-9)'}
          </text>
          <text x="200" y="216" textAnchor="middle" fill="#c5b49d" fontSize="11">
            South Indian Grid
          </text>
          {SOUTH_GRID_POSITIONS.map((cell) => {
            const cellX = 8 + cell.x * 96;
            const cellY = 8 + cell.y * 96;
            const isAsc = cell.signIndex === effectiveAscIndex;
            const items = bySign.get(cell.signIndex) ?? [];
            const label = items
              .map((p) => `${SHORT_NAMES[p.planet] ?? p.planet.slice(0, 2)}${p.isRetrograde ? '*' : ''}`)
              .join(' ');
            const house = ((cell.signIndex - effectiveAscIndex + 12) % 12) + 1;
            return (
              <g
                key={cell.signIndex}
                onClick={() => setSelectedHouse(selectedHouse === house ? null : house)}
                className="cursor-pointer"
              >
                <rect
                  x={cellX}
                  y={cellY}
                  width="96"
                  height="96"
                  fill={isAsc ? 'rgba(247,238,122,0.08)' : 'none'}
                  stroke="#d9961a"
                  strokeWidth="1"
                />
                <text x={cellX + 8} y={cellY + 18} fill="#9e8e7b" fontSize="10" fontWeight="600">
                  {cell.name} {isAsc ? '• Asc' : ''}
                </text>
                <text
                  x={cellX + 48}
                  y={cellY + 56}
                  textAnchor="middle"
                  fill="#f7ee7a"
                  fontSize="12"
                  fontWeight="700"
                >
                  {label || '—'}
                </text>
              </g>
            );
          })}
        </svg>
      )}

      {selectedHouse ? (
        <div className="rounded-lg bg-[#150d01] border border-[#3f301d] px-3 py-2 text-xs text-[#f3e0c4]">
          <strong className="text-[#f7ee7a]">House {selectedHouse}:</strong>{' '}
          {selectedPlanets.length > 0
            ? selectedPlanets.map((p) => `${p.planet} (${p.degreeInSign}°)`).join(', ')
            : 'No Grahas positioned in this Bhava.'}
        </div>
      ) : null}
    </div>
  );
}

import React from 'react';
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

export function NorthIndianChart({
  planets,
  ascendantSignIndex = 0,
}: {
  planets: PlanetaryPosition[];
  ascendantSignIndex?: number;
}) {
  const byHouse = new Map<number, string[]>();
  for (let h = 1; h <= 12; h++) byHouse.set(h, []);
  for (const p of planets) {
    const list = byHouse.get(p.house) ?? [];
    list.push(`${SHORT_NAMES[p.planet] ?? p.planet.slice(0, 2)}${p.isRetrograde ? '*' : ''}`);
    byHouse.set(p.house, list);
  }

  return (
    <svg
      viewBox="0 0 400 400"
      className="w-full max-w-[380px] mx-auto bg-[#150d01] rounded-xl border border-[#514535]"
      role="img"
      aria-label="North Indian Lagna Kundli Chart"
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
        const rashiNum = ((ascendantSignIndex + idx) % 12) + 1;
        const items = byHouse.get(house) ?? [];
        return (
          <g key={house}>
            <text
              x={coord.x}
              y={coord.y - 12}
              textAnchor="middle"
              fill="#9e8e7b"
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
              {items.join(' ') || '—'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

import { describe, expect, it } from 'vitest';
import { calculateDailyPanchang, calculateJanamKundli } from '@astrodev/utils';

describe('Web Vedic calculation integration', () => {
  it('renders deterministic Janam Kundli and Panchang data', () => {
    const kundli = calculateJanamKundli({
      birthDate: '1994-08-14',
      birthTime: '16:25',
      latitude: 25.3176,
      longitude: 82.9739,
      timezoneOffsetMinutes: 330,
    });
    const panchang = calculateDailyPanchang('2026-12-06');

    expect(kundli.planets).toHaveLength(9);
    expect(panchang.tithi.name).toBeTruthy();
  });
});

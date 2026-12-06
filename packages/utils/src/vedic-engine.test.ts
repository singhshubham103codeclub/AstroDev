import { describe, expect, it } from 'vitest';
import {
  calculateDailyPanchang,
  calculateJanamKundli,
  calculateKundliMatching,
  calculateLoveCompatibility,
} from './vedic-engine';
import { formatDurationClock, formatInrFromPaise } from './format';

describe('format helpers', () => {
  it('formats paise to INR currency string', () => {
    expect(formatInrFromPaise(49900)).toBe('₹499');
    expect(formatInrFromPaise(25050)).toBe('₹250.50');
  });

  it('formats session clock duration', () => {
    expect(formatDurationClock(754)).toBe('12:34');
  });
});

describe('Vedic astronomy engine', () => {
  it('computes deterministic Janam Kundli with 9 Grahas and Dashas', () => {
    const result = calculateJanamKundli({
      birthDate: '1994-08-14',
      birthTime: '16:25',
      latitude: 25.3176,
      longitude: 82.9739,
      timezoneOffsetMinutes: 330,
    });

    expect(result.ayanamsaName).toBe('Lahiri (Chitrapaksha)');
    expect(result.planets).toHaveLength(9);
    expect(result.dashas).toHaveLength(9);
    expect(result.ascendant.longitude).toBeGreaterThanOrEqual(0);
    expect(result.ascendant.longitude).toBeLessThan(360);
  });

  it('computes Ashtakoot 36-Guna matching breakdown', () => {
    const match = calculateKundliMatching(
      {
        birthDate: '1994-08-14',
        birthTime: '16:25',
        latitude: 25.3176,
        longitude: 82.9739,
        timezoneOffsetMinutes: 330,
      },
      {
        birthDate: '1996-03-22',
        birthTime: '09:15',
        latitude: 28.6139,
        longitude: 77.209,
        timezoneOffsetMinutes: 330,
      },
    );

    expect(match.maxPoints).toBe(36);
    expect(match.breakdown).toHaveLength(8);
    expect(match.totalPoints).toBeGreaterThanOrEqual(0);
    expect(match.totalPoints).toBeLessThanOrEqual(36);
  });

  it('computes Daily Panchang elements for Varanasi', () => {
    const panchang = calculateDailyPanchang('2026-12-06');
    expect(panchang.tithi.name.length).toBeGreaterThan(0);
    expect(panchang.nakshatra.name.length).toBeGreaterThan(0);
    expect(panchang.shubhChoghadiya).toHaveLength(3);
  });

  it('computes deterministic love compatibility', () => {
    const res = calculateLoveCompatibility('Aarav', '1995-05-12', 'Ananya', '1997-08-19');
    expect(res.overallScore).toBeGreaterThanOrEqual(50);
    expect(res.overallScore).toBeLessThanOrEqual(100);
  });
});

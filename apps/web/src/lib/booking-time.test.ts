import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate,
  buildIstDayStrip,
  formatIstDateLabel,
  formatSlotTimeLocal,
  getIstDateString,
} from './booking-time';

describe('apps/web IST booking calendar & slot time conversion helpers', () => {
  it('computes Asia/Kolkata date consistently even when UTC date lags by one day', () => {
    // 2026-12-15T20:00:00Z is 2026-12-16 01:30 AM IST
    const instant = new Date('2026-12-15T20:00:00.000Z');
    expect(instant.toISOString().slice(0, 10)).toBe('2026-12-15');
    expect(getIstDateString(instant)).toBe('2026-12-16');

    const strip = buildIstDayStrip(instant, 7);
    expect(strip).toHaveLength(7);
    expect(strip[0]).toEqual({ iso: '2026-12-16', label: 'Today' });
    expect(strip[1]).toEqual({ iso: '2026-12-17', label: 'Tomorrow' });
    expect(strip[6]?.iso).toBe('2026-12-22');
    expect(strip[2]?.label).toBe(formatIstDateLabel('2026-12-18'));
  });

  it('handles month and year rollover safely and preserves UTC ISO timestamps while formatting local display', () => {
    expect(addDaysToIsoDate('2026-12-30', 3)).toBe('2027-01-02');
    const utcSlot = '2030-05-01T04:30:00.000Z'; // 10:00 AM IST
    const formatted = formatSlotTimeLocal(utcSlot, 'en-IN');
    expect(formatted).toMatch(/\d{1,2}:\d{2}/);
    expect(formatSlotTimeLocal('not-a-date')).toBe('not-a-date');
  });
});

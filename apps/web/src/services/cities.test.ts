import { describe, expect, it } from 'vitest';
import { CITY_PRESETS, matchCityPreset } from './cities';

describe('City Coordinate Presets', () => {
  it('matches known Indian and international birthplaces case-insensitively', () => {
    expect(CITY_PRESETS.length).toBeGreaterThanOrEqual(16);
    const varanasi = matchCityPreset('Varanasi, UP');
    expect(varanasi).toBeDefined();
    expect(varanasi?.timezoneOffsetMinutes).toBe(330);

    const ny = matchCityPreset('new york');
    expect(ny?.timezoneOffsetMinutes).toBe(-300);
    expect(matchCityPreset('   ')).toBeUndefined();
  });
});

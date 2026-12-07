'use client';

import React from 'react';
import { Input } from '@astrodev/ui';
import { CITY_PRESETS, matchCityPreset } from '@/services/cities';

export function CityCoordinatePicker({
  label = 'Place of Birth',
  city,
  latitude,
  longitude,
  timezoneOffsetMinutes,
  onChange,
}: {
  label?: string;
  city: string;
  latitude: number;
  longitude: number;
  timezoneOffsetMinutes: number;
  onChange: (next: {
    birthPlace: string;
    latitude: number;
    longitude: number;
    timezoneOffsetMinutes: number;
  }) => void;
}) {
  return (
    <div className="space-y-2">
      <Input
        label={label}
        value={city}
        placeholder="e.g., Varanasi, India"
        onChange={(e) => {
          const val = e.target.value;
          const matched = matchCityPreset(val);
          onChange({
            birthPlace: val,
            latitude: matched?.latitude ?? latitude,
            longitude: matched?.longitude ?? longitude,
            timezoneOffsetMinutes: matched?.timezoneOffsetMinutes ?? timezoneOffsetMinutes,
          });
        }}
        required
      />
      <div className="flex flex-wrap items-center gap-1.5">
        {CITY_PRESETS.slice(0, 6).map((preset) => {
          const active = city.toLowerCase().includes(preset.name.toLowerCase());
          return (
            <button
              key={preset.name}
              type="button"
              onClick={() =>
                onChange({
                  birthPlace: preset.label,
                  latitude: preset.latitude,
                  longitude: preset.longitude,
                  timezoneOffsetMinutes: preset.timezoneOffsetMinutes,
                })
              }
              className={`px-2.5 py-0.5 rounded-full text-[11px] border transition-colors ${
                active
                  ? 'bg-primary/20 border-primary text-primary font-semibold'
                  : 'bg-surface-container-lowest border-outline-variant text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {preset.name}
            </button>
          );
        })}
        <span className="text-[11px] text-outline ml-auto">
          {latitude.toFixed(2)}°N, {longitude.toFixed(2)}°E
        </span>
      </div>
    </div>
  );
}

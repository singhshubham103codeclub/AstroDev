export interface CityPreset {
  name: string;
  label: string;
  latitude: number;
  longitude: number;
  timezoneOffsetMinutes: number;
}

export const CITY_PRESETS: CityPreset[] = [
  { name: 'Varanasi', label: 'Varanasi, Uttar Pradesh, India', latitude: 25.3176, longitude: 82.9739, timezoneOffsetMinutes: 330 },
  { name: 'New Delhi', label: 'New Delhi, India', latitude: 28.6139, longitude: 77.209, timezoneOffsetMinutes: 330 },
  { name: 'Mumbai', label: 'Mumbai, Maharashtra, India', latitude: 19.076, longitude: 72.8777, timezoneOffsetMinutes: 330 },
  { name: 'Bengaluru', label: 'Bengaluru, Karnataka, India', latitude: 12.9716, longitude: 77.5946, timezoneOffsetMinutes: 330 },
  { name: 'Lucknow', label: 'Lucknow, Uttar Pradesh, India', latitude: 26.8467, longitude: 80.9462, timezoneOffsetMinutes: 330 },
  { name: 'Jaipur', label: 'Jaipur, Rajasthan, India', latitude: 26.9124, longitude: 75.7873, timezoneOffsetMinutes: 330 },
  { name: 'Kolkata', label: 'Kolkata, West Bengal, India', latitude: 22.5726, longitude: 88.3639, timezoneOffsetMinutes: 330 },
  { name: 'Chennai', label: 'Chennai, Tamil Nadu, India', latitude: 13.0827, longitude: 80.2707, timezoneOffsetMinutes: 330 },
  { name: 'Hyderabad', label: 'Hyderabad, Telangana, India', latitude: 17.385, longitude: 78.4867, timezoneOffsetMinutes: 330 },
  { name: 'Pune', label: 'Pune, Maharashtra, India', latitude: 18.5204, longitude: 73.8567, timezoneOffsetMinutes: 330 },
  { name: 'Ahmedabad', label: 'Ahmedabad, Gujarat, India', latitude: 23.0225, longitude: 72.5714, timezoneOffsetMinutes: 330 },
  { name: 'Ujjain', label: 'Ujjain, Madhya Pradesh, India', latitude: 23.1765, longitude: 75.7885, timezoneOffsetMinutes: 330 },
  { name: 'Haridwar', label: 'Haridwar, Uttarakhand, India', latitude: 29.9457, longitude: 78.1642, timezoneOffsetMinutes: 330 },
  { name: 'Prayagraj', label: 'Prayagraj, Uttar Pradesh, India', latitude: 25.4358, longitude: 81.8463, timezoneOffsetMinutes: 330 },
  { name: 'London', label: 'London, United Kingdom', latitude: 51.5072, longitude: -0.1276, timezoneOffsetMinutes: 0 },
  { name: 'New York', label: 'New York, United States', latitude: 40.7128, longitude: -74.006, timezoneOffsetMinutes: -300 },
];

export function matchCityPreset(input: string): CityPreset | undefined {
  const norm = input.trim().toLowerCase();
  if (!norm) return undefined;
  return CITY_PRESETS.find(
    (c) => c.label.toLowerCase() === norm || norm.includes(c.name.toLowerCase()),
  );
}

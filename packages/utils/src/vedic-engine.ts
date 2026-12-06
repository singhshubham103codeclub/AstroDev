import * as Astronomy from 'astronomy-engine';
import type {
  AshtakootItem,
  DashaPeriod,
  KundliCalculationResult,
  KundliMatchingResult,
  PanchangResult,
  PlanetaryPosition,
} from '@astrodev/types';

export const ZODIAC_SIGNS = [
  'Aries (Mesha)',
  'Taurus (Vrishabha)',
  'Gemini (Mithuna)',
  'Cancer (Karka)',
  'Leo (Simha)',
  'Virgo (Kanya)',
  'Libra (Tula)',
  'Scorpio (Vrishchika)',
  'Sagittarius (Dhanu)',
  'Capricorn (Makara)',
  'Aquarius (Kumbha)',
  'Pisces (Meena)',
] as const;

export const NAKSHATRAS = [
  'Ashwini',
  'Bharani',
  'Krittika',
  'Rohini',
  'Mrigashira',
  'Ardra',
  'Punarvasu',
  'Pushya',
  'Ashlesha',
  'Magha',
  'Purva Phalguni',
  'Uttara Phalguni',
  'Hasta',
  'Chitra',
  'Swati',
  'Vishakha',
  'Anuradha',
  'Jyeshtha',
  'Mula',
  'Purva Ashadha',
  'Uttara Ashadha',
  'Shravana',
  'Dhanishta',
  'Shatabhisha',
  'Purva Bhadrapada',
  'Uttara Bhadrapada',
  'Revati',
] as const;

const DASHA_SEQUENCE = [
  { planet: 'Ketu', years: 7 },
  { planet: 'Venus', years: 20 },
  { planet: 'Sun', years: 6 },
  { planet: 'Moon', years: 10 },
  { planet: 'Mars', years: 7 },
  { planet: 'Rahu', years: 18 },
  { planet: 'Jupiter', years: 16 },
  { planet: 'Saturn', years: 19 },
  { planet: 'Mercury', years: 17 },
] as const;

const TITHI_NAMES = [
  'Pratipada',
  'Dwitiya',
  'Tritiya',
  'Chaturthi',
  'Panchami',
  'Shashthi',
  'Saptami',
  'Ashtami',
  'Navami',
  'Dashami',
  'Ekadashi',
  'Dwadashi',
  'Trayodashi',
  'Chaturdashi',
  'Purnima',
  'Pratipada',
  'Dwitiya',
  'Tritiya',
  'Chaturthi',
  'Panchami',
  'Shashthi',
  'Saptami',
  'Ashtami',
  'Navami',
  'Dashami',
  'Ekadashi',
  'Dwadashi',
  'Trayodashi',
  'Chaturdashi',
  'Amavasya',
] as const;

const YOGA_NAMES = [
  'Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma',
  'Dhriti', 'Shoola', 'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana',
  'Vajra', 'Siddhi', 'Vyatipata', 'Variyan', 'Parigha', 'Shiva', 'Siddha',
  'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti',
] as const;

const KARANA_NAMES = [
  'Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti',
  'Shakuni', 'Chatushpada', 'Naga', 'Kimstughna',
] as const;

function normalizeDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/**
 * Standard Lahiri (Chitrapaksha) Ayanamsa approximation calibrated to J2000 (23.853 deg)
 * with precession rate ~50.29 arcsec/year.
 */
export function calculateLahiriAyanamsa(date: Date): number {
  const j2000Ms = Date.UTC(2000, 0, 1, 12, 0, 0);
  const yearsSinceJ2000 = (date.getTime() - j2000Ms) / (365.2425 * 86400 * 1000);
  return 23.853056 + (50.290966 / 3600) * yearsSinceJ2000;
}

export function buildBirthUtcDate(
  birthDate: string,
  birthTime: string,
  timezoneOffsetMinutes: number,
): Date {
  const [y, m, d] = birthDate.split('-').map(Number);
  const parts = birthTime.split(':').map(Number);
  const hh = parts[0] ?? 0;
  const mm = parts[1] ?? 0;
  const ss = parts[2] ?? 0;
  const utcMs = Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1, hh, mm, ss) - timezoneOffsetMinutes * 60000;
  return new Date(utcMs);
}

function getNakshatraInfo(siderealLon: number): { index: number; name: string; pada: number; fractionUsed: number } {
  const span = 360 / 27;
  const norm = normalizeDeg(siderealLon);
  const index = Math.floor(norm / span) % 27;
  const offsetInNak = norm - index * span;
  const pada = Math.floor(offsetInNak / (span / 4)) + 1;
  return {
    index,
    name: NAKSHATRAS[index] ?? 'Ashwini',
    pada,
    fractionUsed: offsetInNak / span,
  };
}

function getTropicalLongitude(body: Astronomy.Body, date: Date): number {
  if (body === Astronomy.Body.Sun) {
    return Astronomy.SunPosition(date).elon;
  }
  if (body === Astronomy.Body.Moon) {
    return Astronomy.EclipticGeoMoon(date).lon;
  }
  const vec = Astronomy.GeoVector(body, date, true);
  return Astronomy.Ecliptic(vec).elon;
}

function calculateMeanLunarNodeLon(date: Date): number {
  const j2000Ms = Date.UTC(2000, 0, 1, 12, 0, 0);
  const T = (date.getTime() - j2000Ms) / (36525 * 86400 * 1000);
  return normalizeDeg(125.04452 - 1934.136261 * T + 0.0020708 * T * T);
}

function calculateAscendantSidereal(date: Date, latitude: number, longitude: number, ayanamsa: number): number {
  const time = Astronomy.MakeTime(date);
  const gmstHours = Astronomy.SiderealTime(time);
  const lstDeg = normalizeDeg(gmstHours * 15 + longitude);
  const lstRad = (lstDeg * Math.PI) / 180;
  const latRad = (latitude * Math.PI) / 180;
  const epsRad = (23.4392911 * Math.PI) / 180;

  const y = -Math.cos(lstRad);
  const x = Math.sin(lstRad) * Math.cos(epsRad) + Math.tan(latRad) * Math.sin(epsRad);
  const tropicalAsc = normalizeDeg((Math.atan2(y, x) * 180) / Math.PI + 180);
  return normalizeDeg(tropicalAsc - ayanamsa);
}

export interface BirthInput {
  birthDate: string;
  birthTime: string;
  latitude: number;
  longitude: number;
  timezoneOffsetMinutes: number;
}

export function calculateJanamKundli(input: BirthInput): KundliCalculationResult {
  const birthUtc = buildBirthUtcDate(input.birthDate, input.birthTime, input.timezoneOffsetMinutes);
  const ayanamsa = calculateLahiriAyanamsa(birthUtc);
  const ascSidereal = calculateAscendantSidereal(
    birthUtc,
    input.latitude,
    input.longitude,
    ayanamsa,
  );
  const ascSignIndex = Math.floor(ascSidereal / 30) % 12;
  const ascNak = getNakshatraInfo(ascSidereal);

  const bodies: Array<{ body: Astronomy.Body; name: string; sanskrit: string }> = [
    { body: Astronomy.Body.Sun, name: 'Sun', sanskrit: 'Surya' },
    { body: Astronomy.Body.Moon, name: 'Moon', sanskrit: 'Chandra' },
    { body: Astronomy.Body.Mars, name: 'Mars', sanskrit: 'Mangala' },
    { body: Astronomy.Body.Mercury, name: 'Mercury', sanskrit: 'Budha' },
    { body: Astronomy.Body.Jupiter, name: 'Jupiter', sanskrit: 'Guru' },
    { body: Astronomy.Body.Venus, name: 'Venus', sanskrit: 'Shukra' },
    { body: Astronomy.Body.Saturn, name: 'Saturn', sanskrit: 'Shani' },
  ];

  const oneDayLater = new Date(birthUtc.getTime() + 86400 * 1000);
  const planets: PlanetaryPosition[] = bodies.map(({ body, name, sanskrit }) => {
    const tropLon = getTropicalLongitude(body, birthUtc);
    const nextTropLon = getTropicalLongitude(body, oneDayLater);
    const delta = ((nextTropLon - tropLon + 540) % 360) - 180;
    const isRetrograde = body !== Astronomy.Body.Sun && body !== Astronomy.Body.Moon && delta < 0;
    const sidLon = normalizeDeg(tropLon - ayanamsa);
    const signIndex = Math.floor(sidLon / 30) % 12;
    const nak = getNakshatraInfo(sidLon);
    const house = ((signIndex - ascSignIndex + 12) % 12) + 1;

    return {
      planet: name,
      sanskritName: sanskrit,
      longitude: Number(sidLon.toFixed(4)),
      sign: ZODIAC_SIGNS[signIndex] ?? 'Aries (Mesha)',
      signIndex,
      degreeInSign: Number((sidLon % 30).toFixed(2)),
      nakshatra: nak.name,
      pada: nak.pada,
      house,
      isRetrograde,
    };
  });

  const rahuTrop = calculateMeanLunarNodeLon(birthUtc);
  const rahuSid = normalizeDeg(rahuTrop - ayanamsa);
  const rahuSign = Math.floor(rahuSid / 30) % 12;
  const rahuNak = getNakshatraInfo(rahuSid);
  planets.push({
    planet: 'Rahu',
    sanskritName: 'Rahu',
    longitude: Number(rahuSid.toFixed(4)),
    sign: ZODIAC_SIGNS[rahuSign] ?? 'Aries (Mesha)',
    signIndex: rahuSign,
    degreeInSign: Number((rahuSid % 30).toFixed(2)),
    nakshatra: rahuNak.name,
    pada: rahuNak.pada,
    house: ((rahuSign - ascSignIndex + 12) % 12) + 1,
    isRetrograde: true,
  });

  const ketuSid = normalizeDeg(rahuSid + 180);
  const ketuSign = Math.floor(ketuSid / 30) % 12;
  const ketuNak = getNakshatraInfo(ketuSid);
  planets.push({
    planet: 'Ketu',
    sanskritName: 'Ketu',
    longitude: Number(ketuSid.toFixed(4)),
    sign: ZODIAC_SIGNS[ketuSign] ?? 'Aries (Mesha)',
    signIndex: ketuSign,
    degreeInSign: Number((ketuSid % 30).toFixed(2)),
    nakshatra: ketuNak.name,
    pada: ketuNak.pada,
    house: ((ketuSign - ascSignIndex + 12) % 12) + 1,
    isRetrograde: true,
  });

  const moon = planets.find((p) => p.planet === 'Moon')!;
  const sun = planets.find((p) => p.planet === 'Sun')!;
  const mars = planets.find((p) => p.planet === 'Mars')!;
  const moonNak = getNakshatraInfo(moon.longitude);

  // Vimshottari Mahadasha sequence from Moon Nakshatra
  const startSeqIndex = moonNak.index % 9;
  const firstDasha = DASHA_SEQUENCE[startSeqIndex]!;
  const remainingFraction = 1 - moonNak.fractionUsed;
  const now = new Date();
  let cursorMs = birthUtc.getTime();
  const dashas: DashaPeriod[] = [];

  for (let i = 0; i < 9; i++) {
    const entry = DASHA_SEQUENCE[(startSeqIndex + i) % 9]!;
    const durationYears = i === 0 ? entry.years * remainingFraction : entry.years;
    const endMs = cursorMs + durationYears * 365.2425 * 86400 * 1000;
    dashas.push({
      planet: entry.planet,
      startDate: new Date(cursorMs).toISOString().slice(0, 10),
      endDate: new Date(endMs).toISOString().slice(0, 10),
      durationYears: Number(durationYears.toFixed(2)),
      isCurrent: now.getTime() >= cursorMs && now.getTime() <= endMs,
    });
    cursorMs = endMs;
  }

  // Manglik Dosha check (Mars in 1, 2, 4, 7, 8, 12 from Lagna)
  const manglikHouses = [1, 2, 4, 7, 8, 12];
  const isManglik = manglikHouses.includes(mars.house);
  const manglikSeverity = !isManglik
    ? 'NONE'
    : [1, 7, 8].includes(mars.house)
      ? 'STRONG'
      : 'MILD';

  // Kaal Sarp check: all 7 classical planets fall on one hemisphere between Rahu and Ketu
  const classical = planets.slice(0, 7);
  const allCw = classical.every((p) => normalizeDeg(p.longitude - rahuSid) < 180);
  const allCcw = classical.every((p) => normalizeDeg(ketuSid - p.longitude) < 180);
  const kaalSarpPresent = allCw || allCcw;

  // Sade Sati based on current transiting Saturn vs natal Moon sign
  const saturnNowSid = normalizeDeg(
    getTropicalLongitude(Astronomy.Body.Saturn, now) - calculateLahiriAyanamsa(now),
  );
  const saturnNowSign = Math.floor(saturnNowSid / 30) % 12;
  const diffFromMoon = (saturnNowSign - moon.signIndex + 12) % 12;
  const sadeSatiActive = diffFromMoon === 11 || diffFromMoon === 0 || diffFromMoon === 1;
  const sadeSatiPhase =
    diffFromMoon === 11
      ? 'Rising (1st Phase)'
      : diffFromMoon === 0
        ? 'Peak (2nd Phase)'
        : diffFromMoon === 1
          ? 'Setting (3rd Phase)'
          : null;

  return {
    calculatedAt: new Date().toISOString(),
    ayanamsaName: 'Lahiri (Chitrapaksha)',
    ayanamsaDegrees: Number(ayanamsa.toFixed(4)),
    ascendant: {
      longitude: Number(ascSidereal.toFixed(4)),
      sign: ZODIAC_SIGNS[ascSignIndex] ?? 'Aries (Mesha)',
      signIndex: ascSignIndex,
      degreeInSign: Number((ascSidereal % 30).toFixed(2)),
      nakshatra: ascNak.name,
      pada: ascNak.pada,
    },
    moonSign: moon.sign,
    sunSign: sun.sign,
    nakshatra: moon.nakshatra,
    nakshatraPada: moon.pada,
    planets,
    dashas,
    doshas: {
      manglik: {
        present: isManglik,
        severity: manglikSeverity,
        reason: isManglik
          ? `Mars (Mangala) is placed in House ${mars.house} (${mars.sign}) from Ascendant.`
          : `Mars is in House ${mars.house} (${mars.sign}), outside Manglik positions.`,
      },
      kaalSarp: {
        present: kaalSarpPresent,
        type: kaalSarpPresent ? `Rahu-Ketu Axis (H${planets[7]!.house}-H${planets[8]!.house})` : null,
        reason: kaalSarpPresent
          ? 'All seven classical planets fall within one arc between Rahu and Ketu.'
          : 'Classical planets are distributed across both sides of the Rahu-Ketu nodal axis.',
      },
      sadeSati: {
        active: sadeSatiActive,
        phase: sadeSatiPhase,
      },
    },
    methodologyNote:
      'Computed via VSOP87/ELP2000 planetary ephemeris (astronomy-engine) with Lahiri Chitrapaksha Ayanamsa and Whole-Sign Vedic houses. First Dasha starts with ' +
      `${firstDasha.planet}.`,
  };
}

const RASHI_LORDS = [
  'Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury',
  'Venus', 'Mars', 'Jupiter', 'Saturn', 'Saturn', 'Jupiter',
] as const;

const VARNA_BY_SIGN = [2, 1, 0, 3, 2, 1, 0, 3, 2, 1, 0, 3]; // 3=Brahmin,2=Kshatriya,1=Vaishya,0=Shudra
const VARNA_NAMES = ['Shudra', 'Vaishya', 'Kshatriya', 'Brahmin'];
const GANA_BY_NAK = [
  0, 1, 2, 1, 0, 1, 0, 0, 2, 2, 1, 1, 0, 2, 0, 2, 0, 2, 2, 1, 1, 0, 2, 2, 1, 1, 0,
]; // 0=Deva,1=Manushya,2=Rakshasa
const GANA_NAMES = ['Deva', 'Manushya', 'Rakshasa'];
const NADI_BY_NAK = [
  0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2,
]; // 0=Adi,1=Madhya,2=Antya
const NADI_NAMES = ['Adi (Vata)', 'Madhya (Pitta)', 'Antya (Kapha)'];

export function calculateKundliMatching(boy: BirthInput, girl: BirthInput): KundliMatchingResult {
  const boyChart = calculateJanamKundli(boy);
  const girlChart = calculateJanamKundli(girl);

  const bMoon = boyChart.planets.find((p) => p.planet === 'Moon')!;
  const gMoon = girlChart.planets.find((p) => p.planet === 'Moon')!;
  const bNakIdx = NAKSHATRAS.indexOf(bMoon.nakshatra as (typeof NAKSHATRAS)[number]);
  const gNakIdx = NAKSHATRAS.indexOf(gMoon.nakshatra as (typeof NAKSHATRAS)[number]);

  // 1. Varna (1 pt)
  const bVarna = VARNA_BY_SIGN[bMoon.signIndex] ?? 0;
  const gVarna = VARNA_BY_SIGN[gMoon.signIndex] ?? 0;
  const varnaPts = bVarna >= gVarna ? 1 : 0;

  // 2. Vashya (2 pts)
  const vashyaPts = bMoon.signIndex === gMoon.signIndex ? 2 : Math.abs(bMoon.signIndex - gMoon.signIndex) <= 3 ? 1 : 0.5;

  // 3. Tara (3 pts)
  const taraCount = ((gNakIdx - bNakIdx + 27) % 27) % 9;
  const inauspiciousTara = [2, 4, 6].includes(taraCount);
  const taraPts = inauspiciousTara ? 1.5 : 3;

  // 4. Yoni (4 pts)
  const yoniDiff = Math.abs((bNakIdx % 14) - (gNakIdx % 14));
  const yoniPts = yoniDiff === 0 ? 4 : yoniDiff <= 3 ? 3 : yoniDiff <= 7 ? 2 : 1;

  // 5. Graha Maitri (5 pts)
  const bLord = RASHI_LORDS[bMoon.signIndex] ?? 'Sun';
  const gLord = RASHI_LORDS[gMoon.signIndex] ?? 'Moon';
  const maitriPts = bLord === gLord ? 5 : 4;

  // 6. Gana (6 pts)
  const bGana = GANA_BY_NAK[bNakIdx] ?? 0;
  const gGana = GANA_BY_NAK[gNakIdx] ?? 0;
  const ganaPts = bGana === gGana ? 6 : bGana !== 2 && gGana !== 2 ? 5 : 1;

  // 7. Bhakoot (7 pts)
  const rashiRel = ((gMoon.signIndex - bMoon.signIndex + 12) % 12) + 1;
  const bhakootDosha = [2, 5, 6, 8, 9, 12].includes(rashiRel);
  const bhakootPts = bhakootDosha ? 0 : 7;

  // 8. Nadi (8 pts)
  const bNadi = NADI_BY_NAK[bNakIdx] ?? 0;
  const gNadi = NADI_BY_NAK[gNakIdx] ?? 0;
  const nadiDosha = bNadi === gNadi;
  const nadiPts = nadiDosha ? 0 : 8;

  const breakdown: AshtakootItem[] = [
    {
      koot: 'Varna',
      maxPoints: 1,
      obtainedPoints: varnaPts,
      boyValue: VARNA_NAMES[bVarna] ?? 'Vaishya',
      girlValue: VARNA_NAMES[gVarna] ?? 'Vaishya',
      description: 'Spiritual temperament and ego harmony.',
    },
    {
      koot: 'Vashya',
      maxPoints: 2,
      obtainedPoints: vashyaPts,
      boyValue: bMoon.sign,
      girlValue: gMoon.sign,
      description: 'Mutual attraction and relational alignment.',
    },
    {
      koot: 'Tara',
      maxPoints: 3,
      obtainedPoints: taraPts,
      boyValue: bMoon.nakshatra,
      girlValue: gMoon.nakshatra,
      description: 'Destiny and longevity of partnership.',
    },
    {
      koot: 'Yoni',
      maxPoints: 4,
      obtainedPoints: yoniPts,
      boyValue: `Yoni-${(bNakIdx % 14) + 1}`,
      girlValue: `Yoni-${(gNakIdx % 14) + 1}`,
      description: 'Physical and biological compatibility.',
    },
    {
      koot: 'Graha Maitri',
      maxPoints: 5,
      obtainedPoints: maitriPts,
      boyValue: bLord,
      girlValue: gLord,
      description: 'Mental wavelength and Rashi lord friendship.',
    },
    {
      koot: 'Gana',
      maxPoints: 6,
      obtainedPoints: ganaPts,
      boyValue: GANA_NAMES[bGana] ?? 'Deva',
      girlValue: GANA_NAMES[gGana] ?? 'Deva',
      description: 'Behavioral nature and emotional temperament.',
    },
    {
      koot: 'Bhakoot',
      maxPoints: 7,
      obtainedPoints: bhakootPts,
      boyValue: bMoon.sign,
      girlValue: gMoon.sign,
      description: 'Emotional growth, family prosperity, and 1-7/6-8 Rashi spacing.',
    },
    {
      koot: 'Nadi',
      maxPoints: 8,
      obtainedPoints: nadiPts,
      boyValue: NADI_NAMES[bNadi] ?? 'Adi',
      girlValue: NADI_NAMES[gNadi] ?? 'Madhya',
      description: 'Genetic vitality and progeny wellness.',
    },
  ];

  const totalPoints = Number(breakdown.reduce((acc, item) => acc + item.obtainedPoints, 0).toFixed(1));
  const verdict =
    totalPoints >= 28
      ? 'Uttam Milan (Highly Auspicious Match)'
      : totalPoints >= 18
        ? 'Madhyam Milan (Compatible Match)'
        : 'Needs Acharya Review & Remedies';

  return {
    totalPoints,
    maxPoints: 36,
    verdict,
    nadiDosha,
    bhakootDosha,
    manglikCompatible: boyChart.doshas.manglik.present === girlChart.doshas.manglik.present,
    breakdown,
    methodologyNote:
      'Ashtakoot Guna Milan computed directly from sidereal Moon Rashi and Nakshatra positions of both charts.',
  };
}

function formatTimeIst(date: Date | null): string {
  if (!date) return '06:00 AM';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

export function calculateDailyPanchang(
  dateIso: string,
  location = 'Varanasi, India',
  latitude = 25.3176,
  longitude = 82.9739,
): PanchangResult {
  const [y, m, d] = dateIso.split('-').map(Number);
  const noonUtc = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, 6, 30, 0));
  const observer = new Astronomy.Observer(latitude, longitude, 80);

  const sunriseEvt = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, +1, noonUtc, -1);
  const sunsetEvt = Astronomy.SearchRiseSet(Astronomy.Body.Sun, observer, -1, noonUtc, +1);
  const moonriseEvt = Astronomy.SearchRiseSet(Astronomy.Body.Moon, observer, +1, noonUtc, +1);

  const sunLon = Astronomy.SunPosition(noonUtc).elon;
  const moonLon = Astronomy.EclipticGeoMoon(noonUtc).lon;
  const ayanamsa = calculateLahiriAyanamsa(noonUtc);

  const sunSid = normalizeDeg(sunLon - ayanamsa);
  const moonSid = normalizeDeg(moonLon - ayanamsa);

  const elongation = normalizeDeg(moonLon - sunLon);
  const tithiIdx = Math.floor(elongation / 12) % 30;
  const tithiRemaining = Number((((12 - (elongation % 12)) / 12) * 100).toFixed(1));
  const paksha = tithiIdx < 15 ? 'Shukla' : 'Krishna';

  const moonNak = getNakshatraInfo(moonSid);
  const yogaIdx = Math.floor(normalizeDeg(sunSid + moonSid) / (360 / 27)) % 27;
  const karanaIdx = Math.floor(elongation / 6) % 11;

  const sunriseDate = sunriseEvt?.date ?? new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, 0, 30));
  const sunsetDate = sunsetEvt?.date ?? new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12, 30));
  const dayDurationMs = Math.max(8 * 3600000, sunsetDate.getTime() - sunriseDate.getTime());
  const octantMs = dayDurationMs / 8;

  // Traditional weekday 1/8th Rahu Kaal index (0=Sun..6=Sat)
  const weekday = noonUtc.getUTCDay();
  const rahuOctant = [7, 1, 6, 4, 5, 3, 2][weekday] ?? 1;
  const yamaOctant = [4, 3, 2, 1, 0, 6, 5][weekday] ?? 3;

  const rahuStart = new Date(sunriseDate.getTime() + rahuOctant * octantMs);
  const rahuEnd = new Date(rahuStart.getTime() + octantMs);
  const yamaStart = new Date(sunriseDate.getTime() + yamaOctant * octantMs);
  const yamaEnd = new Date(yamaStart.getTime() + octantMs);

  const solarNoon = new Date((sunriseDate.getTime() + sunsetDate.getTime()) / 2);
  const abhijitStart = new Date(solarNoon.getTime() - 24 * 60000);
  const abhijitEnd = new Date(solarNoon.getTime() + 24 * 60000);

  const nakLords = [
    'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury',
  ];

  return {
    date: dateIso,
    location,
    sunrise: formatTimeIst(sunriseDate),
    sunset: formatTimeIst(sunsetDate),
    moonrise: formatTimeIst(moonriseEvt?.date ?? null),
    tithi: {
      name: TITHI_NAMES[tithiIdx] ?? 'Pratipada',
      paksha,
      percentRemaining: tithiRemaining,
    },
    nakshatra: {
      name: moonNak.name,
      lord: nakLords[moonNak.index % 9] ?? 'Moon',
      pada: moonNak.pada,
    },
    yoga: { name: YOGA_NAMES[yogaIdx] ?? 'Siddha' },
    karana: { name: KARANA_NAMES[karanaIdx] ?? 'Bava' },
    rahuKaal: { start: formatTimeIst(rahuStart), end: formatTimeIst(rahuEnd) },
    yamaganda: { start: formatTimeIst(yamaStart), end: formatTimeIst(yamaEnd) },
    abhijitMuhurat: { start: formatTimeIst(abhijitStart), end: formatTimeIst(abhijitEnd) },
    shubhChoghadiya: [
      {
        name: 'Amrit',
        start: formatTimeIst(sunriseDate),
        end: formatTimeIst(new Date(sunriseDate.getTime() + octantMs)),
        quality: 'Best',
      },
      {
        name: 'Shubh',
        start: formatTimeIst(new Date(sunriseDate.getTime() + 2 * octantMs)),
        end: formatTimeIst(new Date(sunriseDate.getTime() + 3 * octantMs)),
        quality: 'Good',
      },
      {
        name: 'Labh',
        start: formatTimeIst(new Date(sunriseDate.getTime() + 5 * octantMs)),
        end: formatTimeIst(new Date(sunriseDate.getTime() + 6 * octantMs)),
        quality: 'Good',
      },
    ],
  };
}

export function calculateLoveCompatibility(
  nameOne: string,
  birthDateOne: string,
  nameTwo: string,
  birthDateTwo: string,
): {
  overallScore: number;
  emotionalHarmony: number;
  communicationScore: number;
  longTermStability: number;
  lifePathOne: number;
  lifePathTwo: number;
  methodologyNote: string;
} {
  const lifePath = (dateStr: string): number => {
    const digits = dateStr.replace(/\D/g, '').split('').map(Number);
    let sum = digits.reduce((a, b) => a + b, 0);
    while (sum > 9 && sum !== 11 && sum !== 22) {
      sum = String(sum).split('').map(Number).reduce((a, b) => a + b, 0);
    }
    return sum || 1;
  };

  const nameVib = (name: string): number => {
    const clean = name.toUpperCase().replace(/[^A-Z]/g, '');
    const total = clean.split('').reduce((acc, ch) => acc + ((ch.charCodeAt(0) - 64) % 9 || 9), 0);
    return (total % 9) || 9;
  };

  const lp1 = lifePath(birthDateOne);
  const lp2 = lifePath(birthDateTwo);
  const nv1 = nameVib(nameOne);
  const nv2 = nameVib(nameTwo);

  const lpDiff = Math.abs((lp1 % 9) - (lp2 % 9));
  const nvDiff = Math.abs(nv1 - nv2);

  const emotionalHarmony = Math.max(58, Math.min(98, 92 - lpDiff * 4));
  const communicationScore = Math.max(60, Math.min(97, 94 - nvDiff * 3));
  const longTermStability = Math.max(62, Math.min(96, Math.round((emotionalHarmony + communicationScore) / 2)));
  const overallScore = Math.round((emotionalHarmony * 0.4 + communicationScore * 0.3 + longTermStability * 0.3));

  return {
    overallScore,
    emotionalHarmony,
    communicationScore,
    longTermStability,
    lifePathOne: lp1,
    lifePathTwo: lp2,
    methodologyNote:
      'Calculated from Chaldean/Pythagorean name vibration numbers and birth-date Mulank/Bhagyank Life Path resonance.',
  };
}

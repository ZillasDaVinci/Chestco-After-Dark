export interface ChesterCountySkySchedule {
  sunriseLabel: string;
  sunsetLabel: string;
  civilDuskLabel: string;
  astronomicalDarkLabel: string;
  isAfterDarkNow: boolean;
  darkSkyRating: string;
}

export interface MoonPhaseInfo {
  phaseName:
    | 'New Moon'
    | 'Waxing Crescent'
    | 'First Quarter'
    | 'Waxing Gibbous'
    | 'Full Moon'
    | 'Waning Gibbous'
    | 'Last Quarter'
    | 'Waning Crescent';
  /** 0 = New Moon, 0.25 = First Quarter, 0.5 = Full Moon, 0.75 = Last Quarter */
  phaseFraction: number;
  /** 0–100 rounded integer */
  illuminationPct: number;
  /** Age of current lunar cycle in days (0 – 29.53) */
  ageDays: number;
  isWaxing: boolean;
  daysToFullMoon: number;
  nextFullMoonLabel: string;
  daysToNewMoon: number;
  nextNewMoonLabel: string;
  fieldNote: string;
  chesterDateLabel: string;
  sky: ChesterCountySkySchedule;
}

// Synodic lunar month (mean time between new moons) in days
const SYNODIC_MONTH = 29.53058867;
// Reference astronomical New Moon: Jan 6, 2000 18:14 UTC (Jean Meeus reference epoch)
const KNOWN_NEW_MOON_UTC = Date.UTC(2000, 0, 6, 18, 14, 0);
const MS_PER_DAY = 86_400_000;

// West Chester, Chester County, Pennsylvania coordinates
const CHESTER_LAT_DEG = 39.9607;
const CHESTER_LNG_DEG = -75.6055;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Computes UTC Date for a given solar depression/altitude angle (in degrees, negative below horizon)
 * for Chester County, PA using the NOAA solar equation approximation.
 */
function computeSolarEventUtc(
  year: number,
  month: number,
  day: number,
  altitudeDeg: number,
  isRise: boolean
): Date | null {
  // Day of year (1..366)
  const startOfYear = Date.UTC(year, 0, 1);
  const noonUtc = Date.UTC(year, month - 1, day, 12, 0, 0);
  const dayOfYear = Math.floor((noonUtc - startOfYear) / MS_PER_DAY) + 1;

  // Fractional year (radians)
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);

  // Equation of time (minutes)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Solar declination angle (radians)
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = CHESTER_LAT_DEG * DEG2RAD;
  const zenithRad = (90 - altitudeDeg) * DEG2RAD;

  const cosHourAngle =
    Math.cos(zenithRad) / (Math.cos(latRad) * Math.cos(decl)) - Math.tan(latRad) * Math.tan(decl);

  if (cosHourAngle < -1 || cosHourAngle > 1) return null;

  const haDeg = Math.acos(cosHourAngle) * RAD2DEG;
  const signedHa = isRise ? haDeg : -haDeg;
  // Solar event time in UTC minutes from midnight UTC
  const utcMinutes = 720 - 4 * (CHESTER_LNG_DEG + signedHa) - eqTime;

  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0) + Math.round(utcMinutes * 60_000));
}

function formatChesterTime(dt: Date | null): string {
  if (!dt) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  }).format(dt);
}

export function getChesterCountySkySchedule(
  date: Date = new Date(),
  illuminationPct = 50
): ChesterCountySkySchedule {
  // Resolve today's calendar Y-M-D in Chester County (America/New_York)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value || date.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || date.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || date.getUTCDate());

  const sunrise = computeSolarEventUtc(year, month, day, -0.833, true);
  const sunset = computeSolarEventUtc(year, month, day, -0.833, false);
  const civilDusk = computeSolarEventUtc(year, month, day, -6, false);
  const astroDark = computeSolarEventUtc(year, month, day, -15, false);

  const nowMs = date.getTime();
  const isAfterDarkNow =
    Boolean(sunrise && nowMs < sunrise.getTime()) ||
    Boolean(civilDusk && nowMs >= civilDusk.getTime());

  let darkSkyRating: string;
  if (illuminationPct <= 18) {
    darkSkyRating = 'Peak Dark Sky';
  } else if (illuminationPct <= 45) {
    darkSkyRating = 'Low Lunar Glow';
  } else if (illuminationPct <= 78) {
    darkSkyRating = 'Moderate Moonlight';
  } else {
    darkSkyRating = 'Bright Moonlit Sky';
  }

  return {
    sunriseLabel: formatChesterTime(sunrise),
    sunsetLabel: formatChesterTime(sunset),
    civilDuskLabel: formatChesterTime(civilDusk),
    astronomicalDarkLabel: formatChesterTime(astroDark),
    isAfterDarkNow,
    darkSkyRating,
  };
}

export function getChesterCountyMoonPhase(date: Date = new Date()): MoonPhaseInfo {
  const daysSinceRef = (date.getTime() - KNOWN_NEW_MOON_UTC) / MS_PER_DAY;
  const rawCycles = daysSinceRef / SYNODIC_MONTH;
  const phaseFraction = ((rawCycles % 1) + 1) % 1;
  const ageDays = phaseFraction * SYNODIC_MONTH;

  // Illumination fraction = (1 - cos(2 * pi * phase)) / 2
  const illumination = (1 - Math.cos(2 * Math.PI * phaseFraction)) / 2;
  const illuminationPct = Math.round(illumination * 100);
  const isWaxing = phaseFraction < 0.5;

  let phaseName: MoonPhaseInfo['phaseName'];
  if (phaseFraction < 0.03 || phaseFraction >= 0.97) {
    phaseName = 'New Moon';
  } else if (phaseFraction < 0.22) {
    phaseName = 'Waxing Crescent';
  } else if (phaseFraction < 0.28) {
    phaseName = 'First Quarter';
  } else if (phaseFraction < 0.47) {
    phaseName = 'Waxing Gibbous';
  } else if (phaseFraction < 0.53) {
    phaseName = 'Full Moon';
  } else if (phaseFraction < 0.72) {
    phaseName = 'Waning Gibbous';
  } else if (phaseFraction < 0.78) {
    phaseName = 'Last Quarter';
  } else {
    phaseName = 'Waning Crescent';
  }

  const fullMoonAge = SYNODIC_MONTH / 2;
  const daysToFullMoon =
    ageDays <= fullMoonAge
      ? Math.max(0, Math.round(fullMoonAge - ageDays))
      : Math.round(SYNODIC_MONTH - ageDays + fullMoonAge);

  const nextFullDate = new Date(date.getTime() + daysToFullMoon * MS_PER_DAY);
  const nextFullMoonLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
  }).format(nextFullDate);

  const daysToNewMoon =
    phaseFraction < 0.03 || phaseFraction >= 0.97
      ? 0
      : Math.max(1, Math.round(SYNODIC_MONTH - ageDays));
  const nextNewDate = new Date(date.getTime() + daysToNewMoon * MS_PER_DAY);
  const nextNewMoonLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
  }).format(nextNewDate);

  const chesterDateLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);

  let fieldNote: string;
  if (illuminationPct <= 15) {
    fieldNote = 'Dark sky conditions — bring red-filter lamps; ideal for night-vision & thermal work.';
  } else if (illuminationPct <= 45) {
    fieldNote = 'Low lunar glow — crisp shadow contrast across open fields and wooded trails.';
  } else if (illuminationPct <= 80) {
    fieldNote = 'Moderate moonlight — natural silhouettes visible along ridgelines and stone walls.';
  } else {
    fieldNote = 'Bright lunar illumination — strong ambient visibility across Chester County sites.';
  }

  const sky = getChesterCountySkySchedule(date, illuminationPct);

  return {
    phaseName,
    phaseFraction,
    illuminationPct,
    ageDays: Number(ageDays.toFixed(1)),
    isWaxing,
    daysToFullMoon,
    nextFullMoonLabel,
    daysToNewMoon,
    nextNewMoonLabel,
    fieldNote,
    chesterDateLabel,
    sky,
  };
}

export interface LunarMilestone {
  type: 'New Moon' | 'First Quarter' | 'Full Moon' | 'Last Quarter';
  phaseFraction: number;
  dateIso: string;
  dateLabel: string;
  daysAway: number;
  folkloreName?: string;
}

const FULL_MOON_NAMES = [
  'Wolf Moon',
  'Snow Moon',
  'Worm Moon',
  'Pink Moon',
  'Flower Moon',
  'Strawberry Moon',
  'Buck Moon',
  'Sturgeon Moon',
  'Harvest Moon',
  "Hunter's Moon",
  'Beaver Moon',
  'Cold Moon',
] as const;

export function getTraditionalFullMoonName(date: Date): string {
  const monthStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'numeric',
  }).format(date);
  const idx = Math.max(0, Math.min(11, Number(monthStr) - 1));
  return FULL_MOON_NAMES[idx];
}

export function getUpcomingLunarMilestones(fromDate: Date = new Date(), count = 6): LunarMilestone[] {
  const daysSinceRef = (fromDate.getTime() - KNOWN_NEW_MOON_UTC) / MS_PER_DAY;
  const baseCycle = Math.floor(daysSinceRef / SYNODIC_MONTH);
  const targets: Array<{ offset: number; type: LunarMilestone['type'] }> = [
    { offset: 0, type: 'New Moon' },
    { offset: 0.25, type: 'First Quarter' },
    { offset: 0.5, type: 'Full Moon' },
    { offset: 0.75, type: 'Last Quarter' },
  ];

  const milestones: LunarMilestone[] = [];
  const startMs = fromDate.getTime();

  for (let c = baseCycle; c <= baseCycle + 3; c++) {
    for (const t of targets) {
      const targetDays = (c + t.offset) * SYNODIC_MONTH;
      const targetMs = KNOWN_NEW_MOON_UTC + targetDays * MS_PER_DAY;
      const diffDays = (targetMs - startMs) / MS_PER_DAY;
      if (diffDays >= -0.35) {
        const dt = new Date(targetMs);
        const dateLabel = new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/New_York',
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }).format(dt);
        milestones.push({
          type: t.type,
          phaseFraction: t.offset,
          dateIso: dt.toISOString().slice(0, 10),
          dateLabel,
          daysAway: Math.max(0, Math.round(diffDays)),
          ...(t.type === 'Full Moon' ? { folkloreName: getTraditionalFullMoonName(dt) } : {}),
        });
      }
    }
  }

  return milestones.slice(0, count);
}

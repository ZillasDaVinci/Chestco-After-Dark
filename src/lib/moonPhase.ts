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
  fieldNote: string;
  chesterDateLabel: string;
}

// Synodic lunar month (mean time between new moons) in days
const SYNODIC_MONTH = 29.53058867;
// Reference astronomical New Moon: Jan 6, 2000 18:14 UTC (Jean Meeus reference epoch)
const KNOWN_NEW_MOON_UTC = Date.UTC(2000, 0, 6, 18, 14, 0);
const MS_PER_DAY = 86_400_000;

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

  return {
    phaseName,
    phaseFraction,
    illuminationPct,
    ageDays: Number(ageDays.toFixed(1)),
    isWaxing,
    daysToFullMoon,
    nextFullMoonLabel,
    fieldNote,
    chesterDateLabel,
  };
}

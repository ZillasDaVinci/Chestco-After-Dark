/**
 * Formats ISO 3166-1 alpha-2 country codes and U.S. state/territory codes
 * into full English display names for administrator analytics views.
 */

const regionDisplayNames = (() => {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      return new Intl.DisplayNames(['en'], { type: 'region' });
    }
  } catch {
    // Fallback below if DisplayNames is unavailable in the runtime
  }
  return null;
})();

const COUNTRY_FALLBACK: Record<string, string> = {
  US: 'United States',
  CA: 'Canada',
  GB: 'United Kingdom',
  UK: 'United Kingdom',
  AU: 'Australia',
  DE: 'Germany',
  FR: 'France',
  IT: 'Italy',
  ES: 'Spain',
  NL: 'Netherlands',
  IE: 'Ireland',
  MX: 'Mexico',
  BR: 'Brazil',
  IN: 'India',
  JP: 'Japan',
  KR: 'South Korea',
  NZ: 'New Zealand',
  SE: 'Sweden',
  NO: 'Norway',
  PL: 'Poland',
};

const US_REGIONS: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
  PR: 'Puerto Rico',
  GU: 'Guam',
  VI: 'U.S. Virgin Islands',
  AS: 'American Samoa',
  MP: 'Northern Mariana Islands',
};

export function formatCountryName(raw?: string | null): string {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  if (!cleaned) return 'Unknown';
  const upper = cleaned.toUpperCase();
  if (/^[A-Z]{2}$/.test(upper)) {
    try {
      const resolved = regionDisplayNames?.of(upper);
      if (resolved && resolved !== upper) return resolved;
    } catch {
      // Ignore invalid region code
    }
    return COUNTRY_FALLBACK[upper] || upper;
  }
  return cleaned;
}

export function formatRegionName(raw?: string | null): string {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  if (!cleaned) return 'Unknown';
  const upper = cleaned.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(US_REGIONS, upper)) {
    return US_REGIONS[upper];
  }
  return cleaned;
}

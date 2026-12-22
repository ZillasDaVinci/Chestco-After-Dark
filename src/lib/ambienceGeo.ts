import { formatCountryName, formatRegionName } from './geoNames.ts';

const milestones = {
  ambience_listen: 'plays',
  ambience_asmr: 'asmr',
  ambience_deep: 'deep',
} as const;

export type ListenerMetric = {
  event: keyof typeof milestones;
  dimension: string;
  count: number;
};
export type ListenerArea = {
  code: string;
  name: string;
  plays: number;
  asmr: number;
  deep: number;
};

// US-PA contributes to both United States and Pennsylvania. Country and
// state totals are separate views of the same sessions and are never added.
export function listenerLocations(metrics: ListenerMetric[]) {
  const countries = new Map<string, ListenerArea>();
  const states = new Map<string, ListenerArea>();
  const add = (table: Map<string, ListenerArea>, code: string, row: ListenerMetric) => {
    let area = table.get(code);
    if (!area) {
      const name = code === 'Unknown' ? 'Unknown' :
        table === countries ? formatCountryName(code) : formatRegionName(code);
      area = { code, name, plays: 0, asmr: 0, deep: 0 };
      table.set(code, area);
    }
    area[milestones[row.event]] += row.count;
  };
  for (const row of metrics) {
    if (!row || !Object.hasOwn(milestones, row.event) || !Number.isSafeInteger(row.count) ||
        row.count <= 0 || typeof row.dimension !== 'string' ||
        !/^(?:[A-Z]{2}|US-[A-Z]{2}|Unknown)$/.test(row.dimension)) continue;
    const [country, state] = row.dimension.split('-');
    add(countries, country, row);
    if (country === 'US') add(states, state || 'Unknown', row);
  }
  const rank = (areas: Map<string, ListenerArea>) => [...areas.values()].sort((a, b) =>
    b.asmr - a.asmr || b.deep - a.deep || b.plays - a.plays || a.name.localeCompare(b.name));
  return { countries: rank(countries), states: rank(states) };
}

export function listenerLocationCsv(range: string, report: ReturnType<typeof listenerLocations>) {
  const rows: (string | number)[][] = [];
  for (const [kind, areas] of [['country', report.countries], ['us_state', report.states]] as const) {
    for (const area of areas) {
      rows.push(
        [range, kind + '_listening_10s', area.name, area.plays],
        [range, kind + '_asmr_3m', area.name, area.asmr],
        [range, kind + '_deep_asmr_10m', area.name, area.deep],
      );
    }
  }
  return rows;
}

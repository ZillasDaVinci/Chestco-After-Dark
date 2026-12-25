import type { CaseFile } from '../types';

export interface VerifiedDirectionInfo {
  /** Official street address or exact landmark entrance for navigation apps */
  address: string;
  /** Place query string passed to Google/Apple Maps for pinpoint entrance routing */
  mapsQuery: string;
  /** Verified WGS84 latitude */
  lat: number;
  /** Verified WGS84 longitude */
  lng: number;
  /** Concise evening / parking / access guidance for drivers */
  caution: string;
}

/**
 * Verified street addresses, exact GPS coordinates, and night-drive cautions
 * strictly for Public and By Appointment Chester County sites.
 *
 * Private Property, Restricted (e.g. Pennhurst, Duffy's Cut, Embreeville,
 * Warwick Furnace), and Unknown-location cases are intentionally excluded
 * so turn-by-turn directions never send drivers onto private land or tracks.
 */
export const VERIFIED_DIRECTIONS: Record<string, VerifiedDirectionInfo> = {
  'cada-0001': {
    address: 'Monument Ave & Wayne Ave, Malvern, PA 19355',
    mapsQuery: 'Paoli Battlefield Historical Park, Monument Ave & Wayne Ave, Malvern, PA 19355',
    lat: 40.0303,
    lng: -75.5158,
    caution: 'Public memorial park; grounds close at dusk. Respect neighborhood street parking.',
  },
  'cada-0002': {
    address: '133 Phoenixville Pike, Malvern, PA 19355',
    mapsQuery: 'Battle of the Clouds Park, 133 Phoenixville Pike, Malvern, PA 19355',
    lat: 40.0448,
    lng: -75.5744,
    caution: 'Public township park open dawn to dusk; observe East Whiteland posted park hours.',
  },
  'cada-0005': {
    address: '9 Old Lancaster Rd, Malvern, PA 19355',
    mapsQuery: 'General Warren, 9 Old Lancaster Rd, Malvern, PA 19355',
    lat: 40.0428,
    lng: -75.5245,
    caution: 'Active historic restaurant & inn with on-site lot; public dining hours apply.',
  },
  'cada-0006': {
    address: '3512 Strasburg Rd, Coatesville, PA 19320',
    mapsQuery: 'Stottsville Inn, 3512 Strasburg Rd, Coatesville, PA 19320',
    lat: 39.9596,
    lng: -75.8908,
    caution: 'Active tavern & inn along Strasburg Rd; respect patron parking and posted hours.',
  },
  'cada-0007': {
    address: '804 W Baltimore Pike, West Grove, PA 19390',
    mapsQuery: 'Red Rose Inn, 804 W Baltimore Pike, West Grove, PA 19390',
    lat: 39.8231,
    lng: -75.8697,
    caution: 'By Appointment / historic preservation site; view from public roadway unless scheduled.',
  },
  'cada-0008': {
    address: '2 S 3rd St, Oxford, PA 19363',
    mapsQuery: 'Octoraro Hotel & Tavern, 2 S 3rd St, Oxford, PA 19363',
    lat: 39.7852,
    lng: -75.9754,
    caution: 'Downtown Oxford historic tavern; metered/street parking on S. 3rd St & Market St.',
  },
  'cada-0009': {
    address: '400 Sharpless Rd, Landenberg, PA 19350',
    mapsQuery: 'London Tract Baptist Church, 400 Sharpless Rd, Landenberg, PA 19350',
    lat: 39.7463,
    lng: -75.7751,
    caution: 'Active historic churchyard inside White Clay Creek Preserve; dusk-to-dawn restrictions apply.',
  },
  'cada-0012': {
    address: 'Valley Creek Rd & Boot Rd, Downingtown, PA 19335',
    mapsQuery: 'Twin Tunnels, Valley Creek Rd, Downingtown, PA 19335',
    lat: 40.015,
    lng: -75.698,
    caution: 'Narrow active roadway beneath rail arches — drive-through only; never stop inside tunnels or climb rail embankment.',
  },
  'cada-0013': {
    address: '28 W Market St, West Chester, PA 19382',
    mapsQuery: '28 W Market St, West Chester, PA 19382',
    lat: 39.9592,
    lng: -75.6051,
    caution: 'Public borough sidewalk & courthouse square; municipal garages available nearby.',
  },
  'cada-0014': {
    address: '700 S High St, West Chester, PA 19383',
    mapsQuery: 'Philips Memorial Building, 700 S High St, West Chester, PA 19383',
    lat: 39.9524,
    lng: -75.5981,
    caution: 'West Chester University campus; exterior walkways public, interior requires campus hours/events.',
  },
  'cada-0015': {
    address: '227 Bridge St, Phoenixville, PA 19460',
    mapsQuery: 'The Colonial Theatre, 227 Bridge St, Phoenixville, PA 19460',
    lat: 40.1341,
    lng: -75.5175,
    caution: 'Active historic theatre on Bridge St; use Phoenixville municipal lots on Main/Prospect.',
  },
  'cada-0016': {
    address: '1685 Art School Rd, Chester Springs, PA 19425',
    mapsQuery: 'Historic Yellow Springs, 1685 Art School Rd, Chester Springs, PA 19425',
    lat: 40.0681,
    lng: -75.6172,
    caution: 'Public historic village grounds; daylight/event hours for buildings, quiet village roads at night.',
  },
  'cada-0017': {
    address: '1491 Baltimore Pike, Chadds Ford, PA 19317',
    mapsQuery: 'Brandywine Battlefield Park, 1491 Baltimore Pike, Chadds Ford, PA 19317',
    lat: 39.8738,
    lng: -75.5782,
    caution: 'Public state historic park; park gates close at sunset — verify evening tour dates.',
  },
  'cada-0018': {
    address: '1390 Old Wilmington Pike, West Chester, PA 19382',
    mapsQuery: '1390 Old Wilmington Pike, West Chester, PA 19382',
    lat: 39.9003,
    lng: -75.5672,
    caution: 'Historic Dilworthtown crossroads; active hospitality venue & public roadway views.',
  },
  'cada-0019': {
    address: '3 E Gay St, West Chester, PA 19380',
    mapsQuery: '3 E Gay St, West Chester, PA 19380',
    lat: 39.961,
    lng: -75.6045,
    caution: 'Downtown West Chester Gay St corridor; walkable from Chestnut St or Bicentennial Garage.',
  },
  'cada-0020': {
    address: '10 E Gay St, West Chester, PA 19380',
    mapsQuery: 'Side Bar & Restaurant, 10 E Gay St, West Chester, PA 19380',
    lat: 39.9611,
    lng: -75.6047,
    caution: 'Active downtown restaurant & bar; steps from 3 E. Gay St and courthouse square.',
  },
  'cada-0022': {
    address: '50 S 1st Ave, Coatesville, PA 19320',
    mapsQuery: 'National Iron & Steel Heritage Museum, 50 S 1st Ave, Coatesville, PA 19320',
    lat: 39.9817,
    lng: -75.8236,
    caution: 'Museum campus open during scheduled hours; exterior historic mansions viewable from public streets.',
  },
  'cada-0024': {
    address: '1300 W Strasburg Rd, West Chester, PA 19382',
    mapsQuery: 'Marshallton Historic District, 1300 W Strasburg Rd, West Chester, PA 19382',
    lat: 39.9501,
    lng: -75.6771,
    caution: 'Historic village center along W. Strasburg Rd; active taverns & residential homes — stay on public roads.',
  },
  'cada-0026': {
    address: 'Rapps Dam Rd, Phoenixville, PA 19460',
    mapsQuery: 'Rapps Dam Covered Bridge, Rapps Dam Rd, Phoenixville, PA 19460',
    lat: 40.1382,
    lng: -75.5529,
    caution: 'Single-lane historic covered bridge over French Creek; drive slowly and do not block bridge approaches.',
  },
  'cada-0027': {
    address: 'Yellow Springs Rd, Valley Forge, PA 19481',
    mapsQuery: 'Knox Covered Bridge, Valley Forge National Historical Park, PA',
    lat: 40.0861,
    lng: -75.4542,
    caution: 'Located inside Valley Forge NHP; park closes 30 minutes after sunset — plan as a dusk start.',
  },
  'cada-0029': {
    address: '2049 Waynesborough Rd, Paoli, PA 19301',
    mapsQuery: 'Historic Waynesborough, 2049 Waynesborough Rd, Paoli, PA 19301',
    lat: 40.0319,
    lng: -75.4739,
    caution: 'By Appointment house museum; gated grounds after hours — reserve tours via Philadelphia Society for Preservation of Landmarks.',
  },
  'cada-0030': {
    address: '3471 St Peters Rd, St Peters, PA 19470',
    mapsQuery: 'St. Peters Village, 3471 St Peters Rd, St Peters, PA 19470',
    lat: 40.18,
    lng: -75.7308,
    caution: 'Historic village along French Creek; limited evening lighting and narrow winding rural roads.',
  },
  'cada-0031': {
    address: '693 E Lincoln Hwy, Exton, PA 19341',
    mapsQuery: 'The Ship Inn, 693 E Lincoln Hwy, Exton, PA 19341',
    lat: 40.0334,
    lng: -75.6025,
    caution: 'Historic tavern site right on US-30 (E. Lincoln Hwy); watch fast traffic when turning in.',
  },
  'cada-0033': {
    address: '100 S Brandywine St, West Chester, PA 19382',
    mapsQuery: 'Everhart Park, 100 S Brandywine St, West Chester, PA 19382',
    lat: 39.9537,
    lng: -75.612,
    caution: 'Public borough park; West Chester parks close after dusk — respect posted municipal signs.',
  },
  'cada-0034': {
    address: '253 Paoli Pike, Malvern, PA 19355',
    mapsQuery: '253 Paoli Pike, Malvern, PA 19355',
    lat: 40.0258,
    lng: -75.5071,
    caution: 'Folklore corridor along Paoli Pike near the historic marker; observe safely from public roadside pull-offs.',
  },
  'cada-0035': {
    address: '263 Hoffecker Rd, Phoenixville, PA 19460',
    mapsQuery: 'Seven Stars Inn, 263 Hoffecker Rd, Phoenixville, PA 19460',
    lat: 40.1639,
    lng: -75.5964,
    caution: 'Active historic dining inn on Hoffecker Rd & Route 23; private patron lot during business hours.',
  },
  'cada-0036': {
    address: '183 2nd Ave, Phoenixville, PA 19460',
    mapsQuery: 'Phoenixville Public Library, 183 2nd Ave, Phoenixville, PA 19460',
    lat: 40.13,
    lng: -75.5183,
    caution: 'Public Carnegie library building; interior open during library hours, exterior viewable from sidewalk.',
  },
  'cada-0037': {
    address: '1245 Birmingham Rd, West Chester, PA 19382',
    mapsQuery: 'Birmingham Friends Meetinghouse, 1245 Birmingham Rd, West Chester, PA 19382',
    lat: 39.9056,
    lng: -75.595,
    caution: 'Active Quaker meetinghouse & burial ground; quiet respect required and daylight viewing recommended.',
  },
  'cada-0039': {
    address: '123 Pottstown Pike, Chester Springs, PA 19425',
    mapsQuery: 'Eagle Tavern, 123 Pottstown Pike, Chester Springs, PA 19425',
    lat: 40.0772,
    lng: -75.6875,
    caution: 'Historic crossroads tavern at Route 100 & Little Conestoga Rd; active commercial site.',
  },
  'cada-0040': {
    address: '200 E Marshall St, West Chester, PA 19380',
    mapsQuery: 'Marshall Square Park, 200 E Marshall St, West Chester, PA 19380',
    lat: 39.9632,
    lng: -75.5997,
    caution: 'Historic Victorian borough park; street parking along E. Marshall St, park closes at dusk.',
  },
  'cada-0042': {
    address: 'Ramsey Hall, West Chester University, West Chester, PA 19383',
    mapsQuery: 'Ramsey Hall, West Chester University, West Chester, PA 19383',
    lat: 39.9533,
    lng: -75.5967,
    caution: 'Active university residence hall — exterior campus sidewalks only; never enter student housing.',
  },
  'cada-0043': {
    address: '150 University Ave, West Chester, PA 19383',
    mapsQuery: 'Hollinger Field House, 150 University Ave, West Chester, PA 19383',
    lat: 39.9517,
    lng: -75.6011,
    caution: 'West Chester University athletics landmark; exterior open on campus walkways, interior event-only.',
  },
  'cada-0044': {
    address: '4690 Horseshoe Pike, Honey Brook, PA 19344',
    mapsQuery: 'Waynebrook Inn, 4690 Horseshoe Pike, Honey Brook, PA 19344',
    lat: 40.0886,
    lng: -75.9108,
    caution: 'Historic inn along Route 322 in western Chester County; confirm current dining/inn hours before stopping.',
  },
  'cada-0045': {
    address: '1042 Pottstown Pike, West Chester, PA 19380',
    mapsQuery: 'Oaklands Cemetery, 1042 Pottstown Pike, West Chester, PA 19380',
    lat: 39.98,
    lng: -75.6214,
    caution: 'Active historic cemetery; strictly open dawn to dusk — plan as your first twilight stop.',
  },
  'cada-0046': {
    address: '2475 St Peters Rd, Malvern, PA 19355',
    mapsQuery: "St. Peter's Church in the Great Valley, 2475 St Peters Rd, Malvern, PA 19355",
    lat: 40.0681,
    lng: -75.5258,
    caution: 'Active Episcopal churchyard & colonial burial ground; daylight/dusk visits only, quiet respect required.',
  },
  'cada-0047': {
    address: '1014 S Concord Rd, West Chester, PA 19382',
    mapsQuery: 'Oakbourne Mansion, 1014 S Concord Rd, West Chester, PA 19382',
    lat: 39.9412,
    lng: -75.5697,
    caution: 'Public Oakbourne Park grounds open dawn to dusk; mansion interior by scheduled rental or township event only.',
  },
  'cada-0049': {
    address: '1549 Coventryville Rd, Pottstown, PA 19465',
    mapsQuery: 'Coventryville Historic District, Coventryville Rd, Pottstown, PA 19465',
    lat: 40.1753,
    lng: -75.6542,
    caution: 'Historic village along narrow rural French Creek roads; stay on public roads and respect private residences.',
  },
  'cada-0050': {
    address: '1040 E Baltimore Pike, Kennett Square, PA 19348',
    mapsQuery: 'Old Kennett Meetinghouse, 1040 E Baltimore Pike, Kennett Square, PA 19348',
    lat: 39.8606,
    lng: -75.6611,
    caution: 'Historic Quaker meetinghouse & walled burial ground off Route 1; respectful daylight visits only.',
  },
  'cada-0051': {
    address: '5316 West Chester Pike, Newtown Square, PA 19073',
    mapsQuery: 'Okehocking Preserve, 5316 West Chester Pike, Newtown Square, PA 19073',
    lat: 39.9854,
    lng: -75.4793,
    caution: 'Public Okehocking Preserve trails open dawn to dusk; Historic Sugartown sits ~1 mile northwest at Boot & Sugartown Rds.',
  },
};

export interface CuratedRoadTripPreset {
  id: string;
  name: string;
  subtitle: string;
  stopIds: string[];
}

export const CURATED_ROAD_TRIPS: CuratedRoadTripPreset[] = [
  {
    id: 'west-chester-after-hours',
    name: 'West Chester Borough Loop',
    subtitle: 'Historic taverns, courthouse clock tower & Victorian park',
    stopIds: ['cada-0013', 'cada-0019', 'cada-0020', 'cada-0040', 'cada-0014'],
  },
  {
    id: 'revolutionary-shadows',
    name: 'Revolutionary Shadows Run',
    subtitle: 'Paoli Massacre grounds, General Warren & Valley Creek bridges',
    stopIds: ['cada-0001', 'cada-0005', 'cada-0046', 'cada-0016'],
  },
  {
    id: 'northern-iron-taverns',
    name: 'Northern Taverns & Covered Bridge',
    subtitle: 'Phoenixville theatre, Rapps Dam bridge, Seven Stars & St. Peters',
    stopIds: ['cada-0015', 'cada-0026', 'cada-0035', 'cada-0030'],
  },
  {
    id: 'brandywine-twilight',
    name: 'Brandywine & Southern Crossroads',
    subtitle: 'Battlefield hills, Dilworthtown Inn, Birmingham & Marshallton',
    stopIds: ['cada-0017', 'cada-0018', 'cada-0037', 'cada-0024'],
  },
];

/**
 * Only Public and By Appointment cases with verified street addresses are eligible
 * for turn-by-turn Haunted Road Trip driving itineraries.
 */
export function isRoadTripEligible(caseFile: CaseFile): boolean {
  if (caseFile.accessStatus !== 'Public' && caseFile.accessStatus !== 'By Appointment') {
    return false;
  }
  return Boolean(VERIFIED_DIRECTIONS[caseFile.id]);
}

export function getVerifiedDirection(caseFile: CaseFile): VerifiedDirectionInfo | null {
  return VERIFIED_DIRECTIONS[caseFile.id] ?? null;
}

/**
 * Great-circle Haversine distance in miles multiplied by a 1.28 Chester County
 * winding-road factor for realistic driving mileage estimates.
 */
export function estimateRoadMiles(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 3958.8; // Earth radius in miles
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const straightMiles = 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  return Math.max(0.1, straightMiles * 1.28);
}

/** Estimated evening drive minutes on Chester County secondary roads (~28 mph avg). */
export function estimateDriveMinutes(miles: number): number {
  return Math.max(2, Math.round((miles / 28) * 60));
}

/**
 * Orders 2–5 selected stops using nearest-neighbor optimization anchored at Stop #1
 * so drivers follow a logical, low-backtrack night route across Chester County.
 */
export function optimizeRoadTripOrder(stops: CaseFile[]): CaseFile[] {
  if (stops.length <= 2) return [...stops];
  const remaining = stops.slice(1);
  const ordered: CaseFile[] = [stops[0]];

  while (remaining.length > 0) {
    const current = ordered[ordered.length - 1];
    const currentPos = VERIFIED_DIRECTIONS[current.id] ?? current.coordinates;
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const candPos = VERIFIED_DIRECTIONS[candidate.id] ?? candidate.coordinates;
      if (!currentPos || !candPos) continue;
      const dist = estimateRoadMiles(currentPos, candPos);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return ordered;
}

/** Builds a Google Maps multi-stop driving itinerary URL using verified place queries. */
export function buildGoogleMapsRouteUrl(stops: CaseFile[]): string | null {
  const queries = stops
    .map((s) => VERIFIED_DIRECTIONS[s.id]?.mapsQuery)
    .filter((q): q is string => Boolean(q));
  if (queries.length < 2) return null;

  const origin = encodeURIComponent(queries[0]);
  const destination = encodeURIComponent(queries[queries.length - 1]);
  const middle = queries.slice(1, -1).map((q) => encodeURIComponent(q));

  let url = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=driving`;
  if (middle.length > 0) {
    url += `&waypoints=${middle.join('%7C')}`;
  }
  return url;
}

/** Builds a single-stop Google Maps search/directions link using verified street address. */
export function buildGoogleMapsStopUrl(caseFile: CaseFile): string | null {
  const verified = VERIFIED_DIRECTIONS[caseFile.id];
  if (verified) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(verified.mapsQuery)}`;
  }
  if (caseFile.coordinates) {
    return `https://www.google.com/maps/search/?api=1&query=${caseFile.coordinates.lat},${caseFile.coordinates.lng}`;
  }
  return null;
}

/** Builds a single-stop Apple Maps directions link using verified address + coordinates. */
export function buildAppleMapsStopUrl(caseFile: CaseFile): string | null {
  const verified = VERIFIED_DIRECTIONS[caseFile.id];
  if (!verified) return null;
  return `https://maps.apple.com/?daddr=${encodeURIComponent(verified.address)}&ll=${verified.lat},${verified.lng}&dirflg=d`;
}

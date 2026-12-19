export interface MunicipalityInfo {
  name: string;
  type: 'City' | 'Borough' | 'Township';
  region: 'Northern' | 'Central' | 'Western' | 'Southern' | 'Main Line / Eastern';
  historicVillages?: string[];
}

/**
 * Complete directory of all 73 municipalities of Chester County, Pennsylvania:
 * 1 City, 15 Boroughs, 57 Townships.
 */
export const CHESTER_COUNTY_MUNICIPALITIES: MunicipalityInfo[] = [
  // City (1)
  { name: 'Coatesville', type: 'City', region: 'Western', historicVillages: ['Lukens Historic District'] },

  // Boroughs (15)
  { name: 'Atglen', type: 'Borough', region: 'Western' },
  { name: 'Avondale', type: 'Borough', region: 'Southern' },
  { name: 'Downingtown', type: 'Borough', region: 'Central', historicVillages: ['Milltown'] },
  { name: 'Elverson', type: 'Borough', region: 'Northern' },
  { name: 'Honey Brook', type: 'Borough', region: 'Western' },
  { name: 'Kennett Square', type: 'Borough', region: 'Southern' },
  { name: 'Malvern', type: 'Borough', region: 'Main Line / Eastern', historicVillages: ['Paoli Memorial Grounds'] },
  { name: 'Modena', type: 'Borough', region: 'Western' },
  { name: 'Oxford', type: 'Borough', region: 'Southern' },
  { name: 'Parkesburg', type: 'Borough', region: 'Western' },
  { name: 'Phoenixville', type: 'Borough', region: 'Northern' },
  { name: 'South Coatesville', type: 'Borough', region: 'Western' },
  { name: 'Spring City', type: 'Borough', region: 'Northern' },
  { name: 'West Chester', type: 'Borough', region: 'Central', historicVillages: ['Turk\'s Head'] },
  { name: 'West Grove', type: 'Borough', region: 'Southern' },

  // Townships (57)
  { name: 'Birmingham Township', type: 'Township', region: 'Southern', historicVillages: ['Dilworthtown'] },
  { name: 'Caln Township', type: 'Township', region: 'Central', historicVillages: ['Thorndale'] },
  { name: 'Charlestown Township', type: 'Township', region: 'Main Line / Eastern', historicVillages: ['Charlestown Village'] },
  { name: 'East Bradford Township', type: 'Township', region: 'Central' },
  { name: 'East Brandywine Township', type: 'Township', region: 'Central', historicVillages: ['Guthriesville'] },
  { name: 'East Caln Township', type: 'Township', region: 'Central', historicVillages: ['Valley Creek / Twin Tunnels'] },
  { name: 'East Coventry Township', type: 'Township', region: 'Northern', historicVillages: ['Parker Ford'] },
  { name: 'East Fallowfield Township', type: 'Township', region: 'Western', historicVillages: ['Mortonville'] },
  { name: 'East Goshen Township', type: 'Township', region: 'Main Line / Eastern' },
  { name: 'East Marlborough Township', type: 'Township', region: 'Southern', historicVillages: ['Unionville', 'Longwood'] },
  { name: 'East Nantmeal Township', type: 'Township', region: 'Northern', historicVillages: ['Nantmeal Village'] },
  { name: 'East Nottingham Township', type: 'Township', region: 'Southern' },
  { name: 'East Pikeland Township', type: 'Township', region: 'Northern', historicVillages: ['Kimberton', 'Rapps Dam'] },
  { name: 'East Vincent Township', type: 'Township', region: 'Northern', historicVillages: ['Pennhurst Campus'] },
  { name: 'East Whiteland Township', type: 'Township', region: 'Main Line / Eastern', historicVillages: ['Immaculata', 'Frazer', 'Duffy\'s Cut'] },
  { name: 'Easttown Township', type: 'Township', region: 'Main Line / Eastern', historicVillages: ['Berwyn', 'Devon'] },
  { name: 'Elk Township', type: 'Township', region: 'Southern', historicVillages: ['Lewisville'] },
  { name: 'Franklin Township', type: 'Township', region: 'Southern', historicVillages: ['Kemblesville'] },
  { name: 'Highland Township', type: 'Township', region: 'Western', historicVillages: ['Gum Tree'] },
  { name: 'Honey Brook Township', type: 'Township', region: 'Western', historicVillages: ['Suplee'] },
  { name: 'Kennett Township', type: 'Township', region: 'Southern', historicVillages: ['Chadds Ford border', 'Hamorton'] },
  { name: 'London Britain Township', type: 'Township', region: 'Southern', historicVillages: ['Landenberg', 'London Tract'] },
  { name: 'London Grove Township', type: 'Township', region: 'Southern', historicVillages: ['Chatham'] },
  { name: 'Londonderry Township', type: 'Township', region: 'Southern', historicVillages: ['Daleville'] },
  { name: 'Lower Oxford Township', type: 'Township', region: 'Southern', historicVillages: ['Lincoln University'] },
  { name: 'New Garden Township', type: 'Township', region: 'Southern', historicVillages: ['Landenberg', 'Toughkenamon'] },
  { name: 'New London Township', type: 'Township', region: 'Southern' },
  { name: 'Newlin Township', type: 'Township', region: 'Western', historicVillages: ['Embreeville'] },
  { name: 'North Coventry Township', type: 'Township', region: 'Northern', historicVillages: ['Coventryville'] },
  { name: 'Penn Township', type: 'Township', region: 'Southern', historicVillages: ['Jennersville', 'Red Rose Inn'] },
  { name: 'Pennsbury Township', type: 'Township', region: 'Southern', historicVillages: ['Chadds Ford', 'Cossart'] },
  { name: 'Pocopson Township', type: 'Township', region: 'Southern', historicVillages: ['Pocopson', 'Northbrook'] },
  { name: 'Sadsbury Township', type: 'Township', region: 'Western', historicVillages: ['Stottsville', 'Sadsburyville'] },
  { name: 'Schuylkill Township', type: 'Township', region: 'Northern', historicVillages: ['Valley Forge border'] },
  { name: 'South Coventry Township', type: 'Township', region: 'Northern', historicVillages: ['Pughtown', 'Coventryville'] },
  { name: 'Thornbury Township', type: 'Township', region: 'Main Line / Eastern' },
  { name: 'Tredyffrin Township', type: 'Township', region: 'Main Line / Eastern', historicVillages: ['Paoli', 'Daylesford', 'Valley Forge'] },
  { name: 'Upper Oxford Township', type: 'Township', region: 'Southern', historicVillages: ['Russellville'] },
  { name: 'Upper Uwchlan Township', type: 'Township', region: 'Central', historicVillages: ['Byers', 'Eagle'] },
  { name: 'Uwchlan Township', type: 'Township', region: 'Central', historicVillages: ['Lionville', 'Exton area'] },
  { name: 'Valley Township', type: 'Township', region: 'Western', historicVillages: ['Wagontown'] },
  { name: 'Wallace Township', type: 'Township', region: 'Northern', historicVillages: ['Glenmoore'] },
  { name: 'Warwick Township', type: 'Township', region: 'Northern', historicVillages: ['Saint Peters Village', 'Knauertown'] },
  { name: 'West Bradford Township', type: 'Township', region: 'Central', historicVillages: ['Marshallton', 'Romansville'] },
  { name: 'West Brandywine Township', type: 'Township', region: 'Western', historicVillages: ['Cedar Knoll'] },
  { name: 'West Caln Township', type: 'Township', region: 'Western', historicVillages: ['Wagontown', 'Compass'] },
  { name: 'West Fallowfield Township', type: 'Township', region: 'Western', historicVillages: ['Cochranville'] },
  { name: 'West Goshen Township', type: 'Township', region: 'Central' },
  { name: 'West Marlborough Township', type: 'Township', region: 'Southern', historicVillages: ['Doe Run', 'London Grove'] },
  { name: 'West Nantmeal Township', type: 'Township', region: 'Northern', historicVillages: ['Loag'] },
  { name: 'West Nottingham Township', type: 'Township', region: 'Southern', historicVillages: ['Nottingham'] },
  { name: 'West Pikeland Township', type: 'Township', region: 'Northern', historicVillages: ['Chester Springs', 'Yellow Springs'] },
  { name: 'West Sadsbury Township', type: 'Township', region: 'Western' },
  { name: 'West Vincent Township', type: 'Township', region: 'Northern', historicVillages: ['Birchrunville', 'Ludwigs Corner'] },
  { name: 'West Whiteland Township', type: 'Township', region: 'Central', historicVillages: ['Exton', 'Whitford'] },
  { name: 'Westtown Township', type: 'Township', region: 'Main Line / Eastern', historicVillages: ['Westtown', 'Oakbourne'] },
  { name: 'Willistown Township', type: 'Township', region: 'Main Line / Eastern', historicVillages: ['Sugartown', 'Paoli'] },
];

export const ALL_MUNICIPALITY_NAMES = CHESTER_COUNTY_MUNICIPALITIES.map((m) => m.name);

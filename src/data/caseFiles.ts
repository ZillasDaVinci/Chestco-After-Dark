import { CaseFile } from '../types';
import { ADDITIONAL_CASE_FILES } from './additionalCaseFiles';
import { CASE_ARTWORK } from './archiveMedia';
import { withBase } from '../lib/assets';

/**
 * Curated, source-grounded Chestco. After Dark launch archive.
 * Every historical fact, date, NRHP citation, and folklore reference derives from verifiable
 * institutional, historical society, or published regional records.
 * Unverified claims, disputed lore, and debunked urban legends are explicitly separated.
 */
const BASE_CASE_FILES: CaseFile[] = [
  {
    id: 'cada-0001',
    caseNumber: 'CADA-0001',
    title: 'Paoli Battlefield & Memorial Grounds',
    alternateNames: ['Battle of Paoli', 'Paoli Massacre Site', 'Paoli Parade Grounds'],
    municipality: 'Malvern',
    historicVillage: 'Paoli Memorial Grounds',
    category: 'Haunted Locations',
    subcategory: 'Battlefield',
    historicalPeriod: '1777 — Revolutionary War',
    earliestDocumentedAccount: '1777 (Military dispatches & court-martial records)',
    currentStatus: 'Preserved Public Historical Park',
    accessStatus: 'Public',
    accessNote: 'Open to the public during posted park hours. Adjacent Paoli Memorial Grounds house the 1817 burial monument.',
    classifications: ['Historically Documented', 'Published Folklore'],
    workflowStage: 'Published',
    dateAdded: '2026-10-12',
    dateLastReviewed: '2026-12-01',
    featured: true,
    tiktokUrl: 'https://www.tiktok.com/@chestcoafterdark/video/7691673661970844959',
    coordinates: { lat: 40.0303, lng: -75.5158, approximate: false },
    summary:
      'Site of the midnight bayonet assault on September 20–21, 1777, during the Philadelphia Campaign, when British Major General Charles Grey led a silent surprise attack against Brigadier General Anthony Wayne’s Continental division. Over fifty American soldiers were killed and buried in a mass grave marked in 1817.',
    historicalRecord: {
      constructionDate: 'Monument erected 1817; granite obelisk added 1877',
      originalPurpose: 'Continental Army bivouac guarding the approach to Philadelphia',
      formerOwners: 'Paoli Memorial Association; Borough of Malvern',
      significance:
        'Listed on the U.S. National Register of Historic Places. The 1817 stone monument marks the second-oldest Revolutionary War memorial in the United States. The engagement forged the Continental rallying cry “Remember Paoli.”',
      documentedEvents: [
        'September 11, 1777: Continental defeat at the Battle of Brandywine.',
        'September 16, 1777: Heavy rain aborts the Battle of the Clouds.',
        'Night of September 20–21, 1777: Major General Charles Grey orders musket flints removed to ensure silence during a bayonet assault on Wayne’s encampment, resulting in roughly 53 American deaths and over 150 wounded or captured.',
        '1777: General Anthony Wayne is acquitted of negligence at a formal court-martial.',
        '1817: Mass burial mound marked by a stone monument.',
      ],
      architecture: 'Preserved 40–44 acre open battlefield terrain with stone memorial mound and 1877 granite obelisk.',
      currentCondition: 'Actively preserved as Paoli Battlefield Historical Park.',
      figures: ['Brigadier General Anthony Wayne', 'Major General Charles Grey (“No-Flint Grey”)', 'Lt. Richard St. George Mansergh St. George'],
    },
    legend: {
      overview:
        'Because of the sudden violence of the night attack and the proximity of the mass grave, regional folklore and ghost-tour traditions associate the grounds with reports of phantom encampment figures, unexplained sounds at dusk, and a heavy stillness around the burial mound.',
      earliestPublished: 'Local oral remembrance began in the 19th century; contemporary supernatural narratives appear mainly in late 20th- and 21st-century regional folklore guides.',
      variations: [
        'Stories of residual sightings of Revolutionary War soldiers near the tree line.',
        'Accounts describing inexplicable fog banks and muffled footsteps near the parade grounds.',
      ],
      evolution:
        'While 18th-century sources document the military trauma and political anger of the “massacre,” explicit ghost claims grew significantly alongside heritage tourism and paranormal walking tours.',
    },
    reportedActivity: [
      {
        summary: 'Visitors and late-evening walkers have reported sudden feelings of unease, shadowy silhouettes near the memorial mound, and faint sounds resembling movement across the open field.',
        period: 'Late 20th century — present',
        attribution: 'Regional ghost-lore compilations and local heritage tour accounts',
        evidenceType: 'Oral Tradition / Secondary folklore summaries',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'The night bayonet attack occurred September 20–21, 1777, killing approximately 53 Continental soldiers.',
        'Major General Grey ordered musket flints removed to enforce stealth.',
        'The 1817 burial monument stands over the mass grave of fallen soldiers.',
        'The site is listed on the National Register of Historic Places.',
      ],
      documentedFolklore: [
        'Tales of spectral soldiers walking the parade ground after sunset.',
        'Modern walking-tour narratives attributing cold spots near the burial mound to fallen troops.',
      ],
      reportedExperience: [
        'Unattributed visitor accounts describing shadows and atmospheric silence near the monuments.',
      ],
      disputedClaim: [
        'The total number of casualties varies slightly across British dispatches and Patriot accounts (53 buried in the mound vs. higher wartime pamphlet estimates).',
      ],
      unknown: [
        'No archival 18th- or early 19th-century eyewitness deposition documents an apparition on the battlefield.',
      ],
    },
    alternativeExplanations: [
      'Open rural meadow terrain bordered by dense woods traps low-lying ground fog on cool autumn nights.',
      'Knowledge of the mass grave and historic battle primes emotional sensitivity and pareidolia in low light.',
    ],
    timeline: [
      { year: '1777', title: 'Nighttime Bayonet Assault', description: 'British forces under Grey surprise Wayne’s Continental division on the night of Sept. 20–21.', type: 'Historical Event' },
      { year: '1782', title: 'Xavier della Gatta Paintings', description: 'British veteran Lt. St. George commissions detailed paintings of the night action.', type: 'Historical Event' },
      { year: '1817', title: 'First Burial Monument', description: 'Stone memorial erected over the soldiers’ mass grave.', type: 'Preservation' },
      { year: '1877', title: 'Centennial Obelisk', description: 'Granite obelisk dedicated on the centennial anniversary.', type: 'Preservation' },
      { year: '1997', title: 'National Register Designation', description: 'Paoli Battlefield Site & Parade Grounds preserved and recognized on NRHP.', type: 'Preservation' },
    ],
    media: [
      {
        id: 'med-0001-a',
        title: 'Battle of Paoli Painting (1782) — Reference Citation',
        date: '1782',
        photographer: 'Xavier della Gatta (painter)',
        sourceInstitution: 'Museum of the American Revolution',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.amrevmuseum.org',
        notes: 'Contemporary visual depiction commissioned by a British battle participant. Link directs to holding institution; image not reproduced here without license.',
        type: 'Historical Photograph',
      },
    ],
    sources: [
      {
        id: 'src-0001-1',
        title: 'The Battle of Paoli',
        author: 'Thomas J. McGuire',
        publisher: 'Stackpole Books',
        publicationDate: '2000',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Academic / Forensic',
        claimsSupported: 'Tactical chronology, casualty figures, and court-martial context.',
      },
      {
        id: 'src-0001-2',
        title: 'Paoli Battlefield — American Battlefield Trust',
        publisher: 'American Battlefield Trust',
        url: 'https://www.battlefields.org/learn/revolutionary-war/battles/paoli',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Battle summary, preservation acreage, and 1817 memorial history.',
      },
      {
        id: 'src-0001-3',
        title: 'Paoli Battlefield Historical Park',
        publisher: 'Historical Marker Database (HMDB)',
        url: 'https://www.hmdb.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Government / NRHP',
        claimsSupported: 'NRHP listing and municipal park marker inscriptions.',
      },
    ],
    relatedCaseIds: ['cada-0002', 'cada-0003', 'cada-0014'],
  },
  {
    id: 'cada-0002',
    caseNumber: 'CADA-0002',
    title: 'Battle of the Clouds',
    alternateNames: ['Battle of Warren Tavern', 'White Horse Skirmish'],
    municipality: 'East Whiteland Township',
    historicVillage: 'Immaculata',
    category: 'Haunted Locations',
    subcategory: 'Battlefield',
    historicalPeriod: '1777 — Revolutionary War',
    earliestDocumentedAccount: 'September 16, 1777 (Continental & British campaign journals)',
    currentStatus: 'Suburban Campus & Marked Corridor',
    accessStatus: 'Public',
    accessNote: 'PHMC markers sit along public roads near King Road and Swedesford Road; respect Immaculata University campus access guidelines.',
    classifications: ['Historically Documented'],
    workflowStage: 'Published',
    dateAdded: '2026-10-14',
    dateLastReviewed: '2026-12-01',
    coordinates: { lat: 40.0448, lng: -75.5744, approximate: false },
    summary:
      'An aborted Revolutionary War engagement on September 16, 1777, across the South Valley Hills and Great Valley of East Whiteland Township, halted when a sudden torrential downpour ruined gunpowder and paper cartridges of both armies.',
    historicalRecord: {
      originalPurpose: 'Parallel ridge line confrontation during the 1777 Philadelphia Campaign',
      significance:
        'Following the defeat at Brandywine, Washington faced Howe’s forces across East Whiteland. The extraordinary storm saved an outnumbered Continental Army from a potentially decisive battle.',
      documentedEvents: [
        'September 16, 1777: Advance skirmishing breaks out near White Horse Tavern and the present site of Immaculata University.',
        'A severe afternoon cloudburst drenches troops and renders paper musket cartridges unusable.',
        'Washington orders a night withdrawal toward Yellow Springs and Reading.',
        '2014: PHMC dedicates the Swedesford Road / White Horse Tavern historical marker.',
      ],
      currentCondition: 'Suburban, institutional, and highway corridors marked by PHMC plaques.',
      figures: ['General George Washington', 'General Sir William Howe', 'General Anthony Wayne'],
    },
    legend: {
      overview:
        'No substantial historical ghost tradition predates the modern era; however, the sudden storm’s dramatic name (“Battle of the Clouds”) has led some regional folklore websites to link the ridge lines with general Revolutionary War spectral lore.',
      earliestPublished: 'Historical battle recorded immediately in 1777; supernatural associations remain sparse and secondary.',
    },
    reportedActivity: [],
    factVsFolklore: {
      historicalFact: [
        'Skirmishing occurred on September 16, 1777, across East Whiteland and West Whiteland townships.',
        'Torrential rain halted full engagement by ruining black powder cartridges.',
        'PHMC maintains official markers near Immaculata University and Swedesford Road.',
      ],
      documentedFolklore: [
        'The storm is sometimes framed in popular storytelling as a providential intervention.',
      ],
      reportedExperience: [
        'No formally attributed primary paranormal eyewitness reports exist in the archive.',
      ],
      disputedClaim: [],
      unknown: [
        'Exact burial sites for individual skirmish casualties remain unverified across the broad modern corridor.',
      ],
    },
    alternativeExplanations: [
      'Atmospheric coastal storm systems routinely produce abrupt, heavy September rainfalls across the Great Valley.',
    ],
    timeline: [
      { year: '1777', title: 'Aborted Battle', description: 'Heavy rain stops Washington and Howe from full battle along the ridges.', type: 'Historical Event' },
      { year: '1880', title: 'County History Account', description: 'Futhey and Cope document troop movements in History of Chester County.', type: 'Historical Event' },
      { year: '2014', title: 'PHMC Marker Dedicated', description: 'Pennsylvania Historical and Museum Commission places Swedesford Road marker.', type: 'Preservation' },
    ],
    media: [
      {
        id: 'med-0002-a',
        title: 'Battle of the Clouds GIS Technical Map — Citation',
        sourceInstitution: 'Chester County Planning Commission / NPS ABPP',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.chescoplanning.org',
        notes: 'Technical study mapping core engagement boundaries. Consult source directly.',
        type: 'Historical Map',
      },
    ],
    sources: [
      {
        id: 'src-0002-1',
        title: 'History of Chester County, Pennsylvania',
        author: 'J. Smith Futhey & Gilbert Cope',
        publisher: 'Louis H. Everts',
        publicationDate: '1881',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Primary Historical Record',
        claimsSupported: 'Troop routes through the Great Valley and South Valley Hills.',
      },
      {
        id: 'src-0002-2',
        title: 'Battle of the Clouds Technical Report',
        publisher: 'Chester County Planning Commission / National Park Service ABPP',
        url: 'https://www.chescoplanning.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Government / NRHP',
        claimsSupported: 'Boundary survey and municipal resource mapping.',
      },
    ],
    relatedCaseIds: ['cada-0001', 'cada-0004', 'cada-0014'],
  },
  {
    id: 'cada-0003',
    caseNumber: 'CADA-0003',
    title: 'Pennhurst State School and Hospital',
    alternateNames: ['Eastern Pennsylvania Institution for the Feeble-Minded and Epileptic', 'Pennhurst Asylum'],
    municipality: 'East Vincent Township',
    historicVillage: 'Pennhurst Campus',
    category: 'Dark Historical Sites',
    subcategory: 'Abandoned Institution',
    historicalPeriod: '1908–1987',
    earliestDocumentedAccount: '1908 (Opening records); 1968 (WCAU-TV exposé)',
    currentStatus: 'Partially Deteriorated / Commercial Attraction & Preservation Advocacy',
    accessStatus: 'Restricted',
    accessNote: 'Active private property with restricted entry. Do not trespass; visit only through authorized historical or scheduled public programs.',
    classifications: ['Historically Documented', 'Published Folklore', 'Attributed Paranormal Report'],
    workflowStage: 'Published',
    dateAdded: '2026-10-18',
    dateLastReviewed: '2026-12-10',
    featured: true,
    coordinates: { lat: 40.1745, lng: -75.5688, approximate: false },
    summary:
      'Authorized in 1903 and opened in 1908 near Spring City, Pennhurst grew from a Progressive-era segregated campus into a severely overcrowded institution holding more than 3,500 residents. Following Bill Baldini’s 1968 exposé and the landmark Halderman v. Pennhurst litigation, it closed in 1987 and stands as an International Site of Conscience in disability civil rights.',
    historicalRecord: {
      constructionDate: '1903 authorized; opened November 23, 1908',
      originalPurpose: 'Segregated residential institution for individuals with developmental disabilities and epilepsy',
      formerOwners: 'Commonwealth of Pennsylvania; later private redevelopment owners',
      significance:
        'A pivotal flashpoint in the American disability rights movement. Halderman v. Pennhurst State School and Hospital reached the U.S. Supreme Court three times and reshaped national deinstitutionalization policy.',
      documentedEvents: [
        'November 23, 1908: Campus opens in Chester County overlooking the Schuylkill River.',
        '1950s–1960s: Severe overcrowding exceeds 3,500 residents amid chronic underfunding and neglect.',
        '1968: WCAU-TV journalist Bill Baldini broadcasts “Suffer the Little Children,” exposing harsh ward conditions.',
        'December 9, 1987: Facility officially closes following federal court orders.',
        '2010: A private operator leases portions of the campus for a seasonal haunted attraction, sparking ongoing ethical debate.',
      ],
      architecture: 'Jacobean Revival brick campus connected by underground steam tunnels across roughly 1,400 historic acres.',
      currentCondition: 'Mixed preservation and deterioration; PHMC historical marker stands near the campus.',
      figures: ['Bill Baldini', 'Terri Lee Halderman'],
    },
    legend: {
      overview:
        'After closure in 1987, the sprawling brick buildings and steam tunnels became a centerpiece of modern paranormal television and urban exploration lore. Importantly, historians and the Pennhurst Memorial and Preservation Alliance caution against conflating fictionalized “asylum” horror tropes with the documented human rights suffering of real residents.',
      earliestPublished: 'Late 1990s–2000s urban exploration forums and cable paranormal television episodes.',
      evolution:
        'Commercial haunted-house marketing after 2010 amplified sensational horror imagery, which disability advocates note obscures the real historical record.',
    },
    reportedActivity: [
      {
        summary: 'Investigative television crews and visitors have reported footsteps, disembodied voices, door movements, and shadow figures inside the Administration, Mayflower, and tunnel corridors.',
        period: '2000s — present',
        attribution: 'Published television paranormal investigations and tour operator logs',
        evidenceType: 'Attributed anecdotal & broadcast reports (unverified scientifically)',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Opened November 23, 1908, and closed December 9, 1987.',
        'Documented neglect and overcrowding were exposed by WCAU-TV’s “Suffer the Little Children” in 1968.',
        'Federal litigation (Halderman v. Pennhurst) reached the U.S. Supreme Court three times.',
        'PHMC erected an official historical marker honoring the site’s civil rights legacy.',
      ],
      documentedFolklore: [
        'Modern ghost-hunting lore describing residual voices and shadows in the steam tunnels.',
      ],
      reportedExperience: [
        'Broadcast investigation claims of unexplained footsteps and acoustic anomalies.',
      ],
      disputedClaim: [
        'Fictional horror tropes depicting “mad scientists” or Hollywood asylum villains are historically false and rejected by historians and survivor advocates.',
      ],
      unknown: [
        'Complete counts of unmarked deaths across all decades remain subject to archival record reconciliation.',
      ],
    },
    alternativeExplanations: [
      'Decaying masonry, shifting metal pipes, and long resonant steam tunnels amplify ordinary wind, wildlife, and structural settling noises.',
      'Dark-tourism framing and prior expectation strongly influence perceptual interpretation.',
    ],
    timeline: [
      { year: '1908', title: 'Institution Opens', description: 'Eastern Pennsylvania Institution welcomes its first residents on November 23.', type: 'Construction' },
      { year: '1968', title: '“Suffer the Little Children”', description: 'Bill Baldini’s five-part television report reveals systemic neglect.', type: 'Historical Event' },
      { year: '1974', title: 'Halderman Litigation Begins', description: 'Landmark federal class-action lawsuit challenges constitutional violations.', type: 'Historical Event' },
      { year: '1987', title: 'Official Closure', description: 'Pennhurst formally closes on December 9.', type: 'Historical Event' },
      { year: '2010', title: 'Commercial Lease & Debate', description: 'Portion leased for seasonal haunted attraction, prompting advocacy response.', type: 'Legend Recorded' },
    ],
    media: [
      {
        id: 'med-0003-a',
        title: 'Pennhurst Archival Collection & Oral Histories — Citation',
        sourceInstitution: 'Pennhurst Memorial and Preservation Alliance',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.preservepennhurst.org',
        notes: 'Ethical preservation archive containing former resident and staff histories.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0003-1',
        title: 'Pennhurst State School and Hospital',
        publisher: 'Encyclopedia of Greater Philadelphia',
        url: 'https://philadelphiaencyclopedia.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Academic / Forensic',
        claimsSupported: 'Founding dates, peak population, Halderman case, and Site of Conscience context.',
      },
      {
        id: 'src-0003-2',
        title: 'Pennhurst Memorial and Preservation Alliance Archive',
        publisher: 'PMPA',
        url: 'https://www.preservepennhurst.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Oral histories, preservation ethics, and institutional timeline.',
      },
      {
        id: 'src-0003-3',
        title: 'Pennhurst PHMC Historical Marker',
        publisher: 'Pennsylvania Historical and Museum Commission / HMDB',
        url: 'https://www.hmdb.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Government / NRHP',
        claimsSupported: 'Official state marker text recognizing disability civil rights legacy.',
      },
    ],
    relatedCaseIds: ['cada-0004', 'cada-0011'],
  },
  {
    id: 'cada-0004',
    caseNumber: 'CADA-0004',
    title: 'Duffy’s Cut',
    alternateNames: ['Mile 59 Mass Grave', 'Philadelphia & Columbia Railroad Worker Grave'],
    municipality: 'East Whiteland Township',
    historicVillage: 'Duffy\'s Cut',
    category: 'Dark Historical Sites',
    subcategory: 'Site of Documented Tragedy',
    historicalPeriod: '1832',
    earliestDocumentedAccount: '1832 (Railroad ledgers & ship manifests); 2004 (PHMC Marker)',
    currentStatus: 'Active Rail Line / PHMC Marker Near King & Sugartown Rd',
    accessStatus: 'Restricted',
    accessNote: 'Active Amtrak/SEPTA railroad embankment — strictly off-limits and dangerous. View only from the public PHMC historical marker near King Road and Sugartown Road.',
    classifications: ['Historically Documented', 'Published Folklore'],
    workflowStage: 'Published',
    dateAdded: '2026-10-20',
    dateLastReviewed: '2026-12-12',
    featured: true,
    tiktokUrl: 'https://www.tiktok.com/@chestcoafterdark/video/7691829494679653662',
    coordinates: { lat: 40.0422, lng: -75.5349, approximate: true },
    summary:
      'A stretch of the historic Philadelphia and Columbia Railroad (Mile 59) in Malvern where 57 Irish immigrant laborers hired by contractor Philip Duffy died in 1832 amid a cholera outbreak and alleged violence. Archaeological excavations starting in 2009 confirmed human remains bearing signs of blunt-force trauma.',
    historicalRecord: {
      constructionDate: '1832',
      originalPurpose: 'Railroad grading embankment (Mile 59)',
      formerOwners: 'Philadelphia & Columbia Railroad; later Amtrak corridor',
      significance:
        'A watershed Chester County archaeological and historical investigation uncovering anti-immigrant violence, epidemic fear, and erased immigrant labor history.',
      documentedEvents: [
        'Spring 1832: Ship John Stamp arrives in Philadelphia carrying Irish laborers from Donegal, Tyrone, and Londonderry.',
        'Summer 1832: 57 workers employed under contractor Philip Duffy die and are buried along the rail fill.',
        '2004: PHMC erects “Duffy’s Cut Mass Grave” historical marker.',
        '2009 onward: Excavations led by Immaculata University, University of Maryland, and Penn Museum forensic scans uncover human remains revealing both cholera-era burial and cranial trauma.',
      ],
      currentCondition: 'Active rail corridor; commemorative marker accessible along nearby public roadway.',
      figures: ['Philip Duffy', 'Dr. William E. Watson', 'Dr. Janet Monge', 'Dr. Stephen Brighton'],
    },
    legend: {
      overview:
        'For more than a century, local rail workers and neighbors preserved oral rumors of an unmarked mass grave and flickering ghostly lights along the tracks—stories long dismissed as railway folklore until historians rediscovered the corporate ledger file in 2002.',
      earliestPublished: 'Mid-19th to 20th-century railroad oral traditions; formalized in Watson & Watson’s 2006 historical study.',
    },
    reportedActivity: [
      {
        summary: 'Local lore cited by railroad men spoke of ghostly figures or unexplained lights seen near the fill after dusk before the mass grave was officially excavated.',
        period: 'Late 19th — 20th century',
        attribution: 'Oral histories collected by the Duffy’s Cut Project',
        evidenceType: 'Oral Tradition',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        '57 Irish immigrant workers worked on Mile 59 under contractor Philip Duffy in 1832.',
        'Excavations beginning in 2009 recovered human remains analyzed by Penn Museum anthropologists.',
        'Forensic CT scans documented evidence of perimortem trauma on recovered skulls.',
        'PHMC dedicated the official marker in 2004.',
      ],
      documentedFolklore: [
        'Long-standing whispers of “green lights” and restless figures near the embankment.',
      ],
      reportedExperience: [
        'Historical oral anecdotes from nearby residents and rail workers recounted in project documentation.',
      ],
      disputedClaim: [
        'The exact proportion of deaths caused by cholera versus violence remains under ongoing scholarly inquiry.',
      ],
      unknown: [
        'Many of the 57 workers remain individually unidentified and unexcavated.',
      ],
    },
    alternativeExplanations: [
      'Rail signal reflections, locomotive headlamps, and night mist along the embankment easily explain perceived lights.',
    ],
    timeline: [
      { year: '1832', title: 'Tragedy at Mile 59', description: 'Fifty-seven Irish immigrant railroad workers die during construction.', type: 'Historical Event' },
      { year: '2004', title: 'PHMC Marker Installed', description: 'State marker placed near King and Sugartown Roads.', type: 'Preservation' },
      { year: '2009', title: 'First Remains Excavated', description: 'Archaeological team recovers first documented human remains.', type: 'Historical Event' },
    ],
    media: [
      {
        id: 'med-0004-a',
        title: 'Duffy’s Cut Project Museum Archive — Citation',
        sourceInstitution: 'Immaculata University / Duffy’s Cut Project',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.duffyscutproject.com',
        notes: 'Official academic archive housing artifacts and research publications.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0004-1',
        title: 'The Ghosts of Duffy’s Cut',
        author: 'William E. Watson & Frank Watson',
        publisher: 'Praeger',
        publicationDate: '2006',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Academic / Forensic',
        claimsSupported: 'Ship manifests, contractor ledgers, and oral history research.',
      },
      {
        id: 'src-0004-2',
        title: 'Duffy’s Cut — Encyclopedia of Greater Philadelphia',
        publisher: 'Rutgers University / Encyclopedia of Greater Philadelphia',
        url: 'https://philadelphiaencyclopedia.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Academic / Forensic',
        claimsSupported: '1832 cholera context and Penn Museum forensic findings.',
      },
      {
        id: 'src-0004-3',
        title: 'Duffy’s Cut Mass Grave Marker',
        publisher: 'Pennsylvania Historical and Museum Commission / HMDB',
        url: 'https://www.hmdb.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Government / NRHP',
        claimsSupported: 'Official marker coordinates and verified inscription.',
      },
    ],
    relatedCaseIds: ['cada-0002', 'cada-0005'],
  },
  {
    id: 'cada-0005',
    caseNumber: 'CADA-0005',
    title: 'General Warren Inne',
    alternateNames: ['Sign of Admiral Vernon', 'Sign of Admiral Warren'],
    municipality: 'Malvern',
    historicVillage: 'Warren Tavern',
    category: 'Haunted Buildings',
    subcategory: 'Inn / Tavern',
    historicalPeriod: '1745 — Present',
    earliestDocumentedAccount: '1745 (Establishment); Revolutionary War accounts',
    currentStatus: 'Operating Historic Restaurant & Inn',
    accessStatus: 'Public',
    accessNote: 'Operating restaurant and inn open to patrons during normal business hours.',
    classifications: ['Historically Documented', 'Published Folklore', 'Attributed Paranormal Report'],
    workflowStage: 'Published',
    dateAdded: '2026-10-24',
    dateLastReviewed: '2026-12-14',
    coordinates: { lat: 40.0428, lng: -75.5245, approximate: false },
    summary:
      'Established in 1745 along the Lancaster Road, this colonial stagecoach inn served British Loyalists and intelligence operatives during the American Revolution and sits close to the Paoli Battlefield. For decades, staff and guests have reported phantom footsteps, opening doors, and cold spots.',
    historicalRecord: {
      constructionDate: '1745',
      originalPurpose: 'Colonial tavern and stagecoach inn along Lancaster Road',
      formerOwners: 'Founded by George Aston; later generations of proprietors',
      significance:
        'A vital wayside stop along the early Philadelphia–Lancaster corridor and a documented site of Revolutionary War espionage and Loyalist gatherings.',
      documentedEvents: [
        '1745: Founded as the “Sign of Admiral Vernon” by George Aston.',
        'Renamed “Sign of Admiral Warren” (Sir Peter Warren), later honoring Patriot General Joseph Warren.',
        '1777–1778: Frequented by British officers and Loyalists during the Philadelphia Campaign.',
      ],
      architecture: 'Stone 18th-century Pennsylvania colonial tavern with timber hearth rooms and upper lodging chambers.',
      currentCondition: 'Restored and actively operating as a restaurant and inn.',
      figures: ['George Aston', 'General Joseph Warren (namesake)', 'Major John André (associated lore)'],
    },
    legend: {
      overview:
        'Widely profiled in regional ghost anthologies, the inn’s lore includes tales of a Whig blacksmith tortured on the third floor during British occupation, as well as recurring sightings of colonial figures and playful child apparitions.',
      earliestPublished: 'Documented in 19th-century Lancaster Road historical essays and late-20th-century Pennsylvania folklore collections.',
    },
    reportedActivity: [
      {
        summary: 'Waitstaff and overnight guests have described heavy footsteps overhead when rooms are vacant, doors latching and unlatching independently, cold spots, and fleeting shadow figures.',
        period: 'Late 20th century — present',
        attribution: 'Published interviews in regional press and podcast retrospectives',
        evidenceType: 'Attributed staff & guest testimony',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Established in 1745 by George Aston.',
        'Operated along the historic Lancaster Road corridor during the Revolutionary War.',
        'Changed names from Admiral Vernon to Admiral Warren to General Warren.',
      ],
      documentedFolklore: [
        'Story of a Whig blacksmith allegedly tortured on the third floor.',
        'Legend identifying spectral patrons as British or Continental officers.',
      ],
      reportedExperience: [
        'Repeated modern reports from staff describing footsteps and flickering lights.',
      ],
      disputedClaim: [
        'Exact archival proof for the third-floor blacksmith torture account has not been verified in primary court or military ledgers.',
      ],
      unknown: [
        'No primary 18th-century diary confirms supernatural encounters inside the tavern.',
      ],
    },
    alternativeExplanations: [
      '280-year-old timber floors, uneven stone settling, aging electrical circuits, and highway vibration can cause creaks, door movement, and light flicker.',
    ],
    timeline: [
      { year: '1745', title: 'Tavern Established', description: 'George Aston opens the inn along Lancaster Road.', type: 'Construction' },
      { year: '1777', title: 'Revolutionary Crossroads', description: 'Proximity to Paoli and Valley Forge places the inn in the center of troop movements.', type: 'Historical Event' },
      { year: '1900s', title: 'Wayside Inns Study', description: 'Julius Friedrich Sachse documents historic Lancaster roadside taverns.', type: 'Historical Event' },
    ],
    media: [
      {
        id: 'med-0005-a',
        title: 'Wayside Inns on the Lancaster Roadside — Print Archive Citation',
        sourceInstitution: 'Tredyffrin Easttown Historical Society Archives',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.tehistory.org',
        notes: 'Historical documentation of colonial roadside hostelries.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0005-1',
        title: 'Wayside Inns on the Lancaster Roadside',
        author: 'Julius Friedrich Sachse',
        publisher: 'Lancaster County Historical Society / TEHS Archive',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Colonial inn lineage and Lancaster Road history.',
      },
      {
        id: 'src-0005-2',
        title: 'Tredyffrin Easttown Historical Society Quarterly Archives',
        publisher: 'TEHS',
        url: 'https://www.tehistory.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Regional tavern names and historical geography.',
      },
    ],
    relatedCaseIds: ['cada-0001', 'cada-0010'],
  },
  {
    id: 'cada-0006',
    caseNumber: 'CADA-0006',
    title: 'Stottsville Inn',
    alternateNames: ['Stott Family Inn'],
    municipality: 'Sadsbury Township',
    historicVillage: 'Stottsville',
    category: 'Haunted Buildings',
    subcategory: 'Inn / Tavern',
    historicalPeriod: 'Early 19th Century — Present',
    earliestDocumentedAccount: 'Late 19th / early 20th century death records',
    currentStatus: 'Historic Hospitality Property',
    accessStatus: 'Public',
    accessNote: 'Accessible during operating hours; verify current schedule before visiting.',
    classifications: ['Historically Documented', 'Published Folklore'],
    workflowStage: 'Published',
    dateAdded: '2026-10-28',
    dateLastReviewed: '2026-12-15',
    coordinates: { lat: 39.9596, lng: -75.8908, approximate: false },
    summary:
      'An early 19th-century inn along Strasburg Road in western Chester County tied to the Stott family. Local folklore connects the inn to the documented murder-suicide of Josephine Stott Chandler Emery and Horace G. Emery, inspiring ghost tales across Sadsbury Township.',
    historicalRecord: {
      constructionDate: 'Early 1800s',
      originalPurpose: 'Drovers’ tavern and rural hospitality hub along Strasburg Road',
      formerOwners: 'Stott family and subsequent innkeepers',
      significance:
        'Anchor of the historic Stottsville community connecting western Chester County agricultural traffic.',
      documentedEvents: [
        'Early 19th century: Inn serves travelers and drovers along Strasburg Road.',
        'Turn of 20th century: Chester County Death Records (1893–1907) record the tragic deaths of Josephine Stott Chandler Emery and Horace G. Emery.',
      ],
      currentCondition: 'Preserved historic inn structure.',
      figures: ['Josephine Stott Chandler Emery', 'Horace G. Emery'],
    },
    legend: {
      overview:
        'Folklore links the inn’s upper hallways and dining spaces to Josephine, describing unexplained activity paired with retellings of an unusual note reportedly left by Horace G. Emery.',
      earliestPublished: 'Local newspaper archives and regional folklore anthologies citing county death ledger entries.',
    },
    reportedActivity: [
      {
        summary: 'Reports compiled by local writers include unexplained noises, perceived presences, and cold drafts attributed in folklore to Josephine.',
        period: 'Late 20th — 21st century',
        attribution: 'Regional Chester County press and folklore sources',
        evidenceType: 'Secondary folklore summary',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Stottsville Inn served travelers along Strasburg Road since the early 19th century.',
        'Chester County Death Records (1893–1907) document the deaths of Josephine Stott Chandler Emery and Horace G. Emery.',
      ],
      documentedFolklore: [
        'Local tales asserting that Josephine remains inside the inn.',
      ],
      reportedExperience: [
        'Anecdotal staff and visitor accounts repeated in regional press.',
      ],
      disputedClaim: [],
      unknown: [
        'Primary contemporary transcript of the alleged suicide note requires independent archival retrieval from county court files.',
      ],
    },
    alternativeExplanations: [
      'Older rural hospitality buildings commonly exhibit creaking joists, seasonal humidity shifts, and resonant hallways.',
    ],
    timeline: [
      { year: '1800s', title: 'Tavern Era', description: 'Serves drovers and travelers along Strasburg Road.', type: 'Construction' },
      { year: '1893–1907', title: 'County Death Ledger Entry', description: 'Chester County archives record the Emery tragedy.', type: 'Historical Event' },
    ],
    media: [
      {
        id: 'med-0006-a',
        title: 'Sadsbury Township Historical Records — Citation',
        sourceInstitution: 'Sadsbury Township Historical Records / Chester County Archives',
        licensingStatus: 'Pending Archival Acquisition',
        sourceUrl: 'https://www.sadsburyhistory.com',
        notes: 'No verified public-domain image bundled; consult local archive.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0006-1',
        title: 'Chester County Death Records Index (1893–1907)',
        publisher: 'Chester County Archives and Records Services',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Primary Historical Record',
        claimsSupported: 'Documented names and period of the Emery deaths.',
      },
      {
        id: 'src-0006-2',
        title: 'Sadsbury History Documentation',
        publisher: 'Sadsbury Historical Records',
        url: 'https://www.sadsburyhistory.com',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Township context and inn lineage.',
      },
    ],
    relatedCaseIds: ['cada-0007', 'cada-0008'],
  },
  {
    id: 'cada-0007',
    caseNumber: 'CADA-0007',
    title: 'Red Rose Inn',
    alternateNames: ['One Red Rose Inn', 'Jennersville Tavern'],
    municipality: 'Penn Township',
    historicVillage: 'Jennersville',
    category: 'Haunted Buildings',
    subcategory: 'Historic Inn / Museum',
    historicalPeriod: 'c. 1740 — Present',
    earliestDocumentedAccount: '1740 (Construction); Penn land grant 1731',
    currentStatus: 'Municipally Restored Historic Building',
    accessStatus: 'By Appointment',
    accessNote: 'Owned and restored by Penn Township. Exterior viewable from public grounds; interior tours by scheduled township events.',
    classifications: ['Historically Documented', 'Published Folklore', 'Disputed'],
    workflowStage: 'Published',
    dateAdded: '2026-11-01',
    dateLastReviewed: '2026-12-15',
    coordinates: { lat: 39.8231, lng: -75.8697, approximate: false },
    summary:
      'Built around 1740 near the historic 1734 crossroads of Jennersville, the Red Rose Inn derives its name from a William Penn land grant requiring an annual rent of “one Red Rose.” Regional ghost lore tells of a tragic, historically unverified basement burial.',
    historicalRecord: {
      constructionDate: 'c. 1740 by Samuel Cross',
      originalPurpose: 'Drover’s tavern and crossroads hotel',
      formerOwners: 'Samuel Cross; private proprietors; Penn Township',
      significance:
        'Preserves the famous “one red rose” quitrent tradition tied to a 5,000-acre William Penn land grant payable on June 24.',
      documentedEvents: [
        '1734: Historic crossroads established at Jennersville.',
        'c. 1740: Samuel Cross constructs the stone tavern.',
        '1940s (WWII): Serves as boarding house for women employed at the National Fireworks Company.',
        'Modern era: Acquired and restored by Penn Township.',
      ],
      architecture: 'Historic mid-18th-century stone inn structure with cellar tavern rooms.',
      currentCondition: 'Restored municipal landmark.',
    },
    legend: {
      overview:
        'Modern folklore relates a dramatic story of a Native American man called “Joe” falsely accused and lynched for the murder of a girl named “Emily,” supposedly buried behind the cellar walls, alongside reports of shattering mirrors and moving bar items.',
      earliestPublished: 'Late 20th-century regional folklore blogs and ghost anthologies.',
    },
    reportedActivity: [
      {
        summary: 'Stories passed along by visitors and paranormal investigators cite clinking glasses, broken mirrors, and shadowy appearances in the former basement bar.',
        period: 'Late 20th century',
        attribution: 'Regional ghost-lore publications',
        evidenceType: 'Attributed folklore / unverified reports',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Constructed around 1740 by Samuel Cross.',
        'Tied historically to the symbolic “one Red Rose” annual quitrent lease.',
        'Housed National Fireworks Company workers during World War II.',
      ],
      documentedFolklore: [
        'Tales of “Joe” and “Emily” and a cellar-wall burial.',
      ],
      reportedExperience: [
        'Late 20th-century claims of poltergeist activity in the cellar bar.',
      ],
      disputedClaim: [
        'Primary colonial court records confirming a lynching or cellar burial of “Joe” have NOT been located in Chester County Archives.',
      ],
      unknown: [
        'Origin date of the earliest print appearance of the “Joe” legend remains under review.',
      ],
    },
    alternativeExplanations: [
      'Cellar vibration, humidity, and settlement in 18th-century stone foundations frequently cause glassware rattling or cracked plaster.',
    ],
    timeline: [
      { year: '1740', title: 'Inn Constructed', description: 'Samuel Cross builds the crossroads tavern.', type: 'Construction' },
      { year: '1941–1945', title: 'WWII Boarding House', description: 'Houses women working at National Fireworks Company.', type: 'Historical Event' },
      { year: '2000s', title: 'Township Restoration', description: 'Penn Township restores the landmark.', type: 'Preservation' },
    ],
    media: [
      {
        id: 'med-0007-a',
        title: 'Penn Township Red Rose Inn Survey — Citation',
        sourceInstitution: 'Chester County Government / Penn Township',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.penntownship.us',
        notes: 'Official municipal preservation summary.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0007-1',
        title: 'Red Rose Inn Historical Summary',
        publisher: 'Penn Township, Chester County',
        url: 'https://www.penntownship.us',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Government / NRHP',
        claimsSupported: 'Construction history, quitrent lease, and township restoration.',
      },
      {
        id: 'src-0007-2',
        title: 'Chester County Historic Crossroads Survey',
        publisher: 'Chester County GIS / Planning',
        url: 'https://www.chesco.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Government / NRHP',
        claimsSupported: '1734 crossroads heritage and Penn grant context.',
      },
    ],
    relatedCaseIds: ['cada-0008', 'cada-0009'],
  },
  {
    id: 'cada-0008',
    caseNumber: 'CADA-0008',
    title: 'Octoraro Hotel & Tavern (“OTE”)',
    alternateNames: ['The OTE', 'Octoraro Hotel'],
    municipality: 'Oxford',
    category: 'Haunted Buildings',
    subcategory: 'Historic Hotel / Tavern',
    historicalPeriod: '19th Century — Present',
    earliestDocumentedAccount: '19th century transit hotel records',
    currentStatus: 'Operating Tavern / Local Landmark',
    accessStatus: 'Public',
    accessNote: 'Operating establishment in downtown Oxford borough.',
    classifications: ['Historically Documented', 'Published Folklore'],
    workflowStage: 'Published',
    dateAdded: '2026-11-04',
    dateLastReviewed: '2026-12-15',
    coordinates: { lat: 39.7852, lng: -75.9754, approximate: false },
    summary:
      'A classic transit hotel serving agricultural trade along Baltimore Pike in downtown Oxford. Famously nicknamed “The OTE” after a storm damaged its exterior signage, leaving only three illuminated letters.',
    historicalRecord: {
      originalPurpose: 'Rail-and-road era transit hotel serving southern Chester County',
      significance:
        'Preserves Oxford’s 19th-century commercial hospitality architecture and community memory.',
      documentedEvents: [
        '19th–early 20th century: Serves merchants and travelers passing through Oxford.',
        'Storm damage leaves “OTE” visible on the exterior sign, creating an enduring local nickname.',
      ],
      currentCondition: 'Operating tavern and dining venue.',
    },
    legend: {
      overview:
        'Primarily cataloged for structural and community folklore rather than sensational ghost claims. While rumors circulate casually among patrons about older upstairs rooms, no documented historical apparition report has been independently corroborated.',
    },
    reportedActivity: [],
    factVsFolklore: {
      historicalFact: [
        'Historic transit hotel located in Oxford Borough.',
        'The “OTE” nickname originates from storm damage to the HOTEL sign.',
      ],
      documentedFolklore: [
        'Local naming tradition surrounding the abbreviated sign.',
      ],
      reportedExperience: [
        'No formally attributed paranormal reports are currently held in the archive.',
      ],
      disputedClaim: [],
      unknown: [
        'Exact storm year that damaged the original sign remains unverified.',
      ],
    },
    alternativeExplanations: [],
    timeline: [
      { year: '1800s', title: 'Hotel Era', description: 'Serves travelers along southern Chester County trade routes.', type: 'Construction' },
      { year: '1900s', title: 'The “OTE” Sign Storm', description: 'Damaged signage leaves “OTE” and spawns a lasting nickname.', type: 'Legend Recorded' },
    ],
    media: [
      {
        id: 'med-0008-a',
        title: 'Oxford Area Historical Association — Citation',
        sourceInstitution: 'Oxford Area Historical Association',
        licensingStatus: 'Pending Archival Acquisition',
        sourceUrl: 'https://www.oxfordpa.org',
        notes: 'Contact OAHA for historic streetscape photography.',
        type: 'Historical Photograph',
      },
    ],
    sources: [
      {
        id: 'src-0008-1',
        title: 'Octoraro Hotel & Tavern Historical Notes',
        publisher: 'Octoraro Tavern',
        url: 'https://www.octorarotavern.com',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Oral Tradition / Lead',
        claimsSupported: 'Origin of the “OTE” nickname.',
      },
      {
        id: 'src-0008-2',
        title: 'Brandywine Valley Historic Hotels',
        publisher: 'Chester County Tourism / Brandywine Valley',
        url: 'https://www.brandywinevalley.com',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Regional commercial transit hotel context.',
      },
    ],
    relatedCaseIds: ['cada-0007', 'cada-0009'],
  },
  {
    id: 'cada-0009',
    caseNumber: 'CADA-0009',
    title: 'The Ticking Tombstone of London Tract',
    alternateNames: ['Ticking Tomb of Landenberg', 'RC Gravestone'],
    municipality: 'London Britain Township',
    historicVillage: 'Landenberg',
    category: 'Urban Legends',
    subcategory: 'Mysterious Grave / Sound Lore',
    historicalPeriod: '1725 / 1760s — Present',
    earliestDocumentedAccount: '1880s (George Alfred Townsend folklore writings)',
    currentStatus: 'Historic Meeting House Cemetery',
    accessStatus: 'Public',
    accessNote: 'Exterior cemetery grounds are adjacent to public parkland near White Clay Creek Preserve. Please tread respectfully and never disturb headstones.',
    classifications: ['Historically Documented', 'Published Folklore', 'Disputed'],
    workflowStage: 'Published',
    dateAdded: '2026-11-06',
    dateLastReviewed: '2026-12-16',
    featured: true,
    coordinates: { lat: 39.7463, lng: -75.7751, approximate: false },
    summary:
      'In the historic cemetery beside the 1725 London Tract Meeting House in Landenberg, a weathered flat gravestone marked faintly “RC” is the center of Chester County’s best-known acoustic legend: a boy supposedly swallowed Charles Mason’s ticking watch in the 1760s and carried the sound to the grave.',
    historicalRecord: {
      constructionDate: '1725 (London Tract Meeting House)',
      originalPurpose: 'Welsh Baptist Meeting House and burial ground',
      formerOwners: 'Donated by John Evans (1725); preserved beside White Clay Creek Preserve',
      significance:
        'Authentic 18th-century meeting house established by Welsh Baptists practicing immersion in White Clay Creek.',
      documentedEvents: [
        '1725: London Tract Meeting House constructed on land donated by John Evans.',
        '1760s: Charles Mason and Jeremiah Dixon survey the nearby Mason-Dixon Line.',
        '1880s: Author George Alfred Townsend blends local oral lore into regional sketches.',
      ],
      architecture: 'Historic fieldstone meeting house and walled colonial burial ground.',
      currentCondition: 'Preserved historic landmark.',
      figures: ['John Evans', 'Charles Mason & Jeremiah Dixon', 'George Alfred Townsend'],
    },
    legend: {
      overview:
        'Folklore states a toddler (often named “Fithian Minuit” in later retellings) swallowed a surveyor’s watch belonging to Charles Mason, survived to adulthood ticking audibly, and was buried under the “RC” stone. Some stories further claim Edgar Allan Poe visited from nearby Newark, Delaware, inspiring “The Tell-Tale Heart.”',
      earliestPublished: '1880s regional sketches by George Alfred Townsend; later compiled by folklorist Ed Okonowicz.',
      variations: [
        'Watch swallowed belongs to Charles Mason vs. a traveling peddler.',
        'The initials “RC” do not match the folklore name “Fithian Minuit.”',
      ],
    },
    reportedActivity: [
      {
        summary: 'Generations of visitors placing an ear against the sunken stone have reported a faint rhythmic ticking or dripping sound.',
        period: '19th century — present',
        attribution: 'Regional press (Newark Post) and Delmarva/Chester County folklore books',
        evidenceType: 'Anecdotal acoustic reports',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'London Tract Meeting House dates to 1725.',
        'Mason and Dixon surveyed the nearby Maryland–Pennsylvania boundary in the 1760s.',
        'A weathered stone marked “RC” rests in the burial ground.',
      ],
      documentedFolklore: [
        'The watch-swallowing tale of “Fithian Minuit.”',
        'Claim that the grave inspired Edgar Allan Poe’s “The Tell-Tale Heart.”',
      ],
      reportedExperience: [
        'Visitors reporting a rhythmic subterranean sound beneath the flat stone.',
      ],
      disputedClaim: [
        'No primary biographical record proves Edgar Allan Poe visited London Tract Cemetery.',
        'No 18th-century medical or surveyor journal mentions a boy swallowing Mason’s chronometer.',
      ],
      unknown: [
        'The full historical identity of the person buried beneath the “RC” marker remains uncertain.',
      ],
    },
    alternativeExplanations: [
      'A natural underground spring or groundwater trickle beneath hollow stone cavities can produce steady rhythmic droplets that sound like ticking through rock.',
    ],
    timeline: [
      { year: '1725', title: 'Meeting House Built', description: 'Welsh Baptists establish London Tract Meeting House.', type: 'Construction' },
      { year: '1763–1767', title: 'Mason-Dixon Survey', description: 'Surveyors operate across the surrounding border region.', type: 'Historical Event' },
      { year: '1880s', title: 'Early Folklore Published', description: 'George Alfred Townsend popularizes the ticking stone story.', type: 'Legend Recorded' },
    ],
    media: [
      {
        id: 'med-0009-a',
        title: 'London Tract Meeting House Documentation — Citation',
        sourceInstitution: 'Friends of White Clay Creek Preserve',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.friendsofpawccp.org',
        notes: 'Historical preservation group serving the preserve corridor.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0009-1',
        title: 'Tales of the Chesapeake',
        author: 'George Alfred Townsend',
        publisher: 'American News Company',
        publicationDate: '1880',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Published Folklore',
        claimsSupported: 'Early regional literary rendering of the ticking stone legend.',
      },
      {
        id: 'src-0009-2',
        title: 'A Tour of the London Tract Meeting House',
        publisher: 'Newark Post',
        url: 'https://www.newarkpostonline.com',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Newspaper / Periodical',
        claimsSupported: '1725 history, cemetery description, and modern acoustic notes.',
      },
      {
        id: 'src-0009-3',
        title: 'Friends of White Clay Creek Preserve',
        publisher: 'Friends of PA WCCP',
        url: 'https://www.friendsofpawccp.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Location context and public preservation stewardship.',
      },
    ],
    relatedCaseIds: ['cada-0007', 'cada-0011'],
  },
  {
    id: 'cada-0010',
    caseNumber: 'CADA-0010',
    title: 'Blue Ball Inn & Tavern',
    alternateNames: ['Half-Way House', 'Old Blue Ball Tavern', 'King of Prussia (temporary)'],
    municipality: 'Tredyffrin Township',
    historicVillage: 'Daylesford',
    category: 'Haunted Buildings',
    subcategory: 'Historic Inn / Private Residence',
    historicalPeriod: '1735 (1714 Penn Patent)',
    earliestDocumentedAccount: '1880 (Harper’s Magazine); 1939 (TEHS Quarterly)',
    currentStatus: 'Private Residence',
    accessStatus: 'Private Property',
    accessNote: 'Strictly private residence — do not trespass, photograph driveways, or disturb occupants.',
    classifications: ['Historically Documented', 'Published Folklore'],
    workflowStage: 'Published',
    dateAdded: '2026-11-08',
    dateLastReviewed: '2026-12-16',
    coordinates: { lat: 40.0472, lng: -75.4628, approximate: true },
    summary:
      'Dating to circa 1735 on land patented by William Penn in 1714, the Blue Ball Inn served pack-horse trains and stagecoaches near Daylesford. Late 19th-century newspaper retrospectives and renovations gave rise to dark legends surrounding fierce innkeeper Priscilla “Prissy” Robinson and reported cellar skeletons.',
    historicalRecord: {
      constructionDate: 'c. 1735 (land patented July 28, 1714)',
      originalPurpose: 'Colonial “Half-Way House” tavern along Old Lancaster Road',
      formerOwners: 'Owen Roberts (patent); Robert Richardson; Thomas McKean; Croasdale, Kehler & Warner families',
      significance:
        'Named for a large blue ball raised on a pole to signal lodging availability. Later bypassed when the 1793–1794 Philadelphia and Lancaster Turnpike shifted north.',
      documentedEvents: [
        'July 28, 1714: William Penn patents 212 acres to Owen Roberts.',
        '1735: Original tavern operates under Robert Richardson.',
        'French & Indian War: Serves as mustering site for General Forbes’ troops.',
        '1793–1794: Turnpike realignment prompts construction of a “New Blue Ball.”',
      ],
      currentCondition: 'Carefully maintained private residence (approximate coordinates shown).',
      figures: ['Priscilla “Prissy” Robinson', 'Thomas McKean (early landlord)', 'Mary G. Croasdale'],
    },
    legend: {
      overview:
        'Tales claim innkeeper Prissy Robinson waged an eccentric battle against the railroad by greasing the tracks. After commercial closure, 19th-century press accounts described workmen uncovering human skeletons beneath the cellar floor, fueling enduring legends of vanishing travelers and ghostly footsteps.',
      earliestPublished: 'Harper’s Magazine (April 1880), Philadelphia North American retrospectives, and TEHS Quarterly (April 1939).',
    },
    reportedActivity: [
      {
        summary: 'Historical folklore retellings describe opening bureau drawers and phantom footsteps attributed to Prissy Robinson.',
        period: 'Late 19th — 20th century',
        attribution: 'Radnor Historical Society clipped articles and regional histories',
        evidenceType: 'Published historical folklore',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Land patented July 28, 1714, by William Penn to Owen Roberts.',
        'Early tavern operated by Robert Richardson (1735) and Thomas McKean (1741).',
        '1794 turnpike realignment bypassed the original tavern.',
      ],
      documentedFolklore: [
        'Prissy Robinson allegedly greasing railroad tracks in protest.',
        'Ghost stories of vanished travelers and opening drawers.',
      ],
      reportedExperience: [
        'Historical newspaper accounts referencing skeletal discoveries during late-19th-century renovations.',
      ],
      disputedClaim: [
        'Murder-inn narratives linking discovered bones to serial killings of wealthy travelers remain unproven by forensic or criminal court documentation.',
      ],
      unknown: [
        'Exact identities and causes of death for any remains reported in 19th-century press accounts.',
      ],
    },
    alternativeExplanations: [
      'Unmarked early colonial farm burials or sensationalized Victorian newspaper journalism often magnified ordinary excavations into murder legends.',
    ],
    timeline: [
      { year: '1714', title: 'William Penn Patent', description: '212-acre tract deeded to Owen Roberts.', type: 'Historical Event' },
      { year: '1735', title: 'Blue Ball Tavern Opens', description: 'Operates as Half-Way House along Old Lancaster Road.', type: 'Construction' },
      { year: '1880', title: 'Harper’s Magazine', description: '“Some Pennsylvania Nooks” brings national attention to the inn.', type: 'Legend Recorded' },
      { year: '1939', title: 'TEHS Quarterly Essay', description: 'Mary G. Croasdale publishes historical account in TEHS Quarterly.', type: 'Historical Event' },
    ],
    media: [
      {
        id: 'med-0010-a',
        title: 'TEHS Quarterly Vol. 2, No. 2 (April 1939) — Citation',
        sourceInstitution: 'Tredyffrin Easttown Historical Society',
        archiveId: 'Vol. 2, No. 2, pp. 26–28',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.tehistory.org',
        notes: 'Primary society essay detailing chain of title and landlords.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0010-1',
        title: 'The Blue Ball Tavern at Daylesford',
        author: 'Mary G. Croasdale',
        publisher: 'Tredyffrin Easttown Historical Society Quarterly',
        publicationDate: 'April 1939',
        url: 'https://www.tehistory.org',
        pageNumber: '26–28',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Early landlords, 1735 tavern era, and turnpike realignment.',
      },
      {
        id: 'src-0010-2',
        title: 'Blue Ball Inn Record Books & Clippings',
        publisher: 'Radnor Historical Society',
        url: 'https://www.radnorhistory.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: '1714 Penn patent notes and 19th-century newspaper references.',
      },
    ],
    relatedCaseIds: ['cada-0005', 'cada-0014'],
  },
  {
    id: 'cada-0011',
    caseNumber: 'CADA-0011',
    title: 'Cossart Road (“Devil’s Road”)',
    alternateNames: ['Devil’s Road', 'Cult House Road'],
    municipality: 'Pennsbury Township',
    historicVillage: 'Cossart',
    countyBoundaryNote: 'Winding rural road along the Chester County, PA / New Castle County, DE border.',
    category: 'Debunked Legends',
    subcategory: 'Urban Legend / Legend-Tripping Site',
    historicalPeriod: 'Late 20th Century Urban Legend',
    earliestDocumentedAccount: 'Late 20th-century oral tradition; Weird Pennsylvania',
    currentStatus: 'Private Residential Country Road',
    accessStatus: 'Private Property',
    accessNote: 'Quiet private residential corridor — DO NOT trespass, stop in driveways, or harass local homeowners. Local police actively enforce trespassing statutes.',
    classifications: ['Published Folklore', 'Debunked'],
    workflowStage: 'Published',
    dateAdded: '2026-11-10',
    dateLastReviewed: '2026-12-16',
    tiktokUrl: 'https://www.tiktok.com/@chestcoafterdark/video/7691778530610367775',
    coordinates: { lat: 39.8415, lng: -75.6025, approximate: true },
    summary:
      'One of southeastern Pennsylvania’s most notorious teenage “legend-tripping” roads. Despite myths of a “cult house,” “inverted cross” windows, DuPont family conspiracies, and cursed leaning trees, research confirms Cossart Road is simply an ordinary rural residential lane whose myths stem from architecture, phototropism, and frustrated homeowners.',
    historicalRecord: {
      originalPurpose: 'Scenic Brandywine Valley rural road',
      significance:
        'A textbook case study in modern folklore evolution, illustrating how confirmation bias, insular wealth myths, and local trespassing conflicts create durable urban legends.',
      documentedEvents: [
        'Late 20th century: High school legend-tripping spreads rumors of cults and “skull trees.”',
        'Repeated theft of street signs leads municipalities to reinforce signage and increase patrols.',
      ],
      currentCondition: 'Private residential Brandywine Valley homes (approximate marker shown).',
    },
    legend: {
      overview:
        'Oral myths allege a satanic cult or secret DuPont compound occupied a stone mansion, that windows displayed inverted crosses, that trees leaned violently away from a curse, and that sinister “guards” chased visitors in unlit trucks.',
      earliestPublished: 'Late 20th-century oral tradition; documented in Matt Lake’s Weird Pennsylvania.',
    },
    reportedActivity: [
      {
        summary: 'Visitors routinely report vehicles following them down the dark road—actually local homeowners deterring late-night trespassers.',
        period: '1980s — present',
        attribution: 'Regional essays and community folklore archives',
        evidenceType: 'Debunked urban legend reports',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Cossart Road is a quiet residential area in the Brandywine Valley near the Delaware line.',
        'Municipal authorities have dealt with stolen street signs and chronic trespassing.',
      ],
      documentedFolklore: [
        'Myths of a “Cult House,” “skull trees,” and cursed leaning trunks.',
      ],
      reportedExperience: [
        'Accounts of aggressive trucks chasing night explorers.',
      ],
      disputedClaim: [
        'DuPont incest/cult claims are unfounded, hyperbolic urban legends with zero factual corroboration.',
      ],
      unknown: [],
    },
    alternativeExplanations: [
      'Window mullions and ordinary grilles are misinterpreted as “inverted crosses” through confirmation bias.',
      'Botanical phototropism causes trees along narrow sunken ravines to lean toward open overhead sunlight.',
      '“Guards in dark trucks” are simply frustrated residents protecting private property from night trespassers.',
    ],
    timeline: [
      { year: '1970s–1990s', title: 'Legend-Tripping Peaks', description: 'Teenagers popularize “Devil’s Road” stories across PA and DE.', type: 'Legend Recorded' },
      { year: '2005', title: 'Weird Pennsylvania Entry', description: 'Regional folklore book records Pennsylvania legend-tripping lore.', type: 'Legend Recorded' },
    ],
    media: [],
    sources: [
      {
        id: 'src-0011-1',
        title: 'Weird Pennsylvania',
        author: 'Matt Lake',
        publisher: 'Sterling Publishing',
        publicationDate: '2005',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Published Folklore',
        claimsSupported: 'Documentation of regional urban legend motif.',
      },
      {
        id: 'src-0011-2',
        title: 'Brandywine Valley Regional Archive Context',
        publisher: 'Chester County / Brandywine Historical Context',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Residential context separating actual valley history from legend.',
      },
    ],
    relatedCaseIds: ['cada-0009', 'cada-0012'],
  },
  {
    id: 'cada-0012',
    caseNumber: 'CADA-0012',
    title: 'Downingtown Twin Tunnels',
    alternateNames: ['Valley Creek Road Tunnels', 'PRR Triple Arch Tunnels'],
    municipality: 'East Caln Township',
    historicVillage: 'Valley Creek / Twin Tunnels',
    category: 'Urban Legends',
    subcategory: 'Tunnel / Cold Case Site',
    historicalPeriod: 'Early 1900s — Present',
    earliestDocumentedAccount: 'c. 1905–1910 (PRR Construction); 1995 (Criminal case)',
    currentStatus: 'Active Single-Lane Road & Rail Underpass',
    accessStatus: 'Public',
    accessNote: 'Active narrow roadway — DO NOT stop vehicles inside the tunnel or enter adjacent creek/rail areas unsafely.',
    classifications: ['Historically Documented', 'Published Folklore'],
    workflowStage: 'Published',
    dateAdded: '2026-11-12',
    dateLastReviewed: '2026-12-16',
    tiktokUrl: 'https://www.tiktok.com/@chestcoafterdark/video/7691675172369091870',
    coordinates: { lat: 40.0150, lng: -75.6980, approximate: false },
    summary:
      'Constructed by the Pennsylvania Railroad in the early 20th century, the “Twin Tunnels” actually feature three parallel masonry arches beneath heavy rail tracks. Alongside echoing urban legends of phantom footsteps and crying sounds, the surrounding creek area carries the sobering real history of the unsolved 1995 “Suitcase Jane Doe” case.',
    historicalRecord: {
      constructionDate: 'c. 1905–1910 (Pennsylvania Railroad expansion)',
      originalPurpose: 'Grade-separated railroad arches carrying Valley Creek and Valley Creek Road beneath PRR tracks',
      formerOwners: 'Pennsylvania Railroad (engineering); current rail/municipal corridor',
      significance:
        'Notable stone-and-brick railway masonry engineering featuring three parallel arches (roadway with vertical air shaft, dry middle chamber, and creek arch).',
      documentedEvents: [
        'Early 1900s: PRR constructs the triple-arch underpass near Downingtown.',
        'Summer 1995: A fisherman near Brandywine Creek close to the tunnels discovers partial human remains inside a maroon suitcase (“Suitcase Jane Doe”), remaining an unresolved cold case.',
      ],
      architecture: 'Three parallel masonry arches; the vehicle tunnel includes an overhead daylight/air shaft rising to rail level.',
      currentCondition: 'Active narrow roadway underpass.',
    },
    legend: {
      overview:
        'Local legends tell of an ostracized young unwed mother who allegedly hanged herself from the air shaft, dropping her infant below, and claim visitors turning off headlights hear crying or pacing footsteps in the empty middle arch.',
      earliestPublished: 'Late 20th-century oral tradition and digital regional folklore features.',
    },
    reportedActivity: [
      {
        summary: 'Visitors report eerie echoing noises, phantom footsteps, and acoustic distortion when engines are shut off inside the tunnel.',
        period: 'Late 20th century — present',
        attribution: 'Regional journalism and online oral collections',
        evidenceType: 'Oral Tradition / Unverified anecdotal accounts',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Actually consists of three parallel masonry arches built by the Pennsylvania Railroad.',
        'In 1995, unidentified partial remains (“Suitcase Jane Doe”) were discovered near the creek adjacent to the tunnels.',
      ],
      documentedFolklore: [
        'The legend of the unwed mother and infant at the air shaft.',
      ],
      reportedExperience: [
        'Anecdotes of footsteps and distant cries heard inside the dry middle arch.',
      ],
      disputedClaim: [
        'No archival newspaper or coroner ledger has substantiated the 19th-century hanging legend.',
      ],
      unknown: [
        'Identity of the 1995 “Suitcase Jane Doe” victim remains officially unresolved.',
      ],
    },
    alternativeExplanations: [
      'Vaulted brick and stone arches act as acoustic echo chambers amplifying distant rail traffic, water dripping, wind whistling down the vertical shaft, and animal vocalizations (such as foxes or barn owls).',
    ],
    timeline: [
      { year: 'c. 1905–1910', title: 'PRR Arch Construction', description: 'Pennsylvania Railroad builds triple masonry arches.', type: 'Construction' },
      { year: '1995', title: '“Suitcase Jane Doe” Discovery', description: 'Unidentified remains recovered near Brandywine Creek close to the tunnels.', type: 'Historical Event' },
    ],
    media: [
      {
        id: 'med-0012-a',
        title: 'HistoricBridges.org Structural Survey — Citation',
        sourceInstitution: 'HistoricBridges.org / Downingtown Area Historical Society',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.historicbridges.org',
        notes: 'Engineering details on Valley Creek stone-and-brick arch configuration.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0012-1',
        title: 'Downingtown Area Historical Society Archives',
        publisher: 'Downingtown Area Historical Society',
        url: 'https://www.downingtownhistory.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: 'Regional railroad engineering and grade crossing transformation.',
      },
      {
        id: 'src-0012-2',
        title: 'Valley Creek Railroad Arch Catalog',
        publisher: 'HistoricBridges.org',
        url: 'https://www.historicbridges.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Academic / Forensic',
        claimsSupported: 'Structural layout of the triple-arch tunnel configuration.',
      },
    ],
    relatedCaseIds: ['cada-0011', 'cada-0016'],
  },
  {
    id: 'cada-0013',
    caseNumber: 'CADA-0013',
    title: 'Historic Lincoln Building & Courthouse Clock Tower',
    alternateNames: ['The Lincoln Room', '28 W. Market Street', 'Chester County Courthouse'],
    municipality: 'West Chester',
    historicVillage: 'Turk\'s Head',
    category: 'Haunted Buildings',
    subcategory: 'Courthouse / Historic Building',
    historicalPeriod: '1833 / 1840s — Present',
    earliestDocumentedAccount: '1788 (Court records on John Tully); 2000s (Hauntings of West Chester)',
    currentStatus: 'Active Civic & Community Foundation Hub',
    accessStatus: 'Public',
    accessNote: 'Exterior publicly visible downtown at High & Market Streets; interior access via scheduled tours and public hours.',
    classifications: ['Historically Documented', 'Published Folklore', 'Attributed Paranormal Report'],
    workflowStage: 'Published',
    dateAdded: '2026-11-15',
    dateLastReviewed: '2026-12-17',
    coordinates: { lat: 39.9592, lng: -75.6051, approximate: false },
    summary:
      'Anchored at West Chester’s historic center, the 1833 Lincoln Building (where the first biography of Abraham Lincoln was written) and nearby Chester County Courthouse anchor three enduring town legends: the ghost of horse thief John Tully, the phantom courthouse clock-tower bell, and the gliding “Red-Headed Girl of Market Street.”',
    historicalRecord: {
      constructionDate: '1833 (Lincoln Building)',
      originalPurpose: 'Newspaper & printing office (Lincoln Building); county seat judicial center (Courthouse)',
      formerOwners: 'Historical private owners; Chester County Community Foundation',
      significance:
        'Historically linked to Abraham Lincoln’s 1860 presidential campaign through the first published biography prepared in the Lincoln Room, and to early Chester County judicial history.',
      documentedEvents: [
        '1788: Historical court records note John Tully convicted of horse theft, publicly punished, and dying in custody.',
        '1833: Brick Lincoln Building constructed at 28 West Market Street.',
        '1860: First biography of Abraham Lincoln written here.',
      ],
      architecture: 'Four-story 19th-century brick commercial architecture paired with Thomas U. Walter’s classical courthouse district nearby.',
      currentCondition: 'Actively used civic and nonprofit spaces.',
      figures: ['John Tully', 'Abraham Lincoln (campaign biography)', 'Malcolm Johnstone (historian)'],
    },
    legend: {
      overview:
        'Local historian Malcolm Johnstone and the Chester County Community Foundation’s “Hauntings of West Chester” video series document legends of John Tully’s chuckling shadow in the Lincoln Building courtyard, the Courthouse clock bell allegedly tolling by itself, and the gentle “Red-Headed Girl of Market Street.”',
      earliestPublished: 'Compiled via oral history and the “Hauntings of West Chester” series (Chester County Community Foundation & County Lines Magazine).',
    },
    reportedActivity: [
      {
        summary: 'Tour guides and staff recount phantom chuckling, groans, shadowy shapes near lower floors of 28 W. Market Street, and unexpected single chimes from the courthouse tower.',
        period: 'Late 20th century — present',
        attribution: 'Chester County Community Foundation / Ghost Tours of West Chester',
        evidenceType: 'Attributed folklore & tour storytelling',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'The Lincoln Building at 28 West Market Street dates to 1833.',
        'The first biography of Abraham Lincoln was penned inside the building.',
        'Court records document the 1788 punishment of John Tully.',
      ],
      documentedFolklore: [
        'Tales of John Tully’s spirit laughing in the courtyard.',
        'The “Ghost in the Clock Tower” ringing courthouse bells.',
        'The “Red-Headed Girl of Market Street” narrated by Malcolm Johnstone.',
      ],
      reportedExperience: [
        'Staff anecdotes collected by local walking-tour organizers.',
      ],
      disputedClaim: [],
      unknown: [
        'Earliest pre-1980 written source for the “Red-Headed Girl” story remains unidentified in archive holdings.',
      ],
    },
    alternativeExplanations: [
      'Automated or wind-triggered strikes, thermal metal expansion, and maintenance resets can cause mechanical tower bells to chime unexpectedly.',
    ],
    timeline: [
      { year: '1788', title: 'John Tully Conviction', description: 'Convicted of horse theft; dies following harsh public punishment.', type: 'Historical Event' },
      { year: '1833', title: 'Lincoln Building Built', description: 'Four-story brick building rises at 28 W. Market Street.', type: 'Construction' },
      { year: '1860', title: 'Lincoln Biography', description: 'First Abraham Lincoln biography authored inside the building.', type: 'Historical Event' },
      { year: '2000s', title: 'Hauntings Series', description: 'Chester County Community Foundation documents local lore.', type: 'Legend Recorded' },
    ],
    media: [
      {
        id: 'med-0013-a',
        title: 'Chester County History Center — Reference Archive',
        sourceInstitution: 'Chester County History Center',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.countylinesmagazine.com',
        notes: 'CCHC maintains downtown court documents and dark history walking tours.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0013-1',
        title: 'Hauntings of West Chester Series',
        author: 'Malcolm Johnstone (narrator)',
        publisher: 'Chester County Community Foundation',
        url: 'https://chescocf.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Published Folklore',
        claimsSupported: 'Lincoln Building, Clock Tower bell, and Red-Headed Girl lore.',
      },
      {
        id: 'src-0013-2',
        title: 'WCU Quad Coverage of West Chester Ghost Tours',
        publisher: 'The Quad — West Chester University',
        url: 'https://wcuquad.com',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Newspaper / Periodical',
        claimsSupported: 'Historical background of 28 W. Market St. and John Tully legend.',
      },
    ],
    relatedCaseIds: ['cada-0014'],
  },
  {
    id: 'cada-0014',
    caseNumber: 'CADA-0014',
    title: 'Philips Memorial Building (WCU)',
    alternateNames: ['Philips Memorial Hall', 'Asplundh Concert Hall'],
    municipality: 'West Chester',
    category: 'Haunted Buildings',
    subcategory: 'University / Auditorium',
    historicalPeriod: '1927 — Present',
    earliestDocumentedAccount: '1927 (Opening); Late 20th-century student publications',
    currentStatus: 'Active University Building',
    accessStatus: 'Public',
    accessNote: 'Active West Chester University campus building; attend public concerts or respect student hours.',
    classifications: ['Historically Documented', 'Published Folklore'],
    workflowStage: 'Published',
    dateAdded: '2026-11-18',
    dateLastReviewed: '2026-12-17',
    coordinates: { lat: 39.9524, lng: -75.5981, approximate: false },
    summary:
      'Opened in 1927 in Collegiate Gothic style (NRHP Reference #81000539), Philips Memorial Building houses the 1,200-seat Emilie K. Asplundh Concert Hall and a celebrated “whispering archway.” Campus lore maintains that past performers still walk its empty stage after hours.',
    historicalRecord: {
      constructionDate: '1927',
      originalPurpose: 'University auditorium, administrative hall, and library tribute to Principal George Morris Philips',
      formerOwners: 'West Chester University of Pennsylvania',
      significance:
        'Part of the West Chester State College Quadrangle Historic District, listed on the National Register of Historic Places (Ref. #81000539).',
      documentedEvents: [
        '1927: Designed by architect Walter F. Price in Collegiate Gothic style.',
        '1981: Entered on the National Register of Historic Places within the Quadrangle District.',
      ],
      architecture: 'Collegiate Gothic stone with gargoyles, stained glass, and the acoustic “whispering archway.”',
      currentCondition: 'Actively maintained campus landmark.',
      figures: ['George Morris Philips', 'Walter F. Price (architect)'],
    },
    legend: {
      overview:
        'Student publications including The Quad and WCUPA Life Magazine regularly recount theater-ghost traditions centered on Asplundh Concert Hall—claiming apparitions of former performers linger backstage and across the empty balcony.',
    },
    reportedActivity: [
      {
        summary: 'Student stagehands and late-night observers cite unexplained sounds in empty auditorium rows and fleeting shadows backstage.',
        period: 'Late 20th century — present',
        attribution: 'WCU student publications (The Quad / WCUPA Life Magazine)',
        evidenceType: 'Campus oral tradition',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Opened in 1927; designed by Walter F. Price.',
        'Listed on the National Register of Historic Places (#81000539).',
        'Features the 1,200-seat Emilie K. Asplundh Concert Hall.',
      ],
      documentedFolklore: [
        'Classic university theater-ghost lore about lingering performers.',
      ],
      reportedExperience: [
        'Recurring student stories passed through campus print features.',
      ],
      disputedClaim: [],
      unknown: [
        'No documented onstage death has been confirmed in university archives to anchor a specific historical spirit identity.',
      ],
    },
    alternativeExplanations: [
      'Large domed concert halls and stone whispering arches naturally project tiny distant whispers, HVAC hums, and stage-rigging settling across great distances.',
    ],
    timeline: [
      { year: '1927', title: 'Philips Hall Opens', description: 'Collegiate Gothic hall dedicated on campus.', type: 'Construction' },
      { year: '1981', title: 'NRHP Listing', description: 'Entered under NRHP Reference #81000539.', type: 'Preservation' },
    ],
    media: [],
    sources: [
      {
        id: 'src-0014-1',
        title: 'National Register of Historic Places — Ref #81000539',
        publisher: 'National Park Service',
        archiveId: 'NRHP #81000539',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Government / NRHP',
        claimsSupported: 'Architecture, 1927 construction date, and historic district status.',
      },
      {
        id: 'src-0014-2',
        title: 'Campus Lore Features',
        publisher: 'WCUPA Life Magazine / The Quad',
        url: 'https://www.wcupalife.com',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Published Folklore',
        claimsSupported: 'Documented campus traditions around Philips Hall.',
      },
    ],
    relatedCaseIds: ['cada-0013'],
  },
  {
    id: 'cada-0015',
    caseNumber: 'CADA-0015',
    title: 'Colonial Theatre',
    alternateNames: ['Colonial Opera House'],
    municipality: 'Phoenixville',
    category: 'Haunted Buildings',
    subcategory: 'Theater',
    historicalPeriod: '1903 — Present',
    earliestDocumentedAccount: '1903 (Opening); Modern FSPI paranormal investigation logs',
    currentStatus: 'Active Nonprofit Historic Cinema & Arts Center',
    accessStatus: 'Public',
    accessNote: 'Open for public film screenings, concerts, and annual Blobfest events.',
    classifications: ['Historically Documented', 'Published Folklore', 'Attributed Paranormal Report'],
    workflowStage: 'Published',
    dateAdded: '2026-11-22',
    dateLastReviewed: '2026-12-17',
    coordinates: { lat: 40.1341, lng: -75.5175, approximate: false },
    summary:
      'Built in 1903 as the Colonial Opera House, this Beaux-Arts Phoenixville landmark hosted Harry Houdini (1917) and gained global film fame in 1958’s The Blob. Regional paranormal teams including Free Spirit Paranormal Investigators have conducted documented after-hours investigations.',
    historicalRecord: {
      constructionDate: '1903',
      originalPurpose: 'Vaudeville opera house, silent cinema, and live theater',
      formerOwners: 'Harry Brownback (founder); restored by Association for the Colonial Theatre (1999)',
      significance:
        'Premier Chester County Beaux-Arts theater and immortalized film location of the 1958 cult classic The Blob.',
      documentedEvents: [
        '1903: Opens as the Colonial Opera House.',
        '1917: Harry Houdini performs a safe-escape act on stage.',
        '1958: Rented for $75 to film the iconic fleeing-crowd scene of The Blob.',
        '1999: Reopens following nonprofit community restoration.',
      ],
      architecture: 'Beaux-Arts theater facade with balcony auditorium and original backstage fly space.',
      currentCondition: 'Actively operating arts center.',
      figures: ['Harry Brownback', 'Harry Houdini', 'Steve McQueen (1958 film)'],
    },
    legend: {
      overview:
        'Longtime staff and volunteers share classic theater-ghost lore of footsteps on the balcony, shifting silhouettes, and odd technical glitches, playfully attributed to vaudeville performers who lingered behind.',
    },
    reportedActivity: [
      {
        summary: 'After-hours investigations by Free Spirit Paranormal Investigators (FSPI) examined backstage spaces, balcony walkways, and the main auditorium for unexplained sounds and temperature shifts.',
        period: '2000s — present',
        attribution: 'The Colonial Theatre official event history & FSPI logs',
        evidenceType: 'Attributed paranormal investigation reports',
      },
    ],
    factVsFolklore: {
      historicalFact: [
        'Opened in 1903; Harry Houdini appeared in 1917.',
        'Featured in the 1958 film The Blob.',
        'Restored and reopened by ACT in 1999.',
      ],
      documentedFolklore: [
        'Vaudeville-era theater ghost stories shared at local “Haunted History” talks.',
      ],
      reportedExperience: [
        'Documented after-hours investigation events hosted on site.',
      ],
      disputedClaim: [],
      unknown: [
        'No archival death record specifically identifies an individual spirit tied to the auditorium.',
      ],
    },
    alternativeExplanations: [
      'Century-old theater rigging, wooden balcony framing, and modern HVAC/projector systems produce routine mechanical sounds and drafts after lights go out.',
    ],
    timeline: [
      { year: '1903', title: 'Opera House Opens', description: 'Harry Brownback opens the Beaux-Arts venue.', type: 'Construction' },
      { year: '1917', title: 'Houdini Appearance', description: 'Harry Houdini escapes from a safe on stage.', type: 'Historical Event' },
      { year: '1958', title: 'The Blob Filming', description: 'Iconic theater-escape scene filmed in Phoenixville.', type: 'Historical Event' },
      { year: '1999', title: 'Restoration Reopening', description: 'Reopens as nonprofit cultural center.', type: 'Preservation' },
    ],
    media: [],
    sources: [
      {
        id: 'src-0015-1',
        title: 'Our History — The Colonial Theatre',
        publisher: 'Association for the Colonial Theatre',
        url: 'https://thecolonialtheatre.com/our-history',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: '1903 founding, Houdini performance, 1958 film, and 1999 restoration.',
      },
      {
        id: 'src-0015-2',
        title: 'Colonial Theatre Architectural Profile',
        publisher: 'Atlas Obscura / Cinema Treasures',
        url: 'https://www.atlasobscura.com',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Published Folklore',
        claimsSupported: 'Beaux-Arts architecture and Blobfest history.',
      },
    ],
    relatedCaseIds: ['cada-0016'],
  },
  {
    id: 'cada-0016',
    caseNumber: 'CADA-0016',
    title: 'Historic Yellow Springs & Washington Hall',
    alternateNames: ['Yellow Springs Revolutionary War Hospital'],
    municipality: 'West Pikeland Township',
    historicVillage: 'Chester Springs',
    category: 'Dark Historical Sites',
    subcategory: 'Revolutionary War Hospital Ruins',
    historicalPeriod: '1777 — Present',
    earliestDocumentedAccount: '1777–1778 (Muster rolls & Moore Archives)',
    currentStatus: 'Preserved Historic Village & Ruin Foundations',
    accessStatus: 'Public',
    accessNote: 'Public historic village grounds in Chester Springs; respect posted gallery and ruin preservation signage.',
    classifications: ['Historically Documented'],
    workflowStage: 'Published',
    dateAdded: '2026-11-26',
    dateLastReviewed: '2026-12-18',
    coordinates: { lat: 40.0681, lng: -75.6172, approximate: false },
    summary:
      'Authorized by George Washington in late 1777, Washington Hall at Yellow Springs was the only purpose-built military hospital constructed during the American Revolution. Treating Valley Forge soldiers ravaged by typhus and dysentery, its stone ruins evoke a somber atmosphere—though mainstream ghost-story documentation remains notably scarce.',
    historicalRecord: {
      constructionDate: '1777–1778',
      originalPurpose: 'Continental Army military hospital serving Valley Forge encampment',
      formerOwners: 'Continental Army; later spa resort, Soldiers’ Orphan School, PAFA country school; Historic Yellow Springs',
      significance:
        'Unique surviving archaeological and architectural record of the Revolution’s sole purpose-built military hospital.',
      documentedEvents: [
        '1777–1778: Constructed under oversight of physicians Dr. Samuel Kennedy and Dr. Bodo Otto.',
        'Disease (typhus, dysentery) claims numerous soldiers buried nearby.',
        '19th–20th centuries: Evolves through mineral spa, orphan school, and fine arts country school.',
      ],
      architecture: 'Stone ruin foundations of Washington Hall within a preserved historic village.',
      currentCondition: 'Carefully preserved nonprofit historic village and arts center.',
      figures: ['General George Washington', 'Dr. Samuel Kennedy', 'Dr. Bodo Otto'],
    },
    legend: {
      overview:
        'This archive notes transparently that unlike commercialized haunted sites, explicit mainstream ghost stories tied to Historic Yellow Springs are rare. Travel features frequently emphasize the “eerie quiet” of Washington Hall’s stone foundations due to the site’s genuine Revolutionary tragedy.',
    },
    reportedActivity: [],
    factVsFolklore: {
      historicalFact: [
        'Only purpose-built Continental Army hospital authorized during the Revolutionary War.',
        'Served ill and wounded troops from Valley Forge under Drs. Kennedy and Otto.',
        'The Moore Archives holds primary correspondence and muster records.',
      ],
      documentedFolklore: [
        'Modern atmospheric impressions of the stone ruins in regional travel media.',
      ],
      reportedExperience: [
        'No formally attributed eyewitness ghost reports exist in the Moore Archives or this database.',
      ],
      disputedClaim: [],
      unknown: [
        'Exact locations of all individual Revolutionary hospital burials remain incompletely documented.',
      ],
    },
    alternativeExplanations: [],
    timeline: [
      { year: '1777–1778', title: 'Hospital Constructed', description: 'Washington Hall erected to treat Valley Forge troops.', type: 'Construction' },
      { year: '1868', title: 'Soldiers’ Orphan School', description: 'Becomes Chester County Soldiers’ Orphan School following Civil War.', type: 'Historical Event' },
      { year: '1970s', title: 'Historic Preservation', description: 'Historic Yellow Springs founded to preserve village and archives.', type: 'Preservation' },
    ],
    media: [
      {
        id: 'med-0016-a',
        title: 'The Moore Archives — PastPerfect Online Citation',
        sourceInstitution: 'Historic Yellow Springs',
        licensingStatus: 'Rights Reserved — Citation Only',
        sourceUrl: 'https://www.yellowsprings.org',
        notes: 'Contains primary muster records and vertical files.',
        type: 'Document Scan',
      },
    ],
    sources: [
      {
        id: 'src-0016-1',
        title: 'Historic Yellow Springs — Revolutionary War Hospital',
        publisher: 'Historic Yellow Springs / The Moore Archives',
        url: 'https://www.yellowsprings.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Historical Society Archive',
        claimsSupported: '1777 authorization, medical leadership, and multi-era history.',
      },
      {
        id: 'src-0016-2',
        title: 'WHYY Historical Feature on Yellow Springs Hospital',
        publisher: 'WHYY',
        url: 'https://whyy.org',
        dateAccessed: '2026-12-18',
        sourceClassification: 'Newspaper / Periodical',
        claimsSupported: 'Disease toll and purpose-built military hospital context.',
      },
    ],
    relatedCaseIds: ['cada-0001', 'cada-0015'],
  },
];

// Strictly 1-to-1 unique artwork mapping — NO image is ever reused across two different case files.
// Cases without a dedicated generated photo yet display a bespoke typographic archival dossier plate.
const ARTWORK_MAP: Record<string, { image: string; caption: string }> = {
  'cada-0001': {
    image: CASE_ARTWORK.battlefield,
    caption: 'Illustrative atmospheric artwork created specifically for Paoli Battlefield & Memorial Grounds — not a historical photograph.',
  },
  'cada-0002': {
    image: '/src/assets/images/cada_0002_clouds_1797652146377.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Battle of the Clouds — not a historical photograph.',
  },
  'cada-0003': {
    image: CASE_ARTWORK.institution,
    caption: 'Illustrative atmospheric artwork created specifically for Pennhurst State School and Hospital — not a historical photograph.',
  },
  'cada-0004': {
    image: '/src/assets/images/cada_0004_duffys_cut_1797652146193.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Duffy’s Cut — not a historical photograph.',
  },
  'cada-0005': {
    image: CASE_ARTWORK.colonialInn,
    caption: 'Illustrative atmospheric artwork created specifically for General Warren Inne — not a historical photograph.',
  },
  'cada-0006': {
    image: '/src/assets/images/cada_0006_stottsville_inn_1797652146604.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Stottsville Inn — not a historical photograph.',
  },
  'cada-0007': {
    image: '/src/assets/images/cada_0007_red_rose_inn_1797652147322.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Red Rose Inn — not a historical photograph.',
  },
  'cada-0008': {
    image: '/src/assets/images/cada_0008_octoraro_hotel_1797652148293.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Octoraro Hotel & Tavern — not a historical photograph.',
  },
  'cada-0009': {
    image: CASE_ARTWORK.cemetery,
    caption: 'Illustrative atmospheric artwork created specifically for The Ticking Tombstone of London Tract — not a historical photograph.',
  },
  'cada-0010': {
    image: '/src/assets/images/cada_0010_blue_ball_inn_1797652475560.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Blue Ball Inn & Tavern — not a historical photograph.',
  },
  'cada-0011': {
    image: '/src/assets/images/cada_0011_cossart_road_1797652168800.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Cossart Road (“Devil’s Road”) — not a historical photograph.',
  },
  'cada-0012': {
    image: CASE_ARTWORK.railTunnel,
    caption: 'Illustrative atmospheric artwork created specifically for Downingtown Twin Tunnels — not a historical photograph.',
  },
  'cada-0013': {
    image: CASE_ARTWORK.courthouse,
    caption: 'Illustrative atmospheric artwork created specifically for Historic Lincoln Building & Courthouse Clock Tower — not a historical photograph.',
  },
  'cada-0014': {
    image: '/src/assets/images/cada_0014_philips_memorial_1797652475432.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Philips Memorial Building (WCU) — not a historical photograph.',
  },
  'cada-0015': {
    image: '/src/assets/images/cada_0015_colonial_theatre_1797652476094.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Colonial Theatre — not a historical photograph.',
  },
  'cada-0016': {
    image: '/src/assets/images/cada_0016_yellow_springs_1797652477038.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Historic Yellow Springs & Washington Hall — not a historical photograph.',
  },
  'cada-0017': {
    image: '/src/assets/images/cada_0017_brandywine_farm_1797652477106.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Brandywine Battlefield & Thornbury Farm — not a historical photograph.',
  },
  'cada-0018': {
    image: '/src/assets/images/cada_0018_dilworthtown_inn_1797652478072.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for The Pear at Dilworthtown Inn — not a historical photograph.',
  },
  'cada-0019': {
    image: '/src/assets/images/cada_0019_iron_hill_1797652643009.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Iron Hill Building (3 E. Gay Street) — not a historical photograph.',
  },
  'cada-0020': {
    image: '/src/assets/images/cada_0020_side_bar_1797652644667.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for The Side Bar — not a historical photograph.',
  },
  'cada-0021': {
    image: '/src/assets/images/cada_0021_embreeville_1797652644896.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Embreeville Poorhouse & Potter’s Field — not a historical photograph.',
  },
  'cada-0022': {
    image: '/src/assets/images/cada_0022_lukens_greystone_1797652645481.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Lukens Historic District — not a historical photograph.',
  },
  'cada-0023': {
    image: '/src/assets/images/cada_0023_warwick_furnace_1797652644801.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Warwick Furnace Ruins — not a historical photograph.',
  },
  'cada-0024': {
    image: '/src/assets/images/cada_0024_marshallton_1797652645858.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Marshallton Historic Village — not a historical photograph.',
  },
  'cada-0025': {
    image: '/src/assets/images/cada_0025_cedarcroft_1797653332736.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Cedarcroft — Bayard Taylor Estate — not a historical photograph.',
  },
  'cada-0026': {
    image: '/src/assets/images/cada_0026_rapps_dam_bridge_1797653333869.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Rapps Dam Covered Bridge — not a historical photograph.',
  },
  'cada-0027': {
    image: '/src/assets/images/cada_0027_knox_bridge_1797653334148.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Knox Covered Bridge — not a historical photograph.',
  },
  'cada-0028': {
    image: '/src/assets/images/cada_0028_coatesville_creature_1797653334441.jpg',
    caption: 'Illustrative atmospheric artwork inspired by The Coatesville Creature of 1939 folklore lead — not a real historical photograph.',
  },
  'cada-0029': {
    image: '/src/assets/images/cada_0029_waynesborough_1797693781761.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Historic Waynesborough & General Anthony Wayne — not a historical photograph.',
  },
  'cada-0030': {
    image: '/src/assets/images/cada_0030_saint_peters_inn_1797693781354.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for The Inn at Saint Peter’s Village — not a historical photograph.',
  },
  'cada-0031': {
    image: '/src/assets/images/cada_0031_ship_inn_exton_1797693781850.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for The Ship Inn (Exton) — not a historical photograph.',
  },
  'cada-0032': {
    image: '/src/assets/images/cada_0032_welsh_mountain_1874_1797693781556.jpg',
    caption: 'Illustrative atmospheric artwork inspired by the 1874 Welsh Mountain & Parkesburg press folklore — not a real historical photograph.',
  },
  'cada-0033': {
    image: '/src/assets/images/cada_0033_everhart_park_1797693783166.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Everhart Park (“Everhart Grove”) — not a historical photograph.',
  },
  'cada-0034': {
    image: '/src/assets/images/cada_0034_midnight_rider_paoli_1797693783219.jpg',
    caption: 'Illustrative atmospheric artwork inspired by The Midnight Ghost Rider of Paoli legend — not a historical photograph.',
  },
  'cada-0035': {
    image: '/src/assets/images/cada_0035_seven_stars_inn_1797694015844.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for The Seven Stars Inn (East Vincent Township) — not a historical photograph.',
  },
  'cada-0036': {
    image: '/src/assets/images/cada_0036_phoenixville_library_1797694016003.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Phoenixville Public Library — not a historical photograph.',
  },
  'cada-0037': {
    image: '/src/assets/images/cada_0037_birmingham_meetinghouse_1797694017042.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Birmingham Friends Meetinghouse — not a historical photograph.',
  },
  'cada-0038': {
    image: '/src/assets/images/cada_0038_hammer_hollow_mill_1797694017583.jpg',
    caption: 'Illustrative atmospheric artwork inspired by The Spirit of Hammer Hollow mill-wheel legend — not a historical photograph.',
  },
  'cada-0039': {
    image: '/src/assets/images/cada_0039_eagle_tavern_1797694018049.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for The Eagle Tavern (Chester Springs) — not a historical photograph.',
  },
  'cada-0040': {
    image: '/src/assets/images/cada_0040_marshall_square_park_1797694018179.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Marshall Square Park & Hemlock Alley — not a historical photograph.',
  },
  'cada-0041': {
    image: '/src/assets/images/cada_0041_nottingham_woods_1797694561460.jpg',
    caption: 'Illustrative atmospheric artwork depicting the wooded Nottingham Glen Roy Road corridor (BFRO #30531) — not a sighting photograph.',
  },
  'cada-0042': {
    image: '/src/assets/images/cada_0042_ramsey_hall_wcu_1797694561933.jpg',
    caption: 'Illustrative atmospheric artwork inspired by the former Ramsey Hall (West Chester University) — not a historical photograph.',
  },
  'cada-0043': {
    image: '/src/assets/images/cada_0043_hollinger_fieldhouse_1797694562303.jpg',
    caption: 'Illustrative atmospheric artwork inspired by Hollinger Field House stairwell lore (West Chester University) — not a historical photograph.',
  },
  'cada-0044': {
    image: '/src/assets/images/cada_0044_waynebrook_inn_1797694563279.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for The Waynebrook Inn (Honey Brook) — not a historical photograph.',
  },
  'cada-0045': {
    image: '/src/assets/images/cada_0045_oaklands_cemetery_1797694563740.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Oaklands Cemetery & the 1944 B-25 crash site — not a historical photograph.',
  },
  'cada-0046': {
    image: '/src/assets/images/cada_0046_st_peters_great_valley_1797694563911.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for St. Peter’s Church in the Great Valley — not a historical photograph.',
  },
  'cada-0047': {
    image: '/src/assets/images/cada_0047_oakbourne_mansion_1798162077478.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Oakbourne Mansion & Water Tower (Westtown Township) — not a historical photograph.',
  },
  'cada-0048': {
    image: '/src/assets/images/cada_0048_moore_hall_1798162077479.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Moore Hall (Schuylkill Township) — not a historical photograph.',
  },
  'cada-0049': {
    image: '/src/assets/images/cada_0049_coventryville_forge_1798162077912.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Coventryville Historic District & Coventry Forge (South Coventry Township) — not a historical photograph.',
  },
  'cada-0050': {
    image: '/src/assets/images/cada_0050_old_kennett_meetinghouse_1798162077760.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Old Kennett Meetinghouse & Attic Loft (Kennett Township) — not a historical photograph.',
  },
  'cada-0051': {
    image: '/src/assets/images/cada_0051_okehocking_sugartown_1798162077397.jpg',
    caption: 'Illustrative atmospheric artwork created specifically for Okehocking Preserve & Historic Sugartown Crossroads (Willistown Township) — not a historical photograph.',
  },
};

export const INITIAL_CASE_FILES: CaseFile[] = [...BASE_CASE_FILES, ...ADDITIONAL_CASE_FILES].map((cf) => {
  const art = ARTWORK_MAP[cf.id];
  return {
    ...cf,
    coverImage: art?.image ? withBase(art.image) : undefined,
    coverCaption: art?.caption,
  };
});

export const CATEGORY_LIST = [
  'Haunted Buildings',
  'Haunted Locations',
  'Dark Historical Sites',
  'Urban Legends',
  'Paranormal Encounters',
  'Cryptids & Unexplained',
  'Debunked Legends',
] as const;

export const INITIAL_RESEARCH_QUEUE = [
  { name: 'Coatesville Service Building Apparition Lead', municipality: 'Coatesville', status: 'Discovered', note: 'Secondary folklore lead reporting cycling lights and an apparition; awaiting primary worker or newspaper corroboration.' },
  { name: 'Bradford Avenue Historic Homes Lore', municipality: 'Downingtown', status: 'Research Pending', note: 'Generational residential lore — private property caution applies; verify any published historic newspaper citations first.' },
  { name: 'Valley Forge Washington’s Headquarters (Boundary Review)', municipality: 'Tredyffrin Township', status: 'Research Pending', note: 'NRHP #73001655 sits primarily in Montgomery County bordering Chester County — verify Chester County connection rule before publication.' },
  { name: 'Phantom Hitchhiker of the Pennsylvania Turnpike', municipality: 'Uwchlan Township', status: 'Discovered', note: 'Broad statewide urban legend; locate Chester County-specific newspaper citations prior to publishing.' },
  { name: 'White Clay Creek Folklore', municipality: 'London Britain Township', status: 'Discovered', note: 'Search Chester County Library System & local papers for independently documented creek legends.' },
  { name: 'Pine Grove & Speakman Covered Bridges', municipality: 'Lower Oxford Township', status: 'Source Review', note: 'Verify historical construction dates and locate any documented bridge folklore beyond generic rumors.' },
];

import type { CaseFile } from '../types';

const PASSPORT_STORAGE_KEY = 'chestco_haunted_passport_v1';
const PASSPORT_EVENT = 'chestco:passport-changed';

export interface PassportSiteStamp {
  caseId: string;
  stampedAt: string;
  gpsVerified: boolean;
}

export interface PassportState {
  readCaseIds: string[];
  siteStamps: Record<string, PassportSiteStamp>;
  evidencePhotosCount?: number;
}

function emptyState(): PassportState {
  return { readCaseIds: [], siteStamps: {}, evidencePhotosCount: 0 };
}

export function readPassportState(): PassportState {
  if (typeof window === 'undefined') return emptyState();
  try {
    const raw = JSON.parse(window.localStorage.getItem(PASSPORT_STORAGE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return emptyState();
    const readCaseIds = Array.isArray(raw.readCaseIds)
      ? raw.readCaseIds.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const siteStamps =
      raw.siteStamps && typeof raw.siteStamps === 'object'
        ? (raw.siteStamps as Record<string, PassportSiteStamp>)
        : {};
    const evidencePhotosCount = Math.max(0, Number(raw.evidencePhotosCount) || 0);
    return { readCaseIds, siteStamps, evidencePhotosCount };
  } catch {
    return emptyState();
  }
}

function writePassportState(state: PassportState) {
  try {
    window.localStorage.setItem(PASSPORT_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(PASSPORT_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function recordPassportCaseRead(caseId: string): void {
  if (!caseId || typeof window === 'undefined') return;
  const cur = readPassportState();
  if (cur.readCaseIds.includes(caseId)) return;
  writePassportState({
    ...cur,
    readCaseIds: [caseId, ...cur.readCaseIds].slice(0, 120),
  });
}

export function stampPassportSite(caseId: string, gpsVerified = false): PassportState {
  const cur = readPassportState();
  const next: PassportState = {
    readCaseIds: cur.readCaseIds.includes(caseId) ? cur.readCaseIds : [caseId, ...cur.readCaseIds],
    siteStamps: {
      ...cur.siteStamps,
      [caseId]: {
        caseId,
        stampedAt: new Date().toISOString().slice(0, 10),
        gpsVerified: gpsVerified || Boolean(cur.siteStamps[caseId]?.gpsVerified),
      },
    },
  };
  writePassportState(next);
  return next;
}

export function removePassportSiteStamp(caseId: string): PassportState {
  const cur = readPassportState();
  const nextStamps = { ...cur.siteStamps };
  delete nextStamps[caseId];
  const next: PassportState = { ...cur, siteStamps: nextStamps };
  writePassportState(next);
  return next;
}

export function recordEvidencePhotoSubmitted(): void {
  if (typeof window === 'undefined') return;
  const cur = readPassportState();
  writePassportState({
    ...cur,
    evidencePhotosCount: (cur.evidencePhotosCount || 0) + 1,
  });
}

export function getPassportEventName(): string {
  return PASSPORT_EVENT;
}

export interface WaxSealBadge {
  id: string;
  title: string;
  subtitle: string;
  requirement: string;
  earned: boolean;
  progressText: string;
  sealColor: 'crimson' | 'brass' | 'slate';
}

export function evaluatePassportSeals(
  state: PassportState,
  cases: CaseFile[]
): {
  seals: WaxSealBadge[];
  earnedCount: number;
  rankTitle: string;
  readCount: number;
  fieldStampCount: number;
} {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const readCases = state.readCaseIds
    .map((id) => byId.get(id))
    .filter((c): c is CaseFile => Boolean(c));

  const colonialReads = readCases.filter((c) =>
    /17\d{2}|colonial|revolution/i.test(`${c.historicalPeriod} ${c.earliestDocumentedAccount || ''}`)
  ).length;

  const nineteenthReads = readCases.filter((c) =>
    /18\d{2}|19th|victorian|civil war/i.test(`${c.historicalPeriod} ${c.earliestDocumentedAccount || ''}`)
  ).length;

  const distinctCategories = new Set(readCases.map((c) => c.category)).size;
  const fieldStampCount = Object.keys(state.siteStamps).length;

  let pulseCount = 0;
  let quizBestScore = 0;
  if (typeof window !== 'undefined') {
    try {
      const pulseVotes = JSON.parse(window.localStorage.getItem('chestco_field_pulse_votes_v1') || '{}');
      if (pulseVotes && typeof pulseVotes === 'object') {
        pulseCount = Object.keys(pulseVotes).length;
      }
      const quiz = JSON.parse(window.localStorage.getItem('chestco_fact_legend_quiz_v1') || 'null');
      if (quiz && typeof quiz === 'object') {
        quizBestScore = Number(quiz.bestScore) || 0;
      }
    } catch {
      // ignore storage errors
    }
  }

  const seals: WaxSealBadge[] = [
    {
      id: 'first-dossier',
      title: 'Archive Initiate',
      subtitle: 'First Dossier Opened',
      requirement: 'Read at least 1 Chester County case file',
      earned: readCases.length >= 1,
      progressText: `${Math.min(1, readCases.length)} / 1`,
      sealColor: 'crimson',
    },
    {
      id: 'revolutionary-corridor',
      title: 'Revolutionary Ghost Hunter',
      subtitle: '1700s & Colonial Corridor',
      requirement: 'Explore 2 Colonial or Revolutionary War cases',
      earned: colonialReads >= 2,
      progressText: `${Math.min(2, colonialReads)} / 2`,
      sealColor: 'brass',
    },
    {
      id: 'nineteenth-century',
      title: '19th-Century Chronicler',
      subtitle: 'Railroads, Taverns & Lore',
      requirement: 'Explore 3 nineteenth-century dossiers',
      earned: nineteenthReads >= 3,
      progressText: `${Math.min(3, nineteenthReads)} / 3`,
      sealColor: 'brass',
    },
    {
      id: 'category-explorer',
      title: 'County Folklore Scholar',
      subtitle: 'Cross-Category Explorer',
      requirement: 'Read dossiers across 5 archive categories',
      earned: distinctCategories >= 5,
      progressText: `${Math.min(5, distinctCategories)} / 5`,
      sealColor: 'crimson',
    },
    {
      id: 'field-pulse',
      title: 'Field Pulse Witness',
      subtitle: 'Community Check-In',
      requirement: 'Log at least 1 Field Pulse check-in on a dossier',
      earned: pulseCount >= 1,
      progressText: `${Math.min(1, pulseCount)} / 1`,
      sealColor: 'crimson',
    },
    {
      id: 'fact-vs-legend',
      title: 'Archival Skeptic & Historian',
      subtitle: 'Fact vs. Legend Honors',
      requirement: 'Score 7/10 or higher on the Fact vs. Legend Quiz',
      earned: quizBestScore >= 7,
      progressText: `${Math.min(7, quizBestScore)} / 7`,
      sealColor: 'brass',
    },
    {
      id: 'public-traveler',
      title: 'Chester County Field Traveler',
      subtitle: 'Public Landmark Stamp',
      requirement: 'Stamp 1 public-access Chester County landmark below',
      earned: fieldStampCount >= 1,
      progressText: `${Math.min(1, fieldStampCount)} / 1`,
      sealColor: 'crimson',
    },
    {
      id: 'field-photographer',
      title: 'Field Photographer',
      subtitle: 'Evidence & Sketch Board',
      requirement: 'Submit 1 public-roadway field photo or sketch to the Evidence Board',
      earned: (state.evidencePhotosCount || 0) >= 1,
      progressText: `${Math.min(1, state.evidencePhotosCount || 0)} / 1`,
      sealColor: 'brass',
    },
    {
      id: 'master-archivist',
      title: 'Master After-Dark Archivist',
      subtitle: 'Deep Archive Investigation',
      requirement: 'Explore 12 Chester County case dossiers',
      earned: readCases.length >= 12,
      progressText: `${Math.min(12, readCases.length)} / 12`,
      sealColor: 'brass',
    },
  ];

  const earnedCount = seals.filter((s) => s.earned).length;
  const rankTitle =
    earnedCount >= 7
      ? 'Master County Archivist'
      : earnedCount >= 5
      ? 'Senior Field Investigator'
      : earnedCount >= 3
      ? 'Brandywine Folklore Tracker'
      : earnedCount >= 1
      ? 'Chester County Researcher'
      : 'New Archive Visitor';

  return {
    seals,
    earnedCount,
    rankTitle,
    readCount: readCases.length,
    fieldStampCount,
  };
}

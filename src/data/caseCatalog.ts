import { CATEGORY_LIST, INITIAL_CASE_FILES, INITIAL_RESEARCH_QUEUE } from './caseFiles';
import { caseRevision } from '../lib/investigatorWorkspace';

function extractEarliestYear(period?: string, timeline?: Array<{ year?: string }>): number {
  const candidates: number[] = [];
  const collect = (raw?: string) => {
    if (!raw) return;
    const matches = raw.match(/\b(1[6-9]\d{2}|20[0-2]\d)\b/g);
    if (matches) {
      for (const m of matches) candidates.push(Number(m));
    }
  };
  collect(period);
  if (Array.isArray(timeline)) {
    for (const item of timeline) collect(item.year);
  }
  return candidates.length > 0 ? Math.min(...candidates) : 1850;
}

// Derive every card from the canonical archive. The production build evaluates
// this module once and ships its result without the full histories and citations.
export const catalog = {
  categories: CATEGORY_LIST,
  pendingQueue: INITIAL_RESEARCH_QUEUE.length,
  cases: INITIAL_CASE_FILES.map(c => ({
    id: c.id,
    caseNumber: c.caseNumber,
    title: c.title,
    summary: c.summary,
    municipality: c.municipality,
    category: c.category,
    subcategory: c.subcategory,
    historicalPeriod: c.historicalPeriod,
    earliestYear: extractEarliestYear(c.historicalPeriod, c.timeline),
    accessStatus: c.accessStatus,
    classifications: c.classifications,
    dateAdded: c.dateAdded,
    dateLastReviewed: c.dateLastReviewed,
    featured: c.featured,
    coverImage: c.coverImage,
    coverCaption: c.coverCaption,
    sourceCount: c.sources.length,
    mediaCount: c.media.length,
    activityCount: c.reportedActivity.length,
    revision: caseRevision(c),
  })),
};

export type CaseCard = typeof catalog.cases[number];

import { CATEGORY_LIST, INITIAL_CASE_FILES, INITIAL_RESEARCH_QUEUE } from './caseFiles';
import { caseRevision } from '../lib/investigatorWorkspace';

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
    accessStatus: c.accessStatus,
    classifications: c.classifications,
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

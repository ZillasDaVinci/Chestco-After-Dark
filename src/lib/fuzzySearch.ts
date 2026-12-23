import type { CaseCard } from '../data/caseCatalog';

/**
 * Lightweight bounded Damerau-Levenshtein distance for typo-tolerant archive queries.
 * Returns early once distance exceeds maxDist so scanning 50+ cases stays < 1ms.
 */
function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Int32Array(n + 1);
  let curr = new Int32Array(n + 1);
  let prevPrev = new Int32Array(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = i;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ai === b.charCodeAt(j - 1) ? 0 : 1;
      let val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (
        i > 1 &&
        j > 1 &&
        ai === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === b.charCodeAt(j - 1)
      ) {
        val = Math.min(val, prevPrev[j - 2] + 1);
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prevPrev;
    prevPrev = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface FuzzyCaseMatch {
  caseItem: CaseCard;
  score: number;
  matchedField: string;
}

/**
 * Scores a single CaseCard against a user query with exact substring + typo tolerance.
 * Returns 0 when no match; higher score = stronger relevance.
 */
export function scoreCaseQuery(c: CaseCard, rawQuery: string): FuzzyCaseMatch | null {
  const q = normalize(rawQuery);
  if (!q) return { caseItem: c, score: 1, matchedField: '' };

  const titleNorm = normalize(c.title);
  const numNorm = normalize(c.caseNumber);
  const muniNorm = normalize(c.municipality);
  const subNorm = normalize(c.subcategory || '');
  const catNorm = normalize(c.category);
  const summaryNorm = normalize(c.summary);
  const classNorm = normalize((c.classifications || []).join(' '));

  // Direct substring hits (highest confidence)
  if (numNorm.includes(q)) return { caseItem: c, score: 120, matchedField: c.caseNumber };
  if (titleNorm.startsWith(q)) return { caseItem: c, score: 110, matchedField: c.title };
  if (titleNorm.includes(q)) return { caseItem: c, score: 95, matchedField: c.title };
  if (muniNorm.includes(q)) return { caseItem: c, score: 85, matchedField: c.municipality };
  if (subNorm.includes(q)) return { caseItem: c, score: 78, matchedField: c.subcategory };
  if (catNorm.includes(q)) return { caseItem: c, score: 72, matchedField: c.category };
  if (classNorm.includes(q)) return { caseItem: c, score: 66, matchedField: 'Classification' };
  if (summaryNorm.includes(q)) return { caseItem: c, score: 62, matchedField: 'Summary' };

  // Token-level typo tolerance (e.g. "penherst" -> "pennhurst", "dufy" -> "duffys")
  const queryTokens = q.split(' ').filter((t) => t.length >= 2);
  if (queryTokens.length === 0) return null;

  const targetWords = `${titleNorm} ${muniNorm} ${catNorm} ${subNorm} ${classNorm}`
    .split(' ')
    .filter((w) => w.length >= 2);

  let matchedCount = 0;
  let score = 0;

  for (const qt of queryTokens) {
    const maxDist = qt.length >= 7 ? 2 : qt.length >= 4 ? 1 : 0;
    let bestForToken = 0;

    for (const tw of targetWords) {
      if (tw.includes(qt)) {
        bestForToken = Math.max(bestForToken, 42);
        break;
      }
      if (maxDist > 0) {
        // Also compare against same-length prefix of longer words ("penherst" vs "pennhurst")
        const candidate = tw.length > qt.length + maxDist ? tw.slice(0, qt.length + 1) : tw;
        const dist = boundedEditDistance(qt, candidate, maxDist);
        if (dist <= maxDist) {
          bestForToken = Math.max(bestForToken, dist === 1 ? 34 : 24);
        }
      }
    }

    if (bestForToken > 0) {
      matchedCount += 1;
      score += bestForToken;
    }
  }

  if (matchedCount === queryTokens.length) {
    return { caseItem: c, score, matchedField: 'Fuzzy match' };
  }
  return null;
}

export function fuzzyFilterCases(cases: CaseCard[], rawQuery: string): FuzzyCaseMatch[] {
  const q = rawQuery.trim();
  if (!q) return cases.map((caseItem) => ({ caseItem, score: 1, matchedField: '' }));

  const results: FuzzyCaseMatch[] = [];
  for (const c of cases) {
    const hit = scoreCaseQuery(c, q);
    if (hit) results.push(hit);
  }
  results.sort((a, b) => b.score - a.score || a.caseItem.caseNumber.localeCompare(b.caseItem.caseNumber));
  return results;
}

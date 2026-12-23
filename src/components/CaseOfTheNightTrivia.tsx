import React, { useMemo, useState } from 'react';
import { Award, BookOpen, Calendar, CheckCircle2, Flame, Share2, Sparkles, XCircle } from 'lucide-react';
import type { CaseFile } from '../types';

interface DailyTriviaQuestion {
  id: string;
  caseFile: CaseFile;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface DailyTriviaStats {
  lastCompletedDay: string;
  lastScore: number;
  lastResults: boolean[];
  streak: number;
  bestStreak: number;
  totalXp: number;
  daysPlayed: number;
}

const STORAGE_KEY = 'chestco_daily_case_trivia_v1';

function getEasternDateKey(): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function loadStats(): DailyTriviaStats {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        lastCompletedDay: String(raw.lastCompletedDay || ''),
        lastScore: Number(raw.lastScore) || 0,
        lastResults: Array.isArray(raw.lastResults) ? raw.lastResults.map(Boolean) : [],
        streak: Number(raw.streak) || 0,
        bestStreak: Number(raw.bestStreak) || 0,
        totalXp: Number(raw.totalXp) || 0,
        daysPlayed: Number(raw.daysPlayed) || 0,
      };
    }
  } catch {
    // ignore corrupt storage
  }
  return {
    lastCompletedDay: '',
    lastScore: 0,
    lastResults: [],
    streak: 0,
    bestStreak: 0,
    totalXp: 0,
    daysPlayed: 0,
  };
}

function saveStats(stats: DailyTriviaStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage failure
  }
}

function buildDailyQuestions(cases: CaseFile[], dayKey: string): DailyTriviaQuestion[] {
  if (cases.length < 4) return [];
  const rand = seededRandom(hashSeed(`chestco-trivia-${dayKey}`));
  const pool = [...cases];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const chosen = pool.slice(0, 5);
  const allMunis = Array.from(new Set(cases.map((c) => c.municipality).filter(Boolean)));
  const allCats = Array.from(new Set(cases.map((c) => c.category).filter(Boolean)));
  const allEras = Array.from(new Set(cases.map((c) => c.historicalPeriod).filter(Boolean)));

  return chosen.map((cf, idx) => {
    const variant = idx % 3;
    const pickDistractors = (source: string[], exclude: string, count: number): string[] => {
      const filtered = source.filter((item) => item && item !== exclude);
      const copy = [...filtered];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy.slice(0, count);
    };

    let prompt = '';
    let correct = '';
    let distractors: string[] = [];
    let explanation = '';

    if (variant === 0) {
      prompt = `Which Chester County municipality is home to Case ${cf.caseNumber} — "${cf.title}"?`;
      correct = cf.municipality;
      distractors = pickDistractors(allMunis, correct, 3);
      explanation = `${cf.title} (${cf.caseNumber}) is documented in ${cf.municipality}. ${cf.summary.slice(0, 140)}...`;
    } else if (variant === 1) {
      prompt = `Under which archive classification is "${cf.title}" (${cf.municipality}) filed?`;
      correct = cf.category;
      distractors = pickDistractors(allCats, correct, 3);
      explanation = `${cf.title} is archived under "${cf.category}" (${cf.historicalPeriod}, Access: ${cf.accessStatus}).`;
    } else {
      prompt = `Which historical era or period corresponds to Case ${cf.caseNumber} ("${cf.title}")?`;
      correct = cf.historicalPeriod;
      distractors = pickDistractors(allEras, correct, 3);
      explanation = `Case ${cf.caseNumber} is anchored in ${cf.historicalPeriod} (${cf.municipality}).`;
    }

    const options = [correct, ...distractors];
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }

    return {
      id: `${dayKey}-${cf.id}`,
      caseFile: cf,
      prompt,
      options,
      correctIndex: options.indexOf(correct),
      explanation,
    };
  });
}

interface CaseOfTheNightTriviaProps {
  cases: CaseFile[];
  onOpenCase: (cf: CaseFile) => void;
}

export const CaseOfTheNightTrivia: React.FC<CaseOfTheNightTriviaProps> = ({ cases, onOpenCase }) => {
  const dayKey = useMemo(() => getEasternDateKey(), []);
  const questions = useMemo(() => buildDailyQuestions(cases, dayKey), [cases, dayKey]);

  const [stats, setStats] = useState<DailyTriviaStats>(() => loadStats());
  const alreadyCompletedToday = stats.lastCompletedDay === dayKey;

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [results, setResults] = useState<boolean[]>(() => (alreadyCompletedToday ? stats.lastResults : []));
  const [finished, setFinished] = useState(alreadyCompletedToday);
  const [shareStatus, setShareStatus] = useState('');

  const current = questions[index];
  const score = results.filter(Boolean).length;

  const handleSelect = (optIdx: number) => {
    if (picked !== null || finished || !current) return;
    setPicked(optIdx);
    const isCorrect = optIdx === current.correctIndex;
    setResults((prev) => [...prev, isCorrect]);
  };

  const handleNext = () => {
    if (index + 1 < questions.length) {
      setIndex((i) => i + 1);
      setPicked(null);
      return;
    }
    setFinished(true);
    setPicked(null);
    if (!alreadyCompletedToday) {
      const finalScore = results.filter(Boolean).length;
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const nextStreak = stats.lastCompletedDay === yesterday ? stats.streak + 1 : 1;
      const earnedXp = 25 + finalScore * 20;
      const updated: DailyTriviaStats = {
        lastCompletedDay: dayKey,
        lastScore: finalScore,
        lastResults: results,
        streak: nextStreak,
        bestStreak: Math.max(stats.bestStreak, nextStreak),
        totalXp: stats.totalXp + earnedXp,
        daysPlayed: stats.daysPlayed + 1,
      };
      setStats(updated);
      saveStats(updated);
    }
  };

  const buildShareText = () => {
    const seals = results.map((ok) => (ok ? '🕯️' : '🌑')).join('');
    return `ChestCo. After Dark · Case of the Night (${dayKey})\n${seals}  ${score}/${questions.length} Verified\nStreak: ${stats.streak} night(s) · XP: ${stats.totalXp}\nhttps://chestcoafterdark.com/`;
  };

  const handleShare = async () => {
    const text = buildShareText();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'ChestCo. After Dark Daily Trivia', text });
        setShareStatus('Shared!');
        return;
      }
      await navigator.clipboard.writeText(text);
      setShareStatus('Result card copied to clipboard!');
    } catch {
      setShareStatus('Copy manually or try again.');
    }
  };

  const rankLabel =
    stats.totalXp >= 600
      ? 'Master County Archivist'
      : stats.totalXp >= 300
        ? 'Midnight Historian'
        : stats.totalXp >= 100
          ? 'Field Investigator'
          : 'Archive Initiate';

  return (
    <section aria-label="Case of the Night Daily Trivia" className="space-y-6">
      <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#9B8050] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Daily Challenge · {dayKey} (Eastern Time) · Resets at Midnight
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
              Case of the Night: Daily Trivia
            </h2>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              Five Chester County archive questions rotate every midnight. Build your nightly streak, earn Investigator XP, and share your spoiler-free wax-seal scorecard.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 bg-[#0C0E12] border border-white/10 rounded-sm px-4 py-3 font-mono shrink-0">
            <div>
              <p className="text-[10px] text-[#9B8050] flex items-center gap-1">
                <Flame className="w-3 h-3 text-amber-400" /> STREAK
              </p>
              <p className="text-lg text-[#F5EFE3] tabular-nums">{stats.streak}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#9B8050] flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#C0A36A]" /> XP
              </p>
              <p className="text-lg text-[#D8C7A3] tabular-nums">{stats.totalXp}</p>
            </div>
            <div>
              <p className="text-[10px] text-[#9B8050] flex items-center gap-1">
                <Award className="w-3 h-3 text-emerald-400" /> BEST
              </p>
              <p className="text-lg text-emerald-300 tabular-nums">{stats.bestStreak}</p>
            </div>
          </div>
        </div>

        {finished ? (
          <div className="bg-[#0C0E12] border border-[#9B8050]/45 rounded-sm p-6 sm:p-8 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#C0A36A]">
                Tonight’s Investigation Sealed · {rankLabel}
              </p>
              <h3 className="font-editorial text-3xl text-[#F5EFE3]">
                {score} / {questions.length} Cases Verified
              </h3>
              <div className="flex items-center gap-2 text-2xl py-1" aria-label="Spoiler-free result seals">
                {results.map((ok, i) => (
                  <span key={i} title={ok ? 'Verified' : 'Missed'}>
                    {ok ? '🕯️' : '🌑'}
                  </span>
                ))}
              </div>
              <p className="text-xs font-mono text-[#E5E5E5]/65">
                Come back after midnight ET for 5 fresh Chester County dossiers.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleShare()}
                className="min-h-[44px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                Share Result Card
              </button>
              {shareStatus && <span className="text-xs font-mono text-emerald-300">{shareStatus}</span>}
            </div>

            {/* Featured Cases from Tonight's Round */}
            <div className="pt-4 border-t border-white/10 space-y-2">
              <p className="text-xs font-mono uppercase tracking-wider text-[#9B8050]">
                Inspect Tonight’s Featured Dossiers
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {questions.map((q, i) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onOpenCase(q.caseFile)}
                    className="p-3 text-left rounded-sm bg-[#14171D] border border-[#9B8050]/25 hover:border-[#9B8050] cursor-pointer space-y-1"
                  >
                    <p className="text-[10px] font-mono text-[#9B8050]">
                      {results[i] ? '🕯️ Verified' : '🌑 Missed'} · {q.caseFile.caseNumber}
                    </p>
                    <p className="text-sm font-medium text-[#E5E5E5] line-clamp-1">{q.caseFile.title}</p>
                    <p className="text-[11px] text-[#E5E5E5]/60">{q.caseFile.municipality}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : current ? (
          <div className="bg-[#0C0E12] border border-white/10 rounded-sm p-5 sm:p-7 space-y-5">
            <div className="flex items-center justify-between text-xs font-mono text-[#9B8050]">
              <span>
                CASE {index + 1} OF {questions.length} · {current.caseFile.caseNumber}
              </span>
              <span>{score} Correct So Far</span>
            </div>

            <div className="h-1.5 bg-[#191C22] rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#C0A36A] transition-all duration-300"
                style={{ width: `${((index + (picked !== null ? 1 : 0)) / questions.length) * 100}%` }}
              />
            </div>

            <h3 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] leading-snug">
              {current.prompt}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {current.options.map((opt, optIdx) => {
                const isSelected = picked === optIdx;
                const isRight = optIdx === current.correctIndex;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={picked !== null}
                    onClick={() => handleSelect(optIdx)}
                    className={`min-h-[52px] px-4 py-3 text-left rounded-sm border text-sm font-medium cursor-pointer transition-colors ${
                      picked === null
                        ? 'bg-[#14171D] border-[#9B8050]/30 text-[#E5E5E5] hover:border-[#D8C7A3] hover:bg-[#1C2029]'
                        : isRight
                          ? 'bg-[#153122] border-emerald-400 text-white'
                          : isSelected
                            ? 'bg-[#361517] border-red-400 text-red-200'
                            : 'bg-[#101216] border-white/10 text-[#E5E5E5]/40'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {picked !== null && (
              <div
                className={`p-4 rounded-sm border space-y-3 ${
                  picked === current.correctIndex
                    ? 'bg-[#11241B] border-emerald-500/50'
                    : 'bg-[#261214] border-red-500/55'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-mono uppercase">
                  {picked === current.correctIndex ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-300" />
                  )}
                  <span className={picked === current.correctIndex ? 'text-emerald-300' : 'text-red-200'}>
                    {picked === current.correctIndex ? 'Archival Match Confirmed (+20 XP)' : 'Not Quite'}
                  </span>
                </div>
                <p className="text-sm text-[#EFECE4] leading-relaxed">{current.explanation}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="min-h-[42px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm cursor-pointer"
                  >
                    {index + 1 >= questions.length ? 'Seal Tonight’s Score' : 'Next Case →'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCase(current.caseFile)}
                    className="min-h-[42px] px-4 py-2 bg-[#16191F] border border-[#9B8050]/45 text-xs font-mono text-[#EFE3C8] rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#C0A36A]" />
                    Read {current.caseFile.caseNumber}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
};

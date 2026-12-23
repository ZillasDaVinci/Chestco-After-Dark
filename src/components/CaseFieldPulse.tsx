import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Compass, Eye, MapPin, Scale } from 'lucide-react';
import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getOrCreatePushDeviceId } from '../lib/pushNotifications';

export type FieldPulseChoice = 'visited' | 'unexplained' | 'bucketList' | 'skeptical';

interface FieldPulseCounts {
  visited: number;
  unexplained: number;
  bucketList: number;
  skeptical: number;
}

const EMPTY_COUNTS: FieldPulseCounts = {
  visited: 0,
  unexplained: 0,
  bucketList: 0,
  skeptical: 0,
};

const LOCAL_VOTES_KEY = 'chestco_field_pulse_votes_v1';
const LOCAL_COUNTS_KEY = 'chestco_field_pulse_counts_v1';

interface PulseOption {
  id: FieldPulseChoice;
  label: string;
  shortDesc: string;
  icon: React.ReactNode;
  barColor: string;
}

const PULSE_OPTIONS: PulseOption[] = [
  {
    id: 'visited',
    label: "I've Been Here",
    shortDesc: 'Visited this site in person',
    icon: <MapPin className="w-4 h-4" />,
    barColor: 'bg-[#D8C7A3]',
  },
  {
    id: 'unexplained',
    label: 'Felt Something Unexplained',
    shortDesc: 'Witnessed or sensed unusual activity',
    icon: <Eye className="w-4 h-4" />,
    barColor: 'bg-[#C43C48]',
  },
  {
    id: 'bucketList',
    label: 'On My Bucket List',
    shortDesc: 'Want to investigate this location',
    icon: <Compass className="w-4 h-4" />,
    barColor: 'bg-[#9B8050]',
  },
  {
    id: 'skeptical',
    label: 'Skeptical / Historical Only',
    shortDesc: 'Here for the documented local history',
    icon: <Scale className="w-4 h-4" />,
    barColor: 'bg-[#6F8296]',
  },
];

function readLocalVote(caseId: string): FieldPulseChoice | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(LOCAL_VOTES_KEY) || '{}');
    const val = raw?.[caseId];
    if (val === 'visited' || val === 'unexplained' || val === 'bucketList' || val === 'skeptical') {
      return val;
    }
  } catch {
    // ignore storage failure
  }
  return null;
}

function writeLocalVote(caseId: string, choice: FieldPulseChoice): void {
  try {
    const raw = JSON.parse(window.localStorage.getItem(LOCAL_VOTES_KEY) || '{}');
    raw[caseId] = choice;
    window.localStorage.setItem(LOCAL_VOTES_KEY, JSON.stringify(raw));
  } catch {
    // ignore storage failure
  }
}

function readLocalCounts(caseId: string): FieldPulseCounts {
  try {
    const raw = JSON.parse(window.localStorage.getItem(LOCAL_COUNTS_KEY) || '{}');
    const c = raw?.[caseId];
    if (c && typeof c === 'object') {
      return {
        visited: Math.max(0, Number(c.visited) || 0),
        unexplained: Math.max(0, Number(c.unexplained) || 0),
        bucketList: Math.max(0, Number(c.bucketList) || 0),
        skeptical: Math.max(0, Number(c.skeptical) || 0),
      };
    }
  } catch {
    // ignore storage failure
  }
  return { ...EMPTY_COUNTS };
}

function writeLocalCounts(caseId: string, counts: FieldPulseCounts): void {
  try {
    const raw = JSON.parse(window.localStorage.getItem(LOCAL_COUNTS_KEY) || '{}');
    raw[caseId] = counts;
    window.localStorage.setItem(LOCAL_COUNTS_KEY, JSON.stringify(raw));
  } catch {
    // ignore storage failure
  }
}

interface CaseFieldPulseProps {
  caseId: string;
  caseTitle: string;
}

export const CaseFieldPulse: React.FC<CaseFieldPulseProps> = ({ caseId, caseTitle }) => {
  const [counts, setCounts] = useState<FieldPulseCounts>(() => readLocalCounts(caseId));
  const [myChoice, setMyChoice] = useState<FieldPulseChoice | null>(() => readLocalVote(caseId));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string>('');

  // Load community pulse counts & this device's prior vote on case switch
  useEffect(() => {
    let active = true;
    setCounts(readLocalCounts(caseId));
    setMyChoice(readLocalVote(caseId));
    setFeedback('');

    const loadPulse = async () => {
      try {
        const deviceId = getOrCreatePushDeviceId();
        const [pulseSnap, voteSnap] = await Promise.all([
          getDoc(doc(db, 'caseFieldPulse', caseId)),
          getDoc(doc(db, 'caseFieldPulseVotes', `${caseId}_${deviceId}`)),
        ]);

        if (!active) return;

        if (pulseSnap.exists()) {
          const data = pulseSnap.data();
          const fetched: FieldPulseCounts = {
            visited: Math.max(0, Number(data.visited) || 0),
            unexplained: Math.max(0, Number(data.unexplained) || 0),
            bucketList: Math.max(0, Number(data.bucketList) || 0),
            skeptical: Math.max(0, Number(data.skeptical) || 0),
          };
          setCounts(fetched);
          writeLocalCounts(caseId, fetched);
        }

        if (voteSnap.exists()) {
          const v = voteSnap.data().choice;
          if (v === 'visited' || v === 'unexplained' || v === 'bucketList' || v === 'skeptical') {
            setMyChoice(v);
            writeLocalVote(caseId, v);
          }
        }
      } catch {
        // Offline or network unreachable — silently keep cached local counts
      }
    };

    void loadPulse();
    return () => {
      active = false;
    };
  }, [caseId]);

  const totalVotes = useMemo(
    () => counts.visited + counts.unexplained + counts.bucketList + counts.skeptical,
    [counts]
  );

  const handleVote = async (nextChoice: FieldPulseChoice) => {
    if (saving || myChoice === nextChoice) return;

    const prevChoice = myChoice;
    const optimistic: FieldPulseCounts = { ...counts };
    if (prevChoice) {
      optimistic[prevChoice] = Math.max(0, optimistic[prevChoice] - 1);
    }
    optimistic[nextChoice] = optimistic[nextChoice] + 1;

    setMyChoice(nextChoice);
    setCounts(optimistic);
    writeLocalVote(caseId, nextChoice);
    writeLocalCounts(caseId, optimistic);
    setSaving(true);
    setFeedback('');

    try {
      const deviceId = getOrCreatePushDeviceId();
      const pulseRef = doc(db, 'caseFieldPulse', caseId);
      const voteRef = doc(db, 'caseFieldPulseVotes', `${caseId}_${deviceId}`);

      const committed = await runTransaction(db, async (tx) => {
        const [pulseSnap, voteSnap] = await Promise.all([tx.get(pulseRef), tx.get(voteRef)]);
        const existingVote = voteSnap.exists()
          ? (voteSnap.data().choice as FieldPulseChoice | undefined)
          : undefined;

        if (existingVote === nextChoice) {
          const cur = pulseSnap.exists() ? pulseSnap.data() : EMPTY_COUNTS;
          return {
            visited: Math.max(0, Number(cur.visited) || 0),
            unexplained: Math.max(0, Number(cur.unexplained) || 0),
            bucketList: Math.max(0, Number(cur.bucketList) || 0),
            skeptical: Math.max(0, Number(cur.skeptical) || 0),
          };
        }

        const base: FieldPulseCounts = pulseSnap.exists()
          ? {
              visited: Math.max(0, Number(pulseSnap.data().visited) || 0),
              unexplained: Math.max(0, Number(pulseSnap.data().unexplained) || 0),
              bucketList: Math.max(0, Number(pulseSnap.data().bucketList) || 0),
              skeptical: Math.max(0, Number(pulseSnap.data().skeptical) || 0),
            }
          : { ...EMPTY_COUNTS };

        if (existingVote && base[existingVote] > 0) {
          base[existingVote] -= 1;
        }
        base[nextChoice] += 1;

        if (pulseSnap.exists()) {
          tx.update(pulseRef, {
            visited: base.visited,
            unexplained: base.unexplained,
            bucketList: base.bucketList,
            skeptical: base.skeptical,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(pulseRef, {
            caseId,
            visited: base.visited,
            unexplained: base.unexplained,
            bucketList: base.bucketList,
            skeptical: base.skeptical,
            updatedAt: serverTimestamp(),
          });
        }

        if (voteSnap.exists()) {
          tx.update(voteRef, {
            choice: nextChoice,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(voteRef, {
            caseId,
            deviceId,
            choice: nextChoice,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        return base;
      });

      setCounts(committed);
      writeLocalCounts(caseId, committed);
      setFeedback('Field check-in recorded.');
    } catch {
      // Keep optimistic local check-in so offline/restricted browsers still feel responsive
      setFeedback('Saved on this device.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label={`Community Field Pulse for ${caseTitle}`}
      className="bg-[#15171B] border border-[#9B8050]/30 rounded-sm p-5 space-y-4 max-w-4xl"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#9B8050]">
            Community Field Pulse · 1-Tap Check-In
          </p>
          <h2 className="font-editorial text-2xl text-[#F5EFE3] mt-0.5">
            What’s Your Take on This Location?
          </h2>
        </div>
        <p className="text-xs font-mono text-[#D8C7A3]/85 tabular-nums">
          {totalVotes === 0
            ? 'Be the first to check in'
            : `${totalVotes.toLocaleString()} ${totalVotes === 1 ? 'check-in' : 'check-ins'}`}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Field Pulse options">
        {PULSE_OPTIONS.map((opt) => {
          const count = counts[opt.id];
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const selected = myChoice === opt.id;

          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={saving}
              onClick={() => void handleVote(opt.id)}
              className={`relative overflow-hidden text-left min-h-[64px] p-3.5 rounded-sm border cursor-pointer transition-colors disabled:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D8C7A3] ${
                selected
                  ? 'bg-[#211417] border-[#C43C48] text-[#F5EFE3]'
                  : 'bg-[#0C0E12] border-white/10 hover:border-[#9B8050]/60 text-[#E5E5E5]'
              }`}
            >
              {/* Subtle percentage fill bar */}
              {totalVotes > 0 && (
                <div
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 opacity-15 pointer-events-none transition-all duration-300 ${opt.barColor}`}
                  style={{ width: `${pct}%` }}
                />
              )}

              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-0.5 shrink-0 ${
                      selected ? 'text-[#F2A6AC]' : 'text-[#C0A36A]'
                    }`}
                  >
                    {selected ? <CheckCircle2 className="w-4 h-4" /> : opt.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F5EFE3] leading-snug">{opt.label}</p>
                    <p className="text-[11px] text-[#E5E5E5]/60 mt-0.5">{opt.shortDesc}</p>
                  </div>
                </div>

                <div className="text-right shrink-0 font-mono">
                  <p className="text-sm font-semibold text-[#F1E6D1] tabular-nums">{pct}%</p>
                  <p className="text-[10px] text-[#9B8050] tabular-nums">{count}</p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {(myChoice || feedback) && (
        <p className="text-xs font-mono text-[#D8C7A3]/75">
          {feedback || 'Tap another option anytime to update your field check-in.'}
        </p>
      )}
    </section>
  );
};

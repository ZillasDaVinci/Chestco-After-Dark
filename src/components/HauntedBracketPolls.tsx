import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { collection, doc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { Check, Copy, RotateCcw, Trophy, Vote } from 'lucide-react';
import { db } from '../lib/firebase';
import { listPublishedCommunity } from '../lib/community';

interface BracketContender {
  id: string;
  seed: number;
  name: string;
  caseNumber: string;
  municipality: string;
  hook: string;
}

const BRACKET_CONTENDERS: BracketContender[] = [
  {
    id: 'pennhurst',
    seed: 1,
    name: 'Pennhurst State School',
    caseNumber: 'CADA-0003',
    municipality: 'East Vincent Twp',
    hook: '1908 institutional grounds & subterranean tunnel lore',
  },
  {
    id: 'twin-tunnels',
    seed: 8,
    name: 'Downingtown Twin Tunnels',
    caseNumber: 'CADA-0012',
    municipality: 'East Caln Twp',
    hook: 'Stone rail arches with nocturnal acoustic echoes',
  },
  {
    id: 'duffys-cut',
    seed: 4,
    name: "Duffy's Cut (Mile 59)",
    caseNumber: 'CADA-0004',
    municipality: 'East Whiteland Twp',
    hook: '1832 Irish railroad tragedy & modern excavations',
  },
  {
    id: 'general-warren',
    seed: 5,
    name: 'General Warren Inne',
    caseNumber: 'CADA-0005',
    municipality: 'Malvern',
    hook: '1745 Revolutionary War tavern along Lancaster Road',
  },
  {
    id: 'paoli-battlefield',
    seed: 2,
    name: 'Paoli Battlefield',
    caseNumber: 'CADA-0001',
    municipality: 'Malvern',
    hook: 'September 1777 midnight bayonet engagement & burial site',
  },
  {
    id: 'ticking-tombstone',
    seed: 7,
    name: 'Ticking Tombstone',
    caseNumber: 'CADA-0009',
    municipality: 'London Britain Twp',
    hook: 'London Tract churchyard headstone & rhythmic ticking lore',
  },
  {
    id: 'colonial-theatre',
    seed: 3,
    name: 'The Colonial Theatre',
    caseNumber: 'CADA-0010',
    municipality: 'Phoenixville',
    hook: '1903 vaudeville hall, balcony apparitions & Blob history',
  },
  {
    id: 'red-rose-inn',
    seed: 6,
    name: 'Red Rose Inn',
    caseNumber: 'CADA-0007',
    municipality: 'Penn Twp',
    hook: '1740 colonial crossroads tavern & WWII munitions dormitory',
  },
];

interface BracketState {
  qf: [string | null, string | null, string | null, string | null];
  sf: [string | null, string | null];
  champion: string | null;
}

const EMPTY_BRACKET: BracketState = {
  qf: [null, null, null, null],
  sf: [null, null],
  champion: null,
};

const BRACKET_STORAGE_KEY = 'chestco_haunted_bracket_v1';

interface PublishedPoll {
  id: string;
  title: string;
  description: string;
  reference: string;
  date: string;
}

function contenderById(id: string | null): BracketContender | null {
  if (!id) return null;
  return BRACKET_CONTENDERS.find((c) => c.id === id) ?? null;
}

export const HauntedBracketPolls: React.FC<{
  user: User | null;
  onRequireSignIn: () => void;
}> = ({ user, onRequireSignIn }) => {
  const [bracket, setBracket] = useState<BracketState>(() => {
    try {
      const raw = window.localStorage.getItem(BRACKET_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BracketState>;
        if (Array.isArray(parsed.qf) && parsed.qf.length === 4 && Array.isArray(parsed.sf) && parsed.sf.length === 2) {
          return {
            qf: parsed.qf as BracketState['qf'],
            sf: parsed.sf as BracketState['sf'],
            champion: typeof parsed.champion === 'string' ? parsed.champion : null,
          };
        }
      }
    } catch {
      // Ignore storage failures
    }
    return EMPTY_BRACKET;
  });

  const [copiedChampion, setCopiedChampion] = useState(false);

  // Official Firestore-backed community polls
  const [polls, setPolls] = useState<PublishedPoll[]>([]);
  const [votes, setVotes] = useState<Record<string, number>>({});
  const [pollStatus, setPollStatus] = useState('');
  const [votingBusy, setVotingBusy] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(BRACKET_STORAGE_KEY, JSON.stringify(bracket));
    } catch {
      // Ignore storage failures
    }
  }, [bracket]);

  useEffect(() => {
    let active = true;
    listPublishedCommunity('poll')
      .then((snap) => {
        if (active) {
          setPolls(snap.docs.map((d) => ({ id: d.id, ...d.data() } as PublishedPoll)));
        }
      })
      .catch(() => {
        if (active) setPollStatus('Official polls could not be loaded right now.');
      });

    if (user?.emailVerified && !user.isAnonymous) {
      getDocs(query(collection(db, 'communityVotes'), where('uid', '==', user.uid)))
        .then((snap) => {
          if (active) {
            setVotes(Object.fromEntries(snap.docs.map((d) => [d.data().pollId, d.data().choice])));
          }
        })
        .catch(() => {
          // Ignore personal vote read error
        });
    } else {
      setVotes({});
    }

    return () => {
      active = false;
    };
  }, [user]);

  const pickQuarterfinal = (matchIdx: 0 | 1 | 2 | 3, winnerId: string) => {
    setBracket((prev) => {
      const nextQf = [...prev.qf] as BracketState['qf'];
      nextQf[matchIdx] = winnerId;
      const sfIdx = matchIdx < 2 ? 0 : 1;
      const nextSf = [...prev.sf] as BracketState['sf'];
      const validSfChoices = sfIdx === 0 ? [nextQf[0], nextQf[1]] : [nextQf[2], nextQf[3]];
      if (nextSf[sfIdx] && !validSfChoices.includes(nextSf[sfIdx])) {
        nextSf[sfIdx] = null;
      }
      const nextChamp = prev.champion && nextSf.includes(prev.champion) ? prev.champion : null;
      return { qf: nextQf, sf: nextSf, champion: nextChamp };
    });
  };

  const pickSemifinal = (matchIdx: 0 | 1, winnerId: string) => {
    setBracket((prev) => {
      const nextSf = [...prev.sf] as BracketState['sf'];
      nextSf[matchIdx] = winnerId;
      const nextChamp = prev.champion && nextSf.includes(prev.champion) ? prev.champion : null;
      return { ...prev, sf: nextSf, champion: nextChamp };
    });
  };

  const pickChampion = (winnerId: string) => {
    setBracket((prev) => ({ ...prev, champion: winnerId }));
  };

  const resetBracket = () => {
    setBracket(EMPTY_BRACKET);
    setCopiedChampion(false);
  };

  const championObj = contenderById(bracket.champion);

  const handleCopyChampion = async () => {
    if (!championObj) return;
    const text = `My ChestCo. After Dark Most Haunted Chester County Champion: ${championObj.name} (${championObj.caseNumber} · ${championObj.municipality}) — Pick your bracket at https://chestcoafterdark.com/`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedChampion(true);
      window.setTimeout(() => setCopiedChampion(false), 2200);
    } catch {
      setCopiedChampion(false);
    }
  };

  const castOfficialVote = async (pollId: string, choiceIndex: number) => {
    if (!user?.emailVerified || user.isAnonymous) {
      onRequireSignIn();
      return;
    }
    setVotingBusy(true);
    setPollStatus('');
    try {
      await setDoc(doc(db, 'communityVotes', `${pollId}_${user.uid}`), {
        pollId,
        uid: user.uid,
        choice: choiceIndex,
        createdAt: serverTimestamp(),
      });
      setVotes((prev) => ({ ...prev, [pollId]: choiceIndex }));
      setPollStatus('Your official archive ballot has been recorded.');
    } catch (err) {
      setPollStatus(err instanceof Error ? err.message : 'Could not record vote.');
    } finally {
      setVotingBusy(false);
    }
  };

  const qfPairs: Array<[BracketContender, BracketContender]> = [
    [BRACKET_CONTENDERS[0], BRACKET_CONTENDERS[1]],
    [BRACKET_CONTENDERS[2], BRACKET_CONTENDERS[3]],
    [BRACKET_CONTENDERS[4], BRACKET_CONTENDERS[5]],
    [BRACKET_CONTENDERS[6], BRACKET_CONTENDERS[7]],
  ];

  const sfPairs: Array<[BracketContender | null, BracketContender | null]> = [
    [contenderById(bracket.qf[0]), contenderById(bracket.qf[1])],
    [contenderById(bracket.qf[2]), contenderById(bracket.qf[3])],
  ];

  const finalPair: [BracketContender | null, BracketContender | null] = [
    contenderById(bracket.sf[0]),
    contenderById(bracket.sf[1]),
  ];

  return (
    <div className="space-y-6">
      {/* Interactive 8-Site Haunted Bracket */}
      <section className="rounded-sm border border-[#9B8050]/30 bg-[#15171B] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C0A36A] flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              Chester County Most Haunted · Head-to-Head Bracket
            </p>
            <h3 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] mt-1">
              8-Site Archive Showdown
            </h3>
            <p className="text-xs sm:text-sm text-[#E5E5E5]/70 mt-1 max-w-2xl">
              Tap your pick in each matchup across Quarterfinals, Semifinals, and the Championship Final to crown your #1 Chester County haunted landmark.
            </p>
          </div>
          <button
            type="button"
            onClick={resetBracket}
            className="min-h-[38px] px-3.5 py-1.5 rounded-sm border border-[#9B8050]/35 bg-[#0F1115] text-xs text-[#D8C7A3] hover:text-white hover:border-[#9B8050]/70 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Bracket
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Round 1: Quarterfinals */}
          <div className="space-y-3">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
              Round 1 · Quarterfinals
            </p>
            {qfPairs.map(([a, b], idx) => {
              const chosen = bracket.qf[idx];
              return (
                <div key={`${a.id}-${b.id}`} className="bg-[#0C0E12] border border-white/10 rounded-sm p-2.5 space-y-2">
                  {[a, b].map((site) => {
                    const selected = chosen === site.id;
                    return (
                      <button
                        key={site.id}
                        type="button"
                        onClick={() => pickQuarterfinal(idx as 0 | 1 | 2 | 3, site.id)}
                        className={`w-full text-left p-2.5 rounded-sm border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#8B0000]/35 border-[#B32632] text-[#F5EFE3]'
                            : 'bg-[#15171B] border-white/10 hover:border-[#9B8050]/50 text-[#E5E5E5]/85'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">
                            <span className="font-mono text-xs text-[#9B8050] mr-1.5">#{site.seed}</span>
                            {site.name}
                          </span>
                          {selected && <Check className="w-4 h-4 text-[#D8C7A3] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-[#D8C7A3]/70 mt-0.5">
                          {site.municipality} · {site.hook}
                        </p>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {/* Round 2: Semifinals */}
          <div className="space-y-3">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
              Round 2 · Semifinals
            </p>
            {sfPairs.map(([a, b], idx) => {
              const chosen = bracket.sf[idx];
              return (
                <div key={`sf-${idx}`} className="bg-[#0C0E12] border border-white/10 rounded-sm p-3 space-y-2">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-[#9B8050]/80">
                    Semifinal {idx + 1}
                  </p>
                  {[a, b].map((site, slot) =>
                    site ? (
                      <button
                        key={site.id}
                        type="button"
                        onClick={() => pickSemifinal(idx as 0 | 1, site.id)}
                        className={`w-full text-left p-3 rounded-sm border transition-colors cursor-pointer ${
                          chosen === site.id
                            ? 'bg-[#8B0000]/35 border-[#B32632] text-[#F5EFE3]'
                            : 'bg-[#15171B] border-white/10 hover:border-[#9B8050]/50 text-[#E5E5E5]/85'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">{site.name}</span>
                          {chosen === site.id && <Check className="w-4 h-4 text-[#D8C7A3] shrink-0" />}
                        </div>
                        <p className="text-[11px] font-mono text-[#9B8050] mt-0.5">
                          {site.caseNumber} · {site.municipality}
                        </p>
                      </button>
                    ) : (
                      <div
                        key={`empty-${slot}`}
                        className="p-3 rounded-sm border border-dashed border-white/10 text-xs text-[#E5E5E5]/40 font-mono"
                      >
                        Pick Quarterfinal {idx * 2 + slot + 1} winner
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>

          {/* Round 3: Championship Final & Champion Card */}
          <div className="space-y-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#9B8050]">
              Championship Final
            </p>
            <div className="bg-[#0C0E12] border border-[#9B8050]/35 rounded-sm p-3.5 space-y-2.5">
              {finalPair.map((site, slot) =>
                site ? (
                  <button
                    key={site.id}
                    type="button"
                    onClick={() => pickChampion(site.id)}
                    className={`w-full text-left p-3 rounded-sm border transition-colors cursor-pointer ${
                      bracket.champion === site.id
                        ? 'bg-[#8B0000] border-[#D8C7A3]/60 text-white'
                        : 'bg-[#15171B] border-white/10 hover:border-[#9B8050]/60 text-[#E5E5E5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{site.name}</span>
                      {bracket.champion === site.id && <Trophy className="w-4 h-4 text-[#EFE3C8] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[#D8C7A3]/80 mt-0.5">{site.municipality}</p>
                  </button>
                ) : (
                  <div
                    key={`final-empty-${slot}`}
                    className="p-3 rounded-sm border border-dashed border-white/10 text-xs text-[#E5E5E5]/40 font-mono"
                  >
                    Awaiting Semifinal {slot + 1} winner
                  </div>
                )
              )}
            </div>

            {championObj && (
              <div className="rounded-sm border border-[#D8C7A3]/55 bg-gradient-to-br from-[#2A1417] via-[#15171B] to-[#0E1014] p-4 space-y-3">
                <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#D8C7A3] flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-[#EFE3C8]" aria-hidden="true" />
                  Your Chester County Champion
                </p>
                <div>
                  <h4 className="font-editorial text-2xl text-[#F5EFE3]">{championObj.name}</h4>
                  <p className="text-xs font-mono text-[#C0A36A] mt-0.5">
                    {championObj.caseNumber} · {championObj.municipality}
                  </p>
                  <p className="text-xs text-[#E5E5E5]/75 mt-1.5">{championObj.hook}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyChampion()}
                  className="w-full min-h-[40px] px-3.5 py-2 rounded-sm bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {copiedChampion ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedChampion ? 'Copied Champion Pick!' : 'Copy Champion Pick to Share'}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Official Firestore Community Polls */}
      <section className="rounded-sm border border-[#9B8050]/25 bg-[#15171B] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#C0A36A] flex items-center gap-1.5">
              <Vote className="w-3.5 h-3.5" aria-hidden="true" />
              Official Archive Ballots
            </p>
            <h3 className="font-editorial text-2xl text-[#F5EFE3] mt-0.5">
              Live Community Investigation Polls
            </h3>
          </div>
          {!user?.emailVerified && (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="min-h-[38px] px-3.5 py-1.5 rounded-sm border border-[#9B8050]/45 bg-[#0F1115] text-xs text-[#D8C7A3] hover:text-white cursor-pointer"
            >
              Sign in with Google to Vote
            </button>
          )}
        </div>

        {pollStatus && (
          <p role="status" className="text-xs font-mono text-[#D8C7A3]">
            {pollStatus}
          </p>
        )}

        {polls.length === 0 ? (
          <p className="text-sm text-[#E5E5E5]/70">
            No official archive ballots are currently open. Check back soon or play the 8-Site Haunted Bracket above!
          </p>
        ) : (
          <div className="space-y-4">
            {polls.map((poll) => {
              const options = poll.description
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean)
                .slice(0, 8);
              const myVote = votes[poll.id];
              return (
                <article key={poll.id} className="bg-[#0C0E12] border border-white/10 rounded-sm p-4 space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-editorial text-xl text-[#F5EFE3]">{poll.title}</h4>
                    {poll.date && <span className="text-[11px] font-mono text-[#9B8050]">{poll.date}</span>}
                  </div>
                  <div className="space-y-2">
                    {options.map((opt, idx) => {
                      const picked = myVote === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={votingBusy || myVote !== undefined}
                          onClick={() => void castOfficialVote(poll.id, idx)}
                          className={`w-full text-left min-h-[40px] px-3.5 py-2 rounded-sm border text-sm transition-colors cursor-pointer disabled:cursor-default ${
                            picked
                              ? 'bg-[#8B0000]/40 border-[#B32632] text-[#F5EFE3]'
                              : 'bg-[#15171B] border-[#9B8050]/25 hover:border-[#9B8050]/60 text-[#D8C7A3]'
                          }`}
                        >
                          {picked ? '✓ ' : ''}
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

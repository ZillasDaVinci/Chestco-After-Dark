import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Award,
  Calendar,
  Compass,
  ExternalLink,
  Plus,
  Shield,
  SlidersHorizontal,
  Trophy,
  Users,
} from 'lucide-react';
import { CommunityParticipation } from './CommunityParticipation';
import { HauntedBracketPolls } from './HauntedBracketPolls';
import { HauntedPassport } from './HauntedPassport';
import { InvestigatorNetwork } from './InvestigatorNetwork';
import { CommunityAdmin } from './CommunityAdmin';
import { submitCommunityEntry, listPublishedCommunity } from '../lib/community';
import { signInWithGoogle, auth, isVerifiedAdminEmail } from '../lib/firebase';
import type { CaseFile } from '../types';

type Entry = { id: string; title: string; description: string; date: string; reference: string };

const COMMUNITY_BACKDROP = `${import.meta.env.BASE_URL}assets/community-hall-backdrop.jpg`;
const panel = 'rounded-sm border border-[#9B8050]/30 bg-[#12141A] p-5 sm:p-6 space-y-4';
const btnCls =
  'min-h-[42px] rounded-sm border border-[#9B8050]/35 bg-[#0D0F14]/90 px-4 py-2 text-xs font-mono text-[#D8C7A3] hover:text-[#F5EFE3] hover:border-[#C0A36A]/70 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5';
const activeTabCls =
  'min-h-[42px] rounded-sm border border-[#B32632]/75 bg-[#8B0000] px-4 py-2 text-xs font-mono text-white transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5';
const inputCls =
  'w-full rounded-sm bg-[#090B0F] border border-[#9B8050]/35 px-3.5 py-2.5 text-sm text-[#F5EFE3] placeholder:text-[#E5E5E5]/35 focus:outline-none focus:border-[#C0A36A]';

interface CommunityHubProps {
  cases?: CaseFile[];
  onOpenCase?: (caseFile: CaseFile) => void;
  onOpenProfileTab?: (tab: 'field-log' | 'settings') => void;
  initialView?: 'field' | 'polls' | 'passport';
}

export function CommunityHub({
  cases = [],
  onOpenCase,
  onOpenProfileTab,
  initialView = 'field',
}: CommunityHubProps) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  useEffect(() => onAuthStateChanged(auth, setUser), []);

  const [view, setView] = useState<'field' | 'polls' | 'passport'>(initialView);
  const [submitKind, setSubmitKind] = useState<'investigation' | 'event'>('investigation');
  const [composerOpen, setComposerOpen] = useState(false);

  const [investigations, setInvestigations] = useState<Entry[]>([]);
  const [events, setEvents] = useState<Entry[]>([]);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [date, setDate] = useState('');

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    let active = true;
    Promise.all([listPublishedCommunity('challenge'), listPublishedCommunity('event')])
      .then(([challengeSnap, eventSnap]) => {
        if (!active) return;
        setInvestigations(challengeSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Entry)));
        setEvents(eventSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Entry)));
        setLoadError('');
      })
      .catch(() => {
        if (active) setLoadError('Published community records could not be loaded right now.');
      });
    return () => {
      active = false;
    };
  }, []);

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage('');
    try {
      await action();
      setMessage(success);
      setTitle('');
      setDescription('');
      setReference('');
      setDate('');
      setComposerOpen(false);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const todayIso = new Date().toLocaleDateString('en-CA');
  const upcomingEvents = events.filter((e) => !e.date || e.date >= todayIso);

  return (
    <section className="space-y-8 pb-12" aria-label="After Dark Community Hall">
      {/* ================= STUDIO HERO WITH BESPOKE BACKDROP ================= */}
      <header className="relative overflow-hidden border border-[#9B8050]/35 rounded-sm bg-[#0D0F14]">
        <img
          src={COMMUNITY_BACKDROP}
          alt="Candlelit historic Chester County reading hall with field maps and brass archive lamps"
          className="absolute inset-0 w-full h-full object-cover opacity-48"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/82 to-[#08090B]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090B] via-transparent to-[#08090B]/40" />

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 space-y-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-mono text-[#D8C7A3] uppercase tracking-[0.2em] flex items-center gap-2">
              <Compass className="w-3.5 h-3.5 text-[#B32632] shrink-0" />
              Chester County Investigator Hall · Field Operations
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenProfileTab && (
                <button type="button" onClick={() => onOpenProfileTab('field-log')} className={btnCls}>
                  <SlidersHorizontal size={13} />
                  Badges &amp; Settings
                </button>
              )}
              {!user && (
                <button
                  type="button"
                  className="min-h-[42px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] border border-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm cursor-pointer whitespace-nowrap transition-colors"
                  disabled={busy}
                  onClick={() => void run(signInWithGoogle, 'Signed in.')}
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-8 space-y-3.5">
              <h1 className="font-editorial text-4xl sm:text-5xl lg:text-6xl font-semibold text-[#F5EFE3] leading-[1.06]">
                After Dark Community
              </h1>
              <p className="text-sm sm:text-base text-[#E5E5E5]/85 leading-relaxed max-w-2xl">
                Shared Chester County investigations, upcoming public events, the investigator network, live bracket polls, and your Haunted Chester County Field Passport — all gathered in one archival hall.
              </p>

              {/* Zero-pill editorial ledger metadata */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-mono text-[#D8C7A3] tabular-nums">
                <span>{investigations.length} Published Investigations</span>
                <span className="text-[#9B8050]">·</span>
                <span>{upcomingEvents.length} Upcoming Events</span>
                <span className="text-[#9B8050]">·</span>
                <span>73 Municipalities</span>
                <span className="text-[#9B8050]">·</span>
                <span>Field Passport Stamps</span>
              </div>
            </div>

            {/* Primary 3-Section Switcher */}
            <nav
              className="lg:col-span-4 flex flex-wrap lg:justify-end gap-2"
              aria-label="Community sections"
            >
              <button
                type="button"
                className={view === 'field' ? activeTabCls : btnCls}
                aria-pressed={view === 'field'}
                onClick={() => {
                  setView('field');
                  setMessage('');
                }}
              >
                <Users size={14} />
                Field Hall
              </button>
              <button
                type="button"
                className={view === 'polls' ? activeTabCls : btnCls}
                aria-pressed={view === 'polls'}
                onClick={() => {
                  setView('polls');
                  setMessage('');
                }}
              >
                <Trophy size={14} />
                Polls &amp; Bracket
              </button>
              <button
                type="button"
                className={view === 'passport' ? activeTabCls : btnCls}
                aria-pressed={view === 'passport'}
                onClick={() => {
                  setView('passport');
                  setMessage('');
                }}
              >
                <Award size={14} />
                Haunted Passport
              </button>
            </nav>
          </div>
        </div>
      </header>

      {message && (
        <div
          role="status"
          className="rounded-sm border border-[#C0A36A]/45 bg-[#191610] px-4 py-3 text-xs font-mono text-[#EFE3C8]"
        >
          {message}
        </div>
      )}

      {loadError && (
        <div
          role="status"
          className="rounded-sm border border-[#B32632]/45 bg-[#1D1113] px-4 py-3 text-xs font-mono text-[#F2A6AC]"
        >
          {loadError}
        </div>
      )}

      {/* ================= VIEW 1: UNIFIED FIELD HALL (INVESTIGATIONS + EVENTS + NETWORK + PARTICIPATION) ================= */}
      {view === 'field' && (
        <div className="space-y-8">
          {/* Investigations & Upcoming Events Unified Ledger + Inline Submission Drawer */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#9B8050]/25 pb-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C0A36A]">
                  Shared Dispatches · Local Calendar
                </p>
                <h2 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] mt-0.5">
                  Investigations &amp; Community Events
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSubmitKind('investigation');
                    setComposerOpen((prev) => (submitKind === 'investigation' ? !prev : true));
                  }}
                  className={
                    composerOpen && submitKind === 'investigation' ? activeTabCls : btnCls
                  }
                >
                  <Plus size={14} />
                  Submit Investigation
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitKind('event');
                    setComposerOpen((prev) => (submitKind === 'event' ? !prev : true));
                  }}
                  className={composerOpen && submitKind === 'event' ? activeTabCls : btnCls}
                >
                  <Calendar size={14} />
                  Submit Event
                </button>
              </div>
            </div>

            {composerOpen && (
              <form
                className="rounded-sm border border-[#C0A36A]/45 bg-[#12141A] p-5 sm:p-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    () => submitCommunityEntry(submitKind, title, description, reference, date),
                    'Submitted for administrative review.'
                  );
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <h3 className="text-xl font-editorial text-[#F5EFE3]">
                      {submitKind === 'event'
                        ? 'Submit a Chester County Community Event'
                        : 'Submit Investigation Findings'}
                    </h3>
                    <p className="text-xs text-[#E5E5E5]/65 mt-0.5">
                      {submitKind === 'event'
                        ? 'Listings require administrative approval. Publicly accessible venues only.'
                        : 'Research only lawful, publicly accessible Chester County locations. Do not trespass.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="text-xs font-mono text-[#9B8050] hover:text-[#EFE3C8] cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="block space-y-1.5 text-xs font-mono text-[#C0A36A]">
                    <span>Title</span>
                    <input
                      className={inputCls}
                      required
                      maxLength={200}
                      placeholder={
                        submitKind === 'event'
                          ? 'e.g. West Chester Historic Lantern Walk'
                          : 'e.g. Brandywine Valley Field Notes'
                      }
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  <label className="block space-y-1.5 text-xs font-mono text-[#C0A36A]">
                    <span>Date {submitKind === 'event' ? '(Required)' : '(Optional)'}</span>
                    <input
                      className={inputCls}
                      type="date"
                      required={submitKind === 'event'}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                </div>

                <label className="block space-y-1.5 text-xs font-mono text-[#C0A36A]">
                  <span>Details</span>
                  <textarea
                    className={inputCls}
                    rows={4}
                    required
                    maxLength={5000}
                    placeholder="Share your historical context, public meeting point, or documented field notes..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>

                <label className="block space-y-1.5 text-xs font-mono text-[#C0A36A]">
                  <span>Source or Event Link (Optional)</span>
                  <input
                    className={inputCls}
                    maxLength={500}
                    placeholder="https://..."
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </label>

                <div className="flex items-center justify-end gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] disabled:opacity-50 text-xs font-mono uppercase tracking-wider text-white rounded-sm cursor-pointer transition-colors"
                  >
                    {busy ? 'Submitting...' : 'Submit for Review'}
                  </button>
                </div>
              </form>
            )}

            {/* Side-by-Side Investigations & Upcoming Events Columns */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Published Investigations */}
              <div className={panel}>
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <h3 className="text-xl font-editorial text-[#F5EFE3] flex items-center gap-2">
                    <Compass size={17} className="text-[#C0A36A]" />
                    Published Investigations
                  </h3>
                  <span className="text-[11px] font-mono text-[#9B8050] tabular-nums">
                    {investigations.length} on file
                  </span>
                </div>
                {investigations.length === 0 ? (
                  <p className="text-xs text-[#E5E5E5]/60 leading-relaxed">
                    No published community investigations yet. Submit your documented field research above to kick off the ledger.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {investigations.map((item) => (
                      <article key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h4 className="font-editorial text-lg text-[#F5EFE3] leading-snug">
                            {item.title}
                          </h4>
                          {item.date && (
                            <span className="text-[11px] font-mono text-[#9B8050] shrink-0 tabular-nums">
                              {item.date}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[#E5E5E5]/75 whitespace-pre-wrap leading-relaxed">
                          {item.description}
                        </p>
                        {/^https:\/\//i.test(item.reference) && (
                          <a
                            href={item.reference}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-mono text-[#C0A36A] hover:underline"
                          >
                            Source / reference <ExternalLink size={11} />
                          </a>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Upcoming Events */}
              <div className={panel}>
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <h3 className="text-xl font-editorial text-[#F5EFE3] flex items-center gap-2">
                    <Calendar size={17} className="text-[#C0A36A]" />
                    Upcoming Community Events
                  </h3>
                  <span className="text-[11px] font-mono text-[#9B8050] tabular-nums">
                    {upcomingEvents.length} scheduled
                  </span>
                </div>
                {upcomingEvents.length === 0 ? (
                  <p className="text-xs text-[#E5E5E5]/60 leading-relaxed">
                    No upcoming Chester County gatherings scheduled yet. Know of a local history walk or paranormal lecture? Submit it above.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {upcomingEvents.map((item) => (
                      <article key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h4 className="font-editorial text-lg text-[#F5EFE3] leading-snug">
                            {item.title}
                          </h4>
                          {item.date && (
                            <span className="text-[11px] font-mono text-[#C0A36A] shrink-0 tabular-nums">
                              {item.date}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[#E5E5E5]/75 whitespace-pre-wrap leading-relaxed">
                          {item.description}
                        </p>
                        {/^https:\/\//i.test(item.reference) && (
                          <a
                            href={item.reference}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-mono text-[#C0A36A] hover:underline"
                          >
                            Event details <ExternalLink size={11} />
                          </a>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Investigator Network & Participation Unified on the Same Page */}
          <div className="space-y-4">
            <div className="border-b border-[#9B8050]/25 pb-3">
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C0A36A]">
                Verified Directory · Member Standing
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3] mt-0.5 flex items-center gap-2">
                <Shield size={20} className="text-[#C0A36A]" />
                Investigator Network &amp; Participation
              </h2>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-7">
                <InvestigatorNetwork user={user} />
              </div>
              <div className="xl:col-span-5">
                <CommunityParticipation user={user} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= VIEW 2: POLLS & BRACKET ================= */}
      {view === 'polls' && (
        <HauntedBracketPolls
          user={user}
          onRequireSignIn={() => void run(signInWithGoogle, 'Signed in.')}
        />
      )}

      {/* ================= VIEW 3: HAUNTED CHESTER COUNTY PASSPORT ================= */}
      {view === 'passport' && (
        <HauntedPassport
          cases={cases}
          onOpenCase={(cf) => {
            if (onOpenCase) onOpenCase(cf);
          }}
        />
      )}

      {isVerifiedAdminEmail(user?.email, user?.emailVerified) && <CommunityAdmin />}
    </section>
  );
}

import React, { useEffect, useState } from 'react';
import { addDoc, collection, getDocs, limit, query, serverTimestamp, where } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { Camera, FileText, MapPin, ShieldCheck } from 'lucide-react';
import { ALL_MUNICIPALITY_NAMES } from '../data/municipalities';
import { CaseFile, CommunitySubmission } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { trackVisitor } from '../lib/visitorIntelligence';

const EvidenceSketchBoard = React.lazy(() =>
  import('./EvidenceSketchBoard').then((m) => ({ default: m.EvidenceSketchBoard }))
);

interface SubmitSightingViewProps {
  user: User | null;
  onRequireSignIn: () => void;
  cases?: CaseFile[];
  onOpenCase?: (caseFile: CaseFile) => void;
}

const fieldInputCls =
  'w-full min-h-[44px] bg-[#090B0F] border border-[#9B8050]/30 rounded-sm px-3.5 text-sm text-[#F5EFE3] placeholder:text-[#E5E5E5]/35 focus:outline-none focus:border-[#C0A36A] transition-colors';

export const SubmitSightingView: React.FC<SubmitSightingViewProps> = ({
  user,
  onRequireSignIn,
  cases = [],
  onOpenCase,
}) => {
  const [locationName, setLocationName] = useState('');
  const [municipality, setMunicipality] = useState('West Chester');
  const [encounterDate, setEncounterDate] = useState('');
  const [encounterTime, setEncounterTime] = useState('');
  const [description, setDescription] = useState('');
  const [witnessName, setWitnessName] = useState('');
  const [anonymousPublic, setAnonymousPublic] = useState(true);
  const [referenceNotes, setReferenceNotes] = useState('');
  const [mediaNotes, setMediaNotes] = useState('');
  const [permissionToPublish, setPermissionToPublish] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [mySubmissions, setMySubmissions] = useState<CommunitySubmission[]>([]);

  const loadMine = async (uid: string, isCancelled?: () => boolean) => {
    try {
      const q = query(
        collection(db, 'submissions'),
        where('submitterUid', '==', uid),
        limit(20)
      );
      const snap = await getDocs(q);
      if (!isCancelled?.()) {
        setMySubmissions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as CommunitySubmission) })));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'submissions');
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (user) {
      void loadMine(user.uid, () => cancelled);
    } else {
      setMySubmissions([]);
    }
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireSignIn();
      return;
    }
    if (!user.emailVerified || user.isAnonymous) {
      setFeedback({ type: 'err', text: 'Please sign in with a verified Google account before submitting.' });
      return;
    }
    if (description.trim().length < 10) {
      setFeedback({ type: 'err', text: 'Please provide at least a brief detailed description (10+ characters).' });
      return;
    }
    if (!permissionToPublish) {
      setFeedback({ type: 'err', text: 'Please confirm your permission terms before submitting.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await addDoc(collection(db, 'submissions'), {
        locationName: locationName.trim().slice(0, 200),
        municipality: municipality.slice(0, 120),
        encounterDate: encounterDate.trim().slice(0, 60),
        encounterTime: encounterTime.trim().slice(0, 60),
        description: description.trim().slice(0, 5000),
        witnessName: witnessName.trim().slice(0, 120),
        anonymousPublic,
        referenceNotes: referenceNotes.trim().slice(0, 1500),
        mediaNotes: mediaNotes.trim().slice(0, 1000),
        permissionToPublish,
        status: 'Pending',
        submitterUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      trackVisitor('eng_submission_sent');
      setLocationName('');
      setEncounterDate('');
      setEncounterTime('');
      setDescription('');
      setWitnessName('');
      setReferenceNotes('');
      setMediaNotes('');
      setPermissionToPublish(false);
      setFeedback({
        type: 'ok',
        text: 'Your submission entered the private moderation queue. Submissions are never automatically published as verified case files.',
      });
      await loadMine(user.uid);
    } catch (error) {
      setFeedback({ type: 'err', text: 'Could not save submission. Ensure your account email is verified.' });
      handleFirestoreError(error, OperationType.CREATE, 'submissions');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-10 max-w-6xl mx-auto pb-14">
      {/* ================= FIELD SUBMISSION DESK (COHESIVE WITH EVIDENCE SPECIMEN BOARD) ================= */}
      <section className="rounded-sm border border-[#9B8050]/35 bg-[#12141A] p-5 sm:p-7 space-y-6">
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#9B8050]/25 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C0A36A] flex items-center gap-2">
              <FileText className="w-3.5 h-3.5 text-[#B32632] shrink-0" />
              Chester County Archival Intake · Private Moderation Queue
            </p>
            <h1 className="text-3xl sm:text-4xl font-editorial font-semibold text-[#F5EFE3] leading-tight">
              Submit an Experience or Local Lead
            </h1>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              File a written sighting, historical lead, or witness report for archivist review — or stamp and pin field photos and sketches directly onto the Evidence Board below.
            </p>
          </div>
          <a
            href="#evidence-sketch-board"
            className="min-h-[42px] px-4 py-2 bg-[#090B0F] hover:bg-[#191C24] border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] hover:text-[#F5EFE3] rounded-sm inline-flex items-center gap-2 self-start lg:self-end whitespace-nowrap transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-[#C0A36A]" />
            Jump to Evidence &amp; Sketch Board ↓
          </a>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Intake Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 space-y-5 bg-[#0C0E13] border border-[#9B8050]/25 p-5 sm:p-6 rounded-sm"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="sub-loc" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                  Location or General Area *
                </label>
                <input
                  id="sub-loc"
                  required
                  maxLength={200}
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="e.g., Public park trail near Brandywine Creek"
                  className={fieldInputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sub-muni" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                  Municipality (Chester County) *
                </label>
                <select
                  id="sub-muni"
                  value={municipality}
                  onChange={(e) => setMunicipality(e.target.value)}
                  className={fieldInputCls}
                >
                  {ALL_MUNICIPALITY_NAMES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sub-date" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                  Encounter Date (or approx.)
                </label>
                <input
                  id="sub-date"
                  maxLength={60}
                  value={encounterDate}
                  onChange={(e) => setEncounterDate(e.target.value)}
                  placeholder="e.g., October 2024"
                  className={fieldInputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sub-time" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                  Approximate Time
                </label>
                <input
                  id="sub-time"
                  maxLength={60}
                  value={encounterTime}
                  onChange={(e) => setEncounterTime(e.target.value)}
                  placeholder="e.g., Around 9:30 PM"
                  className={fieldInputCls}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-desc" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                Description of Experience or Lead *
              </label>
              <textarea
                id="sub-desc"
                required
                minLength={10}
                maxLength={5000}
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe objectively what occurred, weather/lighting conditions, witnesses, or historical context..."
                className="w-full bg-[#090B0F] border border-[#9B8050]/30 rounded-sm p-3.5 text-sm text-[#F5EFE3] placeholder:text-[#E5E5E5]/35 focus:outline-none focus:border-[#C0A36A] transition-colors"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="sub-witness" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                  Witness Name (optional)
                </label>
                <input
                  id="sub-witness"
                  maxLength={120}
                  value={witnessName}
                  onChange={(e) => setWitnessName(e.target.value)}
                  placeholder="Kept private if anonymous is checked"
                  className={fieldInputCls}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sub-media" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                  Photo / Audio / Video Evidence Notes
                </label>
                <input
                  id="sub-media"
                  maxLength={1000}
                  value={mediaNotes}
                  onChange={(e) => setMediaNotes(e.target.value)}
                  placeholder="Link or note if you hold original media"
                  className={fieldInputCls}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sub-ref" className="block text-[11px] font-mono text-[#C0A36A] uppercase tracking-wider">
                Supporting Historical References (optional)
              </label>
              <input
                id="sub-ref"
                maxLength={1500}
                value={referenceNotes}
                onChange={(e) => setReferenceNotes(e.target.value)}
                placeholder="Book title, newspaper date, or historical society file"
                className={fieldInputCls}
              />
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/10 text-xs text-[#E5E5E5]/85">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={anonymousPublic}
                  onChange={(e) => setAnonymousPublic(e.target.checked)}
                  className="mt-0.5 accent-[#8B0000]"
                />
                <span>Keep my identity anonymous if an administrator approves this attributed account for publication.</span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={permissionToPublish}
                  onChange={(e) => setPermissionToPublish(e.target.checked)}
                  className="mt-0.5 accent-[#8B0000]"
                />
                <span>I grant ChestCo. After Dark permission to review, redact personal details, and reference this account in research archives.</span>
              </label>
            </div>

            {feedback && (
              <div
                className={`p-3.5 rounded-sm text-xs border ${
                  feedback.type === 'ok'
                    ? 'bg-[#191610] border-[#C0A36A]/50 text-[#EFE3C8]'
                    : 'bg-[#261214] border-[#B32632]/55 text-[#F2A6AC]'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <span className="text-xs font-mono text-[#9B8050] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#C0A36A]" />
                Reviewed manually before publication
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[46px] px-6 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono font-semibold uppercase tracking-wider text-white rounded-sm cursor-pointer disabled:opacity-50 transition-colors"
              >
                {user ? (submitting ? 'Submitting...' : 'Submit to Queue') : 'Sign in to Submit'}
              </button>
            </div>
          </form>

          {/* Archival Standards & User Submission History Sidebar */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-[#0C0E13] border border-[#9B8050]/25 rounded-sm p-5 space-y-3">
              <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C0A36A] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#B32632]" />
                Archival Intake Standards
              </p>
              <ul className="space-y-2.5 text-xs text-[#E5E5E5]/75 leading-relaxed">
                <li>· Publicly accessible Chester County sites, trails, taverns, and historic corridors only.</li>
                <li>· Never enter private residential street addresses or trespass to collect evidence.</li>
                <li>· Every sighting is verified manually before entering the published case ledger.</li>
              </ul>
            </div>

            {user && mySubmissions.length > 0 && (
              <div className="bg-[#0C0E13] border border-[#9B8050]/25 rounded-sm p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                  <h2 className="text-lg font-editorial text-[#F5EFE3]">Your Recent Submissions</h2>
                  <span className="text-[11px] font-mono text-[#9B8050] tabular-nums">
                    {mySubmissions.length}
                  </span>
                </div>
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {mySubmissions.map((s) => (
                    <div key={s.id} className="p-3 bg-[#12141A] border border-white/10 rounded-sm space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#C0A36A] font-mono">
                        <span>{s.municipality}</span>
                        <span>{s.status}</span>
                      </div>
                      <p className="text-sm font-medium text-[#F5EFE3]">{s.locationName}</p>
                      <p className="text-xs text-[#E5E5E5]/65 line-clamp-2">{s.description}</p>
                      {s.adminNotes && (
                        <p className="text-xs text-[#D8C7A3] mt-1.5 pt-1.5 border-t border-white/10">
                          Editor note: {s.adminNotes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </section>

      {/* ================= EVIDENCE & FIELD SKETCH BOARD ================= */}
      <div id="evidence-sketch-board" className="scroll-mt-24">
        <React.Suspense
          fallback={
            <div className="rounded-sm border border-[#9B8050]/25 bg-[#12141A] p-6 text-xs font-mono text-[#D8C7A3]">
              Loading Evidence &amp; Field Sketch Board...
            </div>
          }
        >
          <EvidenceSketchBoard
            cases={cases}
            onOpenCase={(cf) => {
              if (onOpenCase) onOpenCase(cf);
            }}
          />
        </React.Suspense>
      </div>
    </div>
  );
};

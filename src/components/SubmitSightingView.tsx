import React, { useEffect, useState } from 'react';
import { addDoc, collection, getDocs, limit, query, serverTimestamp, where } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { ShieldCheck } from 'lucide-react';
import { ALL_MUNICIPALITY_NAMES } from '../data/municipalities';
import { CommunitySubmission } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { trackVisitor } from '../lib/visitorIntelligence';

interface SubmitSightingViewProps {
  user: User | null;
  onRequireSignIn: () => void;
}

export const SubmitSightingView: React.FC<SubmitSightingViewProps> = ({ user, onRequireSignIn }) => {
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
    <div className="space-y-8 max-w-3xl mx-auto pb-10">
      <div className="border-b border-[#9B8050]/25 pb-5">
        <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
          Private Moderation Queue
        </p>
        <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
          Submit a Sighting or Local Lead
        </h2>
        <p className="text-sm text-[#E5E5E5]/70 mt-1 leading-relaxed">
          Share documented experiences or Chester County historical leads. Do not enter private residential addresses or trespass to gather evidence.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5 bg-[#15171B] border border-[#9B8050]/25 p-5 sm:p-7 rounded-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="sub-loc" className="block text-xs font-mono text-[#9B8050] uppercase">
              Location or General Area *
            </label>
            <input
              id="sub-loc"
              required
              maxLength={200}
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder="e.g., Public park trail near Brandywine Creek"
              className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sub-muni" className="block text-xs font-mono text-[#9B8050] uppercase">
              Municipality (Chester County) *
            </label>
            <select
              id="sub-muni"
              value={municipality}
              onChange={(e) => setMunicipality(e.target.value)}
              className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
            >
              {ALL_MUNICIPALITY_NAMES.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sub-date" className="block text-xs font-mono text-[#9B8050] uppercase">
              Encounter Date (or approx.)
            </label>
            <input
              id="sub-date"
              maxLength={60}
              value={encounterDate}
              onChange={(e) => setEncounterDate(e.target.value)}
              placeholder="e.g., October 2024"
              className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sub-time" className="block text-xs font-mono text-[#9B8050] uppercase">
              Approximate Time
            </label>
            <input
              id="sub-time"
              maxLength={60}
              value={encounterTime}
              onChange={(e) => setEncounterTime(e.target.value)}
              placeholder="e.g., Around 9:30 PM"
              className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sub-desc" className="block text-xs font-mono text-[#9B8050] uppercase">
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
            className="w-full bg-[#08090B] border border-white/15 rounded-sm p-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="sub-witness" className="block text-xs font-mono text-[#9B8050] uppercase">
              Witness Name (optional)
            </label>
            <input
              id="sub-witness"
              maxLength={120}
              value={witnessName}
              onChange={(e) => setWitnessName(e.target.value)}
              placeholder="Kept private if anonymous is checked"
              className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sub-media" className="block text-xs font-mono text-[#9B8050] uppercase">
              Photo / Audio / Video Evidence Notes
            </label>
            <input
              id="sub-media"
              maxLength={1000}
              value={mediaNotes}
              onChange={(e) => setMediaNotes(e.target.value)}
              placeholder="Link or note if you hold original media"
              className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sub-ref" className="block text-xs font-mono text-[#9B8050] uppercase">
            Supporting Historical References (optional)
          </label>
          <input
            id="sub-ref"
            maxLength={1500}
            value={referenceNotes}
            onChange={(e) => setReferenceNotes(e.target.value)}
            placeholder="Book title, newspaper date, or historical society file"
            className="w-full min-h-[44px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
          />
        </div>

        <div className="space-y-2.5 pt-2 text-xs text-[#E5E5E5]/85">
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
                ? 'bg-[#9B8050]/15 border-[#9B8050]/45 text-[#D8C7A3]'
                : 'bg-[#8B0000]/15 border-[#B32632]/45 text-[#E5E5E5]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="flex items-center justify-between gap-4 pt-2">
          <span className="text-xs text-[#E5E5E5]/55 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#9B8050]" />
            Reviewed manually before publication
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] px-6 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-[#E5E5E5] rounded-sm cursor-pointer disabled:opacity-50 transition-colors"
          >
            {user ? (submitting ? 'Submitting...' : 'Submit to Queue') : 'Sign in to Submit'}
          </button>
        </div>
      </form>

      {user && mySubmissions.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-2xl font-editorial text-[#D8C7A3]">Your Recent Submissions</h3>
          <div className="space-y-3">
            {mySubmissions.map((s) => (
              <div key={s.id} className="p-4 bg-[#15171B] border border-[#9B8050]/20 rounded-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B8050] font-mono mb-1">
                  <span>{s.municipality}</span>
                  <span>Status: {s.status}</span>
                </div>
                <p className="text-sm font-medium text-[#E5E5E5]">{s.locationName}</p>
                <p className="text-xs text-[#E5E5E5]/70 mt-1 line-clamp-2">{s.description}</p>
                {s.adminNotes && (
                  <p className="text-xs text-[#D8C7A3] mt-2 pt-2 border-t border-white/10">
                    Editor note: {s.adminNotes}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

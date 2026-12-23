import React, { useEffect, useState } from 'react';
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from 'firebase/firestore';
import { Camera, CheckCircle2, ImagePlus, MapPin, ShieldCheck, Upload } from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { checkClientCooldown } from '../lib/siteControls';
import { recordEvidencePhotoSubmitted } from '../lib/passportStamps';
import { ALL_MUNICIPALITY_NAMES } from '../data/municipalities';
import type { CaseFile } from '../types';

interface ApprovedEvidenceItem {
  id: string;
  authorName: string;
  caseId?: string;
  locationName: string;
  municipality: string;
  caption: string;
  timeOfDay: 'Daylight' | 'Dusk' | 'Overcast' | 'Historic Sketch';
  imageDataUrl: string;
}

interface EvidenceSketchBoardProps {
  cases: CaseFile[];
  onOpenCase: (cf: CaseFile) => void;
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxDim = 760;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 165_000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 175_000) {
          reject(new Error('Image is still too large after compression. Please choose a smaller photo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const EvidenceSketchBoard: React.FC<EvidenceSketchBoardProps> = ({ cases, onOpenCase }) => {
  const [photos, setPhotos] = useState<ApprovedEvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [locationName, setLocationName] = useState('');
  const [municipality, setMunicipality] = useState('West Chester');
  const [caseId, setCaseId] = useState('');
  const [timeOfDay, setTimeOfDay] = useState<ApprovedEvidenceItem['timeOfDay']>('Daylight');
  const [caption, setCaption] = useState('');
  const [publicRoadway, setPublicRoadway] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let alive = true;
    void getDocs(
      query(
        collection(db, 'evidencePhotos'),
        where('status', '==', 'approved'),
        orderBy('createdAt', 'desc'),
        limit(36),
      ),
    )
      .then((snap) => {
        if (!alive) return;
        setPhotos(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ApprovedEvidenceItem, 'id'>),
          })),
        );
      })
      .catch(() => {
        if (alive) setPhotos([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setErrorMsg('Please select a JPEG, PNG, or WebP photograph.');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file);
      setPreviewUrl(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process photo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setFeedback('');

    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified || currentUser.isAnonymous) {
      setErrorMsg('Sign in with a verified email account to submit a public-roadway field photo.');
      return;
    }
    if (!publicRoadway) {
      setErrorMsg('Please confirm this photograph was captured safely from a public roadway or open public landmark.');
      return;
    }
    if (!previewUrl) {
      setErrorMsg('Please attach a daylight/dusk field photo or historic sketch.');
      return;
    }
    const cd = checkClientCooldown('evidence_photo_submit', 15_000);
    if (!cd.allowed) {
      setErrorMsg(`Please wait ${cd.waitSec}s before submitting another photo.`);
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'evidencePhotos'), {
        uid: currentUser.uid,
        authorName: (currentUser.displayName || 'Chester County Investigator').trim().slice(0, 80),
        caseId: caseId || '',
        locationName: locationName.trim().slice(0, 140),
        municipality: municipality.trim().slice(0, 100),
        caption: caption.trim().slice(0, 400),
        timeOfDay,
        imageDataUrl: previewUrl,
        publicRoadwayConfirmed: true,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      recordEvidencePhotoSubmitted();
      setFeedback('Submitted for Admin moderation! You also unlocked the Field Photographer wax seal in your Haunted Passport.');
      setLocationName('');
      setCaption('');
      setPreviewUrl('');
      setCaseId('');
      setPublicRoadway(false);
      setShowForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not submit field photo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Community Evidence and Sketch Board" className="space-y-6">
      <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#9B8050] flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5" />
              Moderated Public-Access Field Gallery · Unlocks Field Photographer Seal
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
              Community Evidence &amp; Sketch Board
            </h2>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              Share daylight or dusk field photographs and sketches captured strictly from public roads, trails, or historic parks across Chester County. Every submission is reviewed by an archivist before appearing publicly.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="min-h-[44px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            <ImagePlus className="w-4 h-4" />
            {showForm ? 'Close Uploader' : 'Submit Field Photo'}
          </button>
        </div>

        {feedback && (
          <div className="p-3.5 rounded-sm bg-emerald-950/50 border border-emerald-500/45 text-xs font-mono text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-sm bg-red-950/50 border border-red-500/45 text-xs font-mono text-red-200">
            {errorMsg}
          </div>
        )}

        {showForm && (
          <form onSubmit={handleSubmit} className="bg-[#0B0D11] border border-[#9B8050]/35 rounded-sm p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-mono uppercase text-[#9B8050]">Landmark / Location Name</label>
                <input
                  required
                  minLength={2}
                  maxLength={140}
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="e.g., Paoli Battlefield Memorial Gate"
                  className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono uppercase text-[#9B8050]">Municipality</label>
                <select
                  value={municipality}
                  onChange={(e) => setMunicipality(e.target.value)}
                  className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
                >
                  {ALL_MUNICIPALITY_NAMES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono uppercase text-[#9B8050]">Related Archive Case (Optional)</label>
                <select
                  value={caseId}
                  onChange={(e) => setCaseId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
                >
                  <option value="">None / General Chester County</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.caseNumber} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono uppercase text-[#9B8050]">Lighting / Media Type</label>
                <select
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value as ApprovedEvidenceItem['timeOfDay'])}
                  className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
                >
                  <option value="Daylight">Daylight</option>
                  <option value="Dusk">Dusk</option>
                  <option value="Overcast">Overcast</option>
                  <option value="Historic Sketch">Historic Sketch</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-mono uppercase text-[#9B8050]">Field Notes / Caption</label>
              <textarea
                required
                minLength={6}
                maxLength={400}
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Describe vantage point, weather, or historical detail observed..."
                className="w-full px-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-mono uppercase text-[#9B8050] block">
                Photo or Sketch (Auto-compressed for fast loading)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleFileChange(e)}
                className="block w-full text-xs font-mono text-[#D8C7A3] file:mr-3 file:py-2 file:px-3 file:rounded-sm file:border file:border-[#9B8050]/45 file:bg-[#16191F] file:text-[#E5E5E5] cursor-pointer"
              />
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Field submission preview"
                  className="max-h-56 rounded-sm border border-[#9B8050]/35 object-cover"
                />
              )}
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#E5E5E5]/80 cursor-pointer">
              <input
                type="checkbox"
                checked={publicRoadway}
                onChange={(e) => setPublicRoadway(e.target.checked)}
                className="mt-0.5 accent-[#B32632]"
              />
              <span>
                I confirm this photograph or sketch was captured legally from a public roadway, trail, or open public landmark without trespassing on private property.
              </span>
            </label>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {submitting ? 'Submitting...' : 'Submit for Archivist Review'}
              </button>
            </div>
          </form>
        )}

        {/* Approved Community Gallery */}
        {loading ? (
          <p className="text-xs font-mono text-[#E5E5E5]/55">Loading moderated field evidence board...</p>
        ) : photos.length === 0 ? (
          <div className="bg-[#0C0E12] border border-[#9B8050]/20 rounded-sm p-6 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-[#9B8050] mx-auto" />
            <p className="text-sm text-[#E5E5E5]/80">
              Be the first investigator to pin an approved Chester County daylight or dusk field photo to the board!
            </p>
            <p className="text-xs font-mono text-[#9B8050]">
              Submitting unlocks the Field Photographer wax seal in your Haunted Passport.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {photos.map((photo) => {
              const linkedCase = photo.caseId ? cases.find((c) => c.id === photo.caseId) : null;
              return (
                <article
                  key={photo.id}
                  className="bg-[#0C0E12] border border-[#9B8050]/25 rounded-sm overflow-hidden flex flex-col"
                >
                  <img
                    src={photo.imageDataUrl}
                    alt={`${photo.locationName} in ${photo.municipality}`}
                    loading="lazy"
                    className="w-full h-48 object-cover bg-black"
                  />
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-mono uppercase text-[#9B8050] flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {photo.municipality} · {photo.timeOfDay}
                      </p>
                      <h3 className="font-editorial text-xl text-[#F5EFE3]">{photo.locationName}</h3>
                      <p className="text-xs text-[#E5E5E5]/75 leading-relaxed">{photo.caption}</p>
                    </div>
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-[#D8C7A3]/75 truncate">By {photo.authorName}</span>
                      {linkedCase && (
                        <button
                          type="button"
                          onClick={() => onOpenCase(linkedCase)}
                          className="text-[#C0A36A] hover:underline cursor-pointer shrink-0"
                        >
                          {linkedCase.caseNumber} →
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

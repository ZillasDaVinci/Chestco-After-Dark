import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from 'firebase/firestore';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Expand,
  ImagePlus,
  MapPin,
  Search,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { checkClientCooldown } from '../lib/siteControls';
import { recordEvidencePhotoSubmitted } from '../lib/passportStamps';
import { ALL_MUNICIPALITY_NAMES } from '../data/municipalities';
import type { CaseFile } from '../types';
import { CaseCoverPlate } from './CaseCoverPlate';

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

const TIME_FILTERS: Array<'All' | ApprovedEvidenceItem['timeOfDay']> = [
  'All',
  'Daylight',
  'Dusk',
  'Overcast',
  'Historic Sketch',
];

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

  // Gallery filters & lightbox
  const [filterTime, setFilterTime] = useState<'All' | ApprovedEvidenceItem['timeOfDay']>('All');
  const [filterQuery, setFilterQuery] = useState('');
  const [lightboxItem, setLightboxItem] = useState<ApprovedEvidenceItem | null>(null);

  // Uploader state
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

  useEffect(() => {
    if (!lightboxItem) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setLightboxItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxItem]);

  const filteredPhotos = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return photos.filter((p) => {
      if (filterTime !== 'All' && p.timeOfDay !== filterTime) return false;
      if (!q) return true;
      return `${p.locationName} ${p.municipality} ${p.caption} ${p.authorName}`
        .toLowerCase()
        .includes(q);
    });
  }, [photos, filterTime, filterQuery]);

  // Curated public-access landmarks for investigators looking for first field-photo spots
  const publicLandmarks = useMemo(
    () => cases.filter((c) => c.accessStatus === 'Public' && c.coverImage).slice(0, 3),
    [cases]
  );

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
      setFeedback('Submitted for Archivist moderation. You also unlocked the Field Photographer wax seal in your Haunted Passport.');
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

  const prefillFromLandmark = (cf: CaseFile) => {
    setLocationName(cf.title);
    if (ALL_MUNICIPALITY_NAMES.includes(cf.municipality)) {
      setMunicipality(cf.municipality);
    }
    setCaseId(cf.id);
    setShowForm(true);
  };

  const lightboxCase = lightboxItem?.caseId
    ? cases.find((c) => c.id === lightboxItem.caseId) || null
    : null;

  return (
    <section aria-label="Community Evidence and Sketch Board" className="space-y-6">
      <div className="bg-[#12141A] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        {/* Editorial Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#9B8050]/20 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#C0A36A] uppercase tracking-[0.18em] flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 shrink-0" />
              Moderated Field Plates · Public-Access Only · Unlocks Field Photographer Seal
            </p>
            <h2 className="font-editorial text-3xl sm:text-4xl text-[#F5EFE3]">
              Evidence &amp; Field Sketch Board
            </h2>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              Curated specimen plates, daylight and dusk landmark photographs, and historic sketches documented strictly from public roads, trails, or open parks across Chester County.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="min-h-[44px] px-5 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm inline-flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
          >
            <ImagePlus className="w-4 h-4" />
            {showForm ? 'Close Uploader' : 'Submit Field Plate'}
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

        {/* Collapsible Field Plate Submission Drawer */}
        {showForm && (
          <form onSubmit={handleSubmit} className="bg-[#090B0F] border border-[#9B8050]/45 rounded-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#C0A36A]">
                  New Field Submission
                </p>
                <p className="text-xs text-[#E5E5E5]/70 mt-0.5">
                  Every image is auto-compressed and reviewed by an archivist before publication.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close submission form"
                className="w-8 h-8 flex items-center justify-center text-[#9B8050] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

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
                  className="w-full min-h-[40px] px-3 py-2 bg-[#12141A] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5] focus:outline-none focus:border-[#D8C7A3]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-mono uppercase text-[#9B8050]">Municipality</label>
                <select
                  value={municipality}
                  onChange={(e) => setMunicipality(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-[#12141A] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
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
                  className="w-full min-h-[40px] px-3 py-2 bg-[#12141A] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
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
                  className="w-full min-h-[40px] px-3 py-2 bg-[#12141A] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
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
                className="w-full px-3 py-2 bg-[#12141A] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5] focus:outline-none focus:border-[#D8C7A3]"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-mono uppercase text-[#9B8050] block">
                Photo or Sketch (JPEG, PNG, or WebP)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleFileChange(e)}
                className="block w-full text-xs font-mono text-[#D8C7A3] file:mr-3 file:py-2 file:px-3 file:rounded-sm file:border file:border-[#9B8050]/45 file:bg-[#16191F] file:text-[#E5E5E5] cursor-pointer"
              />
              {previewUrl && (
                <div className="p-2 bg-[#12141A] border border-[#9B8050]/35 rounded-sm inline-block">
                  <img
                    src={previewUrl}
                    alt="Field submission preview"
                    className="max-h-52 rounded-sm object-cover"
                  />
                </div>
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

        {/* Filter Strip when photos exist */}
        {photos.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter evidence by media type">
              {TIME_FILTERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterTime(t)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-mono rounded-sm border cursor-pointer whitespace-nowrap transition-colors ${
                    filterTime === t
                      ? 'bg-[#261D13] border-[#D8C7A3] text-[#F5EFE3]'
                      : 'bg-[#090B0F] border-white/10 text-[#D8C7A3]/75 hover:border-[#9B8050]/45 hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-60 shrink-0">
              <Search className="w-3.5 h-3.5 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Search landmark or town..."
                aria-label="Filter evidence plates"
                className="w-full min-h-[38px] pl-8 pr-3 bg-[#090B0F] border border-white/15 focus:border-[#D8C7A3]/70 rounded-sm text-xs text-[#F5EFE3] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Approved Community Evidence Specimen Plates */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-64 rounded-sm archive-skeleton border border-white/5" />
            ))}
          </div>
        ) : photos.length === 0 ? (
          <div className="space-y-6">
            <div className="bg-[#090B0F] border border-[#9B8050]/30 rounded-sm p-6 text-center space-y-2.5">
              <ShieldCheck className="w-8 h-8 text-[#C0A36A] mx-auto" />
              <h3 className="font-editorial text-2xl text-[#F5EFE3]">
                The Field Specimen Wall Is Ready for Its First Exhibit
              </h3>
              <p className="text-sm text-[#E5E5E5]/75 max-w-xl mx-auto leading-relaxed">
                Pin a daylight or dusk photograph or historic sketch captured from any public road, trail, or park in Chester County. Every approved exhibit earns the Field Photographer wax seal in your Haunted Passport.
              </p>
            </div>

            {/* Public-Access Suggested Field Targets */}
            {publicLandmarks.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#9B8050]">
                  Suggested Public-Access Landmarks to Photograph
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {publicLandmarks.map((cf) => (
                    <div
                      key={cf.id}
                      className="bg-[#0B0D12] border border-[#9B8050]/25 rounded-sm overflow-hidden flex flex-col justify-between"
                    >
                      <CaseCoverPlate caseFile={cf} className="h-32" showBadge={false} />
                      <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-[10px] font-mono text-[#C0A36A]">
                            {cf.caseNumber} · {cf.municipality}
                          </p>
                          <h4 className="font-editorial text-xl text-[#F5EFE3] leading-snug mt-0.5">
                            {cf.title}
                          </h4>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => prefillFromLandmark(cf)}
                            className="text-xs font-mono text-[#EFE3C8] hover:text-white underline cursor-pointer"
                          >
                            Submit Photo Here
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenCase(cf)}
                            className="text-xs font-mono text-[#9B8050] hover:text-[#D8C7A3] cursor-pointer"
                          >
                            Dossier →
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : filteredPhotos.length === 0 ? (
          <p className="text-xs font-mono text-[#E5E5E5]/65 bg-[#090B0F] border border-white/10 rounded-sm p-6 text-center">
            No approved field plates match that filter.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredPhotos.map((photo, idx) => {
              const linkedCase = photo.caseId ? cases.find((c) => c.id === photo.caseId) : null;
              const exhibitCode = `EXH-${String(idx + 1).padStart(2, '0')}`;
              return (
                <article
                  key={photo.id}
                  className="group bg-[#0A0C11] border border-[#9B8050]/30 hover:border-[#C0A36A]/70 rounded-sm p-3 flex flex-col gap-3 shadow-[0_10px_28px_rgba(0,0,0,0.45)] transition-colors"
                >
                  {/* Tactile Archival Matte Print Frame */}
                  <button
                    type="button"
                    onClick={() => setLightboxItem(photo)}
                    aria-label={`Inspect full-size plate for ${photo.locationName}`}
                    className="relative overflow-hidden rounded-[2px] border border-white/10 bg-black cursor-pointer text-left"
                  >
                    <img
                      src={photo.imageDataUrl}
                      alt={`${photo.locationName} in ${photo.municipality}`}
                      loading="lazy"
                      className="w-full h-52 object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 bg-[#08090B]/88 border border-[#9B8050]/45 rounded-sm font-mono text-[10px] text-[#D8C7A3] tabular-nums">
                      {exhibitCode} · {photo.timeOfDay}
                    </span>
                    <span className="absolute bottom-2 right-2 w-8 h-8 rounded-sm bg-[#08090B]/85 border border-white/15 text-[#E5E5E5] flex items-center justify-center opacity-80 group-hover:opacity-100">
                      <Expand className="w-3.5 h-3.5" />
                    </span>
                  </button>

                  <div className="px-1 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-mono text-[#C0A36A] flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{photo.municipality}</span>
                      </p>
                      <h3 className="font-editorial text-2xl text-[#F5EFE3] leading-snug">
                        {photo.locationName}
                      </h3>
                      <p className="text-xs text-[#E5E5E5]/75 leading-relaxed line-clamp-3">
                        {photo.caption}
                      </p>
                    </div>
                    <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-[#D8C7A3]/75 truncate">Field Credit · {photo.authorName}</span>
                      {linkedCase && (
                        <button
                          type="button"
                          onClick={() => onOpenCase(linkedCase)}
                          className="text-[#C0A36A] hover:text-white underline cursor-pointer shrink-0"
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

      {/* Full-Resolution Archival Lightbox Modal */}
      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Field plate ${lightboxItem.locationName}`}
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-[75] bg-black/88 backdrop-blur-sm p-4 sm:p-8 flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-[#0D0F15] border border-[#C0A36A]/55 rounded-sm overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#12151D]">
              <p className="text-xs font-mono text-[#D8C7A3] truncate">
                {lightboxItem.municipality} · {lightboxItem.timeOfDay} · By {lightboxItem.authorName}
              </p>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Close plate lightbox"
                className="w-9 h-9 flex items-center justify-center text-[#D8C7A3] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[60vh] overflow-hidden">
              <img
                src={lightboxItem.imageDataUrl}
                alt={`${lightboxItem.locationName} in ${lightboxItem.municipality}`}
                className="max-h-[60vh] w-auto object-contain"
              />
            </div>
            <div className="p-5 space-y-3">
              <h3 className="font-editorial text-2xl sm:text-3xl text-[#F5EFE3]">
                {lightboxItem.locationName}
              </h3>
              <p className="text-sm text-[#E5E5E5]/85 leading-relaxed">{lightboxItem.caption}</p>
              {lightboxCase && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxItem(null);
                      onOpenCase(lightboxCase);
                    }}
                    className="min-h-[42px] px-4 py-2 bg-[#8B0000] hover:bg-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    Read {lightboxCase.caseNumber} · {lightboxCase.title}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

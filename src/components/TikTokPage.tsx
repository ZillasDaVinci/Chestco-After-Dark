import React, { useMemo, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { BookOpen, ExternalLink, Plus, Video } from 'lucide-react';
import { User } from 'firebase/auth';
import { CaseFile, TikTokVideoItem } from '../types';
import { ARCHIVE_CONSTANTS } from '../data/archiveMedia';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { trackVisitor } from '../lib/visitorIntelligence';
import { CaseCoverPlate } from './CaseCoverPlate';

interface TikTokPageProps {
  videos: TikTokVideoItem[];
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
  isAdmin: boolean;
  user: User | null;
  onRefresh: () => void;
}

function extractTikTokVideoId(url: string): string | null {
  const match = url.match(/\/video\/(\d{8,25})/);
  return match ? match[1] : null;
}

export const TikTokPage: React.FC<TikTokPageProps> = ({
  videos,
  cases,
  onOpenCase,
  isAdmin,
  user,
  onRefresh,
}) => {
  const [seriesFilter, setSeriesFilter] = useState<string>('All');
  const [showAddForm, setShowAddForm] = useState(false);

  // Admin quick-add form state
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [caseId, setCaseId] = useState(cases[0]?.id || 'cada-0001');
  const [caption, setCaption] = useState('');
  const [series, setSeries] = useState('Featured Series');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMsg, setSaveMsg] = useState('');

  const seriesOptions = useMemo(() => {
    const set = new Set<string>(['All']);
    videos.forEach((v) => set.add(v.series || v.publishedDate || 'Featured Series'));
    return Array.from(set);
  }, [videos]);

  const filteredVideos = useMemo(() => {
    if (seriesFilter === 'All') return videos;
    return videos.filter((v) => (v.series || v.publishedDate || 'Featured Series') === seriesFilter);
  }, [videos, seriesFilter]);

  const handleAddVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !user) return;
    if (!/^https:\/\/(www\.|vm\.)?tiktok\.com\//i.test(videoUrl.trim())) {
      setSaveState('error');
      setSaveMsg('Please enter a valid https://www.tiktok.com/... URL.');
      return;
    }

    const matchedCase = cases.find((c) => c.id === caseId);
    const embedId = extractTikTokVideoId(videoUrl.trim()) || undefined;

    setSaveState('saving');
    setSaveMsg('');
    try {
      await addDoc(collection(db, 'tiktokVideos'), {
        title: title.trim().slice(0, 180),
        videoUrl: videoUrl.trim().slice(0, 500),
        ...(embedId ? { embedId } : {}),
        series: series.trim().slice(0, 80),
        caseId: matchedCase?.id || '',
        caseNumber: matchedCase?.caseNumber || 'ARCHIVE',
        caption: caption.trim().slice(0, 600),
        publishedDate: new Date().toISOString().slice(0, 10),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
      setSaveState('saved');
      setSaveMsg('TikTok episode linked to the archive.');
      setTitle('');
      setVideoUrl('');
      setCaption('');
      setShowAddForm(false);
      onRefresh();
    } catch (err) {
      setSaveState('error');
      setSaveMsg('Could not save video link. Check administrator permissions.');
      handleFirestoreError(err, OperationType.CREATE, 'tiktokVideos');
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Official Brand Channel Banner */}
      <section className="relative overflow-hidden bg-[#15171B] border border-[#9B8050]/30 rounded-sm p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <img
            src={ARCHIVE_CONSTANTS.logoPath}
            alt="ChestCo. After Dark TikTok channel emblem"
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border border-[#9B8050]/55 object-cover shrink-0"
          />
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest">
              Official Social Companion · TikTok
            </p>
            <h1 className="text-3xl sm:text-4xl font-editorial font-semibold text-[#E5E5E5]">
              {ARCHIVE_CONSTANTS.tiktokHandle}
            </h1>
            <p className="text-sm text-[#E5E5E5]/75 max-w-xl leading-relaxed">
              Short-form documentary dispatches exploring documented Chester County history, folklore, and historic sites. Every episode links directly to its full source-grounded case file.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={ARCHIVE_CONSTANTS.tiktokUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackVisitor('eng_tiktok_outbound')}
            className="min-h-[44px] px-5 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium uppercase tracking-wider text-[#E5E5E5] rounded-sm inline-flex items-center gap-2 transition-colors"
          >
            Follow on TikTok <ExternalLink className="w-3.5 h-3.5" />
          </a>
          {isAdmin && (
            <button
              onClick={() => setShowAddForm((v) => !v)}
              className="min-h-[44px] px-4 bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/45 text-xs font-medium text-[#D8C7A3] rounded-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Video URL
            </button>
          )}
        </div>
      </section>

      {/* Honest Transparency Notice regarding live TikTok linking */}
      <div className="p-4 bg-[#08090B] border border-[#9B8050]/25 rounded-sm text-xs text-[#D8C7A3]/85 leading-relaxed">
        <strong className="text-[#E5E5E5]">Official Episodes: </strong>
        Verified <span className="font-mono">{ARCHIVE_CONSTANTS.tiktokHandle}</span> videos embed directly below and inside their matching case dossiers. Entries still awaiting a specific video URL link to the official channel profile.
      </div>

      {/* Admin Add Real Video Form */}
      {isAdmin && showAddForm && (
        <form
          onSubmit={handleAddVideo}
          className="p-5 bg-[#15171B] border border-[#B32632]/45 rounded-sm space-y-4 max-w-2xl"
        >
          <h2 className="text-2xl font-editorial text-[#E5E5E5]">Link a Real TikTok Episode</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Episode title"
              className="min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
            />
            <input
              value={series}
              onChange={(e) => setSeries(e.target.value)}
              placeholder="Series (e.g. Featured Series)"
              className="min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
            />
          </div>
          <input
            required
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://www.tiktok.com/@chestcoafterdark/video/..."
            className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
          />
          <select
            value={caseId}
            onChange={(e) => setCaseId(e.target.value)}
            className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5]"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.caseNumber} — {c.title}
              </option>
            ))}
          </select>
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={2}
            placeholder="Short description / documentary note..."
            className="w-full bg-[#08090B] border border-white/15 rounded-sm p-3 text-sm text-[#E5E5E5]"
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saveState === 'saving'}
              className="min-h-[40px] px-5 bg-[#8B0000] hover:bg-[#B32632] text-xs font-medium text-[#E5E5E5] rounded-sm cursor-pointer disabled:opacity-50"
            >
              {saveState === 'saving' ? 'Saving...' : 'Publish Episode Link'}
            </button>
            {saveMsg && (
              <span className={`text-xs ${saveState === 'error' ? 'text-[#B32632]' : 'text-[#D8C7A3]'}`}>
                {saveMsg}
              </span>
            )}
          </div>
        </form>
      )}

      {/* Series Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {seriesOptions.map((s) => (
          <button
            key={s}
            onClick={() => setSeriesFilter(s)}
            className={`px-3.5 py-2 text-xs rounded-sm border transition-colors cursor-pointer ${
              seriesFilter === s
                ? 'bg-[#8B0000] border-[#B32632] text-[#E5E5E5]'
                : 'bg-[#15171B] border-[#9B8050]/25 text-[#D8C7A3]/80 hover:text-[#E5E5E5]'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Episodes Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredVideos.map((v) => {
          const matchedCase = cases.find((c) => c.id === v.caseId);
          const videoId = v.embedId || extractTikTokVideoId(v.videoUrl);

          return (
            <article
              key={v.id}
              className="bg-[#15171B] border border-[#9B8050]/25 rounded-sm overflow-hidden flex flex-col justify-between"
            >
              {videoId ? (
                <div className="relative w-full h-[520px] sm:h-[560px] bg-[#08090B] overflow-hidden flex items-center justify-center p-3 sm:p-4">
                  {matchedCase?.coverImage && (
                    <img
                      src={matchedCase.coverImage}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover scale-105 blur-[3px] brightness-50"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-b from-[#08090B]/55 via-[#08090B]/30 to-[#08090B]/80" />
                  <div className="relative z-10 w-full max-w-[325px] h-full rounded-lg overflow-hidden border border-[#9B8050]/45 shadow-2xl bg-[#08090B]/80">
                    <iframe
                      src={`https://www.tiktok.com/embed/v2/${videoId}`}
                      title={v.title}
                      className="w-full h-full border-0 bg-transparent"
                      allow="encrypted-media;"
                      allowFullScreen
                      loading="lazy"
                    />
                  </div>
                </div>
              ) : (
                matchedCase && (
                  <div className="relative">
                    <CaseCoverPlate caseFile={matchedCase} className="h-48" showBadge={false} />
                    <div className="absolute top-3 left-3 text-[10px] font-mono uppercase tracking-wider text-[#D8C7A3] bg-[#08090B]/85 px-2 py-1 rounded-sm">
                      {v.series || v.publishedDate}
                    </div>
                  </div>
                )
              )}

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-mono text-[#9B8050]">
                    {v.caseNumber} · {v.publishedDate}
                  </p>
                  <h3 className="text-2xl font-editorial text-[#E5E5E5] leading-snug">{v.title}</h3>
                  <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">{v.caption}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                  <a
                    href={v.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackVisitor('eng_tiktok_outbound')}
                    className="text-xs font-medium text-[#D8C7A3] hover:text-[#E5E5E5] inline-flex items-center gap-1.5"
                  >
                    <Video className="w-3.5 h-3.5 text-[#B32632]" />
                    {videoId ? 'Open on TikTok' : 'Watch on @chestcoafterdark'}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  {matchedCase && (
                    <button
                      onClick={() => onOpenCase(matchedCase)}
                      className="text-xs font-medium text-[#9B8050] hover:text-[#D8C7A3] inline-flex items-center gap-1.5 cursor-pointer underline underline-offset-4"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Read Case File
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};

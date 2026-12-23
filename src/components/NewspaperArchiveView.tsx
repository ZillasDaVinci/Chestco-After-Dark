import React, { useMemo, useState } from 'react';
import { ExternalLink, FileText, ScanLine, Search } from 'lucide-react';
import { NEWSPAPER_ARCHIVE } from '../data/archiveMedia';
import { CaseFile } from '../types';
import { apiUrl } from '../lib/assets';

interface NewspaperArchiveViewProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
}

export const NewspaperArchiveView: React.FC<NewspaperArchiveViewProps> = ({ cases, onOpenCase }) => {
  const [queryText, setQueryText] = useState('');
  const [selectedPub, setSelectedPub] = useState('All');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrOutput, setOcrOutput] = useState<{ text: string; disclaimer: string } | null>(null);
  const [ocrError, setOcrError] = useState('');

  const publications = useMemo(() => {
    return ['All', ...Array.from(new Set(NEWSPAPER_ARCHIVE.map((n) => n.publication)))];
  }, []);

  const filtered = useMemo(() => {
    return NEWSPAPER_ARCHIVE.filter((n) => {
      if (selectedPub !== 'All' && n.publication !== selectedPub) return false;
      if (queryText.trim()) {
        const q = queryText.toLowerCase();
        return (
          n.title.toLowerCase().includes(q) ||
          n.summary.toLowerCase().includes(q) ||
          n.publication.toLowerCase().includes(q) ||
          String(n.year).includes(q)
        );
      }
      return true;
    });
  }, [queryText, selectedPub]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
      setOcrError('Please select a PNG, JPEG, WebP, or GIF image scan.');
      return;
    }
    if (file.size > 3_500_000) {
      setOcrError('Image scan is too large (max 3.5 MB). Please crop or compress it first.');
      return;
    }
    setOcrError('');
    setOcrLoading(true);
    setOcrOutput(null);

    const reader = new FileReader();
    reader.onerror = () => {
      setOcrError('Could not read the selected image file.');
      setOcrLoading(false);
    };
    reader.onload = async () => {
      try {
        const { auth } = await import('../lib/firebase');
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
        const res = await fetch(apiUrl('/api/admin/ocr'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            imageBase64: String(reader.result || ''),
            mimeType: file.type,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setOcrError(data.error || 'OCR requires the separately hosted server.ts backend.');
        } else {
          setOcrOutput({ text: data.transcription, disclaimer: data.disclaimer });
        }
      } catch {
        setOcrError('Unable to reach the OCR service right now. Please try again.');
      } finally {
        setOcrLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-8 pb-10">
      <div className="border-b border-[#9B8050]/25 pb-5">
        <p className="text-xs font-mono text-[#9B8050] uppercase tracking-widest mb-1">
          Primary Clippings & Periodicals
        </p>
        <h2 className="text-3xl sm:text-4xl font-editorial text-[#E5E5E5]">
          Digital Newspaper & Document Archive
        </h2>
        <p className="text-sm text-[#E5E5E5]/70 mt-1 max-w-3xl">
          Bibliographic citations and legitimate access links for historical Chester County coverage. Copyrighted or subscription-protected articles are never reproduced without authorization.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#15171B] p-4 border border-[#9B8050]/20 rounded-sm">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search titles, publications, years, or summaries..."
            className="w-full min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm pl-9 pr-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
          />
        </div>
        <select
          value={selectedPub}
          onChange={(e) => setSelectedPub(e.target.value)}
          className="min-h-[42px] bg-[#08090B] border border-white/15 rounded-sm px-3 text-sm text-[#E5E5E5] focus:outline-none focus:border-[#B32632]"
        >
          {publications.map((pub) => (
            <option key={pub} value={pub}>{pub === 'All' ? 'All Publications' : pub}</option>
          ))}
        </select>
      </div>

      {/* Records List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((doc) => {
          const linked = doc.caseIds
            .map((id) => cases.find((c) => c.id === id))
            .filter(Boolean) as CaseFile[];
          return (
            <div key={doc.id} className="p-5 bg-[#15171B] border border-[#9B8050]/20 rounded-sm flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="text-xs font-mono text-[#9B8050]">
                  {doc.publication} · {doc.dateLabel}
                </div>
                <h3 className="text-2xl font-editorial text-[#E5E5E5] leading-snug">{doc.title}</h3>
                <p className="text-sm text-[#E5E5E5]/80 leading-relaxed">{doc.summary}</p>
                <p className="text-xs text-[#D8C7A3]/75 pt-1">
                  <FileText className="w-3.5 h-3.5 inline mr-1 text-[#9B8050]" />
                  {doc.archiveLocation} · {doc.accessType}
                </p>
                <p className="text-[11px] text-[#E5E5E5]/55">{doc.copyrightNote}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
                <div className="flex flex-wrap gap-2">
                  {linked.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onOpenCase(c)}
                      className="text-xs text-[#D8C7A3] hover:text-[#E5E5E5] underline underline-offset-4 cursor-pointer"
                    >
                      {c.caseNumber}
                    </button>
                  ))}
                </div>
                {doc.sourceUrl && (
                  <a
                    href={doc.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-visitor-event="citation_click"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#D8C7A3] hover:text-[#E5E5E5]"
                  >
                    Open Source <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* OCR Tool for Legally Obtained Scans */}
      <section className="p-6 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-4">
        <div className="flex items-start gap-3">
          <ScanLine className="w-5 h-5 text-[#9B8050] shrink-0 mt-1" />
          <div>
            <h3 className="text-2xl font-editorial text-[#D8C7A3]">Document Scan OCR Utility</h3>
            <p className="text-xs text-[#E5E5E5]/70 mt-1">
              Upload a legally obtained historical document image to generate a machine-assisted transcription. All automated outputs are explicitly marked for manual verification against the original scan.
            </p>
          </div>
        </div>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handleFileChange}
          className="block text-xs text-[#D8C7A3] file:mr-4 file:py-2 file:px-4 file:rounded-sm file:border file:border-[#9B8050]/40 file:text-xs file:font-medium file:bg-[#08090B] file:text-[#D8C7A3] hover:file:bg-[#1D2026] cursor-pointer"
        />
        {ocrLoading && <p className="text-xs text-[#D8C7A3]">Running OCR transcription...</p>}
        {ocrError && <p className="text-xs text-[#B32632]">{ocrError}</p>}
        {ocrOutput && (
          <div className="p-4 bg-[#08090B] border border-[#9B8050]/30 rounded-sm space-y-2">
            <p className="text-[11px] font-mono text-[#B32632] uppercase tracking-wider">
              {ocrOutput.disclaimer}
            </p>
            <pre className="text-xs text-[#E5E5E5]/90 whitespace-pre-wrap font-sans leading-relaxed">
              {ocrOutput.text}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
};

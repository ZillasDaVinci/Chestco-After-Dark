import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Share2, Sparkles, X } from 'lucide-react';
import type { CaseFile } from '../types';

type QuoteSource = 'summary' | 'legend' | 'fact';

interface DossierShareCardModalProps {
  caseFile: CaseFile;
  open: boolean;
  onClose: () => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  } else if (lines.length === maxLines && words.length > 0) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/[.,;:!?…]*$/, '')}…`;
  }
  return lines;
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export const DossierShareCardModal: React.FC<DossierShareCardModalProps> = ({
  caseFile,
  open,
  onClose,
}) => {
  const [quoteMode, setQuoteMode] = useState<QuoteSource>('summary');
  const [rendering, setRendering] = useState(false);
  const [dataUrl, setDataUrl] = useState<string>('');
  const [statusNote, setStatusNote] = useState<string>('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const excerptText = useMemo(() => {
    if (quoteMode === 'legend' && caseFile.legend.overview) {
      return caseFile.legend.overview;
    }
    if (quoteMode === 'fact' && caseFile.factVsFolklore.historicalFact[0]) {
      return caseFile.factVsFolklore.historicalFact[0];
    }
    return caseFile.summary;
  }, [caseFile, quoteMode]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const renderCard = async () => {
      setRendering(true);
      setStatusNote('');
      const canvas = canvasRef.current || document.createElement('canvas');
      canvasRef.current = canvas;
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1) Base dark archival slate background
      ctx.fillStyle = '#08090B';
      ctx.fillRect(0, 0, 1080, 1920);

      // 2) Full-bleed atmospheric artwork (cropped cleanly to fill upper/mid canvas)
      if (caseFile.coverImage) {
        const img = await loadImageSafe(caseFile.coverImage);
        if (img && !cancelled) {
          const targetW = 1080;
          const targetH = 1140;
          const scale = Math.max(targetW / img.width, targetH / img.height) * 1.08;
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const dx = (targetW - drawW) / 2;
          const dy = (targetH - drawH) / 2;
          ctx.drawImage(img, dx, dy, drawW, drawH);
        }
      }

      if (cancelled) return;

      // 3) Atmospheric dark editorial gradient vignette
      const topGrad = ctx.createLinearGradient(0, 0, 0, 360);
      topGrad.addColorStop(0, 'rgba(8,9,11,0.92)');
      topGrad.addColorStop(1, 'rgba(8,9,11,0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, 1080, 360);

      const bottomGrad = ctx.createLinearGradient(0, 620, 0, 1920);
      bottomGrad.addColorStop(0, 'rgba(8,9,11,0)');
      bottomGrad.addColorStop(0.32, 'rgba(8,9,11,0.86)');
      bottomGrad.addColorStop(0.55, 'rgba(8,9,11,0.98)');
      bottomGrad.addColorStop(1, '#08090B');
      ctx.fillStyle = bottomGrad;
      ctx.fillRect(0, 620, 1080, 1300);

      // 4) Brass museum border & corner registration marks
      ctx.strokeStyle = 'rgba(192,163,106,0.58)';
      ctx.lineWidth = 3;
      ctx.strokeRect(42, 42, 996, 1836);
      ctx.strokeStyle = 'rgba(192,163,106,0.22)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(58, 58, 964, 1804);

      // 5) Top Brand Stamp
      ctx.fillStyle = '#D8C7A3';
      ctx.font = '600 24px monospace';
      ctx.fillText('CHESTCO. AFTER DARK', 92, 126);
      ctx.fillStyle = '#C43C48';
      ctx.font = '600 22px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`DOSSIER ${caseFile.caseNumber}`, 988, 126);
      ctx.textAlign = 'left';

      // Thin divider line
      ctx.strokeStyle = 'rgba(192,163,106,0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(92, 152);
      ctx.lineTo(988, 152);
      ctx.stroke();

      // 6) Mid-Lower Content Block
      ctx.fillStyle = '#C0A36A';
      ctx.font = '600 26px monospace';
      ctx.fillText(
        `${caseFile.municipality.toUpperCase()} · ${caseFile.historicalPeriod.toUpperCase()}`,
        92,
        1040
      );

      // Case Title (large editorial serif)
      ctx.fillStyle = '#F5EFE3';
      ctx.font = 'bold 74px Georgia, serif';
      const titleLines = wrapCanvasText(ctx, caseFile.title, 896, 3);
      let cursorY = 1134;
      for (const line of titleLines) {
        ctx.fillText(line, 92, cursorY);
        cursorY += 86;
      }

      // Crimson hairline rule
      cursorY += 12;
      ctx.fillStyle = '#8B0000';
      ctx.fillRect(92, cursorY, 160, 5);
      cursorY += 56;

      // Quote Excerpt
      const labelMap: Record<QuoteSource, string> = {
        summary: 'ARCHIVAL BRIEF',
        legend: 'DOCUMENTED LEGEND',
        fact: 'HISTORICAL RECORD',
      };
      ctx.fillStyle = '#9B8050';
      ctx.font = '600 22px monospace';
      ctx.fillText(labelMap[quoteMode], 92, cursorY);
      cursorY += 46;

      ctx.fillStyle = 'rgba(242,237,226,0.92)';
      ctx.font = 'italic 34px Georgia, serif';
      const quoteLines = wrapCanvasText(ctx, `“${excerptText}”`, 896, 6);
      for (const line of quoteLines) {
        ctx.fillText(line, 92, cursorY);
        cursorY += 50;
      }

      // 7) Footer Strip
      ctx.strokeStyle = 'rgba(155,128,80,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(92, 1732);
      ctx.lineTo(988, 1732);
      ctx.stroke();

      ctx.fillStyle = '#E4D5B4';
      ctx.font = '600 26px monospace';
      ctx.fillText('CHESTCOAFTERDARK.COM', 92, 1790);

      ctx.fillStyle = '#9B8050';
      ctx.font = '500 22px monospace';
      ctx.fillText(`${caseFile.category} · Chester County, PA`, 92, 1828);

      try {
        const png = canvas.toDataURL('image/png');
        if (!cancelled) {
          setDataUrl(png);
        }
      } catch {
        if (!cancelled) {
          setStatusNote('Unable to export card image in this browser.');
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void renderCard();
    return () => {
      cancelled = true;
    };
  }, [open, caseFile, excerptText, quoteMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const filename = `${caseFile.caseNumber.toLowerCase()}-story-card.png`;

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
    setStatusNote('Saved 9:16 Story Card PNG to your device.');
  };

  const handleNativeShare = async () => {
    if (!canvasRef.current) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasRef.current!.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) {
        handleDownload();
        return;
      }
      const file = new File([blob], filename, { type: 'image/png' });
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({
          title: `${caseFile.title} — ChestCo. After Dark`,
          text: `${caseFile.caseNumber}: ${caseFile.title} (${caseFile.municipality}, Chester County PA)`,
          files: [file],
        });
        setStatusNote('Shared clue card!');
      } else {
        handleDownload();
      }
    } catch {
      // User canceled share sheet — silent
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Create 9:16 Story Share Card for ${caseFile.title}`}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-[#12141A] border border-[#9B8050]/50 rounded-md shadow-2xl p-5 sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3.5">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#C0A36A] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              9:16 Vertical Story Card Generator
            </p>
            <h2 className="font-editorial text-2xl text-[#F5EFE3] mt-0.5">
              Shareable Dossier Clue Card
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share card generator"
            className="p-2 text-[#9B8050] hover:text-white cursor-pointer rounded-sm"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Live 9:16 Card Preview */}
          <div className="md:col-span-6 flex justify-center">
            <div className="w-full max-w-[260px] aspect-[9/16] rounded-sm border border-[#9B8050]/45 bg-[#08090B] overflow-hidden shadow-xl flex items-center justify-center">
              {dataUrl ? (
                <img
                  src={dataUrl}
                  alt={`Preview of 9:16 archival share card for ${caseFile.title}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs font-mono text-[#9B8050]">
                  {rendering ? 'Rendering card...' : 'Preparing preview...'}
                </span>
              )}
            </div>
          </div>

          {/* Controls & Actions */}
          <div className="md:col-span-6 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-wider text-[#9B8050]">
                Choose Excerpt Style
              </p>
              <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label="Card quote excerpt">
                {(
                  [
                    { id: 'summary', label: 'Archival Brief (Overview)' },
                    { id: 'legend', label: 'Documented Legend Highlight' },
                    { id: 'fact', label: 'Verified Historical Fact' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={quoteMode === opt.id}
                    onClick={() => setQuoteMode(opt.id)}
                    className={`min-h-[42px] px-3.5 py-2 text-left text-xs font-medium rounded-sm border cursor-pointer transition-colors ${
                      quoteMode === opt.id
                        ? 'bg-[#261215] border-[#C43C48] text-[#F5EFE3]'
                        : 'bg-[#0B0D11] border-white/10 text-[#D8C7A3]/80 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-[#E5E5E5]/65 leading-relaxed">
              Exported at crisp 1080×1920 HD PNG — sized for TikTok, Instagram Stories, Facebook Stories, and iMessage.
            </p>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={!dataUrl || rendering}
                onClick={handleDownload}
                className="w-full min-h-[46px] px-4 py-2.5 bg-[#8B0000] hover:bg-[#B32632] disabled:opacity-50 text-sm font-medium text-white rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                Download 9:16 PNG Card
              </button>
              <button
                type="button"
                disabled={!dataUrl || rendering}
                onClick={() => void handleNativeShare()}
                className="w-full min-h-[44px] px-4 py-2 bg-[#1A1D24] hover:bg-[#232731] border border-[#9B8050]/50 disabled:opacity-50 text-xs font-mono uppercase tracking-wider text-[#EFE3C8] rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Share2 className="w-4 h-4 text-[#C0A36A]" />
                Share to Stories / Apps
              </button>
            </div>

            {statusNote && (
              <p className="text-xs font-mono text-[#7AC79C]">{statusNote}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

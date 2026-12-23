import React from 'react';
import { Building2, Eye, Flame, Footprints, Ghost, Landmark, MapPin, ShieldQuestion } from 'lucide-react';
import { ArchiveCategory, CaseFile } from '../types';
import { isFieldSaverActive } from '../lib/fieldSaver';

interface CaseCoverPlateProps {
  caseFile: Pick<CaseFile, 'category' | 'coverImage' | 'title' | 'coverCaption' |
    'caseNumber' | 'municipality' | 'subcategory'>;
  className?: string;
  showBadge?: boolean;
  captionInside?: boolean;
}

const CATEGORY_ICON: Record<ArchiveCategory, React.FC<{ className?: string }>> = {
  'Haunted Buildings': Building2,
  'Haunted Locations': MapPin,
  'Dark Historical Sites': Landmark,
  'Urban Legends': Footprints,
  'Paranormal Encounters': Ghost,
  'Cryptids & Unexplained': Eye,
  'Debunked Legends': ShieldQuestion,
};

/**
 * Displays a case file's UNIQUE generated atmospheric photo if assigned.
 * Never duplicates another case's image — cases still awaiting their own
 * dedicated generation batch render a refined typographic archival dossier plate.
 */
export const CaseCoverPlate: React.FC<CaseCoverPlateProps> = ({
  caseFile,
  className = 'h-40',
  showBadge = true,
  captionInside = false,
}) => {
  const Icon = CATEGORY_ICON[caseFile.category] || Flame;

  const original = caseFile.coverImage;
  const thumb =
    original && original.includes('/src/assets/images/')
      ? original.replace('/src/assets/images/', '/thumbs/')
      : undefined;
  const [failure, setFailure] = React.useState({ source: '', count: 0 });
  const attempt = failure.source === original ? failure.count : 0;
  const fieldSaver = isFieldSaverActive();
  const useThumb = Boolean((!captionInside || fieldSaver) && thumb && thumb !== original);
  const candidates = useThumb ? [thumb!, original!] : original ? [original] : [];
  const image = candidates[attempt];
  const webpSource =
    image && image.includes('/thumbs/') && /\.jpe?g$/i.test(image)
      ? image.replace(/\.jpe?g$/i, '.webp')
      : undefined;
  // Once all image sources fail, show the archival fallback instead of a broken image.
  // Only crop artwork known to contain a printed photographic border.
  // Do not zoom every case image: that unnecessarily cuts off other artwork.
  const cropPrintedBorder = Boolean(original?.includes("cada_0004_duffys_cut_"));

  if (image) {
    return (
      <div className={`relative w-full bg-[#0B0D11] overflow-hidden ${className}`}>
        <picture className="block w-full h-full">
          {webpSource && <source type="image/webp" srcSet={webpSource} />}
          <img
            key={image}
            src={image}
            decoding="async"
            fetchPriority={captionInside ? "high" : "low"}
            onError={() => setFailure({ source: original || '', count: attempt + 1 })}
            alt={`${caseFile.title} — illustrative archival artwork`}
            referrerPolicy="no-referrer"
            loading={captionInside ? 'eager' : 'lazy'}
            className={`w-full h-full object-cover opacity-85 ${cropPrintedBorder ? "scale-[1.055]" : ""}`}
          />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-t from-[#15171B] via-transparent to-transparent" />
        {showBadge && (
          <span className="absolute top-2.5 right-2.5 text-[9px] font-mono uppercase tracking-wider text-[#D8C7A3] bg-[#08090B]/85 px-1.5 py-0.5 rounded-sm">
            Unique Art
          </span>
        )}
        {captionInside && (
          <span className="absolute bottom-2.5 left-3 right-3 text-[11px] text-[#D8C7A3]/85 leading-snug">
            {caseFile.coverCaption}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden bg-gradient-to-br from-[#121419] via-[#0B0D11] to-[#171214] border-b border-[#9B8050]/20 flex flex-col items-center justify-center p-4 text-center ${className}`}
    >
      {/* Subtle archival blueprint grid */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(155,128,80,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(155,128,80,0.18) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Brass corner registration ticks */}
      <span className="absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-[#9B8050]/45" />
      <span className="absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-[#9B8050]/45" />
      <span className="absolute bottom-2.5 left-2.5 w-3 h-3 border-b border-l border-[#9B8050]/45" />
      <span className="absolute bottom-2.5 right-2.5 w-3 h-3 border-b border-r border-[#9B8050]/45" />

      <div className="relative z-10 flex flex-col items-center gap-1.5">
        <Icon className="w-6 h-6 text-[#9B8050]/70" />
        <p className="text-[10px] font-mono tracking-[0.22em] text-[#D8C7A3]/85 uppercase">
          {caseFile.caseNumber}
        </p>
        <p className="text-[11px] font-editorial italic text-[#E5E5E5]/70 line-clamp-1 max-w-[90%]">
          {caseFile.municipality} · {caseFile.subcategory}
        </p>
        {showBadge && (
          <p className="text-[9px] font-mono uppercase tracking-wider text-[#9B8050]/80 mt-0.5">
            {original ? 'Image unavailable' : 'Unique Photo Queued'}
          </p>
        )}
      </div>
    </div>
  );
};

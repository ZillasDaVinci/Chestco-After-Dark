import React, { useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, CheckCircle2, Download, LocateFixed, MapPin, ShieldCheck } from 'lucide-react';
import type { CaseFile } from '../types';
import {
  evaluatePassportSeals,
  getPassportEventName,
  readPassportState,
  removePassportSiteStamp,
  stampPassportSite,
  type PassportState,
  type WaxSealBadge,
} from '../lib/passportStamps';
import { haversineMiles } from './NearMeRadar';

const WaxSealSvg: React.FC<{ earned: boolean; color: WaxSealBadge['sealColor'] }> = ({
  earned,
  color,
}) => {
  const fill = !earned
    ? '#1B1E24'
    : color === 'crimson'
    ? '#8B0000'
    : color === 'brass'
    ? '#8A6B38'
    : '#36414F';
  const stroke = !earned
    ? 'rgba(155,128,80,0.28)'
    : color === 'crimson'
    ? '#F2A6AC'
    : '#F1E6D1';

  return (
    <svg width="52" height="52" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <path
        d="M32 4 L38 8 L45 7 L49 13 L56 16 L56 23 L60 29 L57 36 L58 43 L52 47 L50 54 L43 55 L37 60 L31 57 L24 60 L19 54 L12 53 L10 46 L5 41 L7 34 L4 27 L9 22 L10 15 L17 13 L21 7 L28 8 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.5"
      />
      <circle cx="32" cy="32" r="19" fill="none" stroke={stroke} strokeOpacity="0.65" strokeWidth="1.2" strokeDasharray="3 2" />
      {earned ? (
        <path
          d="M23 32.5 L29.5 39 L42 25.5"
          fill="none"
          stroke="#F5EFE3"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <circle cx="32" cy="32" r="5" fill="none" stroke="rgba(155,128,80,0.45)" strokeWidth="1.4" />
      )}
    </svg>
  );
};

interface HauntedPassportProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
}

export const HauntedPassport: React.FC<HauntedPassportProps> = ({ cases, onOpenCase }) => {
  const [passport, setPassport] = useState<PassportState>(() => readPassportState());
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  useEffect(() => {
    const sync = () => setPassport(readPassportState());
    const evt = getPassportEventName();
    window.addEventListener(evt, sync);
    return () => window.removeEventListener(evt, sync);
  }, []);

  const summary = useMemo(() => evaluatePassportSeals(passport, cases), [passport, cases]);

  const publicStampableCases = useMemo(
    () =>
      cases.filter(
        (c) =>
          Boolean(c.coordinates) &&
          (c.accessStatus === 'Public' || c.accessStatus === 'By Appointment')
      ),
    [cases]
  );

  const handleToggleStamp = (caseFile: CaseFile) => {
    setStatusMsg('');
    if (passport.siteStamps[caseFile.id]) {
      setPassport(removePassportSiteStamp(caseFile.id));
      return;
    }
    setPassport(stampPassportSite(caseFile.id, false));
    setStatusMsg(`Stamped ${caseFile.title} in your Chester County Field Passport.`);
  };

  const handleGpsVerifyStamp = (caseFile: CaseFile) => {
    if (!caseFile.coordinates || typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusMsg('GPS is unavailable in this browser — you can still tap Stamp Site directly.');
      return;
    }
    setVerifyingId(caseFile.id);
    setStatusMsg('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setVerifyingId(null);
        const miles = haversineMiles(
          pos.coords.latitude,
          pos.coords.longitude,
          caseFile.coordinates!.lat,
          caseFile.coordinates!.lng
        );
        if (miles <= 1.25) {
          setPassport(stampPassportSite(caseFile.id, true));
          setStatusMsg(`GPS Verified (${miles.toFixed(2)} mi away)! Gold seal added for ${caseFile.title}.`);
        } else {
          setStatusMsg(
            `You are currently ${miles.toFixed(1)} miles from ${caseFile.title}. Visit within 1.25 miles for a GPS Verified seal, or tap Stamp Site for a standard stamp.`
          );
        }
      },
      () => {
        setVerifyingId(null);
        setStatusMsg('Could not access GPS right now. You can still use the standard Stamp Site button.');
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const handleDownloadCollectorCard = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 680;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Dark archival background
    const grad = ctx.createLinearGradient(0, 0, 1080, 680);
    grad.addColorStop(0, '#141216');
    grad.addColorStop(0.55, '#0B0C0F');
    grad.addColorStop(1, '#1A0E10');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 680);

    // Double brass border
    ctx.strokeStyle = 'rgba(192,163,106,0.7)';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, 1024, 624);
    ctx.strokeStyle = 'rgba(192,163,106,0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(42, 42, 996, 596);

    // Header text
    ctx.fillStyle = '#C0A36A';
    ctx.font = '600 18px monospace';
    ctx.fillText('CHESTCO. AFTER DARK · OFFICIAL FIELD PASSPORT', 76, 104);

    ctx.fillStyle = '#F5EFE3';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillText(summary.rankTitle, 76, 178);

    ctx.fillStyle = '#D8C7A3';
    ctx.font = '24px sans-serif';
    ctx.fillText(
      `Chester County, Pennsylvania · ${summary.earnedCount} of ${summary.seals.length} Wax Seals Earned`,
      76,
      224
    );

    // Stats row
    const stats = [
      { label: 'DOSSIERS READ', value: `${summary.readCount} / ${cases.length}` },
      { label: 'WAX SEALS', value: `${summary.earnedCount} / ${summary.seals.length}` },
      { label: 'SITES STAMPED', value: `${summary.fieldStampCount}` },
    ];
    stats.forEach((st, idx) => {
      const bx = 76 + idx * 318;
      ctx.fillStyle = 'rgba(21,23,27,0.92)';
      ctx.fillRect(bx, 272, 294, 118);
      ctx.strokeStyle = 'rgba(155,128,80,0.4)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, 272, 294, 118);
      ctx.fillStyle = '#9B8050';
      ctx.font = '600 16px monospace';
      ctx.fillText(st.label, bx + 22, 310);
      ctx.fillStyle = '#F5EFE3';
      ctx.font = 'bold 40px monospace';
      ctx.fillText(st.value, bx + 22, 366);
    });

    // Earned seal medallions row
    summary.seals.forEach((seal, idx) => {
      const cx = 128 + idx * 116;
      const cy = 492;
      ctx.beginPath();
      ctx.arc(cx, cy, 38, 0, Math.PI * 2);
      ctx.fillStyle = seal.earned ? (seal.sealColor === 'crimson' ? '#8B0000' : '#8A6B38') : '#1B1E24';
      ctx.fill();
      ctx.strokeStyle = seal.earned ? '#F1E6D1' : 'rgba(155,128,80,0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = seal.earned ? '#F5EFE3' : 'rgba(155,128,80,0.4)';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(seal.earned ? '✓' : '·', cx, cy + 9);
    });
    ctx.textAlign = 'left';

    // Footer
    ctx.fillStyle = '#9B8050';
    ctx.font = '500 18px monospace';
    ctx.fillText(`ISSUED ${new Date().toISOString().slice(0, 10)} · CHESTCOAFTERDARK.COM`, 76, 610);

    const link = document.createElement('a');
    link.download = 'chestco-after-dark-passport.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    setStatusMsg('Downloaded your Chester County Collector Passport Card (PNG).');
  };

  return (
    <section aria-label="Haunted Chester County Passport and Stamp Book" className="space-y-6">
      <div className="bg-[#15171B] border border-[#9B8050]/35 rounded-sm p-5 sm:p-7 space-y-6">
        {/* Header & Collector Rank */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#C0A36A] tabular-nums">
              Chester County Field Stamp Book · {summary.earnedCount}/{summary.seals.length} Wax Seals · {summary.readCount} Dossiers Read
            </p>
            <h2 className="font-editorial text-2xl sm:text-4xl text-[#F5EFE3]">
              Haunted Chester County Passport
            </h2>
            <p className="text-sm text-[#E5E5E5]/75 leading-relaxed">
              Current Rank: <strong className="text-[#F1E6D1] font-medium">{summary.rankTitle}</strong>. Earn archival wax seals by exploring historical eras, logging Field Pulse check-ins, and stamping public-access Chester County landmarks.
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadCollectorCard}
            className="min-h-[46px] px-5 py-2.5 bg-[#8B0000] hover:bg-[#B32632] text-sm font-medium text-white rounded-sm inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-4 h-4" />
            Download Collector’s Card
          </button>
        </div>

        {statusMsg && (
          <p className="text-xs font-mono text-[#E4D5B4] bg-[#1D1812] border border-[#9B8050]/45 rounded-sm px-3.5 py-2.5">
            {statusMsg}
          </p>
        )}

        {/* 8 Archival Wax-Seal Stamps Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-mono text-[#9B8050]">
            <span className="inline-flex items-center gap-1.5 uppercase tracking-wider">
              <Award className="w-4 h-4 text-[#C0A36A]" />
              Archival Wax-Seal Milestones
            </span>
            <span className="tabular-nums">
              {Math.round((summary.earnedCount / summary.seals.length) * 100)}% Complete
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {summary.seals.map((seal) => (
              <div
                key={seal.id}
                className={`p-4 rounded-sm border flex items-start gap-3 transition-colors ${
                  seal.earned
                    ? 'bg-[#1A1416] border-[#C0A36A]/55'
                    : 'bg-[#0C0E12] border-white/10 opacity-80'
                }`}
              >
                <WaxSealSvg earned={seal.earned} color={seal.sealColor} />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-[#F5EFE3] leading-snug">{seal.title}</p>
                  <p className="text-[11px] font-mono text-[#C0A36A]">{seal.subtitle}</p>
                  <p className="text-[11px] text-[#E5E5E5]/65 leading-snug">{seal.requirement}</p>
                  <p className="text-[10px] font-mono text-[#9B8050] tabular-nums pt-0.5">
                    {seal.earned ? 'SEAL EARNED' : `Progress: ${seal.progressText}`}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Public-Access Chester County Landmark Stamp Ledger */}
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="font-editorial text-2xl text-[#F5EFE3]">
                Public-Access Field Stamp Ledger
              </h3>
              <p className="text-xs text-[#E5E5E5]/65">
                Stamp public parks, historic taverns, and roadside markers you’ve visited in person—or use on-device GPS verification when on site.
              </p>
            </div>
            <span className="text-xs font-mono text-[#D8C7A3] tabular-nums">
              {summary.fieldStampCount} / {publicStampableCases.length} Stamped
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {publicStampableCases.map((cf) => {
              const stamp = passport.siteStamps[cf.id];
              const isVerifying = verifyingId === cf.id;
              return (
                <div
                  key={cf.id}
                  className={`p-4 rounded-sm border flex flex-col justify-between gap-3 ${
                    stamp
                      ? 'bg-[#141D18] border-[#7AC79C]/50'
                      : 'bg-[#0C0E12] border-white/10'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className="text-[#9B8050]">
                        {cf.caseNumber} · {cf.municipality}
                      </span>
                      {stamp && (
                        <span className="inline-flex items-center gap-1 text-[#7AC79C]">
                          {stamp.gpsVerified ? (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" /> GPS Verified
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> Stamped {stamp.stampedAt}
                            </>
                          )}
                        </span>
                      )}
                    </div>
                    <h4 className="font-editorial text-xl text-[#F5EFE3] leading-snug">{cf.title}</h4>
                    <p className="text-xs text-[#E5E5E5]/65 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#C0A36A] shrink-0" />
                      {cf.accessStatus}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => handleToggleStamp(cf)}
                      className={`min-h-[38px] px-3 py-1.5 text-xs font-mono rounded-sm cursor-pointer transition-colors ${
                        stamp
                          ? 'bg-[#1D2B23] text-[#8AD9B0] border border-[#7AC79C]/40 hover:bg-[#2A1417] hover:text-[#F2A6AC] hover:border-[#B32632]/40'
                          : 'bg-[#8B0000] hover:bg-[#B32632] text-white'
                      }`}
                    >
                      {stamp ? 'Stamped ✓' : 'Stamp Site'}
                    </button>
                    {!stamp?.gpsVerified && (
                      <button
                        type="button"
                        disabled={isVerifying}
                        onClick={() => handleGpsVerifyStamp(cf)}
                        className="min-h-[38px] px-2.5 py-1.5 text-[11px] font-mono bg-[#16191F] hover:bg-[#22262F] border border-[#9B8050]/40 text-[#D8C7A3] rounded-sm inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <LocateFixed className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
                        {isVerifying ? 'Checking...' : 'GPS Verify'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenCase(cf)}
                      aria-label={`Read ${cf.title}`}
                      className="min-h-[38px] px-2.5 py-1.5 text-[11px] font-mono text-[#D8C7A3] hover:text-white inline-flex items-center gap-1 cursor-pointer ml-auto"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Read
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};

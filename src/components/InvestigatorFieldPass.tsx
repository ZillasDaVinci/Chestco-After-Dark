import React, { useContext, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import QRCode from 'qrcode';
import { Award, Check, Copy, Download, IdCard, Printer, Share2 } from 'lucide-react';
import type { UserProfileData } from '../types';
import { InviteContext, referralUrl } from '../lib/referrals';
import { keyFor, loadWorkspace } from '../lib/investigatorWorkspace';
import {
  deriveProgression,
  summarizeWorkspace,
  WORKSPACE_CHANGE,
  type AccountCollections,
  type CommunityMetrics,
  type LocalMetrics,
} from '../lib/investigatorProgression';
import { trackVisitor } from '../lib/visitorIntelligence';

interface InvestigatorFieldPassProps {
  user: User | null;
  isAdmin: boolean;
  profile: UserProfileData | null;
  accountCollections: AccountCollections | null;
  sharedCommunity?: CommunityMetrics | null;
}

function buildPassSerial(uid: string | undefined, username: string): string {
  const seed = (uid || username || 'chester-guest').trim();
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);
  return `CCAD-${new Date().getFullYear()}-${hex}`;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderFieldPassCanvas(params: {
  displayName: string;
  handle: string;
  rankTitle: string;
  serial: string;
  badgesEarned: number;
  badgesTotal: number;
  dossiersRead: number;
  savedCount: number;
  xp: number;
  isAdmin: boolean;
  issuedLabel: string;
  qrDataUrl: string;
  avatarUrl?: string;
}): Promise<HTMLCanvasElement> {
  const W = 1200;
  const H = 720;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // 1) Deep obsidian + warm aged archival backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#12100E');
  bgGrad.addColorStop(0.55, '#191511');
  bgGrad.addColorStop(1, '#0C0B0A');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle parchment grain speckles
  ctx.fillStyle = 'rgba(216, 199, 163, 0.035)';
  for (let x = 20; x < W; x += 28) {
    for (let y = 20; y < H; y += 28) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Warm archival vignette glow
  const glow = ctx.createRadialGradient(260, 220, 40, 260, 220, 520);
  glow.addColorStop(0, 'rgba(192, 163, 106, 0.14)');
  glow.addColorStop(1, 'rgba(192, 163, 106, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 2) Double brass archival frame & corner registration ticks
  ctx.strokeStyle = '#C0A36A';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  ctx.strokeStyle = 'rgba(192, 163, 106, 0.35)';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // Crimson archival header band
  ctx.fillStyle = 'rgba(139, 0, 0, 0.24)';
  ctx.fillRect(43, 43, W - 86, 104);
  ctx.strokeStyle = 'rgba(192, 163, 106, 0.4)';
  ctx.beginPath();
  ctx.moveTo(43, 147);
  ctx.lineTo(W - 43, 147);
  ctx.stroke();

  // Header typography
  ctx.fillStyle = '#C0A36A';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText('CHESTER COUNTY HISTORICAL & PARANORMAL ARCHIVE', 74, 86);

  ctx.fillStyle = '#F2E7D0';
  ctx.font = '600 40px Georgia, "Times New Roman", serif';
  ctx.fillText('ChestCo. After Dark — Investigator Field Pass', 74, 130);

  // Right serial badge in header
  ctx.textAlign = 'right';
  ctx.fillStyle = '#D8C7A3';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(params.serial, W - 74, 90);
  ctx.fillStyle = 'rgba(216, 199, 163, 0.65)';
  ctx.font = '400 14px "JetBrains Mono", monospace';
  ctx.fillText('39.96°N · 75.60°W · PA', W - 74, 122);
  ctx.textAlign = 'left';

  // 3) Left Portrait Box
  const portraitX = 74;
  const portraitY = 186;
  const portraitSize = 186;

  ctx.fillStyle = '#0D0E12';
  ctx.fillRect(portraitX, portraitY, portraitSize, portraitSize);
  ctx.strokeStyle = '#C0A36A';
  ctx.lineWidth = 2;
  ctx.strokeRect(portraitX, portraitY, portraitSize, portraitSize);

  let avatarDrawn = false;
  if (params.avatarUrl) {
    const img = await loadImageSafe(params.avatarUrl);
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(portraitX + 4, portraitY + 4, portraitSize - 8, portraitSize - 8);
      ctx.clip();
      const scale = Math.max(
        (portraitSize - 8) / img.width,
        (portraitSize - 8) / img.height
      );
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(
        img,
        portraitX + 4 + (portraitSize - 8 - dw) / 2,
        portraitY + 4 + (portraitSize - 8 - dh) / 2,
        dw,
        dh
      );
      ctx.restore();
      avatarDrawn = true;
    }
  }

  if (!avatarDrawn) {
    ctx.fillStyle = '#1E1914';
    ctx.fillRect(portraitX + 4, portraitY + 4, portraitSize - 8, portraitSize - 8);
    ctx.fillStyle = '#D8C7A3';
    ctx.font = '600 64px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      getInitials(params.displayName),
      portraitX + portraitSize / 2,
      portraitY + portraitSize / 2 + 4
    );
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // 4) Center Investigator Credentials
  const infoX = 296;
  ctx.fillStyle = '#9B8050';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('CREDENTIALED INVESTIGATOR', infoX, 212);

  ctx.fillStyle = '#F5EFE2';
  ctx.font = '600 44px Georgia, "Times New Roman", serif';
  const safeName =
    params.displayName.length > 22
      ? `${params.displayName.slice(0, 21)}…`
      : params.displayName;
  ctx.fillText(safeName, infoX, 260);

  ctx.fillStyle = '#C0A36A';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(params.handle, infoX, 294);

  // Rank Banner
  ctx.fillStyle = 'rgba(139, 0, 0, 0.35)';
  ctx.fillRect(infoX, 316, 490, 52);
  ctx.strokeStyle = 'rgba(192, 163, 106, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(infoX, 316, 490, 52);

  ctx.fillStyle = '#EFE3C8';
  ctx.font = '600 22px Georgia, serif';
  const rankDisplay = params.isAdmin
    ? `${params.rankTitle} · Lead Archivist`
    : params.rankTitle;
  ctx.fillText(rankDisplay, infoX + 18, 350);

  // 5) Bottom Archival Metric Strip
  const stats = [
    { label: 'BADGES EARNED', value: `${params.badgesEarned} / ${params.badgesTotal}` },
    { label: 'DOSSIERS READ', value: String(params.dossiersRead) },
    { label: 'SAVED CASES', value: String(params.savedCount) },
    { label: 'ARCHIVE XP', value: String(params.xp) },
  ];

  const stripY = 424;
  const colW = 192;
  stats.forEach((st, i) => {
    const sx = 74 + i * colW;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.fillRect(sx, stripY, colW - 16, 114);
    ctx.strokeStyle = 'rgba(192, 163, 106, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, stripY, colW - 16, 114);

    ctx.fillStyle = '#9B8050';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(st.label, sx + 16, stripY + 34);

    ctx.fillStyle = '#F2E7D0';
    ctx.font = '600 36px "JetBrains Mono", monospace';
    ctx.fillText(st.value, sx + 16, stripY + 86);
  });

  // 6) Right Scannable QR Code Panel
  const qrBoxX = 874;
  const qrBoxY = 186;
  const qrBoxW = 252;
  const qrBoxH = 352;

  ctx.fillStyle = '#F3EAD7';
  ctx.fillRect(qrBoxX, qrBoxY, qrBoxW, qrBoxH);
  ctx.strokeStyle = '#C0A36A';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(qrBoxX, qrBoxY, qrBoxW, qrBoxH);

  const qrImg = await loadImageSafe(params.qrDataUrl);
  if (qrImg) {
    ctx.drawImage(qrImg, qrBoxX + 20, qrBoxY + 20, 212, 212);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#191511';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('SCAN TO JOIN ARCHIVE', qrBoxX + qrBoxW / 2, qrBoxY + 266);

  ctx.fillStyle = '#5C4A2F';
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText('chestcoafterdark.com', qrBoxX + qrBoxW / 2, qrBoxY + 294);
  ctx.fillText('@chestcoafterdark', qrBoxX + qrBoxW / 2, qrBoxY + 320);
  ctx.textAlign = 'left';

  // 7) Footer Signature & Issuance Line
  ctx.strokeStyle = 'rgba(192, 163, 106, 0.32)';
  ctx.beginPath();
  ctx.moveTo(74, 588);
  ctx.lineTo(W - 74, 588);
  ctx.stroke();

  ctx.fillStyle = '#9B8050';
  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillText(`ISSUED: ${params.issuedLabel.toUpperCase()}`, 74, 628);
  ctx.fillText('PUBLIC RESEARCH ACCESS · OBSERVE ALL PROPERTY LAWS', 74, 654);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#D8C7A3';
  ctx.font = 'italic 24px Georgia, serif';
  ctx.fillText('ChestCo. After Dark Archive', W - 74, 636);
  ctx.textAlign = 'left';

  return canvas;
}

export const InvestigatorFieldPass: React.FC<InvestigatorFieldPassProps> = ({
  user,
  isAdmin,
  profile,
  accountCollections,
  sharedCommunity = null,
}) => {
  const invite = useContext(InviteContext);
  const uid = user?.uid ?? '';
  const activeInvite = invite && uid && invite.uid === uid ? invite : null;
  const passUrl = useMemo(() => referralUrl(activeInvite?.code), [activeInvite?.code]);

  const [localMetrics, setLocalMetrics] = useState<LocalMetrics | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!uid) {
      setLocalMetrics(null);
      return;
    }
    const reload = () => {
      try {
        setLocalMetrics(summarizeWorkspace(loadWorkspace(localStorage, uid)));
      } catch {
        setLocalMetrics(null);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === keyFor(uid)) reload();
    };
    reload();
    window.addEventListener('storage', onStorage);
    window.addEventListener(WORKSPACE_CHANGE, reload);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(WORKSPACE_CHANGE, reload);
    };
  }, [uid]);

  useEffect(() => {
    let alive = true;
    void QRCode.toDataURL(passUrl, {
      width: 260,
      margin: 1,
      color: {
        dark: '#14110E',
        light: '#F3EAD7',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (alive) setQrDataUrl(url);
      })
      .catch(() => {
        if (alive) setQrDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [passUrl]);

  const scopedCollections =
    accountCollections && uid && accountCollections.uid === uid ? accountCollections : null;

  const progression = useMemo(
    () =>
      deriveProgression(
        scopedCollections,
        sharedCommunity,
        localMetrics,
        activeInvite?.count ?? null
      ),
    [scopedCollections, sharedCommunity, localMetrics, activeInvite?.count]
  );

  const isVerifiedSignedIn = Boolean(user?.uid && user.emailVerified && !user.isAnonymous);
  const displayName =
    profile?.displayName?.trim() ||
    user?.displayName?.trim() ||
    'Chester County Guest';
  const rawHandle = profile?.username?.trim() || (isVerifiedSignedIn ? 'investigator' : 'guest');
  const handle = `@${rawHandle.replace(/^@+/, '')}`;
  const avatarUrl = profile?.avatarUrl || user?.photoURL || undefined;
  const rankTitle = isVerifiedSignedIn ? progression.rank.title : 'Field Visitor';
  const badgesEarned = isVerifiedSignedIn
    ? progression.badges.filter((b) => b.state === 'earned').length
    : 0;
  const badgesTotal = progression.badges.length || 4;
  const dossiersRead = progression.visits ?? 0;
  const savedCount = progression.saves ?? 0;
  const xp = isVerifiedSignedIn ? progression.xp : 0;
  const serial = useMemo(() => buildPassSerial(user?.uid, rawHandle), [user?.uid, rawHandle]);
  const issuedLabel = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      }),
    []
  );

  const generateCanvas = async () => {
    return renderFieldPassCanvas({
      displayName,
      handle,
      rankTitle,
      serial,
      badgesEarned,
      badgesTotal,
      dossiersRead,
      savedCount,
      xp,
      isAdmin,
      issuedLabel,
      qrDataUrl,
      avatarUrl,
    });
  };

  const handleDownloadPng = async () => {
    if (!qrDataUrl) return;
    setBusy(true);
    setStatusMessage('');
    try {
      const canvas = await generateCanvas();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) throw new Error('Unable to export PNG');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `chestco-field-pass-${rawHandle.toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'investigator'}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatusMessage('Field Pass PNG downloaded — ready to post on TikTok or Instagram.');
      trackVisitor('share_click');
    } catch {
      setStatusMessage('Could not export image on this browser. Try Print Pass instead.');
    } finally {
      setBusy(false);
    }
  };

  const handleSharePass = async () => {
    if (!qrDataUrl) return;
    setBusy(true);
    setStatusMessage('');
    try {
      const shareText = `${displayName} (${rankTitle}) — Official ChestCo. After Dark Field Pass`;
      if (typeof navigator.share === 'function') {
        try {
          const canvas = await generateCanvas();
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/png')
          );
          if (blob) {
            const file = new File([blob], 'chestco-field-pass.png', { type: 'image/png' });
            if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
              await navigator.share({
                title: 'ChestCo. After Dark — Investigator Field Pass',
                text: shareText,
                files: [file],
              });
              setStatusMessage('Field Pass shared.');
              trackVisitor('share_click');
              return;
            }
          }
        } catch {
          // Fall through to link-only share
        }

        await navigator.share({
          title: 'ChestCo. After Dark — Investigator Field Pass',
          text: shareText,
          url: passUrl,
        });
        setStatusMessage('Field Pass link shared.');
        trackVisitor('share_click');
        return;
      }

      await navigator.clipboard.writeText(passUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
      setStatusMessage('Field Pass QR link copied to clipboard.');
      trackVisitor('share_click');
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setStatusMessage('Unable to share directly — use Download PNG or Copy Link.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(passUrl);
      setCopiedLink(true);
      setStatusMessage('Archive QR link copied.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setStatusMessage('Copy failed — use Download PNG instead.');
    }
  };

  const handlePrintPass = () => {
    document.body.classList.add('print-field-pass-mode');
    const cleanup = () => {
      document.body.classList.remove('print-field-pass-mode');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Safety fallback in browsers where afterprint does not fire
    window.setTimeout(cleanup, 2500);
  };

  return (
    <section
      aria-label="Investigator Field Pass"
      className="rounded-sm border border-[#9B8050]/35 bg-[#15171B] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#C0A36A] flex items-center gap-1.5">
            <IdCard className="w-3.5 h-3.5" />
            Printable & Shareable Archive Credential
          </p>
          <h3 className="text-2xl font-editorial text-[#E5E5E5] mt-0.5">
            Investigator Field Pass
          </h3>
          <p className="text-xs text-[#E5E5E5]/70 mt-1">
            Download as a high-resolution card for TikTok/socials, print a wallet pass, or let fellow investigators scan your QR link.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={busy || !qrDataUrl}
            className="min-h-[40px] px-3.5 py-2 bg-[#8B0000] hover:bg-[#B32632] disabled:opacity-50 text-xs font-medium text-[#F4EFE4] rounded-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Download PNG
          </button>

          <button
            type="button"
            onClick={handleSharePass}
            disabled={busy || !qrDataUrl}
            className="min-h-[40px] px-3.5 py-2 bg-[#1B1E26] hover:bg-[#242834] border border-[#C0A36A]/45 text-xs font-medium text-[#EFE3C8] rounded-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>

          <button
            type="button"
            onClick={handlePrintPass}
            className="min-h-[40px] px-3.5 py-2 bg-[#0D0F14] hover:bg-[#1B1E26] border border-[#9B8050]/35 text-xs font-medium text-[#D8C7A3] rounded-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            aria-label="Copy Field Pass QR link"
            className="min-h-[40px] px-3 py-2 bg-[#0D0F14] hover:bg-[#1B1E26] border border-white/15 text-xs text-[#D8C7A3] rounded-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#C0A36A]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : 'Link'}
          </button>
        </div>
      </div>

      {/* Collectible Vintage Chester County Archive ID Card */}
      <div
        id="chestco-field-pass-card"
        className="relative overflow-hidden rounded-sm border-2 border-[#C0A36A]/80 bg-gradient-to-br from-[#14110E] via-[#1B1611] to-[#0D0C0B] p-3 sm:p-4 shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
      >
        {/* Inner archival hairline border */}
        <div className="border border-[#C0A36A]/35 rounded-[2px] overflow-hidden">
          {/* Card Masthead */}
          <div className="bg-[#8B0000]/25 border-b border-[#C0A36A]/35 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#C0A36A]">
                Chester County Historical & Paranormal Archive
              </p>
              <p className="text-xl sm:text-2xl font-editorial text-[#F4EFE4] leading-tight mt-0.5">
                ChestCo. After Dark · Field Pass
              </p>
            </div>
            <div className="text-left sm:text-right font-mono">
              <p className="text-xs text-[#EFE3C8] tracking-wider tabular-nums">{serial}</p>
              <p className="text-[10px] text-[#D8C7A3]/65">39.96°N · 75.60°W · PA</p>
            </div>
          </div>

          {/* Card Body */}
          <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            {/* Portrait + Identity */}
            <div className="md:col-span-8 space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-sm border border-[#C0A36A]/75 bg-[#0D0E12] overflow-hidden shrink-0 flex items-center justify-center">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-editorial text-2xl sm:text-3xl text-[#D8C7A3]">
                      {getInitials(displayName)}
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#9B8050]">
                    Credentialed Investigator
                  </p>
                  <p className="text-2xl sm:text-3xl font-editorial text-[#F5EFE2] truncate leading-tight">
                    {displayName}
                  </p>
                  <p className="text-xs sm:text-sm font-mono text-[#C0A36A] truncate mt-0.5">
                    {handle}
                  </p>
                </div>
              </div>

              {/* Rank Ribbon */}
              <div className="px-3.5 py-2 bg-[#8B0000]/30 border border-[#C0A36A]/45 rounded-[2px] flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-editorial text-[#F4EFE4] flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#C0A36A] shrink-0" />
                  {rankTitle}
                  {isAdmin ? ' · Lead Archivist' : ''}
                </span>
                <span className="text-[11px] font-mono text-[#D8C7A3]/80 uppercase tracking-wider">
                  Issued {issuedLabel}
                </span>
              </div>

              {/* Archival Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 bg-white/[0.025] border border-[#C0A36A]/25 rounded-[2px]">
                  <p className="text-[10px] font-mono text-[#9B8050] uppercase">Badges</p>
                  <p className="text-lg font-mono font-semibold text-[#F4EFE4] tabular-nums mt-0.5">
                    {badgesEarned}/{badgesTotal}
                  </p>
                </div>
                <div className="p-2.5 bg-white/[0.025] border border-[#C0A36A]/25 rounded-[2px]">
                  <p className="text-[10px] font-mono text-[#9B8050] uppercase">Dossiers</p>
                  <p className="text-lg font-mono font-semibold text-[#F4EFE4] tabular-nums mt-0.5">
                    {dossiersRead}
                  </p>
                </div>
                <div className="p-2.5 bg-white/[0.025] border border-[#C0A36A]/25 rounded-[2px]">
                  <p className="text-[10px] font-mono text-[#9B8050] uppercase">Saved</p>
                  <p className="text-lg font-mono font-semibold text-[#F4EFE4] tabular-nums mt-0.5">
                    {savedCount}
                  </p>
                </div>
                <div className="p-2.5 bg-white/[0.025] border border-[#C0A36A]/25 rounded-[2px]">
                  <p className="text-[10px] font-mono text-[#9B8050] uppercase">Archive XP</p>
                  <p className="text-lg font-mono font-semibold text-[#F4EFE4] tabular-nums mt-0.5">
                    {xp}
                  </p>
                </div>
              </div>
            </div>

            {/* Scannable QR Code Column */}
            <div className="md:col-span-4 flex flex-col items-center justify-center">
              <div className="bg-[#F3EAD7] border-2 border-[#C0A36A] rounded-[2px] p-3 text-center w-full max-w-[196px]">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR code linking to ChestCo. After Dark"
                    className="w-36 h-36 mx-auto block"
                  />
                ) : (
                  <div className="w-36 h-36 mx-auto bg-[#E4D7BA] flex items-center justify-center text-[11px] font-mono text-[#5C4A2F]">
                    Generating QR…
                  </div>
                )}
                <p className="text-[10px] font-mono font-bold tracking-wider text-[#191511] uppercase mt-2">
                  Scan to Join Archive
                </p>
                <p className="text-[10px] font-mono text-[#5C4A2F] mt-0.5 truncate">
                  chestcoafterdark.com
                </p>
              </div>
            </div>
          </div>

          {/* Card Footer */}
          <div className="px-4 sm:px-5 py-2.5 border-t border-[#C0A36A]/25 bg-black/25 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#9B8050]">
            <span>PUBLIC RESEARCH CREDENTIAL · RESPECT ALL PROPERTY LAWS</span>
            <span className="text-[#D8C7A3]/80">@chestcoafterdark</span>
          </div>
        </div>
      </div>

      {!isVerifiedSignedIn && (
        <p className="text-xs text-[#D8C7A3]/75">
          Sign in with your verified account above to bind your official rank, badge count, and personal referral QR code to this Field Pass.
        </p>
      )}

      {statusMessage && (
        <p className="text-xs text-[#C0A36A]" role="status">
          {statusMessage}
        </p>
      )}
    </section>
  );
};

import React, { useContext, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import QRCode from 'qrcode';
import { Award, Check, Copy, Download, IdCard, Printer, Share2, ShieldCheck } from 'lucide-react';
import type { UserProfileData } from '../types';
import { ARCHIVE_CONSTANTS } from '../data/archiveMedia';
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

type BadgeThemeId = 'bureau' | 'brass' | 'uv';

interface BadgeTheme {
  id: BadgeThemeId;
  label: string;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  headerBg: string;
  border: string;
  accent: string;
  accentSoft: string;
  highlight: string;
  textPrimary: string;
  textMuted: string;
  sealColor: string;
  qrDark: string;
  qrLight: string;
  cardClass: string;
  headerClass: string;
  accentTextClass: string;
  subTextClass: string;
  borderClass: string;
  slotClass: string;
  chipActiveClass: string;
}

const BADGE_THEMES: Record<BadgeThemeId, BadgeTheme> = {
  bureau: {
    id: 'bureau',
    label: 'Midnight Bureau',
    bgStart: '#08131D',
    bgMid: '#0D1C2A',
    bgEnd: '#050A10',
    headerBg: '#0E2438',
    border: '#34D8F8',
    accent: '#34D8F8',
    accentSoft: 'rgba(52, 216, 248, 0.16)',
    highlight: '#2EF2A8',
    textPrimary: '#EAF7FF',
    textMuted: '#89B0C7',
    sealColor: '#34D8F8',
    qrDark: '#07131D',
    qrLight: '#E8F7FF',
    cardClass: 'from-[#08131D] via-[#0D1C2A] to-[#050A10] border-[#34D8F8]/70',
    headerClass: 'bg-[#0E2438]/90 border-[#34D8F8]/35',
    accentTextClass: 'text-[#6EE7FF]',
    subTextClass: 'text-[#89B0C7]',
    borderClass: 'border-[#1E445A]',
    slotClass: 'bg-[#04080D] border-[#34D8F8]/55',
    chipActiveClass: 'bg-[#0E2438] border-[#34D8F8] text-[#7CEBFF]',
  },
  brass: {
    id: 'brass',
    label: 'Lantern Brass',
    bgStart: '#16110D',
    bgMid: '#1F1711',
    bgEnd: '#0C0907',
    headerBg: '#3D1014',
    border: '#D4B06A',
    accent: '#D4B06A',
    accentSoft: 'rgba(212, 176, 106, 0.16)',
    highlight: '#E54D57',
    textPrimary: '#FAF1DF',
    textMuted: '#BBA683',
    sealColor: '#D4B06A',
    qrDark: '#16110D',
    qrLight: '#F7EFE0',
    cardClass: 'from-[#16110D] via-[#1F1711] to-[#0C0907] border-[#D4B06A]/75',
    headerClass: 'bg-[#461217]/85 border-[#D4B06A]/40',
    accentTextClass: 'text-[#E3C17D]',
    subTextClass: 'text-[#C6B18C]',
    borderClass: 'border-[#9B8050]/40',
    slotClass: 'bg-[#0B0907] border-[#D4B06A]/55',
    chipActiveClass: 'bg-[#3D1014] border-[#D4B06A] text-[#FAF1DF]',
  },
  uv: {
    id: 'uv',
    label: 'Night Vision UV',
    bgStart: '#061510',
    bgMid: '#0A2118',
    bgEnd: '#040B08',
    headerBg: '#0E2D21',
    border: '#2EF2A8',
    accent: '#2EF2A8',
    accentSoft: 'rgba(46, 242, 168, 0.15)',
    highlight: '#F5B942',
    textPrimary: '#E7FFF4',
    textMuted: '#80BA9F',
    sealColor: '#2EF2A8',
    qrDark: '#061510',
    qrLight: '#E7FFF4',
    cardClass: 'from-[#061510] via-[#0A2118] to-[#040B08] border-[#2EF2A8]/70',
    headerClass: 'bg-[#0E2D21]/90 border-[#2EF2A8]/35',
    accentTextClass: 'text-[#6BFFCA]',
    subTextClass: 'text-[#80BA9F]',
    borderClass: 'border-[#1E543E]',
    slotClass: 'bg-[#030A07] border-[#2EF2A8]/55',
    chipActiveClass: 'bg-[#0E2D21] border-[#2EF2A8] text-[#6BFFCA]',
  },
};

const DIVISION_OPTIONS = [
  'Night Watch',
  'Folklore Hunter',
  'History Sleuth',
  'Ghost Tracker',
  'Soundscape Listener',
] as const;

const THEME_STORAGE_KEY = 'chestco-field-pass-theme-v1';
const DIVISION_STORAGE_KEY = 'chestco-field-pass-division-v1';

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

function buildBarcodeBars(serial: string): number[] {
  const bars: number[] = [];
  for (let i = 0; i < serial.length; i++) {
    const code = serial.charCodeAt(i);
    bars.push((code % 3) + 1, ((code >> 2) % 2) + 1, ((code >> 4) % 3) + 1);
  }
  return bars;
}

function buildMrzLines(displayName: string, serial: string, division: string): [string, string] {
  const clean = (s: string) =>
    s
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '<')
      .replace(/^<+|<+$/g, '');
  const line1 = `IDUSA<<${clean(displayName) || 'INVESTIGATOR'}<<${clean(division)}`.slice(0, 44).padEnd(44, '<');
  const line2 = `${clean(serial)}<PA<CHESTCO<AFTER<DARK<VERIFIED`.slice(0, 44).padEnd(44, '<');
  return [line1, line2];
}

function getClearanceCode(rankTitle: string, isAdmin: boolean): string {
  if (isAdmin) return 'OMEGA · DIRECTOR';
  if (/senior/i.test(rankTitle)) return 'LVL 05 · SENIOR';
  if (/specialist/i.test(rankTitle)) return 'LVL 04 · SPECIALIST';
  if (/archive researcher/i.test(rankTitle)) return 'LVL 03 · ARCHIVE';
  if (/junior/i.test(rankTitle)) return 'LVL 02 · FIELD';
  return 'LVL 01 · RECRUIT';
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

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function renderFieldPassCanvas(params: {
  displayName: string;
  handle: string;
  rankTitle: string;
  division: string;
  clearance: string;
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
  theme: BadgeTheme;
}): Promise<HTMLCanvasElement> {
  const W = 1280;
  const H = 800;
  const { theme } = params;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Outer matte backdrop
  ctx.fillStyle = '#030508';
  ctx.fillRect(0, 0, W, H);

  // Rounded laminated ID card body
  const pad = 26;
  const cardX = pad;
  const cardY = pad;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;

  ctx.save();
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 26);
  ctx.clip();

  const bgGrad = ctx.createLinearGradient(cardX, cardY, W, H);
  bgGrad.addColorStop(0, theme.bgStart);
  bgGrad.addColorStop(0.55, theme.bgMid);
  bgGrad.addColorStop(1, theme.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(cardX, cardY, cardW, cardH);

  // Fine security guilloché grid lines
  ctx.strokeStyle = theme.accentSoft;
  ctx.lineWidth = 1;
  for (let x = cardX; x < cardX + cardW; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, cardY);
    ctx.lineTo(x, cardY + cardH);
    ctx.stroke();
  }
  for (let y = cardY; y < cardY + cardH; y += 36) {
    ctx.beginPath();
    ctx.moveTo(cardX, y);
    ctx.lineTo(cardX + cardW, y);
    ctx.stroke();
  }

  // Diagonal holographic foil sheen across card
  const holo = ctx.createLinearGradient(cardX, cardY + 120, cardX + cardW, cardY + cardH - 120);
  holo.addColorStop(0, 'rgba(255,255,255,0)');
  holo.addColorStop(0.42, 'rgba(255,255,255,0.03)');
  holo.addColorStop(0.5, theme.accentSoft);
  holo.addColorStop(0.58, 'rgba(255,255,255,0.025)');
  holo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = holo;
  ctx.fillRect(cardX, cardY, cardW, cardH);

  // Top Header Band
  ctx.fillStyle = theme.headerBg;
  ctx.fillRect(cardX, cardY, cardW, 152);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX, cardY + 152);
  ctx.lineTo(cardX + cardW, cardY + 152);
  ctx.stroke();

  // Die-cut Lanyard Punch Slot centered at top
  const slotW = 148;
  const slotH = 22;
  const slotX = W / 2 - slotW / 2;
  const slotY = cardY + 18;
  ctx.fillStyle = '#030508';
  roundRectPath(ctx, slotX, slotY, slotW, slotH, 11);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Logo Crest (left header)
  const logoImg = await loadImageSafe(ARCHIVE_CONSTANTS.logoPath);
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cardX + 76, cardY + 94, 38, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logoImg, cardX + 38, cardY + 56, 76, 76);
    ctx.restore();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cardX + 76, cardY + 94, 38, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Header Titles
  ctx.fillStyle = theme.accent;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('BUREAU OF CHESTER COUNTY PARANORMAL & HISTORICAL RESEARCH', cardX + 132, cardY + 80);

  ctx.fillStyle = theme.textPrimary;
  ctx.font = '700 38px Georgia, "Times New Roman", serif';
  ctx.fillText('CHESTCO. AFTER DARK · FIELD CREDENTIAL', cardX + 132, cardY + 124);

  // Clearance Box (top right)
  ctx.textAlign = 'right';
  ctx.fillStyle = theme.highlight;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText(params.clearance, cardX + cardW - 38, cardY + 84);
  ctx.fillStyle = theme.textMuted;
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText(`ID: ${params.serial}`, cardX + cardW - 38, cardY + 118);
  ctx.textAlign = 'left';

  // Left Official Photo Frame
  const photoX = cardX + 46;
  const photoY = cardY + 186;
  const photoW = 248;
  const photoH = 294;

  ctx.fillStyle = '#05080C';
  roundRectPath(ctx, photoX, photoY, photoW, photoH, 10);
  ctx.fill();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  let avatarDrawn = false;
  if (params.avatarUrl) {
    const img = await loadImageSafe(params.avatarUrl);
    if (img) {
      ctx.save();
      roundRectPath(ctx, photoX + 6, photoY + 6, photoW - 12, photoH - 42, 6);
      ctx.clip();
      const scale = Math.max((photoW - 12) / img.width, (photoH - 42) / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(
        img,
        photoX + 6 + (photoW - 12 - dw) / 2,
        photoY + 6 + (photoH - 42 - dh) / 2,
        dw,
        dh
      );
      ctx.restore();
      avatarDrawn = true;
    }
  }
  if (!avatarDrawn) {
    ctx.fillStyle = theme.headerBg;
    roundRectPath(ctx, photoX + 6, photoY + 6, photoW - 12, photoH - 42, 6);
    ctx.fill();
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 78px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getInitials(params.displayName), photoX + photoW / 2, photoY + (photoH - 36) / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // Official photo bottom caption strip
  ctx.fillStyle = theme.textMuted;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('OFFICIAL FIELD PHOTO', photoX + photoW / 2, photoY + photoH - 12);
  ctx.textAlign = 'left';

  // Embossed circular verification stamp overlapping bottom-right of portrait
  const sealX = photoX + photoW - 10;
  const sealY = photoY + photoH - 38;
  ctx.save();
  ctx.translate(sealX, sealY);
  ctx.rotate(-0.18);
  ctx.fillStyle = 'rgba(5, 10, 16, 0.88)';
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.sealColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = theme.sealColor;
  ctx.textAlign = 'center';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.fillText('VERIFIED', 0, -6);
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillText('CHESTER CO.', 0, 9);
  ctx.fillText('PA · 1682', 0, 22);
  ctx.restore();
  ctx.textAlign = 'left';

  // Center Official ID Fields
  const infoX = photoX + photoW + 44;
  ctx.fillStyle = theme.textMuted;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText('INVESTIGATOR NAME', infoX, photoY + 20);

  ctx.fillStyle = theme.textPrimary;
  ctx.font = '700 44px Georgia, "Times New Roman", serif';
  const safeName =
    params.displayName.length > 20 ? `${params.displayName.slice(0, 19)}…` : params.displayName;
  ctx.fillText(safeName, infoX, photoY + 66);

  // Two-column structured ID specs
  const specs: Array<[string, string, number, number]> = [
    ['HANDLE / CALLSIGN', params.handle, infoX, photoY + 114],
    ['DIVISION', params.division.toUpperCase(), infoX + 275, photoY + 114],
    [
      'FIELD RANK',
      params.isAdmin ? `${params.rankTitle} · Lead` : params.rankTitle,
      infoX,
      photoY + 174,
    ],
    ['SECTOR / ISSUED', `PA 39.96°N · ${params.issuedLabel.toUpperCase()}`, infoX + 275, photoY + 174],
  ];

  for (const [k, v, sx, sy] of specs) {
    ctx.fillStyle = theme.textMuted;
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText(k, sx, sy);
    ctx.fillStyle = k === 'HANDLE / CALLSIGN' ? theme.accent : theme.textPrimary;
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText(v.slice(0, 24), sx, sy + 26);
  }

  // Metric Bar (4 recessed ID credential cells)
  const metricY = photoY + 226;
  const metrics = [
    { label: 'BADGES', val: `${params.badgesEarned}/${params.badgesTotal}` },
    { label: 'DOSSIERS', val: String(params.dossiersRead) },
    { label: 'SAVED', val: String(params.savedCount) },
    { label: 'ARCHIVE XP', val: String(params.xp) },
  ];
  const cellW = 132;
  metrics.forEach((m, idx) => {
    const mx = infoX + idx * (cellW + 12);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    roundRectPath(ctx, mx, metricY, cellW, 74, 6);
    ctx.fill();
    ctx.strokeStyle = theme.accentSoft;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = theme.textMuted;
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText(m.label, mx + 12, metricY + 24);
    ctx.fillStyle = theme.highlight;
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.fillText(m.val, mx + 12, metricY + 58);
  });

  // Right Scannable QR Security Panel
  const qrBoxW = 248;
  const qrBoxH = 310;
  const qrBoxX = cardX + cardW - qrBoxW - 44;
  const qrBoxY = photoY;

  ctx.fillStyle = theme.qrLight;
  roundRectPath(ctx, qrBoxX, qrBoxY, qrBoxW, qrBoxH, 10);
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const qrImg = await loadImageSafe(params.qrDataUrl);
  if (qrImg) {
    ctx.drawImage(qrImg, qrBoxX + 20, qrBoxY + 18, 208, 208);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = theme.qrDark;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('SCAN TO VERIFY', qrBoxX + qrBoxW / 2, qrBoxY + 256);
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('chestcoafterdark.com', qrBoxX + qrBoxW / 2, qrBoxY + 280);
  ctx.textAlign = 'left';

  // Bottom Optical Barcode + Passport-Style MRZ Strip
  const footY = cardY + cardH - 146;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(cardX, footY, cardW, 146);
  ctx.strokeStyle = theme.accentSoft;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX, footY);
  ctx.lineTo(cardX + cardW, footY);
  ctx.stroke();

  // Optical 1D Barcode (left side of footer)
  const bars = buildBarcodeBars(params.serial);
  let bx = cardX + 46;
  const barY = footY + 18;
  const barH = 44;
  bars.forEach((w, idx) => {
    if (idx % 2 === 0) {
      ctx.fillStyle = theme.textPrimary;
      ctx.fillRect(bx, barY, w * 2.6, barH);
    }
    bx += w * 3.4;
  });

  // Right side of footer: official signature & status
  ctx.textAlign = 'right';
  ctx.fillStyle = theme.highlight;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('STATUS: ACTIVE CREDENTIAL · @CHESTCOAFTERDARK', cardX + cardW - 44, footY + 38);
  ctx.fillStyle = theme.textMuted;
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText('PUBLIC RESEARCH ACCESS · OBSERVE ALL PROPERTY & TRESPASSING LAWS', cardX + cardW - 44, footY + 62);
  ctx.textAlign = 'left';

  // Machine-readable zone (MRZ)
  const [mrz1, mrz2] = buildMrzLines(params.displayName, params.serial, params.division);
  ctx.fillStyle = theme.accent;
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(mrz1, cardX + 46, footY + 102);
  ctx.fillStyle = theme.textMuted;
  ctx.fillText(mrz2, cardX + 46, footY + 128);

  ctx.restore();

  // Outer metallic rim border
  roundRectPath(ctx, cardX, cardY, cardW, cardH, 26);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 3.5;
  ctx.stroke();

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

  const [themeId, setThemeId] = useState<BadgeThemeId>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'bureau' || saved === 'brass' || saved === 'uv') return saved;
    } catch {
      // ignore storage errors
    }
    return 'bureau';
  });
  const [division, setDivision] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(DIVISION_STORAGE_KEY);
      if (saved && (DIVISION_OPTIONS as readonly string[]).includes(saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return isAdmin ? 'Lead Archivist' : 'Night Watch';
  });

  const [localMetrics, setLocalMetrics] = useState<LocalMetrics | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const theme = BADGE_THEMES[themeId];

  const handleSelectTheme = (next: BadgeThemeId) => {
    setThemeId(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleSelectDivision = (next: string) => {
    setDivision(next);
    try {
      localStorage.setItem(DIVISION_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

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
        dark: theme.qrDark,
        light: theme.qrLight,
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
  }, [passUrl, theme.qrDark, theme.qrLight]);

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
  const clearance = getClearanceCode(rankTitle, isAdmin);
  const badgesEarned = isVerifiedSignedIn
    ? progression.badges.filter((b) => b.state === 'earned').length
    : 0;
  const badgesTotal = progression.badges.length || 4;
  const dossiersRead = progression.visits ?? 0;
  const savedCount = progression.saves ?? 0;
  const xp = isVerifiedSignedIn ? progression.xp : 0;
  const serial = useMemo(() => buildPassSerial(user?.uid, rawHandle), [user?.uid, rawHandle]);
  const barcodeBars = useMemo(() => buildBarcodeBars(serial), [serial]);
  const activeDivision = isAdmin && division === 'Night Watch' ? 'Lead Archivist' : division;
  const [mrz1, mrz2] = useMemo(
    () => buildMrzLines(displayName, serial, activeDivision),
    [displayName, serial, activeDivision]
  );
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
      division: activeDivision,
      clearance,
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
      theme,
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
      setStatusMessage('ID Badge PNG downloaded — ready to post on TikTok or print for a lanyard.');
      trackVisitor('share_click');
      trackVisitor('eng_field_pass_download');
    } catch {
      setStatusMessage('Could not export image on this browser. Try Print instead.');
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
    trackVisitor('eng_field_pass_download');
    document.body.classList.add('print-field-pass-mode');
    const cleanup = () => {
      document.body.classList.remove('print-field-pass-mode');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 2500);
  };

  const shellClass = isAdmin
    ? 'rounded-sm border border-[#1E3B4D] bg-[#0A1016] p-5 sm:p-6 space-y-5'
    : 'rounded-sm border border-[#9B8050]/35 bg-[#15171B] p-5 sm:p-6 space-y-5';

  return (
    <section aria-label="Investigator Field Pass" className={shellClass}>
      {/* Controls Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p
            className={`text-[11px] font-mono uppercase tracking-[0.18em] flex items-center gap-1.5 ${
              isAdmin ? 'text-[#34D8F8]' : 'text-[#C0A36A]'
            }`}
          >
            <IdCard className="w-3.5 h-3.5" />
            Official Lanyard Credential · Site-Wide ID Card
          </p>
          <h3 className="text-2xl font-editorial text-[#F2F6FA] mt-0.5">
            Investigator Field Pass
          </h3>
          <p className="text-xs text-[#9BB5C6] mt-1">
            Customize your badge edition and field division, download a high-res ID card for TikTok or print, or let others scan your QR code.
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
            className="min-h-[40px] px-3.5 py-2 bg-[#0D1A24] hover:bg-[#132635] border border-[#25546D] text-xs font-medium text-[#DDF6FF] rounded-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>

          <button
            type="button"
            onClick={handlePrintPass}
            className="min-h-[40px] px-3.5 py-2 bg-[#080D12] hover:bg-[#121D27] border border-white/15 text-xs font-medium text-[#D8C7A3] rounded-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            aria-label="Copy Field Pass QR link"
            className="min-h-[40px] px-3 py-2 bg-[#080D12] hover:bg-[#121D27] border border-white/15 text-xs text-[#D8C7A3] rounded-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#6BFFCA]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : 'Link'}
          </button>
        </div>
      </div>

      {/* Fun Customizer Bar: Badge Style + Division Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Badge finish">
          <span className="text-[11px] font-mono text-[#89A8BC] mr-1">Badge Style:</span>
          {(['bureau', 'brass', 'uv'] as BadgeThemeId[]).map((id) => {
            const t = BADGE_THEMES[id];
            const active = themeId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTheme(id)}
                className={`min-h-[34px] px-3 py-1 rounded-[2px] border font-mono text-[11px] cursor-pointer whitespace-nowrap transition-colors ${
                  active
                    ? t.chipActiveClass
                    : 'bg-[#060A0F] border-white/15 text-[#9BB5C6] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2 text-[11px] font-mono text-[#89A8BC]">
          <span>Division:</span>
          <select
            value={activeDivision}
            onChange={(e) => handleSelectDivision(e.target.value)}
            className="min-h-[34px] rounded-[2px] bg-[#060A0F] border border-white/15 px-2.5 py-1 text-xs font-mono text-[#EAF7FF]"
          >
            {isAdmin && <option value="Lead Archivist">Lead Archivist</option>}
            {DIVISION_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Interactive Laminated Bureau ID Card */}
      <div
        id="chestco-field-pass-card"
        className={`relative overflow-hidden rounded-xl border-2 bg-gradient-to-br shadow-[0_18px_48px_rgba(0,0,0,0.72)] ${theme.cardClass}`}
      >
        {/* Subtle holographic security grid overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30 bg-gradient-to-tr from-transparent via-white/10 to-transparent"
        />

        {/* Die-Cut Lanyard Punch Slot + Security Header */}
        <div className={`relative border-b px-4 sm:px-6 pt-3 pb-4 ${theme.headerClass}`}>
          {/* Physical Lanyard Punch Slot */}
          <div className="flex justify-center mb-3">
            <div
              aria-hidden="true"
              className={`w-24 sm:w-28 h-3.5 rounded-full border shadow-inner ${theme.slotClass}`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={ARCHIVE_CONSTANTS.logoPath}
                alt="ChestCo. After Dark Bureau Seal"
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-full border border-white/30 object-cover shrink-0 bg-black/50"
              />
              <div className="min-w-0">
                <p className={`text-[10px] font-mono uppercase tracking-[0.18em] truncate ${theme.accentTextClass}`}>
                  Bureau of Chester County Paranormal &amp; Historical Research
                </p>
                <p className="text-lg sm:text-2xl font-editorial font-semibold text-[#F6FBFF] leading-tight truncate">
                  ChestCo. After Dark · Field ID
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right font-mono shrink-0">
              <p className={`text-xs font-bold tracking-wider ${theme.accentTextClass}`}>
                {clearance}
              </p>
              <p className={`text-[11px] tabular-nums ${theme.subTextClass}`}>{serial}</p>
            </div>
          </div>
        </div>

        {/* Main ID Card Body */}
        <div className="relative p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          {/* Left Column: Official Portrait + Overlapping Embossed Stamp */}
          <div className="md:col-span-3 flex flex-col items-center">
            <div className="relative w-32 sm:w-36">
              <div className={`rounded-md border-2 p-1.5 bg-black/60 ${theme.borderClass}`}>
                <div className="aspect-[4/5] w-full rounded-[3px] overflow-hidden bg-[#060B10] flex items-center justify-center relative">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="font-editorial text-4xl text-[#EAF7FF]">
                      {getInitials(displayName)}
                    </span>
                  )}
                  {/* Corner viewfinder ticks */}
                  <span aria-hidden="true" className="absolute top-1 left-1 w-2.5 h-2.5 border-t border-l border-white/50" />
                  <span aria-hidden="true" className="absolute top-1 right-1 w-2.5 h-2.5 border-t border-r border-white/50" />
                  <span aria-hidden="true" className="absolute bottom-1 left-1 w-2.5 h-2.5 border-b border-l border-white/50" />
                  <span aria-hidden="true" className="absolute bottom-1 right-1 w-2.5 h-2.5 border-b border-r border-white/50" />
                </div>
                <p className={`mt-1.5 text-center text-[9px] font-mono uppercase tracking-[0.18em] ${theme.subTextClass}`}>
                  Official Photo
                </p>
              </div>

              {/* Embossed Circular Bureau Verification Stamp */}
              <div
                aria-hidden="true"
                className="absolute -bottom-3 -right-3 w-14 h-14 rounded-full bg-[#050A10]/90 border-2 flex flex-col items-center justify-center -rotate-12 shadow-lg"
                style={{ borderColor: theme.sealColor, color: theme.sealColor }}
              >
                <ShieldCheck className="w-3.5 h-3.5 mb-0.5" />
                <span className="text-[7px] font-mono font-bold leading-none tracking-wider">VERIFIED</span>
                <span className="text-[6px] font-mono leading-tight opacity-80">PA · 1682</span>
              </div>
            </div>
          </div>

          {/* Center Column: Structured Bureau ID Fields + Metrics */}
          <div className="md:col-span-6 space-y-3.5 min-w-0">
            <div>
              <p className={`text-[10px] font-mono uppercase tracking-[0.18em] ${theme.subTextClass}`}>
                Investigator Name
              </p>
              <p className="text-2xl sm:text-3xl font-editorial font-semibold text-[#F6FBFF] truncate leading-tight">
                {displayName}
              </p>
            </div>

            <div className={`grid grid-cols-2 gap-x-4 gap-y-2.5 py-2.5 border-y ${theme.borderClass}`}>
              <div className="min-w-0">
                <p className={`text-[9px] font-mono uppercase tracking-wider ${theme.subTextClass}`}>
                  Handle / Callsign
                </p>
                <p className={`text-xs sm:text-sm font-mono font-semibold truncate ${theme.accentTextClass}`}>
                  {handle}
                </p>
              </div>
              <div className="min-w-0">
                <p className={`text-[9px] font-mono uppercase tracking-wider ${theme.subTextClass}`}>
                  Division
                </p>
                <p className="text-xs sm:text-sm font-mono font-semibold text-[#F2F8FC] truncate">
                  {activeDivision}
                </p>
              </div>
              <div className="min-w-0">
                <p className={`text-[9px] font-mono uppercase tracking-wider ${theme.subTextClass}`}>
                  Field Rank
                </p>
                <p className="text-xs sm:text-sm font-mono text-[#F2F8FC] truncate flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span className="truncate">{rankTitle}</span>
                </p>
              </div>
              <div className="min-w-0">
                <p className={`text-[9px] font-mono uppercase tracking-wider ${theme.subTextClass}`}>
                  Sector · Issued
                </p>
                <p className="text-xs sm:text-sm font-mono text-[#F2F8FC] truncate tabular-nums">
                  PA · {issuedLabel}
                </p>
              </div>
            </div>

            {/* 4 Compact Credential Metric Cells */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Badges', value: `${badgesEarned}/${badgesTotal}` },
                { label: 'Dossiers', value: String(dossiersRead) },
                { label: 'Saved', value: String(savedCount) },
                { label: 'XP', value: String(xp) },
              ].map((cell) => (
                <div
                  key={cell.label}
                  className={`rounded-[4px] bg-black/35 border px-2 py-2 text-center ${theme.borderClass}`}
                >
                  <p className={`text-[9px] font-mono uppercase tracking-wider ${theme.subTextClass}`}>
                    {cell.label}
                  </p>
                  <p className={`text-sm sm:text-base font-mono font-bold tabular-nums mt-0.5 ${theme.accentTextClass}`}>
                    {cell.value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Scannable QR Security Block */}
          <div className="md:col-span-3 flex flex-col items-center justify-center">
            <div
              className="rounded-md border-2 p-2.5 text-center w-full max-w-[168px] shadow-md"
              style={{ backgroundColor: theme.qrLight, borderColor: theme.border }}
            >
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR code linking to ChestCo. After Dark"
                  className="w-32 h-32 mx-auto block"
                />
              ) : (
                <div className="w-32 h-32 mx-auto bg-black/10 flex items-center justify-center text-[10px] font-mono text-black/70">
                  Generating QR…
                </div>
              )}
              <p
                className="text-[9px] font-mono font-bold tracking-wider uppercase mt-1.5"
                style={{ color: theme.qrDark }}
              >
                Scan to Verify
              </p>
              <p className="text-[9px] font-mono opacity-75 truncate" style={{ color: theme.qrDark }}>
                chestcoafterdark.com
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Machine-Readable Barcode & Passport MRZ Strip */}
        <div className={`relative border-t bg-black/45 px-4 sm:px-6 py-3 space-y-2 ${theme.borderClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Optical 1D Barcode */}
            <div className="flex items-stretch h-7 gap-[2px]" aria-hidden="true">
              {barcodeBars.map((w, idx) => (
                <span
                  key={idx}
                  className="block rounded-[0.5px]"
                  style={{
                    width: `${w * 1.5}px`,
                    backgroundColor: idx % 2 === 0 ? theme.textPrimary : 'transparent',
                    opacity: 0.85,
                  }}
                />
              ))}
            </div>
            <div className="text-[10px] font-mono text-right">
              <span className={theme.accentTextClass}>ACTIVE CREDENTIAL</span>
              <span className={`mx-1.5 ${theme.subTextClass}`}>·</span>
              <span className={theme.subTextClass}>@chestcoafterdark</span>
            </div>
          </div>

          {/* Passport-style Machine Readable Zone */}
          <div className="font-mono text-[10px] sm:text-[11px] tracking-[0.12em] leading-snug overflow-hidden">
            <p className={`truncate ${theme.accentTextClass}`}>{mrz1}</p>
            <p className={`truncate opacity-70 ${theme.subTextClass}`}>{mrz2}</p>
          </div>
        </div>
      </div>

      {!isVerifiedSignedIn && (
        <p className="text-xs text-[#9BB5C6]">
          Sign in with your verified account above to bind your official rank, badge count, and personal referral QR code to this Field Pass.
        </p>
      )}

      {statusMessage && (
        <p className={`text-xs font-mono ${theme.accentTextClass}`} role="status">
          {statusMessage}
        </p>
      )}
    </section>
  );
};

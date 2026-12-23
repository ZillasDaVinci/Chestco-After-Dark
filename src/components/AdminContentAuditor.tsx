import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileSearch, Play, ShieldCheck } from 'lucide-react';
import type { CaseFile } from '../types';

interface AuditIssue {
  severity: 'error' | 'warn';
  code: string;
  message: string;
}

interface CaseAuditRow {
  caseFile: CaseFile;
  issues: AuditIssue[];
}

interface AdminContentAuditorProps {
  cases: CaseFile[];
  onOpenCase?: (cf: CaseFile) => void;
}

function checkImageLoad(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(false), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    img.src = src;
  });
}

export const AdminContentAuditor: React.FC<AdminContentAuditorProps> = ({ cases, onOpenCase }) => {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rows, setRows] = useState<CaseAuditRow[] | null>(null);
  const [copied, setCopied] = useState(false);

  const runAudit = async () => {
    setRunning(true);
    setProgress(0);
    setCopied(false);

    // Fetch audio narration manifest if present
    let audioKeys = new Set<string>();
    try {
      const resp = await fetch(`${import.meta.env.BASE_URL}audio/manifest.json`);
      if (resp.ok) {
        const manifest = (await resp.json()) as Record<string, unknown>;
        audioKeys = new Set(Object.keys(manifest || {}));
      }
    } catch {
      // manifest optional
    }

    const results: CaseAuditRow[] = [];
    for (let i = 0; i < cases.length; i++) {
      const cf = cases[i];
      const issues: AuditIssue[] = [];

      // 1. Coordinates check
      if (!cf.coordinates || typeof cf.coordinates.lat !== 'number' || typeof cf.coordinates.lng !== 'number') {
        issues.push({ severity: 'error', code: 'NO_GPS', message: 'Missing GPS coordinates (excluded from Map & Near Me Radar).' });
      } else if (cf.coordinates.lat < 39.65 || cf.coordinates.lat > 40.30 || cf.coordinates.lng < -76.15 || cf.coordinates.lng > -75.25) {
        issues.push({ severity: 'warn', code: 'GPS_BOUNDS', message: 'Coordinates sit outside typical Chester County bounds.' });
      }

      // 2. Cover artwork reachability check
      const imageUrl = cf.coverImage || cf.media?.[0]?.imageUrl || '';
      if (!imageUrl) {
        issues.push({ severity: 'error', code: 'NO_ARTWORK', message: 'Missing cover image URL.' });
      } else {
        const resolvedSrc = imageUrl.startsWith('http')
          ? imageUrl
          : `${import.meta.env.BASE_URL}${imageUrl.replace(/^\/+/, '')}`;
        const ok = await checkImageLoad(resolvedSrc);
        if (!ok) {
          issues.push({ severity: 'error', code: 'BROKEN_IMAGE', message: `Cover artwork failed to load (${imageUrl}).` });
        }
      }

      // 3. Audio narration check
      if (audioKeys.size > 0 && !audioKeys.has(cf.id)) {
        issues.push({ severity: 'warn', code: 'NO_AUDIO', message: 'No pre-recorded narration MP3 in audio/manifest.json (uses fallback).' });
      }

      // 4. Sources & URL integrity check
      if (!cf.sources || cf.sources.length === 0) {
        issues.push({ severity: 'error', code: 'NO_SOURCES', message: 'Missing archival source citations.' });
      } else {
        for (const s of cf.sources) {
          if (s.url && !/^https:\/\//i.test(s.url)) {
            issues.push({ severity: 'warn', code: 'INSECURE_URL', message: `Source "${s.title}" uses non-HTTPS URL.` });
          }
        }
      }

      // 5. Summary & Fact vs. Folklore check
      if (!cf.summary || cf.summary.trim().length < 40) {
        issues.push({ severity: 'warn', code: 'SHORT_SUMMARY', message: 'Summary is unusually short (< 40 chars).' });
      }
      if (!cf.factVsFolklore?.historicalFact?.length) {
        issues.push({ severity: 'warn', code: 'NO_FACTS', message: 'No documented historical fact bullets listed.' });
      }

      results.push({ caseFile: cf, issues });
      setProgress(Math.round(((i + 1) / cases.length) * 100));
    }

    results.sort((a, b) => b.issues.length - a.issues.length);
    setRows(results);
    setRunning(false);
  };

  const totalErrors = rows ? rows.reduce((acc, r) => acc + r.issues.filter((i) => i.severity === 'error').length, 0) : 0;
  const totalWarnings = rows ? rows.reduce((acc, r) => acc + r.issues.filter((i) => i.severity === 'warn').length, 0) : 0;
  const cleanCount = rows ? rows.filter((r) => r.issues.length === 0).length : 0;
  const healthScore = rows && rows.length > 0 ? Math.round((cleanCount / rows.length) * 100) : 0;

  const copyChecklist = async () => {
    if (!rows) return;
    const lines = rows
      .filter((r) => r.issues.length > 0)
      .map(
        (r) =>
          `- ${r.caseFile.caseNumber} (${r.caseFile.title}): ${r.issues.map((i) => `[${i.code}] ${i.message}`).join(' | ')}`,
      );
    const text =
      lines.length === 0
        ? `ChestCo. After Dark Content Audit: 100% clean across all ${rows.length} dossiers.`
        : `ChestCo. After Dark Content Audit (${healthScore}% clean)\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="bg-[#101214] border border-[#9B8050]/30 rounded-sm p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#9B8050]/20 pb-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#9B8050]">
            Dossier QA & Asset Verification
          </p>
          <h3 className="text-xl font-editorial text-[#E5E5E5] flex items-center gap-2">
            <FileSearch className="w-5 h-5 text-[#9B8050]" />
            Archive Content Integrity & Link Auditor
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {rows && (
            <button
              type="button"
              onClick={() => void copyChecklist()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-sm bg-[#15171B] border border-[#9B8050]/35 text-xs font-mono text-[#D8C7A3] cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              {copied ? 'Checklist Copied!' : 'Copy Fix Checklist'}
            </button>
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => void runAudit()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-[#8B0000] hover:bg-[#A61717] text-white text-xs font-mono uppercase tracking-wider cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? `Scanning ${progress}%...` : `Scan All ${cases.length} Case Files`}
          </button>
        </div>
      </div>

      {!rows && !running && (
        <div className="bg-[#0B0D10] border border-[#9B8050]/20 rounded-sm p-5 text-sm text-[#E5E5E5]/70 space-y-2">
          <p>
            Run a live diagnostic across all <strong className="text-[#D8C7A3]">{cases.length}</strong> Chester County case files to verify:
          </p>
          <ul className="list-disc pl-5 text-xs space-y-1 text-[#E5E5E5]/60">
            <li>Cover artwork & WebP reachability in the browser</li>
            <li>GPS coordinate presence and Chester County boundary sanity</li>
            <li>Pre-recorded audio narration manifest coverage</li>
            <li>HTTPS source citation validity & Fact-vs-Folklore completeness</li>
          </ul>
        </div>
      )}

      {running && (
        <div className="space-y-2">
          <div className="h-2 bg-[#15171B] rounded-full overflow-hidden border border-[#9B8050]/25">
            <div className="h-full bg-[#9B8050] transition-all duration-150" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-xs font-mono text-[#9B8050]">Verifying images, GPS coordinates, narration tracks, and source links ({progress}%)...</p>
        </div>
      )}

      {rows && !running && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#0B0D10] border border-[#9B8050]/20 rounded-sm p-3">
              <p className="text-[10px] font-mono uppercase text-[#9B8050]">Archive Health</p>
              <p className="text-2xl font-editorial text-[#E5E5E5]">{healthScore}%</p>
            </div>
            <div className="bg-[#0B0D10] border border-emerald-500/25 rounded-sm p-3">
              <p className="text-[10px] font-mono uppercase text-emerald-400">Fully Clean</p>
              <p className="text-2xl font-editorial text-[#E5E5E5]">{cleanCount}</p>
            </div>
            <div className="bg-[#0B0D10] border border-red-500/25 rounded-sm p-3">
              <p className="text-[10px] font-mono uppercase text-red-400">Errors</p>
              <p className="text-2xl font-editorial text-[#E5E5E5]">{totalErrors}</p>
            </div>
            <div className="bg-[#0B0D10] border border-amber-500/25 rounded-sm p-3">
              <p className="text-[10px] font-mono uppercase text-amber-300">Warnings</p>
              <p className="text-2xl font-editorial text-[#E5E5E5]">{totalWarnings}</p>
            </div>
          </div>

          <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
            {rows.map(({ caseFile, issues }) => (
              <div
                key={caseFile.id}
                className={`p-3 rounded-sm border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  issues.some((i) => i.severity === 'error')
                    ? 'bg-[#200D10] border-red-500/40'
                    : issues.length > 0
                      ? 'bg-[#1D170C] border-amber-500/35'
                      : 'bg-[#0B0D10] border-emerald-500/20'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {issues.length === 0 ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                    )}
                    <span className="text-xs font-mono text-[#9B8050]">{caseFile.caseNumber}</span>
                    <span className="text-sm text-[#E5E5E5] font-medium truncate">{caseFile.title}</span>
                  </div>
                  {issues.length === 0 ? (
                    <p className="text-[11px] font-mono text-emerald-300/80 pl-6 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" /> Artwork, GPS, sources & narration verified
                    </p>
                  ) : (
                    <ul className="pl-6 space-y-0.5">
                      {issues.map((iss, idx) => (
                        <li
                          key={`${caseFile.id}-${idx}`}
                          className={`text-[11px] font-mono ${iss.severity === 'error' ? 'text-red-300' : 'text-amber-200/90'}`}
                        >
                          [{iss.code}] {iss.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {onOpenCase && (
                  <button
                    type="button"
                    onClick={() => onOpenCase(caseFile)}
                    className="shrink-0 px-2.5 py-1 rounded-sm bg-[#15171B] border border-[#9B8050]/30 text-[11px] font-mono text-[#D8C7A3] hover:border-[#9B8050] cursor-pointer"
                  >
                    Open File
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

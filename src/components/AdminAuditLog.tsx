import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Download, RefreshCw, ScrollText, Search } from 'lucide-react';
import { db } from '../lib/firebase';
import type { AdminAuditEntry, AdminAuditSeverity } from '../lib/adminAudit';

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString();
  }
  return String(ts);
}

export const AdminAuditLog: React.FC = () => {
  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [severity, setSeverity] = useState<'all' | AdminAuditSeverity>('all');
  const [search, setSearch] = useState('');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(150)),
      );
      setEntries(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AdminAuditEntry, 'id'>),
        })),
      );
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (severity !== 'all' && e.severity !== severity) return false;
      if (!q) return true;
      return (
        e.action.toLowerCase().includes(q) ||
        e.target.toLowerCase().includes(q) ||
        e.details.toLowerCase().includes(q) ||
        e.actorEmail.toLowerCase().includes(q)
      );
    });
  }, [entries, severity, search]);

  const exportCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [
      'Timestamp,Severity,Admin Email,Action,Target,Details',
      ...filtered.map((e) =>
        [formatTimestamp(e.createdAt), e.severity, e.actorEmail, e.action, e.target, e.details].map(esc).join(','),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-[#101214] border border-[#9B8050]/30 rounded-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#9B8050]/20 pb-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#9B8050]">
            Tamper-Resistant Governance Timeline
          </p>
          <h3 className="text-xl font-editorial text-[#E5E5E5] flex items-center gap-2">
            <ScrollText className="w-5 h-5 text-[#9B8050]" />
            Admin Audit & Security Log
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#15171B] border border-[#9B8050]/30 text-xs font-mono text-[#D8C7A3] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#9B8050]/20 border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action, admin email, target, or note..."
            className="w-full pl-9 pr-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(['all', 'info', 'warning', 'critical'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setSeverity(lvl)}
              className={`px-3 py-2 rounded-sm text-xs font-mono uppercase border cursor-pointer ${
                severity === lvl
                  ? 'bg-[#8B0000]/30 border-[#B32632] text-[#E5E5E5]'
                  : 'bg-[#0B0D10] border-[#9B8050]/25 text-[#E5E5E5]/65'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <p className="text-xs font-mono text-[#E5E5E5]/55">Loading immutable audit log...</p>
      ) : filtered.length === 0 ? (
        <p className="text-xs font-mono text-[#E5E5E5]/55">
          No audit events logged yet. Sensitive admin actions (kill-switches, push releases, moderation, exports) appear here automatically.
        </p>
      ) : (
        <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
          {filtered.map((entry) => (
            <div
              key={entry.id}
              className="p-3 rounded-sm bg-[#0B0D10] border border-[#9B8050]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded-sm text-[10px] font-mono uppercase border ${
                      entry.severity === 'critical'
                        ? 'bg-red-950/60 border-red-500/50 text-red-300'
                        : entry.severity === 'warning'
                          ? 'bg-amber-950/50 border-amber-500/45 text-amber-200'
                          : 'bg-[#15171B] border-[#9B8050]/35 text-[#D8C7A3]'
                    }`}
                  >
                    {entry.severity}
                  </span>
                  <span className="text-xs font-mono text-[#E5E5E5]">{entry.action}</span>
                  <span className="text-[11px] font-mono text-[#9B8050] truncate">→ {entry.target}</span>
                </div>
                {entry.details && <p className="text-xs text-[#E5E5E5]/75">{entry.details}</p>}
              </div>
              <div className="text-right shrink-0">
                <p className="text-[11px] font-mono text-[#E5E5E5]/60">{entry.actorEmail}</p>
                <p className="text-[10px] font-mono text-[#E5E5E5]/45">{formatTimestamp(entry.createdAt)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

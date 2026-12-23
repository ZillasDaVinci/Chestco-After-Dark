import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, limit, query, setDoc } from 'firebase/firestore';
import { Bell, Download, MicOff, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';
import { db } from '../lib/firebase';
import { logAdminAction } from '../lib/adminAudit';

interface MemberRow {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  notificationsEnrolled: boolean;
  contactEmail: string;
  phoneNumber: string;
  chatMuted: boolean;
}

interface AdminMemberDirectoryProps {
  user: User;
}

export const AdminMemberDirectory: React.FC<AdminMemberDirectoryProps> = ({ user }) => {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'enrolled' | 'muted'>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const loadDirectory = async () => {
    setLoading(true);
    setNotice('');
    try {
      const [usersSnap, mutesSnap, contactsSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(250))),
        getDocs(query(collection(db, 'chatMutes'), limit(200))).catch(() => null),
        getDocs(query(collection(db, 'pushContacts'), limit(250))).catch(() => null),
      ]);

      const mutedSet = new Set<string>();
      mutesSnap?.forEach((d) => {
        if (d.data()?.muted === true) mutedSet.add(d.id);
      });

      const contactMap = new Map<string, { contactEmail?: string; phoneNumber?: string; enrolled?: boolean }>();
      contactsSnap?.forEach((d) => {
        contactMap.set(d.id, d.data() as { contactEmail?: string; phoneNumber?: string; enrolled?: boolean });
      });

      const rows: MemberRow[] = usersSnap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const contact = contactMap.get(d.id);
        return {
          uid: d.id,
          displayName: String(data.displayName || 'Researcher'),
          username: String(data.username || ''),
          email: String(data.email || ''),
          notificationsEnrolled: Boolean(data.notificationsEnrolled || contact?.enrolled),
          contactEmail: String(contact?.contactEmail || data.contactEmail || ''),
          phoneNumber: String(contact?.phoneNumber || data.phoneNumber || ''),
          chatMuted: mutedSet.has(d.id),
        };
      });
      rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
      setMembers(rows);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to load member directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDirectory();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (filter === 'enrolled' && !m.notificationsEnrolled) return false;
      if (filter === 'muted' && !m.chatMuted) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.uid.toLowerCase().includes(q)
      );
    });
  }, [members, search, filter]);

  const toggleMute = async (member: MemberRow) => {
    if (member.uid === user.uid) {
      setNotice('You cannot mute your own administrator account.');
      return;
    }
    setBusyUid(member.uid);
    setNotice('');
    try {
      const ref = doc(db, 'chatMutes', member.uid);
      if (member.chatMuted) {
        await deleteDoc(ref);
        await logAdminAction(user, {
          action: 'chat_unmute',
          target: member.uid,
          details: `Unmuted ${member.displayName} (@${member.username || 'none'}) in Live Chat.`,
          severity: 'info',
        });
        setNotice(`Unmuted ${member.displayName} in Live Chat.`);
      } else {
        await setDoc(ref, { muted: true });
        await logAdminAction(user, {
          action: 'chat_mute',
          target: member.uid,
          details: `Muted ${member.displayName} (@${member.username || 'none'}) in Live Chat.`,
          severity: 'warning',
        });
        setNotice(`Muted ${member.displayName} in Live Chat.`);
      }
      setMembers((prev) =>
        prev.map((m) => (m.uid === member.uid ? { ...m, chatMuted: !member.chatMuted } : m)),
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Moderation update failed.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleExportCsv = () => {
    const header = ['UID', 'Display Name', 'Username', 'Account Email', 'Push Enrolled', 'Contact Email', 'Phone', 'Chat Muted'];
    const esc = (v: string | boolean) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...filtered.map((m) =>
        [m.uid, m.displayName, m.username, m.email, m.notificationsEnrolled, m.contactEmail, m.phoneNumber, m.chatMuted]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chestco-members-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    void logAdminAction(user, {
      action: 'member_directory_csv_export',
      target: 'users',
      details: `Exported ${filtered.length} member records to CSV.`,
      severity: 'warning',
    });
    setNotice(`Exported ${filtered.length} member records to CSV.`);
  };

  const enrolledCount = members.filter((m) => m.notificationsEnrolled).length;
  const mutedCount = members.filter((m) => m.chatMuted).length;

  return (
    <div className="bg-[#101214] border border-[#9B8050]/30 rounded-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#9B8050]/20 pb-3">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-[#9B8050]">
            Account & Moderation Overview
          </p>
          <h3 className="text-xl font-editorial text-[#E5E5E5] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#9B8050]" />
            Unified Member & Investigator Directory
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDirectory()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#15171B] border border-[#9B8050]/30 text-xs font-mono text-[#D8C7A3] hover:border-[#9B8050] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-[#9B8050]/20 border border-[#9B8050]/45 text-xs font-mono text-[#D8C7A3] hover:bg-[#9B8050]/30 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-[#0B0D10] border border-[#9B8050]/20 rounded-sm p-3">
          <p className="text-[10px] font-mono uppercase text-[#9B8050]">Registered Accounts</p>
          <p className="text-2xl font-editorial text-[#E5E5E5]">{members.length}</p>
        </div>
        <div className="bg-[#0B0D10] border border-[#9B8050]/20 rounded-sm p-3">
          <p className="text-[10px] font-mono uppercase text-emerald-400">Push Enrolled</p>
          <p className="text-2xl font-editorial text-[#E5E5E5]">{enrolledCount}</p>
        </div>
        <div className="bg-[#0B0D10] border border-[#9B8050]/20 rounded-sm p-3">
          <p className="text-[10px] font-mono uppercase text-red-400">Chat Muted</p>
          <p className="text-2xl font-editorial text-[#E5E5E5]">{mutedCount}</p>
        </div>
      </div>

      {notice && (
        <div className="px-3.5 py-2 rounded-sm bg-[#151A17] border border-[#9B8050]/35 text-xs font-mono text-[#D8C7A3]">
          {notice}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9B8050] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, @username, email, or UID..."
            className="w-full pl-9 pr-3 py-2 bg-[#08090B] border border-[#9B8050]/30 rounded-sm text-sm text-[#E5E5E5]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(['all', 'enrolled', 'muted'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-2 rounded-sm text-xs font-mono uppercase tracking-wider border cursor-pointer ${
                filter === f
                  ? 'bg-[#8B0000]/30 border-[#B32632] text-[#E5E5E5]'
                  : 'bg-[#0B0D10] border-[#9B8050]/25 text-[#E5E5E5]/65'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Member List */}
      {loading ? (
        <p className="text-xs font-mono text-[#E5E5E5]/55">Loading registered investigator profiles...</p>
      ) : filtered.length === 0 ? (
        <p className="text-xs font-mono text-[#E5E5E5]/55">No matching members found.</p>
      ) : (
        <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
          {filtered.map((m) => (
            <div
              key={m.uid}
              className="p-3.5 rounded-sm bg-[#0B0D10] border border-[#9B8050]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-[#E5E5E5]">{m.displayName}</span>
                  {m.username && <span className="text-xs font-mono text-[#9B8050]">@{m.username}</span>}
                  {m.notificationsEnrolled && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-emerald-950/60 border border-emerald-500/40 text-[10px] font-mono text-emerald-300">
                      <Bell className="w-2.5 h-2.5" /> Enrolled
                    </span>
                  )}
                  {m.chatMuted && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-red-950/60 border border-red-500/45 text-[10px] font-mono text-red-300">
                      <MicOff className="w-2.5 h-2.5" /> Chat Muted
                    </span>
                  )}
                  {m.uid === user.uid && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#9B8050]/20 border border-[#9B8050]/45 text-[10px] font-mono text-[#D8C7A3]">
                      <ShieldCheck className="w-2.5 h-2.5" /> You
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono text-[#E5E5E5]/60 truncate">
                  {m.email || 'No email on record'} · UID: {m.uid.slice(0, 12)}…
                </p>
                {(m.contactEmail || m.phoneNumber) && (
                  <p className="text-[11px] font-mono text-[#D8C7A3]/75 truncate">
                    Opt-in Contact: {[m.contactEmail, m.phoneNumber].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyUid === m.uid || m.uid === user.uid}
                  onClick={() => void toggleMute(m)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-mono uppercase tracking-wider border cursor-pointer disabled:opacity-40 ${
                    m.chatMuted
                      ? 'bg-emerald-950/50 border-emerald-500/45 text-emerald-200 hover:bg-emerald-900/50'
                      : 'bg-red-950/40 border-red-500/40 text-red-200 hover:bg-red-900/50'
                  }`}
                >
                  <MicOff className="w-3.5 h-3.5" />
                  {busyUid === m.uid ? 'Updating...' : m.chatMuted ? 'Unmute Chat' : 'Mute Chat'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

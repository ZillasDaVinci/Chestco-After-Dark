import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  Archive, ArrowLeft, Ban, Bell, Check, CheckCheck, FilePenLine, Mail, MailPlus, MessageCircle,
  RefreshCw, RotateCcw, Search, Send, Shield, Star, Trash2, UserRound, X,
} from 'lucide-react';
import type {UserProfileData} from '../types';
import {
  DM_NOTICE, PAGE_SIZE, dmError, formatDmDate, watchDirectory, enableDirectory, disableDirectory,
  getDirectory, findInvestigators, watchMail, refreshMail, olderMail, watchDrafts, watchBlocks, saveDraft,
  deleteDraft, sendMessage, getMessage, updateMail, blockPeer, unblockPeer, reportMessage,
  markDmRead, watchDmReadReceipt, watchDmReactions, toggleDmReaction,
  setDmTyping, clearDmTyping, watchDmTyping,
  type DirectoryEntry, type MailItem, type Draft, type DirectMessage, type Block, type Cursor,
} from '../lib/directMessages';
import {DM_UNREAD_EVENT} from '../lib/notifications';
import {
  ChatMediaBar,
  MessageContent,
  MessageReactions,
  TypingIndicator,
  previewMessageBody,
  type ReactionEmoji,
  type ReactionRecord,
} from './ChatMediaControls';
import {useAdminCockpit} from './CockpitGauges';

type Filter = 'chats'|'unread'|'archived'|'trash'|'drafts'|'blocked';
type Conversation = {
  peerUid: string;
  peerName: string;
  items: MailItem[]; // sorted chronologically oldest -> newest
  latest: MailItem;
  unreadCount: number;
  hasStarred: boolean;
};

const SAFE_AVATAR = /^(https:\/\/|data:image\/(?:jpeg|png|webp);base64,)/;
const THREAD_LIMIT = 25;
const RATE_LIMIT_MS = 3000;

const btnCls =
  'inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-sm border border-[#9B8050]/35 px-3 py-1.5 text-xs font-medium text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer';
const primaryCls =
  'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-sm bg-[#8B0000] hover:bg-[#B32632] px-4 py-2 text-xs font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer';
const inputCls =
  'w-full min-w-0 rounded-sm border border-[#9B8050]/35 bg-[#08090B] px-3 py-2 text-sm text-[#E5E5E5] placeholder:text-white/35 focus:outline-none focus:border-[#D8C7A3]';

function Avatar({entry, name, size = 'md'}: {entry?: DirectoryEntry | null; name: string; size?: 'sm'|'md'}) {
  const dim = size === 'sm' ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm';
  if (entry?.avatarUrl && SAFE_AVATAR.test(entry.avatarUrl)) {
    return (
      <img
        src={entry.avatarUrl}
        alt=""
        referrerPolicy="no-referrer"
        className={`${dim} shrink-0 rounded-full border border-white/15 object-cover`}
      />
    );
  }
  return (
    <span className={`grid ${dim} shrink-0 place-items-center rounded-full border border-[#9B8050]/40 bg-[#30291D] font-semibold text-[#D8C7A3]`}>
      {(entry?.username || name || '?').slice(0, 1).toUpperCase()}
    </span>
  );
}

function shortTime(item?: MailItem) {
  const d = item?.createdAt?.toDate?.();
  if (!d) return 'Pending';
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})
    : d.toLocaleDateString([], {month: 'short', day: 'numeric'});
}

function millis(item: MailItem) {
  return item.createdAt?.toMillis?.() ?? 0;
}

export const MessagingCenter: React.FC<{user: User | null; profile: UserProfileData; openRequest?: number; cockpitTheme?: boolean}> = ({
  user,
  profile,
  openRequest = 0,
  cockpitTheme,
}) => {
  const cockpit = useAdminCockpit(cockpitTheme);
  const btn = cockpit
    ? 'inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[2px] border border-[#25546D] bg-[#04080D] px-3 py-1.5 font-mono text-xs uppercase tracking-wider text-[#7CEBFF] hover:border-[#34D8F8] hover:bg-[#0D2130] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer'
    : btnCls;
  const primary = cockpit
    ? 'inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[2px] border border-[#34D8F8] bg-[#0B2A38] hover:bg-[#103D52] px-4 py-2 font-mono text-xs uppercase tracking-wider text-[#EAF7FF] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer'
    : primaryCls;
  const fieldInput = cockpit
    ? 'w-full min-w-0 rounded-[2px] border border-[#25546D] bg-[#04080D] px-3 py-2 font-mono text-sm text-[#EAF7FF] placeholder:text-[#5B8196] focus:outline-none focus:border-[#34D8F8]'
    : inputCls;
  const uid = user?.uid || '';
  const verified = Boolean(user?.emailVerified && !user?.isAnonymous);

  const [directory, setDirectory] = useState<DirectoryEntry | null>(null);
  const [ready, setReady] = useState(false);
  const [connected, setConnected] = useState(false);
  const [retry, setRetry] = useState(0);
  const [connectionError, setConnectionError] = useState('');
  const [delayed, setDelayed] = useState(false);
  const [open, setOpen] = useState(false);

  const [filter, setFilter] = useState<Filter>('chats');
  const [recent, setRecent] = useState<MailItem[]>([]);
  const [older, setOlder] = useState<MailItem[]>([]);
  const [latestCursor, setLatestCursor] = useState<Cursor | null>(null);
  const [olderCursor, setOlderCursor] = useState<Cursor | null>(null);
  const [moreRecent, setMoreRecent] = useState(false);
  const [moreOlder, setMoreOlder] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [blocks, setBlocks] = useState<Block[]>([]);

  const [selectedPeerUid, setSelectedPeerUid] = useState('');
  const [selectedPeerName, setSelectedPeerName] = useState('');
  const [peerEntry, setPeerEntry] = useState<DirectoryEntry | null>(null);
  const [bodyCache, setBodyCache] = useState<Record<string, DirectMessage>>({});
  const [loadingIds, setLoadingIds] = useState<Record<string, boolean>>({});
  const [threadCap, setThreadCap] = useState(THREAD_LIMIT);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [lookup, setLookup] = useState('');
  const [results, setResults] = useState<DirectoryEntry[]>([]);
  const [searched, setSearched] = useState(false);

  const [text, setText] = useState('');
  const [draftId, setDraftId] = useState<string | undefined>();
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [clock, setClock] = useState(Date.now());

  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [consent, setConsent] = useState(false);
  const [showNotice, setShowNotice] = useState(false);

  const [reportingMsg, setReportingMsg] = useState<MailItem | null>(null);
  const [reason, setReason] = useState('');
  const [activeMsgActions, setActiveMsgActions] = useState('');
  const [peerLastReadMs, setPeerLastReadMs] = useState(0);
  const [threadReactions, setThreadReactions] = useState<ReactionRecord[]>([]);
  const [peerTypingMs, setPeerTypingMs] = useState(0);
  const [typingNow, setTypingNow] = useState(Date.now());

  const syncKey = useRef('');
  const requestLock = useRef(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const prevThreadKey = useRef('');
  const prevThreadLen = useRef(0);
  const fetchedSet = useRef<Set<string>>(new Set());
  const markedReadSet = useRef<Set<string>>(new Set());
  const receiptWriteMs = useRef<Record<string, number>>({});
  const lastDmTypingWriteMs = useRef(0);
  const dmTypingClearTimer = useRef<number | null>(null);

  const cooldownSecs = Math.max(0, Math.ceil((cooldownUntil - clock) / 1000));

  // Reset state cleanly on account switch.
  useEffect(() => {
    setReady(false);
    setDirectory(null);
    setRecent([]);
    setOlder([]);
    setDrafts([]);
    setBlocks([]);
    setSelectedPeerUid('');
    setSelectedPeerName('');
    setPeerEntry(null);
    setBodyCache({});
    setLoadingIds({});
    setNewChatOpen(false);
    setLookup('');
    setResults([]);
    setSearched(false);
    setText('');
    setDraftId(undefined);
    setError('');
    setStatus('');
    setConsent(false);
    setLatestCursor(null);
    setOlderCursor(null);
    setMoreOlder(false);
    setMoreRecent(false);
    setReportingMsg(null);
    setReason('');
    setPeerLastReadMs(0);
    setOpen(false);
    syncKey.current = '';
    fetchedSet.current.clear();
    markedReadSet.current.clear();
    receiptWriteMs.current = {};
  }, [uid, verified]);

  // Cooldown tick for 3-second texting rate limit.
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const t = window.setInterval(() => setClock(Date.now()), 300);
    return () => window.clearInterval(t);
  }, [cooldownUntil]);

  // Live Firestore subscriptions for directory & mail.
  useEffect(() => {
    if (!verified || !uid) return;
    setConnectionError('');
    setDelayed(false);
    setConnected(false);
    setReady(false);
    let current = true;
    let hasDirectory = false;
    let hasMail = false;
    const timer = window.setTimeout(() => {
      if (current) setDelayed(true);
    }, 12000);
    const check = () => {
      if (hasDirectory && hasMail) {
        window.clearTimeout(timer);
        setDelayed(false);
        setReady(true);
        setConnected(true);
      }
    };
    const fail = (e: unknown) => {
      if (!current) return;
      current = false;
      window.clearTimeout(timer);
      setConnected(false);
      setConnectionError(
        (e as {code?: string})?.code === 'permission-denied'
          ? 'Firebase denied inbox access. Check that messaging is enabled for this database.'
          : dmError(e)
      );
    };
    const stopDirectory = watchDirectory(uid, (entry) => {
      if (!current) return;
      setDirectory(entry);
      hasDirectory = true;
      check();
    }, fail);
    const stopMail = watchMail(uid, (p) => {
      if (!current) return;
      setRecent(p.rows);
      setLatestCursor(p.cursor);
      setMoreRecent(p.more);
      hasMail = true;
      check();
    }, fail);
    return () => {
      current = false;
      window.clearTimeout(timer);
      stopDirectory();
      stopMail();
    };
  }, [uid, verified, retry]);

  // Auto-sync username/avatar changes with directory entry.
  useEffect(() => {
    if (!verified || !user || !directory || !profile.username) return;
    if (directory.username === profile.username && directory.avatarUrl === (profile.avatarUrl || '')) return;
    const key = uid + '|' + profile.username + '|' + (profile.avatarUrl || '');
    if (syncKey.current === key) return;
    syncKey.current = key;
    void enableDirectory(user).catch(() =>
      setError('Your messaging profile could not be synchronized. Save your profile and use Sync identity.')
    );
  }, [directory, user, uid, verified, profile.username, profile.avatarUrl]);

  useEffect(() => {
    if (!open || !ready || !connected || !verified || !uid) return;
    const one = watchDrafts(uid, setDrafts, (e) => setError(dmError(e)));
    const two = watchBlocks(uid, setBlocks, (e) => setError(dmError(e)));
    return () => {
      one();
      two();
    };
  }, [open, uid, verified, ready, connected]);

  useEffect(() => {
    if (openRequest > 0 && verified && ready) setOpen(true);
  }, [openRequest, verified, ready]);

  // Broadcast strictly anonymous mail status (no subject, body, or sender) to Notification Center.
  useEffect(() => {
    if (!verified || !uid || !ready) return;
    const rows = recent.map((m) => ({id: m.id, direction: m.direction, folder: m.folder, read: m.read}));
    window.dispatchEvent(new CustomEvent(DM_UNREAD_EVENT, {detail: {uid, rows}}));
  }, [recent, uid, verified, ready]);

  const all = useMemo(
    () => [...recent, ...older.filter((x) => !recent.some((r) => r.id === x.id))],
    [recent, older]
  );
  const unreadTotal = useMemo(
    () => all.filter((m) => m.direction === 'inbox' && m.folder === 'active' && !m.read).length,
    [all]
  );

  // Build peer-grouped texting conversations.
  const conversations = useMemo<Conversation[]>(() => {
    const relevant = all.filter((m) => {
      if (filter === 'archived') return m.folder === 'archived';
      if (filter === 'trash') return m.folder === 'trash';
      return m.folder === 'active';
    });
    const map = new Map<string, MailItem[]>();
    for (const item of relevant) {
      const list = map.get(item.peerUid) || [];
      list.push(item);
      map.set(item.peerUid, list);
    }
    const list: Conversation[] = [];
    for (const [peerUid, items] of map.entries()) {
      const sorted = [...items].sort((a, b) => millis(a) - millis(b));
      const latest = sorted[sorted.length - 1];
      const unreadCount = sorted.filter((m) => m.direction === 'inbox' && m.folder === 'active' && !m.read).length;
      if (filter === 'unread' && unreadCount === 0) continue;
      list.push({
        peerUid,
        peerName: latest.peerName,
        items: sorted,
        latest,
        unreadCount,
        hasStarred: sorted.some((m) => m.starred),
      });
    }
    return list.sort((a, b) => millis(b.latest) - millis(a.latest));
  }, [all, filter]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.peerUid === selectedPeerUid) || null,
    [conversations, selectedPeerUid]
  );

  const visibleMessages = useMemo(() => {
    if (!activeConversation) return [];
    const items = activeConversation.items;
    return items.length > threadCap ? items.slice(items.length - threadCap) : items;
  }, [activeConversation, threadCap]);

  // Load peer directory entry when opening a conversation.
  useEffect(() => {
    setPeerEntry(null);
    if (!selectedPeerUid || !directory) return;
    let alive = true;
    void getDirectory(selectedPeerUid)
      .then((entry) => {
        if (alive) setPeerEntry(entry);
      })
      .catch(() => {
        /* opted-out peer remains readable historically */
      });
    return () => {
      alive = false;
    };
  }, [selectedPeerUid, directory]);

  // Automatically fetch message bodies for the visible texts in the active conversation.
  useEffect(() => {
    if (!open || !selectedPeerUid || visibleMessages.length === 0) return;
    const toFetch = visibleMessages.filter((m) => !bodyCache[m.id] && !fetchedSet.current.has(m.id));
    if (toFetch.length === 0) return;

    toFetch.forEach((m) => fetchedSet.current.add(m.id));
    setLoadingIds((prev) => {
      const next = {...prev};
      toFetch.forEach((m) => (next[m.id] = true));
      return next;
    });

    let alive = true;
    void Promise.allSettled(
      toFetch.map(async (m) => ({id: m.id, doc: await getMessage(m.id)}))
    ).then((settled) => {
      if (!alive) return;
      const added: Record<string, DirectMessage> = {};
      settled.forEach((r) => {
        if (r.status === 'fulfilled') added[r.value.id] = r.value.doc;
      });
      if (Object.keys(added).length > 0) {
        setBodyCache((prev) => ({...prev, ...added}));
      }
      setLoadingIds((prev) => {
        const next = {...prev};
        toFetch.forEach((m) => delete next[m.id]);
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [open, selectedPeerUid, visibleMessages, bodyCache]);

  // Subscribe to the peer's read receipt, reactions, and typing state for the active open conversation.
  useEffect(() => {
    setPeerLastReadMs(0);
    setThreadReactions([]);
    setPeerTypingMs(0);
    if (!open || !verified || !uid || !selectedPeerUid || uid === selectedPeerUid) return;
    const stopRead = watchDmReadReceipt(uid, selectedPeerUid, setPeerLastReadMs);
    const stopReactions = watchDmReactions(uid, selectedPeerUid, setThreadReactions);
    const stopTyping = watchDmTyping(uid, selectedPeerUid, (ms) => {
      setPeerTypingMs(ms);
      setTypingNow(Date.now());
    });
    return () => {
      stopRead();
      stopReactions();
      stopTyping();
      if (dmTypingClearTimer.current !== null) {
        window.clearTimeout(dmTypingClearTimer.current);
        dmTypingClearTimer.current = null;
      }
      if (lastDmTypingWriteMs.current > 0) {
        lastDmTypingWriteMs.current = 0;
        void clearDmTyping(uid, selectedPeerUid).catch(() => {
          /* Best-effort typing cleanup. */
        });
      }
    };
  }, [open, verified, uid, selectedPeerUid]);

  useEffect(() => {
    if (peerTypingMs <= 0) return;
    const t = window.setInterval(() => setTypingNow(Date.now()), 2000);
    return () => window.clearInterval(t);
  }, [peerTypingMs]);

  // Mark unread incoming texts in the active open thread as read automatically
  // and publish a single timestamp-only read receipt for the sender's double-check indicator.
  useEffect(() => {
    if (!open || !selectedPeerUid || !uid) return;
    const latestIncomingMs = visibleMessages
      .filter((m) => m.direction === 'inbox')
      .reduce((max, m) => Math.max(max, millis(m)), 0);
    if (latestIncomingMs > (receiptWriteMs.current[selectedPeerUid] || 0)) {
      receiptWriteMs.current[selectedPeerUid] = latestIncomingMs;
      void markDmRead(uid, selectedPeerUid).catch(() => {
        /* Read receipt is non-blocking UI feedback. */
      });
    }
    const unreadHere = visibleMessages.filter(
      (m) => m.direction === 'inbox' && m.folder === 'active' && !m.read && !markedReadSet.current.has(m.id)
    );
    if (unreadHere.length === 0) return;
    unreadHere.forEach((m) => markedReadSet.current.add(m.id));
    void Promise.allSettled(unreadHere.map((m) => updateMail(uid, m.id, {read: true}))).then(() => {
      setOlder((prev) =>
        prev.map((x) => (unreadHere.some((u) => u.id === x.id) ? {...x, read: true} : x))
      );
    });
  }, [open, selectedPeerUid, uid, visibleMessages]);

  // Scroll only inside the message list container (never scroll the outer page).
  useEffect(() => {
    if (!selectedPeerUid) {
      prevThreadKey.current = '';
      prevThreadLen.current = 0;
      return;
    }
    const len = visibleMessages.length;
    const el = threadRef.current;
    if (el && (prevThreadKey.current !== selectedPeerUid || len > prevThreadLen.current)) {
      el.scrollTop = el.scrollHeight;
    }
    prevThreadKey.current = selectedPeerUid;
    prevThreadLen.current = len;
  }, [selectedPeerUid, visibleMessages.length]);

  async function run(fn: () => Promise<void>) {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await fn();
    } catch (e) {
      setError(dmError(e));
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  const openChat = (peerUid: string, peerName: string) => {
    setSelectedPeerUid(peerUid);
    setSelectedPeerName(peerName);
    setThreadCap(THREAD_LIMIT);
    setNewChatOpen(false);
    setReportingMsg(null);
    setReason('');
    setActiveMsgActions('');
    setError('');
    setStatus('');
  };

  const refreshInbox = async () => {
    if (!verified || !uid || refreshing) return;
    setRefreshing(true);
    setError('');
    setStatus('');
    try {
      const [dir, p] = await Promise.all([getDirectory(uid), refreshMail(uid)]);
      setDirectory(dir);
      setRecent(p.rows);
      setLatestCursor(p.cursor);
      setMoreRecent(p.more);
      const stamp = new Date().toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
      setLastRefreshed(stamp);
      setStatus('Messages updated at ' + stamp + '.');
    } catch (e) {
      setError(dmError(e));
    } finally {
      setRefreshing(false);
    }
  };

  const loadMoreHistory = () =>
    void run(async () => {
      const cursor = olderCursor || latestCursor;
      if (!cursor) return;
      const p = await olderMail(uid, cursor);
      setOlder((o) => [...o, ...p.rows.filter((x) => !o.some((i) => i.id === x.id))]);
      setOlderCursor(p.cursor);
      setMoreOlder(p.more);
    });

  const search = () =>
    void run(async () => {
      setResults([]);
      setSearched(false);
      const r = await findInvestigators(lookup, uid);
      setResults(r);
      setSearched(true);
    });

  const clearCurrentDmTyping = () => {
    if (dmTypingClearTimer.current !== null) {
      window.clearTimeout(dmTypingClearTimer.current);
      dmTypingClearTimer.current = null;
    }
    if (!uid || !selectedPeerUid || lastDmTypingWriteMs.current === 0) return;
    lastDmTypingWriteMs.current = 0;
    void clearDmTyping(uid, selectedPeerUid).catch(() => {
      /* Non-blocking typing cleanup. */
    });
  };

  const handleTextChange = (nextValue: string) => {
    setText(nextValue);
    if (!uid || !selectedPeerUid || !directory || peerBlocked) return;
    if (!nextValue.trim()) {
      clearCurrentDmTyping();
      return;
    }
    const now = Date.now();
    if (now - lastDmTypingWriteMs.current >= 3500) {
      lastDmTypingWriteMs.current = now;
      void setDmTyping(uid, selectedPeerUid).catch(() => {
        /* Non-blocking typing indicator. */
      });
    }
    if (dmTypingClearTimer.current !== null) window.clearTimeout(dmTypingClearTimer.current);
    dmTypingClearTimer.current = window.setTimeout(() => {
      clearCurrentDmTyping();
    }, 4500);
  };

  const handleToggleDmReaction = (messageId: string, emoji: ReactionEmoji, currentMine: string | null) => {
    if (!uid || !selectedPeerUid) return;
    void toggleDmReaction(uid, selectedPeerUid, messageId, emoji, currentMine).catch(() => {
      /* Reaction toggle is non-blocking UI feedback. */
    });
  };

  const sendText = (overrideBody?: string) =>
    void run(async () => {
      if (!user || !selectedPeerUid) return;
      const isOverride = typeof overrideBody === 'string';
      const trimmed = (isOverride ? overrideBody : text).trim();
      if (!trimmed) return;
      if (cooldownUntil > Date.now()) {
        throw Error('Please wait a moment before sending another message.');
      }
      clearCurrentDmTyping();
      await sendMessage(user, selectedPeerUid, '', trimmed, isOverride ? undefined : draftId);
      if (!isOverride) {
        setText('');
        setDraftId(undefined);
      }
      setCooldownUntil(Date.now() + RATE_LIMIT_MS);
      setClock(Date.now());
    });

  const saveCurrentDraft = () =>
    void run(async () => {
      if (!text.trim() && !selectedPeerUid) return;
      const id = await saveDraft(
        uid,
        {toUid: selectedPeerUid, toName: selectedPeerName, subject: '', body: text},
        draftId
      );
      setDraftId(id);
      setStatus('Draft saved privately to your account.');
    });

  const openDraftItem = (d: Draft) => {
    setFilter('chats');
    if (d.toUid) openChat(d.toUid, d.toName || 'Investigator');
    else setNewChatOpen(true);
    setText(d.body);
    setDraftId(d.id);
  };

  const changeMail = (item: MailItem, changes: Partial<Pick<MailItem, 'folder'|'read'|'starred'>>) =>
    void run(async () => {
      await updateMail(uid, item.id, changes);
      setOlder((o) => o.map((x) => (x.id === item.id ? {...x, ...changes} : x)));
      setRecent((r) => r.map((x) => (x.id === item.id ? {...x, ...changes} : x)));
      setActiveMsgActions('');
      if (changes.folder === 'archived') setStatus('Message archived.');
      else if (changes.folder === 'trash') setStatus('Message moved to Trash.');
      else if (changes.folder === 'active') setStatus('Message restored.');
    });

  const changeThreadFolder = (folder: 'active'|'archived'|'trash') => {
    if (!activeConversation) return;
    const targets = activeConversation.items;
    void run(async () => {
      await Promise.all(targets.map((m) => updateMail(uid, m.id, {folder})));
      const ids = new Set(targets.map((m) => m.id));
      setOlder((o) => o.map((x) => (ids.has(x.id) ? {...x, folder} : x)));
      setRecent((r) => r.map((x) => (ids.has(x.id) ? {...x, folder} : x)));
      if (folder !== 'active' && filter === 'chats') {
        setSelectedPeerUid('');
        setSelectedPeerName('');
      }
      setStatus(
        folder === 'archived'
          ? 'Conversation archived.'
          : folder === 'trash'
          ? 'Conversation moved to Trash.'
          : 'Conversation restored.'
      );
    });
  };

  const toggleDirectory = (enabled: boolean) =>
    void run(async () => {
      if (!user) return;
      if (enabled) {
        if (!consent && !directory) throw Error('Acknowledge the messaging privacy notice first.');
        await enableDirectory(user);
        setStatus('Messaging enabled.');
      } else {
        await disableDirectory(uid);
        setNewChatOpen(false);
        setStatus('Messaging disabled. Your existing messages remain accessible.');
      }
    });

  const peerBlocked = selectedPeerUid ? blocks.some((b) => b.id === selectedPeerUid) : false;

  return (
    <section
      className={
        cockpit
          ? 'rounded-sm border border-[#1E3B4D] bg-gradient-to-br from-[#0B151F] via-[#080F17] to-[#05090E] overflow-hidden'
          : 'rounded-lg border border-[#9B8050]/25 bg-[#15171B] overflow-hidden'
      }
      aria-label="Investigator Messenger"
    >
      {/* Top Banner Header */}
      <div className={`p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b ${cockpit ? 'border-[#163142]' : 'border-[#9B8050]/15'}`}>
        <div className="flex gap-3 items-center min-w-0">
          <span
            className={
              cockpit
                ? 'grid h-10 w-10 place-items-center shrink-0 rounded-[2px] bg-[#04080D] border border-[#25546D] text-[#34D8F8]'
                : 'grid h-10 w-10 place-items-center shrink-0 rounded-md bg-[#8B0000]/25 border border-[#B32632]/35 text-[#E4D5B4]'
            }
          >
            <Mail size={20} />
          </span>
          <div className="min-w-0">
            {cockpit && (
              <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#34D8F8]">
                Direct Comms · Encrypted Relay
              </p>
            )}
            <h3 className={`font-editorial text-2xl ${cockpit ? 'text-[#EAF7FF]' : 'text-[#E4D5B4]'}`}>Investigator Messenger</h3>
            <p className={`text-xs mt-0.5 truncate ${cockpit ? 'font-mono text-[#8FB1C6]' : 'text-white/65'}`}>
              {verified && user?.email
                ? `Messages for ${directory ? `@${directory.username} · ` : ''}${user.email}`
                : 'Direct messages between verified investigators'}
            </p>
          </div>
        </div>
        {verified && ready && connected && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btn}
              disabled={refreshing}
              onClick={() => void refreshInbox()}
              title={lastRefreshed ? 'Last refreshed ' + lastRefreshed : 'Refresh messages from server'}
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              type="button"
              className={primary}
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? 'Close messages' : 'Open messages'}
              {unreadTotal > 0 && (
                <span
                  aria-label={unreadTotal + ' unread messages'}
                  className="ml-1.5 inline-flex items-center gap-1 border-l border-white/25 pl-2 text-xs font-mono tabular-nums text-[#F0E4CC]"
                >
                  <Bell className="inline h-3 w-3" />
                  {unreadTotal}
                  {all.length >= PAGE_SIZE ? '+' : ''}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {!verified && (
        <p className={`p-4 text-sm ${cockpit ? 'font-mono text-[#8FB1C6]' : 'text-[#D8C7A3]/85'}`}>
          Sign in with a verified ChestCo. profile to access your private inbox.
        </p>
      )}

      {verified && !connected && (
        <div className={`p-4 text-sm space-y-2 ${cockpit ? 'font-mono text-[#8FB1C6]' : 'text-[#D8C7A3]/85'}`}>
          <p role="status">
            {connectionError || (delayed ? 'Waiting for Firebase. Check your connection and retry.' : 'Connecting to your messages…')}
          </p>
          {(connectionError || delayed) && (
            <button type="button" className={btn} onClick={() => setRetry((n) => n + 1)}>
              Reconnect
            </button>
          )}
        </div>
      )}

      {verified && ready && connected && open && (
        <div className="p-3 sm:p-5 space-y-3">
          {/* Enable Messaging Gate */}
          {!directory ? (
            <div className={cockpit ? 'rounded-[2px] border border-[#1E3B4D] bg-[#04080D] p-4 space-y-3' : 'rounded-sm border border-[#9B8050]/35 bg-[#08090B]/60 p-4 space-y-3'}>
              <div className="flex gap-2">
                <Shield size={17} className={`shrink-0 mt-0.5 ${cockpit ? 'text-[#34D8F8]' : 'text-[#C0A36A]'}`} />
                <p className="text-xs leading-relaxed text-white/75">{DM_NOTICE}</p>
              </div>
              <h4 className={`font-editorial text-xl ${cockpit ? 'text-[#EAF7FF]' : 'text-[#E4D5B4]'}`}>Enable direct messaging</h4>
              <p className="text-xs leading-relaxed text-white/70">
                Your username and avatar will be discoverable by other enabled, verified members. Your email address is never included in the directory.
              </p>
              {!profile.username && (
                <p className="text-sm text-amber-200">
                  Save a username in your profile above before enabling messaging.
                </p>
              )}
              <label className="flex items-start gap-2 text-sm text-white/80">
                <input
                  className={cockpit ? 'mt-1 accent-[#34D8F8]' : 'mt-1 accent-[#9B8050]'}
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                I understand the privacy and moderation notice.
              </label>
              <button
                type="button"
                className={primary}
                disabled={busy || !consent}
                onClick={() => toggleDirectory(true)}
              >
                Enable messaging
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={cockpit ? 'font-mono text-[#6EE7FF] font-medium' : 'text-[#D8C7A3] font-medium'}>@{directory.username}</span>
              {lastRefreshed && <span className="font-mono text-white/40">· Updated {lastRefreshed}</span>}
              <button
                type="button"
                className={cockpit ? 'font-mono text-[#7EA3B8] hover:text-[#6EE7FF] underline underline-offset-2 ml-1 cursor-pointer' : 'text-white/55 hover:text-[#D8C7A3] underline underline-offset-2 ml-1 cursor-pointer'}
                onClick={() => setShowNotice((v) => !v)}
              >
                Privacy notice
              </button>
              <div className="ml-auto flex flex-wrap gap-1.5">
                <button type="button" className={btn} disabled={busy} onClick={() => toggleDirectory(true)}>
                  Sync identity
                </button>
                <button type="button" className={btn} disabled={busy} onClick={() => toggleDirectory(false)}>
                  Disable
                </button>
              </div>
            </div>
          )}

          {showNotice && directory && (
            <div className={cockpit ? 'rounded-[2px] bg-[#04080D] border border-[#193446] p-3 flex gap-2' : 'rounded-sm bg-[#08090B]/60 border border-[#9B8050]/20 p-3 flex gap-2'}>
              <Shield size={15} className={`shrink-0 mt-0.5 ${cockpit ? 'text-[#34D8F8]' : 'text-[#C0A36A]'}`} />
              <p className="text-xs leading-relaxed text-white/75">{DM_NOTICE}</p>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-sm border border-[#B32632]/45 bg-[#8B0000]/15 px-3 py-2 text-xs text-[#F2A6AC]">
              {error}
            </p>
          )}
          {status && (
            <p role="status" className="text-xs text-[#E4D5B4]">
              {status}
            </p>
          )}

          {/* Main Texting Container (matches LiveChat.tsx aesthetic) */}
          <div className={cockpit ? 'overflow-hidden rounded-[2px] border border-[#1E3B4D] bg-[#04080D] shadow-[0_20px_55px_rgba(0,0,0,.45)] grid grid-cols-1 md:grid-cols-[290px_1fr] min-h-[500px]' : 'overflow-hidden rounded-2xl border border-[#9B8050]/35 bg-[#0D1015] shadow-[0_20px_55px_rgba(0,0,0,.3)] grid grid-cols-1 md:grid-cols-[290px_1fr] min-h-[500px]'}>
            {/* Left Pane: Conversations List */}
            <aside
              className={`border-b md:border-b-0 md:border-r flex flex-col min-w-0 ${
                cockpit ? 'border-[#163142] bg-[#070E15]' : 'border-white/10 bg-[#14171D]'
              } ${
                selectedPeerUid || newChatOpen ? 'hidden md:flex' : 'flex'
              }`}
            >
              <div className={`p-3 border-b flex items-center justify-between gap-2 ${cockpit ? 'border-[#163142] bg-[#0A1520]' : 'border-white/10 bg-[#1B1D23]'}`}>
                <span className={`font-editorial text-xl ${cockpit ? 'text-[#EAF7FF]' : 'text-[#F1E6D1]'}`}>Chats</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Refresh chats"
                    className={
                      cockpit
                        ? 'grid h-9 w-9 place-items-center rounded-[2px] border border-[#25546D] text-[#7CEBFF] hover:bg-[#0D2130] disabled:opacity-40 cursor-pointer'
                        : 'grid h-9 w-9 place-items-center rounded-full border border-[#9B8050]/30 text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-40 cursor-pointer'
                    }
                    disabled={refreshing}
                    onClick={() => void refreshInbox()}
                  >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                  </button>
                  <button
                    type="button"
                    className={
                      cockpit
                        ? 'inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-[#34D8F8] bg-[#0B2A38] hover:bg-[#103D52] px-3 font-mono text-xs font-semibold text-[#EAF7FF] disabled:opacity-40 cursor-pointer'
                        : 'inline-flex h-9 items-center gap-1.5 rounded-full bg-[#B79A68] hover:bg-[#E4C58B] px-3 text-xs font-semibold text-[#141414] disabled:opacity-40 cursor-pointer'
                    }
                    disabled={!directory || busy}
                    onClick={() => {
                      setNewChatOpen(true);
                      setSelectedPeerUid('');
                      setSelectedPeerName('');
                      setLookup('');
                      setResults([]);
                      setSearched(false);
                    }}
                  >
                    <MailPlus size={14} /> New
                  </button>
                </div>
              </div>

              {/* Filter tabs */}
              <div className={`flex gap-1 overflow-x-auto px-2.5 py-2 border-b [scrollbar-width:none] ${cockpit ? 'border-[#132938]' : 'border-white/5'}`}>
                {([
                  ['chats', 'Chats'],
                  ['unread', unreadTotal ? `Unread (${unreadTotal})` : 'Unread'],
                  ['drafts', drafts.length ? `Drafts (${drafts.length})` : 'Drafts'],
                  ['archived', 'Archived'],
                  ['trash', 'Trash'],
                  ['blocked', 'Blocked'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => {
                      setFilter(id);
                      setNewChatOpen(false);
                    }}
                    className={`shrink-0 px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      cockpit
                        ? filter === id
                          ? 'rounded-[2px] font-mono bg-[#0B2A38] border border-[#34D8F8]/60 text-[#EAF7FF]'
                          : 'rounded-[2px] font-mono text-[#7EA3B8] hover:text-[#EAF7FF] hover:bg-[#0D1E2C]'
                        : filter === id
                        ? 'rounded-full bg-[#9B8050]/25 text-[#F1E6D1]'
                        : 'rounded-full text-white/55 hover:text-white/85 hover:bg-white/5'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Conversation list body */}
              <div className="flex-1 overflow-y-auto overscroll-contain max-h-[420px] md:max-h-[520px]">
                {filter === 'drafts' ? (
                  <div className="divide-y divide-white/5 p-2">
                    {!drafts.length && (
                      <p className="p-4 text-center text-xs text-white/50">No saved drafts.</p>
                    )}
                    {drafts.map((d) => (
                      <div key={d.id} className="p-2.5 hover:bg-white/5 rounded-lg space-y-1.5">
                        <button
                          type="button"
                          onClick={() => openDraftItem(d)}
                          className="w-full text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#E4D5B4] truncate">
                              {d.toName ? '@' + d.toName : 'Unsent draft'}
                            </span>
                            <span className="text-[10px] text-white/40">{formatDmDate(d.updatedAt)}</span>
                          </div>
                          <p className="text-xs text-white/65 line-clamp-2 mt-0.5">{d.body || '(Empty)'}</p>
                        </button>
                        <button
                          type="button"
                          className="text-[11px] text-[#D8707A] hover:underline cursor-pointer"
                          onClick={() =>
                            void run(async () => {
                              await deleteDraft(uid, d.id);
                              setStatus('Draft deleted.');
                            })
                          }
                        >
                          Delete draft
                        </button>
                      </div>
                    ))}
                  </div>
                ) : filter === 'blocked' ? (
                  <div className="divide-y divide-white/5 p-2">
                    {!blocks.length && (
                      <p className="p-4 text-center text-xs text-white/50">No blocked investigators.</p>
                    )}
                    {blocks.map((b) => (
                      <div key={b.id} className="flex items-center justify-between gap-2 p-2.5">
                        <span className="text-sm text-white truncate">@{b.peerName}</span>
                        <button
                          type="button"
                          className={btnCls}
                          onClick={() =>
                            void run(async () => {
                              await unblockPeer(uid, b.id);
                              setStatus('Investigator unblocked.');
                            })
                          }
                        >
                          Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {!conversations.length && (
                      <div className="p-6 text-center space-y-2">
                        <MessageCircle size={26} className="mx-auto text-[#B7A27B]/45" />
                        <p className="text-xs text-white/55">
                          {filter === 'unread'
                            ? 'No unread messages.'
                            : filter === 'archived'
                            ? 'No archived conversations.'
                            : filter === 'trash'
                            ? 'Trash is empty.'
                            : 'No conversations yet. Tap New to text an investigator.'}
                        </p>
                      </div>
                    )}
                    {conversations.map((c) => {
                      const active = c.peerUid === selectedPeerUid && !newChatOpen;
                      const previewDoc = bodyCache[c.latest.id];
                      const previewText = previewDoc
                        ? (c.latest.direction === 'sent' ? 'You: ' : '') + previewMessageBody(previewDoc.body)
                        : c.latest.subject
                        ? c.latest.subject
                        : c.latest.direction === 'sent'
                        ? 'You sent a message'
                        : 'Sent you a message';
                      return (
                        <button
                          key={c.peerUid}
                          type="button"
                          onClick={() => openChat(c.peerUid, c.peerName)}
                          className={`w-full text-left flex items-center gap-3 px-3.5 py-3 transition-colors cursor-pointer ${
                            active
                              ? cockpit
                                ? 'bg-[#0B2333] border-l-2 border-[#34D8F8]'
                                : 'bg-[#9B8050]/20 border-l-2 border-[#C0A36A]'
                              : c.unreadCount > 0
                              ? 'bg-[#8B0000]/12 hover:bg-[#9B8050]/10'
                              : 'hover:bg-white/5'
                          }`}
                        >
                          <Avatar name={c.peerName} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-sm truncate ${c.unreadCount > 0 ? (cockpit ? 'font-semibold text-[#EAF7FF]' : 'font-semibold text-[#FFF2D9]') : (cockpit ? 'font-medium text-[#B8D7E8]' : 'font-medium text-[#E4D5B4]')}`}>
                                @{c.peerName}
                              </span>
                              <span className="text-[10px] font-mono text-white/45 shrink-0">
                                {shortTime(c.latest)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <span className="text-xs text-white/55 truncate">
                                {c.hasStarred && <Star className={`inline h-3 w-3 mr-1 ${cockpit ? 'text-[#34D8F8]' : 'text-[#C0A36A]'}`} />}
                                {previewText}
                              </span>
                              {c.unreadCount > 0 && (
                                <span className={`shrink-0 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-mono font-semibold grid place-items-center tabular-nums ${cockpit ? 'bg-[#DC2626]' : 'bg-[#B32632]'}`}>
                                  {c.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                    {(olderCursor ? moreOlder : moreRecent) && (
                      <div className="p-2.5 text-center">
                        <button type="button" className={btnCls + ' w-full'} disabled={busy} onClick={loadMoreHistory}>
                          Load older messages
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </aside>

            {/* Right Pane: New Chat Picker OR Live Texting Thread */}
            <div
              className={`flex flex-col min-w-0 min-h-[460px] ${
                !selectedPeerUid && !newChatOpen ? 'hidden md:flex' : 'flex'
              }`}
            >
              {newChatOpen ? (
                <div className={`flex-1 flex flex-col ${cockpit ? 'bg-[radial-gradient(ellipse_at_top,#0C1D2B_0%,#071018_58%,#04080D_100%)]' : 'bg-[radial-gradient(ellipse_at_top,#202129_0%,#101217_58%,#0C0E12_100%)]'}`}>
                  <div className={`flex items-center gap-3 border-b px-4 py-3 ${cockpit ? 'border-[#163142] bg-[#0A1520]' : 'border-white/10 bg-[#1B1D23]'}`}>
                    <button
                      type="button"
                      className={`md:hidden grid h-9 w-9 place-items-center rounded-full hover:bg-white/10 cursor-pointer ${cockpit ? 'text-[#7CEBFF]' : 'text-[#D8C7A3]'}`}
                      aria-label="Back to chats"
                      onClick={() => setNewChatOpen(false)}
                    >
                      <ArrowLeft size={18} />
                    </button>
                    <h4 className={`font-editorial text-xl flex-1 ${cockpit ? 'text-[#EAF7FF]' : 'text-[#F1E6D1]'}`}>Start a new chat</h4>
                    <button
                      type="button"
                      className="grid h-9 w-9 place-items-center rounded-full text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
                      aria-label="Close new chat"
                      onClick={() => setNewChatOpen(false)}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <div className="p-4 sm:p-5 space-y-4">
                    <label className="block text-xs text-white/75" htmlFor="dm-search">
                      Find a verified investigator by username
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="dm-search"
                        className={fieldInput}
                        type="search"
                        placeholder="Search username (min 2 chars)…"
                        value={lookup}
                        maxLength={32}
                        onChange={(e) => setLookup(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (!busy && directory) search();
                          }
                        }}
                      />
                      <button type="button" className={primary} onClick={search} disabled={busy || !directory}>
                        <Search size={15} />
                        <span className="sr-only sm:not-sr-only">Search</span>
                      </button>
                    </div>
                    {searched && !results.length && (
                      <p className="text-xs text-white/55">No matching enabled investigators found.</p>
                    )}
                    <div className="space-y-2">
                      {results.map((r) => (
                        <button
                          key={r.uid}
                          type="button"
                          onClick={() => openChat(r.uid, r.username)}
                          className={
                            cockpit
                              ? 'w-full flex items-center gap-3 p-3 rounded-[2px] border border-[#1E3B4D] bg-[#0A131C] hover:border-[#34D8F8] text-left transition-colors cursor-pointer'
                              : 'w-full flex items-center gap-3 p-3 rounded-xl border border-[#9B8050]/25 bg-[#15171B] hover:border-[#C0A36A]/60 text-left transition-colors cursor-pointer'
                          }
                        >
                          <Avatar entry={r} name={r.username} />
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-medium truncate ${cockpit ? 'text-[#EAF7FF]' : 'text-[#E4D5B4]'}`}>@{r.username}</p>
                            <p className={`text-[11px] ${cockpit ? 'font-mono text-[#6EE7FF]' : 'text-[#C0A36A]'}`}>
                              {r.lead ? 'Lead Investigator · Administrator' : 'Verified Investigator'}
                              {r.badges?.length ? ' · ' + r.badges.join(' · ') : ''}
                            </p>
                          </div>
                          <span className={`text-xs ${cockpit ? 'font-mono text-[#7CEBFF]' : 'text-[#D8C7A3]'}`}>Message →</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : !selectedPeerUid ? (
                <div className={`flex-1 grid place-items-center p-8 text-center ${cockpit ? 'bg-[radial-gradient(ellipse_at_top,#0C1D2B_0%,#071018_58%,#04080D_100%)]' : 'bg-[radial-gradient(ellipse_at_top,#202129_0%,#101217_58%,#0C0E12_100%)]'}`}>
                  <div className="space-y-3 max-w-xs">
                    <MessageCircle size={36} className={`mx-auto ${cockpit ? 'text-[#34D8F8]/55' : 'text-[#B7A27B]/55'}`} />
                    <h4 className={`font-editorial text-2xl ${cockpit ? 'text-[#EAF7FF]' : 'text-[#E4D5B4]'}`}>Your Messages</h4>
                    <p className={`text-xs leading-relaxed ${cockpit ? 'font-mono text-[#7EA3B8]' : 'text-white/55'}`}>
                      Pick a conversation on the left or start a new chat to text with another verified investigator.
                    </p>
                    {directory && (
                      <button
                        type="button"
                        className={primary}
                        onClick={() => {
                          setNewChatOpen(true);
                          setLookup('');
                          setResults([]);
                          setSearched(false);
                        }}
                      >
                        <MailPlus size={14} /> Start new chat
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Thread Header (matches LiveChat.tsx) */}
                  <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-3 sm:px-4 ${cockpit ? 'border-[#163142] bg-[#0A1520]' : 'border-white/10 bg-[#1B1D23]'}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        className="md:hidden grid h-9 w-9 place-items-center rounded-full text-[#D8C7A3] hover:bg-white/10 shrink-0 cursor-pointer"
                        aria-label="Back to chats"
                        onClick={() => {
                          setSelectedPeerUid('');
                          setSelectedPeerName('');
                          setReportingMsg(null);
                        }}
                      >
                        <ArrowLeft size={18} />
                      </button>
                      <Avatar entry={peerEntry} name={activeConversation?.peerName || selectedPeerName} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h4 className="truncate text-base font-semibold text-[#F1E6D1]">
                            @{activeConversation?.peerName || selectedPeerName}
                          </h4>
                          {peerEntry?.lead && (
                            <Shield size={13} className="text-[#F4CC79] shrink-0" aria-label="Lead Investigator" />
                          )}
                        </div>
                        <p className="text-[11px] text-white/50 truncate">
                          {peerEntry?.lead
                            ? 'Lead Investigator · Administrator'
                            : peerEntry
                            ? 'Verified Investigator'
                            : 'Private conversation'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {activeConversation && filter !== 'archived' && filter !== 'trash' && (
                        <button
                          type="button"
                          title="Archive conversation"
                          aria-label="Archive conversation"
                          className="grid h-8 w-8 place-items-center rounded-full text-white/55 hover:bg-white/10 hover:text-[#D8C7A3] cursor-pointer"
                          disabled={busy}
                          onClick={() => changeThreadFolder('archived')}
                        >
                          <Archive size={15} />
                        </button>
                      )}
                      {activeConversation && (filter === 'archived' || filter === 'trash') && (
                        <button
                          type="button"
                          title="Restore conversation"
                          aria-label="Restore conversation"
                          className="grid h-8 w-8 place-items-center rounded-full text-white/55 hover:bg-white/10 hover:text-[#8FB996] cursor-pointer"
                          disabled={busy}
                          onClick={() => changeThreadFolder('active')}
                        >
                          <RotateCcw size={15} />
                        </button>
                      )}
                      {activeConversation && filter !== 'trash' && (
                        <button
                          type="button"
                          title="Move conversation to Trash"
                          aria-label="Move conversation to Trash"
                          className="grid h-8 w-8 place-items-center rounded-full text-white/55 hover:bg-white/10 hover:text-[#D8707A] cursor-pointer"
                          disabled={busy}
                          onClick={() => changeThreadFolder('trash')}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        title={peerBlocked ? 'Investigator blocked' : 'Block investigator'}
                        aria-label={peerBlocked ? 'Investigator blocked' : 'Block investigator'}
                        className={`grid h-8 w-8 place-items-center rounded-full hover:bg-white/10 cursor-pointer ${
                          peerBlocked ? 'text-[#D8707A]' : 'text-white/55 hover:text-[#D8707A]'
                        }`}
                        disabled={busy || peerBlocked}
                        onClick={() =>
                          void run(async () => {
                            await blockPeer(uid, selectedPeerUid, activeConversation?.peerName || selectedPeerName);
                            setStatus('Investigator blocked.');
                          })
                        }
                      >
                        <Ban size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Texting Bubbles Area (matches LiveChat.tsx!) */}
                  <div
                    ref={threadRef}
                    className={`flex-1 h-[min(56dvh,460px)] min-h-[260px] overflow-y-auto overscroll-contain px-3 py-5 sm:px-5 ${
                      cockpit
                        ? 'bg-[radial-gradient(ellipse_at_top,#0C1D2B_0%,#071018_58%,#04080D_100%)]'
                        : 'bg-[radial-gradient(ellipse_at_top,#202129_0%,#101217_58%,#0C0E12_100%)]'
                    }`}
                    role="log"
                    aria-live="polite"
                    aria-label={`Conversation with @${activeConversation?.peerName || selectedPeerName}`}
                  >
                    {activeConversation && activeConversation.items.length > threadCap && (
                      <div className="mb-4 text-center">
                        <button
                          type="button"
                          className="rounded-full border border-[#9B8050]/35 bg-[#15171B] px-3 py-1 text-[11px] text-[#D8C7A3] hover:bg-[#9B8050]/15 cursor-pointer"
                          onClick={() => setThreadCap((n) => n + THREAD_LIMIT)}
                        >
                          Show earlier messages ({activeConversation.items.length - threadCap} more)
                        </button>
                      </div>
                    )}

                    {visibleMessages.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                        <UserRound size={32} className="text-[#B7A27B]/55" />
                        <p className="text-sm text-[#D8C7A3]/70">
                          No messages with @{activeConversation?.peerName || selectedPeerName} yet.
                          <br />
                          Say hello below.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {visibleMessages.map((m, index) => {
                          const mine = m.direction === 'sent';
                          const previous = visibleMessages[index - 1];
                          const dateObj = m.createdAt?.toDate?.();
                          const prevDateObj = previous?.createdAt?.toDate?.();
                          const day = dateObj?.toDateString();
                          const prevDay = prevDateObj?.toDateString();
                          const newDay = day && day !== prevDay;
                          const grouped = previous?.direction === m.direction && day === prevDay;
                          const stamp = dateObj?.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
                          const full = bodyCache[m.id];
                          const loadingBody = loadingIds[m.id];
                          const showTools = activeMsgActions === m.id;
                          return (
                            <React.Fragment key={m.id}>
                              {newDay && (
                                <div className="flex items-center gap-3 py-2" aria-label={day}>
                                  <span className="h-px flex-1 bg-white/10" />
                                  <span className="rounded-full bg-white/10 px-3 py-0.5 text-[11px] text-white/60">
                                    {dateObj!.toLocaleDateString([], {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                    })}
                                  </span>
                                  <span className="h-px flex-1 bg-white/10" />
                                </div>
                              )}
                              <article
                                className={
                                  'group flex items-end gap-2.5 ' +
                                  (mine ? 'flex-row-reverse' : 'flex-row') +
                                  (grouped ? ' -mt-1.5' : '')
                                }
                              >
                                {!grouped ? (
                                  mine ? (
                                    <Avatar
                                      entry={directory}
                                      name={directory?.username || profile.username || 'Me'}
                                      size="sm"
                                    />
                                  ) : (
                                    <Avatar entry={peerEntry} name={m.peerName} size="sm" />
                                  )
                                ) : (
                                  <div className="w-8 shrink-0" />
                                )}
                                <div
                                  className={
                                    'flex max-w-[min(82%,500px)] min-w-0 flex-col ' +
                                    (mine ? 'items-end' : 'items-start')
                                  }
                                >
                                  {!grouped && (
                                    <div
                                      className={
                                        'mb-1 flex items-center gap-1.5 px-1 text-xs ' +
                                        (mine ? 'justify-end' : 'justify-start')
                                      }
                                    >
                                      <strong className={mine ? (cockpit ? 'text-[#6EE7FF]' : 'text-[#E9C98E]') : (cockpit ? 'text-[#9ED8F0]' : 'text-[#D8C7A3]')}>
                                        @{mine ? directory?.username || profile.username || 'you' : m.peerName}
                                      </strong>
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setActiveMsgActions(showTools ? '' : m.id)}
                                    className={
                                      'text-left min-w-0 rounded-2xl px-3.5 py-2.5 shadow-md transition-opacity cursor-pointer ' +
                                      (mine
                                        ? cockpit
                                          ? 'rounded-br-sm border border-[#34D8F8]/45 bg-[#0B2A3A] text-[#EAF7FF]'
                                          : 'rounded-br-sm border border-[#A58B59]/40 bg-[#51402B] text-[#FFF2D9]'
                                        : cockpit
                                        ? 'rounded-bl-sm border border-[#1E3B4D] bg-[#0D1A25] text-[#E6F4FC]'
                                        : 'rounded-bl-sm border border-white/10 bg-[#262A33] text-[#F0F0F2]')
                                    }
                                  >
                                    {full?.subject && (
                                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#D8C7A3] mb-1">
                                        {full.subject}
                                      </p>
                                    )}
                                    {full ? (
                                      <MessageContent body={full.body} />
                                    ) : (
                                      <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                                        {loadingBody ? 'Loading…' : m.subject || 'Message unavailable'}
                                      </p>
                                    )}
                                    <div
                                      className={
                                        'mt-1 flex items-center gap-1.5 text-[10px] ' +
                                        (mine ? 'justify-end text-[#E8D2A7]/70' : 'text-white/45')
                                      }
                                    >
                                      {m.starred && <Star size={10} className="text-[#F4CC79] fill-[#F4CC79]" />}
                                      <time>{stamp || 'Sending…'}</time>
                                      {mine && (
                                        millis(m) > 0 && peerLastReadMs >= millis(m) ? (
                                          <span className="inline-flex items-center text-[#F4CC79]" title="Read" aria-label="Read">
                                            <CheckCheck size={14} strokeWidth={2.2} />
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center text-[#E8D2A7]/65" title="Sent" aria-label="Sent">
                                            <Check size={13} strokeWidth={2.2} />
                                          </span>
                                        )
                                      )}
                                    </div>
                                  </button>

                                  <MessageReactions
                                    reactions={threadReactions.filter((r) => r.messageId === m.id)}
                                    currentUid={uid}
                                    align={mine ? 'right' : 'left'}
                                    disabled={peerBlocked}
                                    onToggle={(emoji, currentMine) => handleToggleDmReaction(m.id, emoji, currentMine)}
                                  />

                                  {showTools && (
                                    <div className="mt-1 flex flex-wrap items-center gap-1 px-1">
                                      <button
                                        type="button"
                                        className="rounded px-2 py-0.5 text-[11px] text-[#D8C7A3] bg-white/5 hover:bg-white/10 cursor-pointer"
                                        onClick={() => changeMail(m, {starred: !m.starred})}
                                      >
                                        {m.starred ? 'Unstar' : 'Star'}
                                      </button>
                                      <button
                                        type="button"
                                        className="rounded px-2 py-0.5 text-[11px] text-white/70 bg-white/5 hover:bg-white/10 cursor-pointer"
                                        onClick={() =>
                                          changeMail(m, {folder: m.folder === 'trash' ? 'active' : 'trash'})
                                        }
                                      >
                                        {m.folder === 'trash' ? 'Restore' : 'Delete'}
                                      </button>
                                      {!mine && (
                                        <button
                                          type="button"
                                          className="rounded px-2 py-0.5 text-[11px] text-[#D8707A] bg-white/5 hover:bg-white/10 cursor-pointer"
                                          onClick={() => {
                                            setReportingMsg(m);
                                            setReason('');
                                            setActiveMsgActions('');
                                          }}
                                        >
                                          Report
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </article>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Report Sheet (when reporting a specific message) */}
                  {reportingMsg && (
                    <div className="border-t border-[#B32632]/40 bg-[#1B1316] p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#F2A6AC]">Report message for review</span>
                        <button
                          type="button"
                          className="text-white/60 hover:text-white cursor-pointer"
                          onClick={() => setReportingMsg(null)}
                        >
                          <X size={15} />
                        </button>
                      </div>
                      <textarea
                        className={inputCls}
                        rows={2}
                        maxLength={500}
                        placeholder="Describe why you are reporting this message (5–500 characters)…"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <button
                        type="button"
                        className={primaryCls}
                        disabled={busy || reason.trim().length < 5}
                        onClick={() =>
                          void run(async () => {
                            if (!user) return;
                            await reportMessage(user, reportingMsg.id, reason);
                            setReportingMsg(null);
                            setReason('');
                            setStatus('Report sent for administrator review.');
                          })
                        }
                      >
                        Submit report
                      </button>
                    </div>
                  )}

                  <TypingIndicator
                    names={
                      peerTypingMs > 0 && typingNow - peerTypingMs < 7000
                        ? [activeConversation?.peerName || selectedPeerName]
                        : []
                    }
                  />

                  {/* Bottom Texting Composer (EXACT match to LiveChat.tsx!) */}
                  <form
                    className={`flex items-end gap-2 border-t p-3 sm:p-3.5 ${cockpit ? 'border-[#163142] bg-[#0A1520]' : 'border-white/10 bg-[#1B1D23]'}`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendText();
                    }}
                  >
                    <ChatMediaBar
                      disabled={busy || !directory || peerBlocked}
                      onInsertEmoji={(emoji) => handleTextChange((text + emoji).slice(0, 2000))}
                    />
                    <label className="min-w-0 flex-1">
                      <span className="sr-only">Message @{activeConversation?.peerName || selectedPeerName}</span>
                      <input
                        type="text"
                        className={
                          cockpit
                            ? 'min-h-[46px] w-full rounded-[2px] border border-[#25546D] bg-[#04080D] px-4 py-2.5 text-base text-[#EAF7FF] outline-none placeholder:text-[#5B8196] focus:border-[#34D8F8] disabled:opacity-50'
                            : 'min-h-[46px] w-full rounded-3xl border border-white/15 bg-[#0E1015] px-4 py-2.5 text-base text-[#F0EDE7] outline-none placeholder:text-white/35 focus:border-[#C4A56F] disabled:opacity-50'
                        }
                        maxLength={2000}
                        autoComplete="off"
                        enterKeyHint="send"
                        value={text}
                        onChange={(e) => handleTextChange(e.target.value)}
                        onBlur={clearCurrentDmTyping}
                        placeholder={
                          !directory
                            ? 'Enable messaging to reply…'
                            : peerBlocked
                            ? 'Unblock investigator to send messages'
                            : `Message @${activeConversation?.peerName || selectedPeerName}…`
                        }
                        disabled={!directory || peerBlocked}
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={busy || !directory || peerBlocked || !text.trim() || cooldownSecs > 0}
                      aria-label="Send message"
                      aria-busy={busy}
                      title={cooldownSecs > 0 ? `Wait ${cooldownSecs}s` : 'Send message'}
                      className={
                        cockpit
                          ? 'grid h-11 w-11 shrink-0 place-items-center rounded-[2px] border border-[#34D8F8] bg-[#0B2A38] text-[#EAF7FF] transition hover:bg-[#103D52] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34D8F8] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer'
                          : 'grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#B79A68] text-[#141414] transition hover:bg-[#E4C58B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E6BD63] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer'
                      }
                    >
                      {cooldownSecs > 0 ? <span className="font-mono text-xs">{cooldownSecs}s</span> : <Send size={18} />}
                    </button>
                  </form>
                  <div className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 pb-2.5 pt-1 text-[11px] ${cockpit ? 'border-[#132938] bg-[#0A1520] font-mono text-[#6E92A8]' : 'border-white/5 bg-[#1B1D23] text-white/50'}`}>
                    <span>Texting as @{directory?.username || profile.username}</span>
                    <div className="flex items-center gap-3">
                      {text.trim() && (
                        <button
                          type="button"
                          onClick={saveCurrentDraft}
                          disabled={busy}
                          className={`inline-flex items-center gap-1 hover:underline cursor-pointer ${cockpit ? 'text-[#6EE7FF]' : 'text-[#D8C7A3]'}`}
                        >
                          <FilePenLine size={11} /> Save draft
                        </button>
                      )}
                      <span>Emojis &amp; reactions · 2,000 chars max · 3s cooldown</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

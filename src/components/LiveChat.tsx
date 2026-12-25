import {withMessageQuotaGuard} from '../lib/messageQuotaGuard';
import React, { useEffect, useState, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  deleteDoc,
  setDoc,
  updateDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  signInWithGoogle,
  isVerifiedAdminEmail,
  formatAuthError,
  OperationType,
} from '../lib/firebase';
import { Shield, Send, Trash2, Lock, VolumeX, MessageCircle, Radio, Wifi, Check, CheckCheck } from 'lucide-react';
import { trackVisitor } from '../lib/visitorIntelligence';
import {
  ChatMediaBar,
  MessageContent,
  MessageReactions,
  TypingIndicator,
  type ReactionEmoji,
  type ReactionRecord,
} from './ChatMediaControls';

const rooms = ['general', 'hauntings', 'investigations', 'evidence', 'research'] as const;
type Room = (typeof rooms)[number];
type Profile = { displayName?: string; username?: string; avatarUrl?: string; email?: string };
type Message = {
  id: string;
  uid: string;
  username: string;
  avatarUrl: string;
  lead: boolean;
  body: string;
  createdAt?: Timestamp;
  badges?: string[];
};

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{2,32}$/;
const SAFE_AVATAR_REGEX = /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/;
const RATE_LIMIT_MS = 3000;
const btnCls =
  'rounded border border-[#9B8050]/40 bg-[#101214] px-3 py-2 text-sm text-[#D8C7A3] hover:bg-[#9B8050]/15 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer';
const inputCls =
  'rounded border border-[#9B8050]/45 bg-[#101214] px-3 py-3 text-base text-[#E5E5E5] placeholder:text-[#D8C7A3]/45 focus:outline-none focus:border-[#D8C7A3] disabled:opacity-50 disabled:cursor-not-allowed';

function logChatError(error: unknown, operationType: OperationType, path: string) {
  console.error(
    'Firestore Error: ',
    JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
      operationType,
      path,
      authInfo: {
        userId: auth.currentUser?.uid,
        email: auth.currentUser?.email,
        emailVerified: auth.currentUser?.emailVerified,
        isAnonymous: auth.currentUser?.isAnonymous,
      },
    })
  );
}

function friendlyChatError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  if (code.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
    return 'Permission denied. Make sure your username is saved (2–32 chars), the room is unlocked, and wait 3 seconds between messages.';
  }
  if (code.includes('unavailable') || code.includes('deadline-exceeded')) {
    return 'Live chat is temporarily unreachable. Check your connection and try again.';
  }
  return msg || 'Chat operation failed.';
}

export function LiveChat() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileExists, setProfileExists] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState('');
  const [savingUsername, setSavingUsername] = useState(false);
  const [room, setRoom] = useState<Room>('general');
  const [messages, setMessages] = useState<Message[]>([]);
  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [moderationReady, setModerationReady] = useState(false);
  const [badges, setBadges] = useState<string[]>([]);
  const [clock, setClock] = useState(Date.now());
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [readers, setReaders] = useState<Array<{ uid: string; lastReadMs: number }>>([]);
  const [reactions, setReactions] = useState<ReactionRecord[]>([]);
  const [typers, setTypers] = useState<Array<{ uid: string; username: string; typingMs: number }>>([]);
  const [typingNow, setTypingNow] = useState(Date.now());
  const lastRoomReadSent = useRef<Record<string, number>>({});
  const lastTypingWriteMs = useRef(0);
  const typingClearTimer = useRef<number | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const thread = useRef<HTMLDivElement>(null);

  const lead = isVerifiedAdminEmail(user?.email, user?.emailVerified);
  const uid = user?.emailVerified && !user.isAnonymous ? user.uid : null;
  const rawUsername = typeof profile?.username === 'string' ? profile.username.trim() : '';
  const hasValidUsername = USERNAME_REGEX.test(rawUsername);
  const cooldownSecs = Math.max(0, Math.ceil((cooldownUntil - clock) / 1000));

  useEffect(() => {
    return onAuthStateChanged(auth, (next) => {
      setUser(next);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    const intervalMs = cooldownUntil > Date.now() ? 500 : 30000;
    const timer = window.setInterval(() => setClock(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  // Keep user profile synchronized in real time so username/avatar updates take effect immediately.
  useEffect(() => {
    setProfile(null);
    setProfileExists(false);
    setProfileLoaded(false);
    setBadges([]);
    setError('');
    if (!uid) return;

    let active = true;
    const userPath = `users/${uid}`;
    const unsubscribe = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!active) return;
        setProfileExists(snap.exists());
        setProfile(snap.exists() ? (snap.data() as Profile) : null);
        setProfileLoaded(true);
      },
      (err) => {
        if (!active) return;
        logChatError(err, OperationType.GET, userPath);
        setProfileLoaded(true);
        setError('Unable to load your profile. Please refresh and try again.');
      }
    );

    Promise.all([
      getDocs(query(collection(db, 'users', uid, 'history'), limit(15))),
      getDocs(query(collection(db, 'communityEntries'), where('uid', '==', uid), limit(50))),
    ])
      .then(([h, e]) => {
        if (!active) return;
        const b = ['Archive Initiate'];
        if (h.size >= 10) b.push('Historical Researcher');
        const approved = e.docs.filter(
          (d) => d.data().kind === 'investigation' && d.data().status === 'Approved'
        );
        if (approved.length) b.push('Field Investigator');
        if (approved.some((d) => d.data().reference)) b.push('Evidence Collector');
        setBadges(b);
      })
      .catch(() => {
        // Non-blocking badge calculation
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid]);

  useEffect(() => {
    setMessages([]);
    setConnectionState('connecting');
    setBody('');
    setLocked(false);
    setMuted(false);
    setModerationReady(false);
    if (!uid || !hasValidUsername) return;

    const messagesPath = `chatRooms/${room}/messages`;
    const roomPath = `chatRooms/${room}`;
    const mutePath = `chatMutes/${uid}`;

    const onMessagesError = (err: unknown) => {
      setConnectionState('error');
      logChatError(err, OperationType.LIST, messagesPath);
      setError('Chat messages unavailable. ' + friendlyChatError(err));
    };
    const onRoomError = (err: unknown) => {
      setConnectionState('error');
      setError('Room permissions unavailable. ' + friendlyChatError(err));
      logChatError(err, OperationType.GET, roomPath);
    };
    const onMuteError = (err: unknown) => {
      setConnectionState('error');
      setError('Chat moderation status unavailable. ' + friendlyChatError(err));
      logChatError(err, OperationType.GET, mutePath);
    };

    let messagesReady = false;
    let roomReady = false;
    let muteReady = false;
    const markReady = () => {
      if (messagesReady && roomReady && muteReady) {
        setModerationReady(true);
        setConnectionState('connected');
      }
    };

    const unsubMessages = onSnapshot(
      query(collection(db, 'chatRooms', room, 'messages'), orderBy('createdAt', 'desc'), limit(60)),
      (s) => {
        messagesReady = true;
        markReady();
        setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Message).reverse());
        setError('');
      },
      onMessagesError
    );
    const unsubRoom = onSnapshot(
      doc(db, 'chatRooms', room),
      (s) => { setLocked(s.data()?.locked === true); roomReady = true; markReady(); },
      onRoomError
    );
    const unsubMute = onSnapshot(
      doc(db, 'chatMutes', uid),
      (s) => { setMuted(s.exists()); muteReady = true; markReady(); },
      onMuteError
    );

    return () => {
      unsubMessages();
      unsubRoom();
      unsubMute();
    };
  }, [uid, hasValidUsername, room]);

  // Listen to compact timestamp-only read receipts for the active room.
  useEffect(() => {
    setReaders([]);
    if (!uid || !hasValidUsername) return;
    const unsubReaders = onSnapshot(
      query(collection(db, 'chatReadReceipts', room, 'readers'), limit(50)),
      (snap) => {
        setReaders(
          snap.docs.map((d) => {
            const ts = d.data().lastReadAt as Timestamp | undefined;
            return {
              uid: d.id,
              lastReadMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0,
            };
          })
        );
      },
      () => {
        /* Read receipts are optional UI feedback. */
      }
    );
    return () => unsubReaders();
  }, [uid, hasValidUsername, room]);

  // Publish this user's read position once when viewing newer messages from others.
  useEffect(() => {
    if (!uid || !hasValidUsername || connectionState !== 'connected') return;
    const latestOtherMs = messages
      .filter((m) => m.uid !== uid && m.createdAt && typeof m.createdAt.toMillis === 'function')
      .reduce((max, m) => Math.max(max, m.createdAt!.toMillis()), 0);
    if (latestOtherMs > (lastRoomReadSent.current[room] || 0)) {
      lastRoomReadSent.current[room] = latestOtherMs;
      void setDoc(doc(db, 'chatReadReceipts', room, 'readers', uid), {
        uid,
        lastReadAt: serverTimestamp(),
      }).catch(() => {
        /* Read receipts are non-blocking UI feedback. */
      });
    }
  }, [uid, hasValidUsername, room, connectionState, messages]);

  // Listen to emoji reactions for messages in the active room.
  useEffect(() => {
    setReactions([]);
    if (!uid || !hasValidUsername) return;
    const unsubReactions = onSnapshot(
      query(collection(db, 'chatRooms', room, 'reactions'), limit(200)),
      (snap) => {
        setReactions(
          snap.docs.map((d) => ({
            id: d.id,
            messageId: String(d.data().messageId || ''),
            uid: String(d.data().uid || ''),
            emoji: String(d.data().emoji || ''),
          }))
        );
      },
      () => {
        /* Reactions are optional UI feedback. */
      }
    );
    return () => unsubReactions();
  }, [uid, hasValidUsername, room]);

  // Listen to active typing indicators in the room.
  useEffect(() => {
    setTypers([]);
    if (!uid || !hasValidUsername) return;
    const unsubTypers = onSnapshot(
      query(collection(db, 'chatTyping', room, 'users'), limit(30)),
      (snap) => {
        setTypers(
          snap.docs.map((d) => {
            const ts = d.data().typingAt as Timestamp | undefined;
            return {
              uid: d.id,
              username: String(d.data().username || ''),
              typingMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0,
            };
          })
        );
        setTypingNow(Date.now());
      },
      () => {
        /* Typing indicators are optional UI feedback. */
      }
    );
    return () => {
      unsubTypers();
      if (typingClearTimer.current !== null) {
        window.clearTimeout(typingClearTimer.current);
        typingClearTimer.current = null;
      }
      if (lastTypingWriteMs.current > 0) {
        lastTypingWriteMs.current = 0;
        void deleteDoc(doc(db, 'chatTyping', room, 'users', uid)).catch(() => {
          /* Best-effort cleanup on room switch/unmount. */
        });
      }
    };
  }, [uid, hasValidUsername, room]);

  // Expire stale typing indicators locally every 2s while anyone is listed.
  useEffect(() => {
    if (typers.length === 0) return;
    const t = window.setInterval(() => setTypingNow(Date.now()), 2000);
    return () => window.clearInterval(t);
  }, [typers.length]);

  useEffect(() => {
    const element = thread.current;
    if (!element) return;
    const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (distanceFromBottom < 220 || messages.length === 0) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages.length, room]);

  async function run(fn: () => Promise<unknown>, operationType = OperationType.WRITE, path = `chatRooms/${room}`) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      logChatError(e, operationType, path);
      setError(friendlyChatError(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignIn() {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(formatAuthError(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!uid || !user) return;
    const cleaned = usernameDraft.trim().replace(/^@+/, '');
    if (!USERNAME_REGEX.test(cleaned)) {
      setError('Username must be 2–32 characters using only letters, numbers, dots, underscores, or hyphens.');
      return;
    }

    setSavingUsername(true);
    setError('');
    const userPath = `users/${uid}`;
    try {
      const ref = doc(db, 'users', uid);
      if (profileExists) {
        const displayName = (profile?.displayName || user.displayName || cleaned).slice(0, 120);
        await updateDoc(ref, {
          username: cleaned,
          displayName,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          uid,
          email: (user.email || '').slice(0, 254),
          displayName: (user.displayName || cleaned).slice(0, 120),
          username: cleaned,
          avatarUrl: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setUsernameDraft('');
    } catch (err) {
      logChatError(err, OperationType.WRITE, userPath);
      setError('Could not save username. ' + friendlyChatError(err));
    } finally {
      setSavingUsername(false);
    }
  }

  function clearRoomTyping() {
    if (typingClearTimer.current !== null) {
      window.clearTimeout(typingClearTimer.current);
      typingClearTimer.current = null;
    }
    if (!uid || lastTypingWriteMs.current === 0) return;
    lastTypingWriteMs.current = 0;
    void deleteDoc(doc(db, 'chatTyping', room, 'users', uid)).catch(() => {
      /* Non-blocking typing cleanup. */
    });
  }

  function handleBodyChange(nextValue: string) {
    setBody(nextValue);
    if (!uid || !hasValidUsername || locked || muted || connectionState !== 'connected') return;
    if (!nextValue.trim()) {
      clearRoomTyping();
      return;
    }
    const now = Date.now();
    if (now - lastTypingWriteMs.current >= 3500) {
      lastTypingWriteMs.current = now;
      void setDoc(doc(db, 'chatTyping', room, 'users', uid), {
        uid,
        username: rawUsername,
        typingAt: serverTimestamp(),
      }).catch(() => {
        /* Non-blocking typing indicator. */
      });
    }
    if (typingClearTimer.current !== null) window.clearTimeout(typingClearTimer.current);
    typingClearTimer.current = window.setTimeout(() => {
      clearRoomTyping();
    }, 4500);
  }

  async function toggleReaction(messageId: string, emoji: ReactionEmoji, currentMine: string | null) {
    if (!uid || !hasValidUsername || muted || connectionState !== 'connected') return;
    const ref = doc(db, 'chatRooms', room, 'reactions', `${messageId}_${uid}`);
    try {
      if (currentMine === emoji) {
        await deleteDoc(ref);
      } else {
        await setDoc(ref, {
          messageId,
          uid,
          emoji,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      /* Reaction toggle is non-blocking UI feedback. */
    }
  }

  async function send(overrideBody?: string) {
    const isOverride = typeof overrideBody === 'string';
    const trimmed = (isOverride ? overrideBody : body).trim();
    if (!uid || !hasValidUsername || !trimmed || locked || muted || connectionState !== 'connected' || !moderationReady) return;
    if (Date.now() < cooldownUntil) {
      setError(`Please wait ${Math.ceil((cooldownUntil - Date.now()) / 1000)}s before sending another message.`);
      return;
    }
    clearRoomTyping();
    const avatarUrl = typeof profile?.avatarUrl === 'string' ? profile.avatarUrl : '';
    const batch = writeBatch(db);
    batch.set(doc(collection(db, 'chatRooms', room, 'messages')), {
      uid,
      username: rawUsername,
      avatarUrl,
      lead,
      body: trimmed,
      createdAt: serverTimestamp(),
      badges,
    });
    batch.set(doc(db, 'chatRate', uid), { lastAt: serverTimestamp() });
    await withMessageQuotaGuard(async()=>{await batch.commit();});
    trackVisitor('eng_chat_message');
    if (!isOverride) {
      setBody((current) => current === trimmed ? '' : current);
    }
    setCooldownUntil(Date.now() + RATE_LIMIT_MS);
    setClock(Date.now());
  }

  async function purge() {
    const cutoff = Timestamp.fromMillis(Date.now() - 86400000);
    const old = await getDocs(
      query(collection(db, 'chatRooms', room, 'messages'), where('createdAt', '<', cutoff), limit(400))
    );
    const batch = writeBatch(db);
    old.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  const visibleMessages = messages.filter(
    (m) => !m.createdAt || m.createdAt.toMillis() > clock - 86400000
  );
  const activeTypers = typers
    .filter((t) => t.uid !== uid && t.username && t.typingMs > 0 && typingNow - t.typingMs < 7000)
    .map((t) => t.username);

  return (
    <section className="space-y-5 pb-8" aria-label="ChestCo. After Dark Live Chat">
      {/* ================= ATMOSPHERIC DISPATCH STUDIO HERO ================= */}
      <header className="relative overflow-hidden rounded-sm border border-[#9B8050]/35 bg-[#0D0F14]">
        <img
          src={`${import.meta.env.BASE_URL}assets/live-chat-backdrop.jpg`}
          alt="Late-night Pennsylvania stone dispatch desk with shortwave radio and field logbook"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#08090B]/95 via-[#08090B]/82 to-[#08090B]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090B] via-transparent to-[#08090B]/40" />

        <div className="relative z-10 p-6 sm:p-9 lg:p-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-mono tracking-[0.2em] uppercase text-[#D8C7A3] flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-[#B32632] shrink-0" />
              Real-Time Community Dispatch · Chester County
            </p>
            {uid && hasValidUsername && (
              <span className="text-xs font-mono text-[#D8C7A3] tabular-nums">
                Active Room: <strong className="text-[#F5EFE3] capitalize">#{room}</strong> ·{' '}
                <span className={connectionState === 'connected' ? 'text-[#7AC79C]' : 'text-[#E6BD63]'}>
                  {connectionState === 'connected' ? 'Connected' : connectionState === 'error' ? 'Offline' : 'Connecting'}
                </span>
              </span>
            )}
          </div>

          <div className="space-y-2 max-w-2xl">
            <h2 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#F5EFE3] leading-[1.06]">
              LIVE! Chat
            </h2>
            <p className="text-sm sm:text-base text-[#E5E5E5]/85 leading-relaxed">
              Verified investigator profiles only. Messages are linked to your account ID and stay visible for 24 hours; administrators can moderate rooms or purge older records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs font-mono text-[#D8C7A3] tabular-nums">
            <span>{rooms.length} Topic Channels</span>
            <span className="text-[#9B8050]">·</span>
            <span>24-Hour Rolling Log</span>
            <span className="text-[#9B8050]">·</span>
            <span>Live Reactions &amp; Read Receipts</span>
          </div>
        </div>
      </header>

      {!authReady ? (
        <p role="status" className="text-sm text-[#D8C7A3]/75">Checking sign-in status…</p>
      ) : !uid ? (
        <div className="rounded-sm border border-[#9B8050]/30 bg-[#12141A] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-editorial text-2xl text-[#F5EFE3]">Sign in to join the dispatch rooms</h3>
            <p className="text-xs text-[#E5E5E5]/70">
              Verified Google accounts keep live channels spam-free and preserve your investigator handle.
            </p>
          </div>
          <button
            type="button"
            className="min-h-[44px] px-5 py-2.5 bg-[#8B0000] hover:bg-[#B32632] border border-[#B32632] text-xs font-mono uppercase tracking-wider text-white rounded-sm cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50"
            disabled={busy}
            onClick={handleSignIn}
          >
            Sign in with Google
          </button>
        </div>
      ) : !profileLoaded ? (
        <p role="status" className="text-sm text-[#D8C7A3]/75">Loading your chat profile…</p>
      ) : !hasValidUsername ? (
        <form
          onSubmit={handleSaveUsername}
          className="rounded-lg border border-[#9B8050]/35 bg-[#15171B] p-4 space-y-3 max-w-md"
        >
          <div>
            <h3 className="text-lg font-editorial text-[#E5E5E5]">Set a username to join chat</h3>
            <p className="text-xs text-[#D8C7A3]/75 mt-1">
              Use 2–32 characters (letters, numbers, dots, underscores, or hyphens). This also updates your ChestCo. profile.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={usernameDraft}
              onChange={(e) => setUsernameDraft(e.target.value)}
              placeholder="e.g. chesco_watcher"
              maxLength={32}
              autoComplete="username"
              className={inputCls + ' flex-1 min-w-0'}
              aria-label="Choose a chat username"
              aria-invalid={Boolean(error && !hasValidUsername)}
            />
            <button
              type="submit"
              disabled={savingUsername || !usernameDraft.trim()}
              className={btnCls + ' min-h-[44px] whitespace-nowrap'}
            >
              {savingUsername ? 'Saving…' : 'Save & Enter'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <nav className="flex gap-2 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin]" aria-label="Chat rooms">
            {rooms.map((r) => {
              const active = room === r;
              return (
                <button
                  key={r}
                  type="button"
                  className={
                    'capitalize min-h-[44px] px-4 py-2 rounded-sm border text-xs font-mono shrink-0 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E6BD63] ' +
                    (active
                      ? 'bg-[#8B0000] border-[#B32632] text-white'
                      : 'bg-[#12141A] border-[#9B8050]/30 text-[#D8C7A3] hover:text-[#F5EFE3] hover:border-[#C0A36A]/60')
                  }
                  aria-pressed={active}
                  onClick={() => {
                    setError('');
                    setRoom(r);
                  }}
                >
                  #{r}
                </button>
              );
            })}
          </nav>

          {lead && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#C0A36A] inline-flex items-center gap-1.5 mr-1">
                <Shield size={16} /> Lead Investigator · ADMIN
              </span>
              <button
                type="button"
                className={btnCls}
                disabled={busy}
                onClick={() =>
                  run(() => setDoc(doc(db, 'chatRooms', room), { locked: !locked }), OperationType.UPDATE, `chatRooms/${room}`)
                }
              >
                {locked ? 'Unlock' : 'Lock'} room
              </button>
              <button
                type="button"
                className={btnCls}
                disabled={busy}
                onClick={() => run(purge, OperationType.DELETE, `chatRooms/${room}/messages`)}
              >
                Purge messages older than 24h
              </button>
            </div>
          )}

          <div className="overflow-hidden rounded-sm border border-[#9B8050]/35 bg-[#0C0E13] shadow-[0_24px_60px_rgba(0,0,0,0.55)]">
            <div className="flex items-center justify-between gap-3 border-b border-[#9B8050]/20 bg-[#141720] px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-sm border border-[#9B8050]/40 bg-[#1F1A14] text-[#E4D5B4]"><MessageCircle size={19}/></div>
                <div className="min-w-0">
                  <h3 className="truncate font-editorial text-xl capitalize text-[#F5EFE3] leading-tight">#{room}</h3>
                  <p role="status" className="flex items-center gap-1.5 text-xs font-mono text-[#D8C7A3]/70"><Wifi size={12} className={connectionState === 'connected' ? 'text-[#7AC79C]' : 'text-[#E6BD63]'}/> {connectionState === 'connected' ? 'Live room' : connectionState === 'error' ? 'Connection unavailable' : 'Connecting…'} · {visibleMessages.length} recent messages</p>
                </div>
              </div>
              <span className={'shrink-0 rounded-sm border px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider '+(locked?'border-amber-500/40 bg-amber-950/60 text-amber-200':'border-[#7AC79C]/40 bg-[#11241B] text-[#7AC79C]')}>{locked?'Locked':'Live'}</span>
            </div>
            <div
              ref={thread}
              className="h-[min(62dvh,650px)] min-h-[260px] overflow-y-auto overscroll-contain bg-[radial-gradient(ellipse_at_top,#202129_0%,#101217_58%,#0C0E12_100%)] px-3 py-5 sm:px-6"
              role="log"
              aria-live="polite"
              aria-label={`Messages in #${room}`}
            >
              {visibleMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                  <MessageCircle size={32} className="text-[#B7A27B]/60"/>
                  <p className="text-sm text-[#D8C7A3]/70">No recent messages in #{room}.<br/>Start the conversation.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleMessages.map((m, index) => {
                    const mine = m.uid === uid;
                    const previous = visibleMessages[index - 1];
                    const day = m.createdAt?.toDate().toDateString();
                    const previousDay = previous?.createdAt?.toDate().toDateString();
                    const newDay = day && day !== previousDay;
                    const grouped = previous?.uid === m.uid && day === previousDay;
                    const stamp = m.createdAt?.toDate().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
                    return <React.Fragment key={m.id}>
                      {newDay && <div className="flex items-center gap-3 py-3" aria-label={day}><span className="h-px flex-1 bg-white/10"/><span className="rounded-full bg-white/10 px-3 py-1 text-[11px] text-white/60">{new Date(m.createdAt!.toMillis()).toLocaleDateString([], {month:'short',day:'numeric',year:'numeric'})}</span><span className="h-px flex-1 bg-white/10"/></div>}
                      <article className={'flex items-end gap-2.5 '+(mine?'flex-row-reverse':'flex-row')+(grouped?' mt-1':'')}>
                        {!grouped ? (m.avatarUrl && SAFE_AVATAR_REGEX.test(m.avatarUrl) ? (
                          <img src={m.avatarUrl} referrerPolicy="no-referrer" alt="" className="h-8 w-8 shrink-0 rounded-full border border-white/15 object-cover"/>
                        ) : (
                          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#9B8050]/40 bg-[#30291D] text-xs font-semibold text-[#D8C7A3]">{(m.username||'?').slice(0,1).toUpperCase()}</div>
                        )) : <div className="w-8 shrink-0"/>}
                        <div className={'flex max-w-[min(82%,520px)] min-w-0 flex-col '+(mine?'items-end':'items-start')}>
                          {!grouped && <div className={'mb-1 flex flex-wrap items-center gap-1.5 px-1 text-xs '+(mine?'justify-end':'justify-start')}>
                            <strong className={mine?'text-[#E9C98E]':'text-[#D8C7A3]'}>@{m.username}</strong>
                            {m.lead && <span className="inline-flex items-center gap-1 rounded-full border border-[#D2A34B]/40 bg-[#45331A]/70 px-1.5 py-0.5 text-[10px] text-[#F4CC79]"><Shield size={11}/> Lead Investigator · ADMIN</span>}
                          </div>}
                          <div className={'min-w-0 rounded-2xl px-3.5 py-2.5 shadow-md '+(mine?'rounded-br-sm border border-[#A58B59]/40 bg-[#51402B] text-[#FFF2D9]':'rounded-bl-sm border border-white/10 bg-[#262A33] text-[#F0F0F2]')}>
                            <MessageContent body={m.body} />
                            <div className={'mt-1 flex items-center gap-1.5 text-[10px] '+(mine?'justify-end text-[#E8D2A7]/70':'text-white/45')}>
                              <time>{stamp||'Sending…'}</time>
                              {mine && (() => {
                                const msgMs = m.createdAt && typeof m.createdAt.toMillis === 'function' ? m.createdAt.toMillis() : 0;
                                const readCount = msgMs > 0 ? readers.filter((r) => r.uid !== uid && r.lastReadMs >= msgMs).length : 0;
                                return readCount > 0 ? (
                                  <span
                                    className="inline-flex items-center text-[#F4CC79]"
                                    title={`Read by ${readCount}`}
                                    aria-label={`Read by ${readCount}`}
                                  >
                                    <CheckCheck size={14} strokeWidth={2.2} />
                                  </span>
                                ) : (
                                  <span
                                    className="inline-flex items-center text-[#E8D2A7]/65"
                                    title="Sent"
                                    aria-label="Sent"
                                  >
                                    <Check size={13} strokeWidth={2.2} />
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                          <MessageReactions
                            reactions={reactions.filter((r) => r.messageId === m.id)}
                            currentUid={uid}
                            align={mine ? 'right' : 'left'}
                            disabled={muted || connectionState !== 'connected'}
                            onToggle={(emoji, currentMine) => void toggleReaction(m.id, emoji, currentMine)}
                          />
                          {!grouped && !!m.badges?.length && <p className="mt-1 max-w-full break-words px-1 text-[10px] text-[#C0A36A]">{m.badges.join(' · ')}</p>}
                          {lead && <div className={'mt-1 flex flex-wrap items-center gap-3 px-1 '+(mine?'justify-end':'justify-start')}>
                            <button type="button" aria-label="Delete message" disabled={busy} className="grid min-h-9 min-w-9 place-items-center rounded-full text-white/55 hover:bg-white/10 hover:text-red-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E6BD63] disabled:opacity-40" onClick={()=>run(()=>deleteDoc(doc(db,'chatRooms',room,'messages',m.id)),OperationType.DELETE,`chatRooms/${room}/messages/${m.id}`)}><Trash2 size={14}/></button>
                            {!mine && <><button type="button" disabled={busy} className="min-h-9 rounded-lg px-2 text-xs text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E6BD63]" onClick={()=>run(()=>setDoc(doc(db,'chatMutes',m.uid),{muted:true}),OperationType.WRITE,`chatMutes/${m.uid}`)}>Mute</button><button type="button" disabled={busy} className="min-h-9 rounded-lg px-2 text-xs text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E6BD63]" onClick={()=>run(()=>deleteDoc(doc(db,'chatMutes',m.uid)),OperationType.DELETE,`chatMutes/${m.uid}`)}>Unmute</button></>}
                          </div>}
                        </div>
                      </article>
                    </React.Fragment>;
                  })}
                </div>
              )}
              <div ref={bottom}/>
            </div>
            {(locked || muted) && <p className="flex items-center gap-2 border-t border-white/10 px-4 pt-3 text-xs text-[#E6BD63]">{locked?<Lock size={14}/>:<VolumeX size={14}/>} {locked?'This room is locked by an administrator.':'Your account is muted in live chat.'}</p>}
            <TypingIndicator names={activeTypers} />
            <form className="flex items-end gap-2 border-t border-white/10 bg-[#1B1D23] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4" onSubmit={e=>{e.preventDefault();void run(()=>send(),OperationType.CREATE,`chatRooms/${room}/messages`);}}>
              <ChatMediaBar
                disabled={busy||locked||muted||!moderationReady||connectionState!=='connected'}
                onInsertEmoji={(emoji)=>handleBodyChange((body+emoji).slice(0,500))}
              />
              <label className="min-w-0 flex-1">
                <span className="sr-only">Message #{room}</span>
                <input type="text" className="min-h-[48px] w-full rounded-3xl border border-white/15 bg-[#0E1015] px-4 py-3 text-base text-[#F0EDE7] outline-none placeholder:text-white/35 focus:border-[#C4A56F] disabled:opacity-50" maxLength={500} autoComplete="off" enterKeyHint="send" value={body} onChange={e=>handleBodyChange(e.target.value)} onBlur={clearRoomTyping} placeholder={locked?'Room locked':muted?'Chat access muted':`Message #${room}…`} disabled={locked||muted} />
              </label>
              <button type="submit" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#B79A68] text-[#141414] transition hover:bg-[#E4C58B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E6BD63] disabled:cursor-not-allowed disabled:opacity-40" disabled={busy||locked||muted||!moderationReady||connectionState!=='connected'||!body.trim()||cooldownSecs>0} aria-label="Send message" aria-busy={busy} title={cooldownSecs>0?`Wait ${cooldownSecs}s`:'Send message'}>{cooldownSecs>0?<span className="font-mono text-xs">{cooldownSecs}s</span>:<Send size={19}/>}</button>
            </form>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-white/5 bg-[#1B1D23] px-4 pb-3 text-[11px] text-white/55"><span>Posting as @{rawUsername}</span><span>Emojis &amp; reactions · 500 chars max · 3s cooldown</span></div>
          </div>
        </>
      )}

      {error && (
        <p role="alert" aria-live="assertive" className="text-sm text-[#f28b82]">
          {error}
        </p>
      )}
    </section>
  );
}

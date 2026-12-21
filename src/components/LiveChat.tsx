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
import { Shield, Send, Trash2, Lock, VolumeX } from 'lucide-react';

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
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [badges, setBadges] = useState<string[]>([]);
  const [clock, setClock] = useState(Date.now());
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const bottom = useRef<HTMLDivElement>(null);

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
    setLocked(false);
    setMuted(false);
    if (!uid || !hasValidUsername) return;

    const messagesPath = `chatRooms/${room}/messages`;
    const roomPath = `chatRooms/${room}`;
    const mutePath = `chatMutes/${uid}`;

    const onMessagesError = (err: unknown) => {
      logChatError(err, OperationType.LIST, messagesPath);
      setError('Chat messages unavailable. ' + friendlyChatError(err));
    };
    const onRoomError = (err: unknown) => {
      logChatError(err, OperationType.GET, roomPath);
    };
    const onMuteError = (err: unknown) => {
      logChatError(err, OperationType.GET, mutePath);
    };

    const unsubMessages = onSnapshot(
      query(collection(db, 'chatRooms', room, 'messages'), orderBy('createdAt', 'desc'), limit(60)),
      (s) => {
        setMessages(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Message).reverse());
        setError('');
      },
      onMessagesError
    );
    const unsubRoom = onSnapshot(
      doc(db, 'chatRooms', room),
      (s) => setLocked(s.data()?.locked === true),
      onRoomError
    );
    const unsubMute = onSnapshot(
      doc(db, 'chatMutes', uid),
      (s) => setMuted(s.exists()),
      onMuteError
    );

    return () => {
      unsubMessages();
      unsubRoom();
      unsubMute();
    };
  }, [uid, hasValidUsername, room]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length, room]);

  async function run(fn: () => Promise<unknown>, operationType = OperationType.WRITE, path = `chatRooms/${room}`) {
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

  async function send() {
    const trimmed = body.trim();
    if (!uid || !hasValidUsername || !trimmed || locked || muted) return;
    if (Date.now() < cooldownUntil) {
      setError(`Please wait ${Math.ceil((cooldownUntil - Date.now()) / 1000)}s before sending another message.`);
      return;
    }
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
    await batch.commit();
    setBody('');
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

  return (
    <section className="space-y-4 pb-6">
      <header className="rounded-lg border border-[#9B8050]/40 bg-gradient-to-br from-[#30291D] to-[#101214] p-5">
        <p className="text-xs tracking-widest text-[#C0A36A]">REAL-TIME COMMUNITY</p>
        <h2 className="text-3xl font-editorial">After Dark Live</h2>
        <p className="text-sm text-[#E5E5E5]/80 mt-1">
          Verified profiles only. Messages are linked to your account ID. Recent messages are visible for 24 hours; administrators can purge older records.
        </p>
      </header>

      {!authReady ? (
        <p className="text-sm text-[#D8C7A3]/75">Checking sign-in status…</p>
      ) : !uid ? (
        <button className={btnCls} disabled={busy} onClick={handleSignIn}>
          Sign in with Google
        </button>
      ) : !profileLoaded ? (
        <p className="text-sm text-[#D8C7A3]/75">Loading your chat profile…</p>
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
          <nav className="flex flex-wrap gap-2" aria-label="Chat rooms">
            {rooms.map((r) => {
              const active = room === r;
              return (
                <button
                  key={r}
                  type="button"
                  className={
                    btnCls +
                    ' capitalize ' +
                    (active ? 'bg-[#9B8050]/25 border-[#D8C7A3] text-[#E5E5E5]' : '')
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

          <div
            className="h-[50dvh] min-h-[260px] overflow-y-auto rounded border border-[#9B8050]/30 bg-[#101214] p-3 space-y-3"
            role="log"
            aria-live="polite"
          >
            {visibleMessages.length === 0 ? (
              <p className="text-sm text-[#D8C7A3]/60 py-6 text-center">
                No recent messages in #{room} yet — start the conversation.
              </p>
            ) : (
              visibleMessages.map((m) => (
                <article key={m.id} className="flex gap-3 border-b border-white/10 pb-3">
                  {m.avatarUrl && SAFE_AVATAR_REGEX.test(m.avatarUrl) ? (
                    <img
                      src={m.avatarUrl}
                      referrerPolicy="no-referrer"
                      alt=""
                      className="w-10 h-10 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-[#30291D] grid place-items-center shrink-0 text-[#D8C7A3]">
                      {(m.username || '?').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <strong className="text-[#D8C7A3]">{m.username}</strong>
                    {m.lead && (
                      <span className="ml-2 text-xs text-[#E6BD63]">
                        <Shield size={14} className="inline -mt-0.5 mr-0.5" /> Lead Investigator · ADMIN
                      </span>
                    )}
                    <p className="text-xs text-gray-400">
                      {m.createdAt?.toDate().toLocaleTimeString()}
                      {m.uid === uid && ' · You'}
                    </p>
                    {m.badges && m.badges.length > 0 && (
                      <p className="text-xs text-[#C0A36A]">{m.badges.join(' · ')}</p>
                    )}
                    <p className="whitespace-pre-wrap break-words text-[#E5E5E5] mt-1">{m.body}</p>
                    {lead && (
                      <div className="flex items-center gap-3 mt-1.5">
                        <button
                          type="button"
                          aria-label="Delete message"
                          className="text-[#D8C7A3]/70 hover:text-[#B32632] cursor-pointer"
                          onClick={() =>
                            run(
                              () => deleteDoc(doc(db, 'chatRooms', room, 'messages', m.id)),
                              OperationType.DELETE,
                              `chatRooms/${room}/messages/${m.id}`
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                        {m.uid !== uid && (
                          <>
                            <button
                              type="button"
                              className="text-xs text-[#D8C7A3]/75 hover:text-[#E5E5E5] cursor-pointer"
                              onClick={() =>
                                run(
                                  () => setDoc(doc(db, 'chatMutes', m.uid), { muted: true }),
                                  OperationType.WRITE,
                                  `chatMutes/${m.uid}`
                                )
                              }
                            >
                              Mute
                            </button>
                            <button
                              type="button"
                              className="text-xs text-[#D8C7A3]/75 hover:text-[#E5E5E5] cursor-pointer"
                              onClick={() =>
                                run(
                                  () => deleteDoc(doc(db, 'chatMutes', m.uid)),
                                  OperationType.DELETE,
                                  `chatMutes/${m.uid}`
                                )
                              }
                            >
                              Unmute
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              ))
            )}
            <div ref={bottom} />
          </div>

          {(locked || muted) && (
            <p className="text-xs text-[#E6BD63] flex items-center gap-1.5">
              {locked ? <Lock size={14} /> : <VolumeX size={14} />}
              {locked
                ? 'This room is currently locked by an administrator.'
                : 'Your account is currently muted in live chat.'}
            </p>
          )}

          <form
            className="flex gap-2 items-center"
            onSubmit={(e) => {
              e.preventDefault();
              void run(send, OperationType.CREATE, `chatRooms/${room}/messages`);
            }}
          >
            <input
              type="text"
              className={inputCls + ' flex-1 min-w-0'}
              maxLength={500}
              autoComplete="off"
              enterKeyHint="send"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                locked
                  ? 'Room locked'
                  : muted
                    ? 'Chat access muted'
                    : `Message #${room} as @${rawUsername}`
              }
              disabled={locked || muted}
              aria-label={`Message #${room}`}
            />
            <button
              type="submit"
              className={btnCls + ' min-h-[48px] px-4 shrink-0'}
              disabled={busy || locked || muted || !body.trim() || cooldownSecs > 0}
              aria-label="Send message"
              title={cooldownSecs > 0 ? `Wait ${cooldownSecs}s` : 'Send message'}
            >
              {cooldownSecs > 0 ? (
                <span className="font-mono text-xs">{cooldownSecs}s</span>
              ) : (
                <Send size={18} />
              )}
            </button>
          </form>
        </>
      )}

      {error && (
        <p role="status" className="text-sm text-[#f28b82]">
          {error}
        </p>
      )}
    </section>
  );
}

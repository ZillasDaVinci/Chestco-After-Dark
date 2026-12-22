import React, { useMemo, useState } from 'react';
import { Image as ImageIcon, Search, Smile, X } from 'lucide-react';

type EmojiItem = { char: string; name: string };
type EmojiCategory = { id: string; label: string; items: EmojiItem[] };

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'spooky',
    label: 'Spooky',
    items: [
      { char: '👻', name: 'ghost spooky haunted spirit' },
      { char: '💀', name: 'skull dead skeleton' },
      { char: '☠️', name: 'skull crossbones danger' },
      { char: '🕯️', name: 'candle light vigil' },
      { char: '🔦', name: 'flashlight search explore' },
      { char: '🦇', name: 'bat night vampire' },
      { char: '🦉', name: 'owl night watch' },
      { char: '🌕', name: 'full moon night' },
      { char: '🌑', name: 'new moon dark' },
      { char: '🌫️', name: 'fog mist eerie' },
      { char: '🏚️', name: 'abandoned house haunted' },
      { char: '🪦', name: 'headstone grave cemetery' },
      { char: '⚰️', name: 'coffin crypt' },
      { char: '🔮', name: 'crystal ball psychic' },
      { char: '🧿', name: 'evil eye protect' },
      { char: '🕸️', name: 'cobweb spider web' },
      { char: '🕷️', name: 'spider creepy' },
      { char: '🎃', name: 'pumpkin halloween jack o lantern' },
      { char: '👁️', name: 'eye watching' },
      { char: '👀', name: 'eyes looking creepy' },
      { char: '🩸', name: 'blood drop' },
      { char: '⚡', name: 'lightning energy emf' },
      { char: '📡', name: 'signal antenna radar' },
      { char: '🎙️', name: 'microphone evp audio record' },
      { char: '📷', name: 'camera photo evidence' },
      { char: '📹', name: 'video camera night vision' },
      { char: '📜', name: 'scroll archive document history' },
      { char: '🗺️', name: 'map location trail' },
      { char: '🧭', name: 'compass direction' },
      { char: '🔍', name: 'magnifying glass search clue' },
      { char: '🗝️', name: 'key old lock secret' },
      { char: '🕰️', name: 'clock antique midnight time' },
      { char: '👣', name: 'footprints steps' },
      { char: '🌲', name: 'forest woods trees dark' },
      { char: '🌉', name: 'bridge night fog' },
      { char: '🔥', name: 'fire flame hot lit' },
    ],
  },
  {
    id: 'reactions',
    label: 'Reactions',
    items: [
      { char: '🔥', name: 'fire lit awesome' },
      { char: '😱', name: 'scream shocked scared omg' },
      { char: '🤯', name: 'mind blown shocked' },
      { char: '😮', name: 'wow surprised open mouth' },
      { char: '🥶', name: 'chills cold freezing goosebumps' },
      { char: '😨', name: 'fear scared anxious' },
      { char: '😳', name: 'flushed shocked embarrassed' },
      { char: '🤔', name: 'thinking curious hmm' },
      { char: '🧐', name: 'inspect monocle investigate' },
      { char: '💯', name: 'hundred true real agree' },
      { char: '👏', name: 'clap applause bravo' },
      { char: '🙌', name: 'celebrate raise hands' },
      { char: '❤️', name: 'heart love red' },
      { char: '🖤', name: 'black heart dark love' },
      { char: '✨', name: 'sparkles magic' },
      { char: '⭐', name: 'star favorite' },
      { char: '🚨', name: 'alert siren warning' },
      { char: '✅', name: 'check yes verified confirmed' },
      { char: '❌', name: 'no cross wrong' },
      { char: '⚠️', name: 'warning caution' },
      { char: '❓', name: 'question mark' },
      { char: '❗', name: 'exclamation urgent' },
      { char: '💀', name: 'skull dead laughing' },
      { char: '🍿', name: 'popcorn watching story' },
    ],
  },
  {
    id: 'faces',
    label: 'Faces',
    items: [
      { char: '😀', name: 'smile happy grin' },
      { char: '😂', name: 'laugh crying funny lol' },
      { char: '🤣', name: 'rofl laughing hard' },
      { char: '😊', name: 'warm smile blush' },
      { char: '😎', name: 'cool sunglasses' },
      { char: '😉', name: 'wink playful' },
      { char: '😇', name: 'angel innocent' },
      { char: '🥰', name: 'love hearts' },
      { char: '😬', name: 'grimace yikes awkward' },
      { char: '😅', name: 'sweat smile nervous' },
      { char: '😐', name: 'neutral poker face' },
      { char: '🤨', name: 'raised eyebrow skeptical' },
      { char: '😒', name: 'unamused side eye' },
      { char: '😔', name: 'sad pensive' },
      { char: '😢', name: 'cry tear sad' },
      { char: '😭', name: 'sob crying loudly' },
      { char: '😡', name: 'angry mad' },
      { char: '🤫', name: 'shh quiet secret' },
      { char: '🫣', name: 'peeking scared eyes' },
      { char: '🫡', name: 'salute respect' },
      { char: '😴', name: 'sleepy tired night' },
      { char: '🤤', name: 'drool' },
      { char: '🤪', name: 'crazy wacky' },
      { char: '🫠', name: 'melting' },
    ],
  },
  {
    id: 'hands',
    label: 'Hands',
    items: [
      { char: '👍', name: 'thumbs up yes good' },
      { char: '👎', name: 'thumbs down no bad' },
      { char: '👋', name: 'wave hello hi bye' },
      { char: '🤝', name: 'handshake deal agree' },
      { char: '🙏', name: 'please thanks pray' },
      { char: '🤞', name: 'fingers crossed luck' },
      { char: '✌️', name: 'peace victory' },
      { char: '🤙', name: 'call me hang loose' },
      { char: '🤘', name: 'rock on' },
      { char: '👌', name: 'ok nice' },
      { char: '🤌', name: 'chef kiss perfect' },
      { char: '☝️', name: 'point up note' },
      { char: '👉', name: 'point right' },
      { char: '👈', name: 'point left' },
      { char: '💪', name: 'strong muscle' },
      { char: '🫡', name: 'salute' },
      { char: '🫶', name: 'heart hands' },
      { char: '✋', name: 'stop hand' },
    ],
  },
  {
    id: 'symbols',
    label: 'Symbols',
    items: [
      { char: '📌', name: 'pin note' },
      { char: '📍', name: 'location pin map' },
      { char: '🔗', name: 'link url' },
      { char: '📝', name: 'notes write report' },
      { char: '📁', name: 'folder case file' },
      { char: '🗂️', name: 'archive files' },
      { char: '⏰', name: 'alarm time' },
      { char: '🌙', name: 'crescent moon night' },
      { char: '☁️', name: 'cloud weather' },
      { char: '🌧️', name: 'rain storm' },
      { char: '⛈️', name: 'thunderstorm' },
      { char: '❄️', name: 'snow cold winter' },
      { char: '🍂', name: 'autumn leaf fall' },
      { char: '☕', name: 'coffee late night' },
      { char: '🎧', name: 'headphones listen audio' },
      { char: '🚗', name: 'car drive road trip' },
      { char: '🏠', name: 'house home' },
      { char: '🏛️', name: 'historic building' },
    ],
  },
];

const ALLOWED_GIF_HOSTS = [
  'giphy.com',
  'media.giphy.com',
  'media0.giphy.com',
  'media1.giphy.com',
  'media2.giphy.com',
  'media3.giphy.com',
  'media4.giphy.com',
  'i.giphy.com',
  'tenor.com',
  'media.tenor.com',
  'media1.tenor.com',
  'c.tenor.com',
  'i.imgur.com',
  'upload.wikimedia.org',
  'static.klipy.com',
  'media.discordapp.net',
];

const GIF_TAG_REGEX = /\[\[gif:(https:\/\/[^\s\]]+)\]\]/gi;
const BARE_GIF_URL_REGEX = /(https:\/\/[^\s<>\]"']+\.(?:gif|webp)(?:\?[^\s<>\]"']*)?)/gi;

export function normalizeGifUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 420) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();

  if (host === 'giphy.com' || host === 'www.giphy.com') {
    const match = parsed.pathname.match(/\/(?:gifs|clips|stickers)\/(?:[^/]+-)?([A-Za-z0-9]{6,32})\/?$/);
    if (match?.[1]) {
      return `https://media.giphy.com/media/${match[1]}/giphy.gif`;
    }
    return null;
  }

  const isTrustedHost = ALLOWED_GIF_HOSTS.some((h) => host === h || host.endsWith('.' + h));
  const looksLikeGifPath = /\.(?:gif|webp)(?:$|\?)/i.test(parsed.pathname + parsed.search);

  if (isTrustedHost) {
    if (host === 'tenor.com' || host === 'www.tenor.com') {
      return null;
    }
    if (looksLikeGifPath || host.startsWith('media') || host === 'i.giphy.com' || host === 'c.tenor.com') {
      return parsed.toString();
    }
  }

  if (looksLikeGifPath) {
    return parsed.toString();
  }

  return null;
}

export function parseMessageMedia(body: string): { text: string; gifs: string[] } {
  const gifs: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: string) => {
    const safe = normalizeGifUrl(candidate);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      gifs.push(safe);
    }
  };

  let remaining = body.replace(GIF_TAG_REGEX, (_, url: string) => {
    add(url);
    return '';
  });

  remaining = remaining.replace(BARE_GIF_URL_REGEX, (url: string) => {
    const safe = normalizeGifUrl(url);
    if (safe) {
      add(safe);
      return '';
    }
    return url;
  });

  return {
    text: remaining.replace(/\n{3,}/g, '\n\n').trim(),
    gifs,
  };
}

export function previewMessageBody(body: string): string {
  const { text, gifs } = parseMessageMedia(body);
  if (gifs.length === 0) return body;
  if (!text) return gifs.length === 1 ? 'GIF' : `${gifs.length} GIFs`;
  return `${text} · GIF`;
}

function GifBubbleImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-xs text-white/65">
        <ImageIcon size={14} className="shrink-0 text-[#C0A36A]" />
        <span>GIF unavailable from host</span>
      </div>
    );
  }

  return (
    <div className="mt-1.5 overflow-hidden rounded-xl border border-white/15 bg-black/40">
      <img
        src={src}
        alt="Shared GIF"
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="block max-h-[260px] w-full max-w-[300px] object-cover"
      />
    </div>
  );
}

export const MessageContent: React.FC<{ body: string; className?: string }> = ({
  body,
  className = 'whitespace-pre-wrap break-words text-[15px] leading-relaxed',
}) => {
  const { text, gifs } = useMemo(() => parseMessageMedia(body), [body]);
  return (
    <div>
      {text && <p className={className}>{text}</p>}
      {gifs.map((src) => (
        <GifBubbleImage key={src} src={src} />
      ))}
    </div>
  );
};

interface ChatMediaBarProps {
  disabled?: boolean;
  onInsertEmoji: (emoji: string) => void;
}

export const ChatMediaBar: React.FC<ChatMediaBarProps> = ({
  disabled = false,
  onInsertEmoji,
}) => {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>('spooky');
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useState<string[]>([]);

  const visibleEmojis = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      const seen = new Set<string>();
      const hits: EmojiItem[] = [];
      for (const cat of EMOJI_CATEGORIES) {
        for (const item of cat.items) {
          if (!seen.has(item.char) && item.name.includes(q)) {
            seen.add(item.char);
            hits.push(item);
          }
        }
      }
      return hits;
    }
    if (category === 'recent') {
      return recent.map((char) => ({ char, name: 'recent' }));
    }
    return EMOJI_CATEGORIES.find((c) => c.id === category)?.items || EMOJI_CATEGORIES[0].items;
  }, [search, category, recent]);

  const keepFocusStill = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
  };

  const toggle = () => {
    setOpen((cur) => !cur);
    setSearch('');
  };

  const pickEmoji = (char: string) => {
    onInsertEmoji(char);
    setRecent((prev) => [char, ...prev.filter((c) => c !== char)].slice(0, 24));
  };

  return (
    <div className="relative flex items-center shrink-0">
      {open && (
        <div
          role="dialog"
          aria-label="Emoji picker"
          className="absolute bottom-full left-0 mb-2.5 z-40 w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#9B8050]/45 bg-[#12141A] shadow-[0_18px_48px_rgba(0,0,0,0.72)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#1B1D23] px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F1E6D1]">
              <Smile size={14} className="text-[#C0A36A]" /> Emojis
            </span>
            <button
              type="button"
              aria-label="Close emoji picker"
              onMouseDown={keepFocusStill}
              onClick={() => setOpen(false)}
              className="grid h-7 w-7 place-items-center rounded-full text-white/55 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          <div className="p-2.5 space-y-2">
            <div className="relative">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search emojis (ghost, fire, laugh)…"
                className="w-full rounded-lg border border-white/10 bg-[#0A0C10] pl-8 pr-2.5 py-1.5 text-sm text-[#E5E5E5] placeholder:text-white/35 focus:outline-none focus:border-[#C4A56F]"
              />
            </div>

            {!search.trim() && (
              <div className="flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]">
                {recent.length > 0 && (
                  <button
                    type="button"
                    onMouseDown={keepFocusStill}
                    onClick={() => setCategory('recent')}
                    className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-mono uppercase tracking-wider cursor-pointer ${
                      category === 'recent'
                        ? 'bg-[#9B8050]/30 text-[#F1E6D1]'
                        : 'text-white/55 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    Recent
                  </button>
                )}
                {EMOJI_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onMouseDown={keepFocusStill}
                    onClick={() => setCategory(cat.id)}
                    className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-mono uppercase tracking-wider cursor-pointer ${
                      category === cat.id
                        ? 'bg-[#9B8050]/30 text-[#F1E6D1]'
                        : 'text-white/55 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-7 gap-1 max-h-[210px] overflow-y-auto overscroll-contain pr-0.5">
              {visibleEmojis.length === 0 ? (
                <p className="col-span-7 py-6 text-center text-xs text-white/45">
                  No matching emojis.
                </p>
              ) : (
                visibleEmojis.map((item) => (
                  <button
                    key={`${category}-${item.char}`}
                    type="button"
                    title={item.name}
                    onMouseDown={keepFocusStill}
                    onClick={() => pickEmoji(item.char)}
                    className="grid h-9 w-9 place-items-center rounded-lg text-xl hover:bg-[#9B8050]/25 active:scale-95 transition cursor-pointer"
                  >
                    {item.char}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={disabled}
        aria-label="Insert emoji"
        aria-expanded={open}
        title="Emojis"
        onMouseDown={keepFocusStill}
        onClick={toggle}
        className={`grid h-10 w-10 place-items-center rounded-full border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          open
            ? 'border-[#C4A56F] bg-[#9B8050]/25 text-[#F1E6D1]'
            : 'border-white/10 bg-[#0E1015] text-[#D8C7A3]/80 hover:border-[#9B8050]/45 hover:text-[#F1E6D1]'
        }`}
      >
        <Smile size={18} />
      </button>
    </div>
  );
};

export const REACTION_EMOJIS = ['👻', '🔥', '😱', '❤️', '👍', '😂', '🕯️'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface ReactionRecord {
  id: string;
  messageId: string;
  uid: string;
  emoji: string;
}

interface MessageReactionsProps {
  reactions: ReactionRecord[];
  currentUid: string | null;
  align: 'left' | 'right';
  disabled?: boolean;
  onToggle: (emoji: ReactionEmoji, currentMine: string | null) => void;
}

export const MessageReactions: React.FC<MessageReactionsProps> = ({
  reactions,
  currentUid,
  align,
  disabled = false,
  onToggle,
}) => {
  const [trayOpen, setTrayOpen] = useState(false);

  const grouped = useMemo(() => {
    const counts = new Map<string, { emoji: string; count: number; mine: boolean }>();
    let myEmoji: string | null = null;
    for (const r of reactions) {
      if (!r.emoji) continue;
      const isMine = Boolean(currentUid && r.uid === currentUid);
      if (isMine) myEmoji = r.emoji;
      const entry = counts.get(r.emoji);
      if (entry) {
        entry.count += 1;
        if (isMine) entry.mine = true;
      } else {
        counts.set(r.emoji, { emoji: r.emoji, count: 1, mine: isMine });
      }
    }
    return { list: [...counts.values()], myEmoji };
  }, [reactions, currentUid]);

  const keepFocusStill = (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault();

  return (
    <div className={`relative mt-1 flex flex-wrap items-center gap-1 px-0.5 ${align === 'right' ? 'justify-end' : 'justify-start'}`}>
      {grouped.list.map((g) => (
        <button
          key={g.emoji}
          type="button"
          disabled={disabled}
          onMouseDown={keepFocusStill}
          onClick={() => {
            if ((REACTION_EMOJIS as readonly string[]).includes(g.emoji)) {
              onToggle(g.emoji as ReactionEmoji, grouped.myEmoji);
            }
          }}
          aria-pressed={g.mine}
          title={g.mine ? 'Remove reaction' : `React with ${g.emoji}`}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors cursor-pointer disabled:opacity-50 ${
            g.mine
              ? 'border-[#D2A34B]/70 bg-[#51402B]/80 text-[#FFF2D9]'
              : 'border-white/10 bg-[#1B1E26]/90 text-white/80 hover:border-[#9B8050]/50'
          }`}
        >
          <span className="leading-none">{g.emoji}</span>
          <span className="font-mono text-[10px] tabular-nums">{g.count}</span>
        </button>
      ))}

      {!disabled && (
        <div className="relative">
          <button
            type="button"
            onMouseDown={keepFocusStill}
            onClick={() => setTrayOpen((v) => !v)}
            aria-label="React to message"
            aria-expanded={trayOpen}
            title="React"
            className={`inline-flex h-6 items-center gap-0.5 rounded-full border px-1.5 text-[11px] transition-colors cursor-pointer ${
              trayOpen
                ? 'border-[#C4A56F]/65 bg-[#9B8050]/25 text-[#F1E6D1]'
                : 'border-white/10 bg-[#151820]/70 text-white/45 hover:border-[#9B8050]/45 hover:text-[#D8C7A3]'
            }`}
          >
            <Smile size={12} />
            <span className="text-[10px] leading-none">+</span>
          </button>

          {trayOpen && (
            <div
              role="menu"
              aria-label="Quick emoji reactions"
              className={`absolute bottom-full mb-1.5 z-30 flex items-center gap-0.5 rounded-full border border-[#9B8050]/50 bg-[#14161D] px-1.5 py-1 shadow-[0_10px_28px_rgba(0,0,0,0.75)] ${
                align === 'right' ? 'right-0' : 'left-0'
              }`}
            >
              {REACTION_EMOJIS.map((emoji) => {
                const active = grouped.myEmoji === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    role="menuitem"
                    onMouseDown={keepFocusStill}
                    onClick={() => {
                      onToggle(emoji, grouped.myEmoji);
                      setTrayOpen(false);
                    }}
                    className={`grid h-7 w-7 place-items-center rounded-full text-base transition-transform hover:scale-125 cursor-pointer ${
                      active ? 'bg-[#9B8050]/35 ring-1 ring-[#D8C7A3]/60' : 'hover:bg-white/10'
                    }`}
                    aria-label={`React with ${emoji}`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const TypingIndicator: React.FC<{ names: string[] }> = ({ names }) => {
  if (names.length === 0) return null;
  const label =
    names.length === 1
      ? `@${names[0]} is typing…`
      : names.length === 2
      ? `@${names[0]} and @${names[1]} are typing…`
      : `@${names[0]}, @${names[1]} and ${names.length - 2} other${names.length - 2 === 1 ? '' : 's'} are typing…`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2 border-t border-white/5 bg-[#151820] px-4 py-1.5 text-[11px] text-[#D8C7A3]/85"
    >
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        <span className="h-1.5 w-1.5 rounded-full bg-[#C0A36A] animate-bounce [animation-delay:0ms]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#C0A36A] animate-bounce [animation-delay:150ms]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#C0A36A] animate-bounce [animation-delay:300ms]" />
      </span>
      <span className="truncate">{label}</span>
    </div>
  );
};



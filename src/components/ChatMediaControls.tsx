import React, { useMemo, useRef, useState } from 'react';
import { ExternalLink, Image as ImageIcon, Search, Send, Smile, X } from 'lucide-react';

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

  // Auto-convert standard GIPHY share page links into direct animated GIF URLs
  // e.g. https://giphy.com/gifs/spooky-ghost-abc123XYZ -> https://media.giphy.com/media/abc123XYZ/giphy.gif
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
    // Require media/direct path for Tenor (page URLs aren't direct images)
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

export function encodeGifMessage(url: string, caption = '', maxLength = 500): string {
  const safe = normalizeGifUrl(url);
  if (!safe) return '';
  const tag = `[[gif:${safe}]]`;
  const cleanCaption = caption.trim();
  if (!cleanCaption) return tag.length <= maxLength ? tag : '';
  const combined = `${cleanCaption}\n${tag}`;
  return combined.length <= maxLength ? combined : tag.length <= maxLength ? tag : '';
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

  // Also upgrade bare direct HTTPS .gif / .webp URLs pasted right into chat text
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
  maxLength: number;
  cooldownSecs: number;
  onInsertEmoji: (emoji: string) => void;
  onSendGif: (encodedMessage: string) => void;
}

export const ChatMediaBar: React.FC<ChatMediaBarProps> = ({
  disabled = false,
  maxLength,
  cooldownSecs,
  onInsertEmoji,
  onSendGif,
}) => {
  const [panel, setPanel] = useState<'none' | 'emoji' | 'gif'>('none');
  const [category, setCategory] = useState<string>('spooky');
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [gifUrl, setGifUrl] = useState('');
  const [gifCaption, setGifCaption] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const normalizedGif = useMemo(() => normalizeGifUrl(gifUrl), [gifUrl]);
  const gifPayload = useMemo(
    () => (normalizedGif ? encodeGifMessage(normalizedGif, gifCaption, maxLength) : ''),
    [normalizedGif, gifCaption, maxLength]
  );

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

  const toggle = (next: 'emoji' | 'gif') => {
    setPanel((cur) => (cur === next ? 'none' : next));
    setSearch('');
    setPreviewFailed(false);
    if (next === 'gif') {
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const pickEmoji = (char: string) => {
    onInsertEmoji(char);
    setRecent((prev) => [char, ...prev.filter((c) => c !== char)].slice(0, 24));
  };

  const submitGif = () => {
    if (!gifPayload || disabled || cooldownSecs > 0) return;
    onSendGif(gifPayload);
    setGifUrl('');
    setGifCaption('');
    setPreviewFailed(false);
    setPanel('none');
  };

  return (
    <div className="relative flex items-center gap-1 shrink-0">
      {panel !== 'none' && (
        <div
          role="dialog"
          aria-label={panel === 'emoji' ? 'Emoji picker' : 'GIF picker'}
          className="absolute bottom-full left-0 mb-2.5 z-40 w-[min(320px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[#9B8050]/45 bg-[#12141A] shadow-[0_18px_48px_rgba(0,0,0,0.72)]"
        >
          {/* Tray header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#1B1D23] px-3 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-pressed={panel === 'emoji'}
                onClick={() => setPanel('emoji')}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                  panel === 'emoji'
                    ? 'bg-[#9B8050]/30 text-[#F1E6D1]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                <Smile size={13} /> Emojis
              </button>
              <button
                type="button"
                aria-pressed={panel === 'gif'}
                onClick={() => setPanel('gif')}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                  panel === 'gif'
                    ? 'bg-[#9B8050]/30 text-[#F1E6D1]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                <ImageIcon size={13} /> GIF
              </button>
            </div>
            <button
              type="button"
              aria-label="Close picker"
              onClick={() => setPanel('none')}
              className="grid h-7 w-7 place-items-center rounded-full text-white/55 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>

          {panel === 'emoji' ? (
            <div className="p-2.5 space-y-2">
              <div className="relative">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search emojis (ghost, fire, laugh)…"
                  className="w-full rounded-lg border border-white/10 bg-[#0A0C10] pl-8 pr-2.5 py-1.5 text-xs text-[#E5E5E5] placeholder:text-white/35 focus:outline-none focus:border-[#C4A56F]"
                />
              </div>

              {!search.trim() && (
                <div className="flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]">
                  {recent.length > 0 && (
                    <button
                      type="button"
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
                      onClick={() => pickEmoji(item.char)}
                      className="grid h-9 w-9 place-items-center rounded-lg text-xl hover:bg-[#9B8050]/25 active:scale-95 transition cursor-pointer"
                    >
                      {item.char}
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="p-3 space-y-2.5">
              <p className="text-[11px] leading-relaxed text-white/65">
                Paste a link from <strong className="text-[#E4D5B4]">GIPHY</strong>, <strong className="text-[#E4D5B4]">Tenor</strong>, <strong className="text-[#E4D5B4]">Imgur</strong>, or any direct <span className="font-mono">.gif</span> link.
              </p>

              <div className="flex gap-2">
                <a
                  href="https://giphy.com/explore/reaction"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[#9B8050]/35 bg-[#0A0C10] px-2.5 py-1 text-[11px] text-[#D8C7A3] hover:border-[#C0A36A] hover:text-[#F1E6D1]"
                >
                  Browse GIPHY <ExternalLink size={11} />
                </a>
                <a
                  href="https://tenor.com/explore"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[#9B8050]/35 bg-[#0A0C10] px-2.5 py-1 text-[11px] text-[#D8C7A3] hover:border-[#C0A36A] hover:text-[#F1E6D1]"
                >
                  Browse Tenor <ExternalLink size={11} />
                </a>
              </div>

              <input
                ref={inputRef}
                type="url"
                value={gifUrl}
                onChange={(e) => {
                  setGifUrl(e.target.value);
                  setPreviewFailed(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    submitGif();
                  }
                }}
                placeholder="https://media.giphy.com/media/…/giphy.gif"
                className="w-full rounded-lg border border-white/15 bg-[#0A0C10] px-3 py-2 text-xs text-[#E5E5E5] placeholder:text-white/35 focus:outline-none focus:border-[#C4A56F]"
              />

              {gifUrl.trim() && !normalizedGif && (
                <p className="text-[11px] text-[#F2A6AC]">
                  Use a direct HTTPS .gif/.webp image URL or a GIPHY share link.
                </p>
              )}

              {normalizedGif && (
                <div className="overflow-hidden rounded-xl border border-[#9B8050]/30 bg-black/50">
                  {previewFailed ? (
                    <p className="p-4 text-center text-xs text-[#F2A6AC]">
                      Couldn&apos;t load preview. Copy the direct GIF image address instead.
                    </p>
                  ) : (
                    <img
                      src={normalizedGif}
                      alt="GIF preview"
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewFailed(true)}
                      className="block max-h-[160px] w-full object-contain bg-black/40"
                    />
                  )}
                </div>
              )}

              <input
                type="text"
                value={gifCaption}
                maxLength={Math.max(40, maxLength - 80)}
                onChange={(e) => setGifCaption(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    submitGif();
                  }
                }}
                placeholder="Optional caption…"
                className="w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-1.5 text-xs text-[#E5E5E5] placeholder:text-white/35 focus:outline-none focus:border-[#C4A56F]"
              />

              <button
                type="button"
                disabled={!gifPayload || previewFailed || disabled || cooldownSecs > 0}
                onClick={submitGif}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#B79A68] hover:bg-[#E4C58B] px-3 py-2 text-xs font-semibold text-[#141414] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Send size={13} />
                {cooldownSecs > 0 ? `Wait ${cooldownSecs}s` : 'Send GIF'}
              </button>
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        disabled={disabled}
        aria-label="Insert emoji"
        aria-expanded={panel === 'emoji'}
        title="Emojis"
        onClick={() => toggle('emoji')}
        className={`grid h-10 w-10 place-items-center rounded-full border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          panel === 'emoji'
            ? 'border-[#C4A56F] bg-[#9B8050]/25 text-[#F1E6D1]'
            : 'border-white/10 bg-[#0E1015] text-[#D8C7A3]/80 hover:border-[#9B8050]/45 hover:text-[#F1E6D1]'
        }`}
      >
        <Smile size={18} />
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-label="Send GIF"
        aria-expanded={panel === 'gif'}
        title="Send GIF"
        onClick={() => toggle('gif')}
        className={`grid h-10 px-2.5 place-items-center rounded-full border font-mono text-[10px] font-bold tracking-wider transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          panel === 'gif'
            ? 'border-[#C4A56F] bg-[#9B8050]/25 text-[#F1E6D1]'
            : 'border-white/10 bg-[#0E1015] text-[#D8C7A3]/80 hover:border-[#9B8050]/45 hover:text-[#F1E6D1]'
        }`}
      >
        GIF
      </button>
    </div>
  );
};

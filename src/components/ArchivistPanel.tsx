import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Globe,
  RotateCcw,
  SquarePen,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CaseFile } from '../types';
import { ARCHIVE_CONSTANTS } from '../data/archiveMedia';
import { NarrateButton, useNarration } from '../lib/narration';
import { apiUrl } from '../lib/assets';

interface ArchivistPanelProps {
  cases: CaseFile[];
  onOpenCase: (caseFile: CaseFile) => void;
  userAvatar?: string;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: Array<{ url: string; title?: string }>;
  timestamp: string;
}

const SUGGESTED_QUESTIONS = [
  {
    title: 'Downingtown Twin Tunnels',
    prompt: 'What is the documented history behind the Downingtown Twin Tunnels?',
  },
  {
    title: 'Haunted Historic Inns',
    prompt: 'Which Chester County inns have published ghost stories?',
  },
  {
    title: 'Cossart Road Legend',
    prompt: 'What facts debunk the Cossart Road “Devil’s Road” legend?',
  },
  {
    title: 'Coatesville Creature (1939)',
    prompt: 'Tell me about the 1939 Coatesville Creature lead.',
  },
];

const AUTO_READ_STORAGE_KEY = 'chestco_archivist_autoread';

// Lightweight XSS-safe formatter for inline **bold**, headings, and bullet lines
function renderInlineBold(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-${i}`} className="font-semibold text-[#F0EAE0]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${i}`}>{part}</React.Fragment>;
  });
}

function FormattedArchivistText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-2 text-[14.5px] sm:text-[15px] text-[#E5E5E5]/92 leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line === '---') {
          return <hr key={idx} className="border-white/10 my-2.5" />;
        }
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-[19px] font-editorial font-medium text-[#D8C7A3] pt-2">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="text-[21px] font-editorial font-medium text-[#D8C7A3] pt-2">
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith('* ') || line.startsWith('- ')) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="text-[#9B8050] mt-2 w-1.5 h-1.5 rounded-full bg-[#9B8050]/80 shrink-0" />
              <p className="flex-1">{renderInlineBold(line.slice(2), `b-${idx}`)}</p>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line, `p-${idx}`)}</p>;
      })}
    </div>
  );
}

export const ArchivistPanel: React.FC<ArchivistPanelProps> = ({ cases, onOpenCase, userAvatar }) => {
  const [question, setQuestion] = useState('');
  const [allowWeb, setAllowWeb] = useState(false);
  const [autoRead, setAutoRead] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AUTO_READ_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedQuery, setLastFailedQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [healthState, setHealthState] = useState<'checking' | 'ready' | 'offline'>('checking');

  const { playText, unlockAudio, setDockMode, stop } = useNarration();
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autoReadRef = useRef(autoRead);

  // Sync ref immediately so async fetch handlers always read the latest toggle state
  useEffect(() => {
    autoReadRef.current = autoRead;
    try {
      window.localStorage.setItem(AUTO_READ_STORAGE_KEY, String(autoRead));
    } catch {
      // Ignore storage denials
    }
  }, [autoRead]);

  // Dock narration player below top header on mobile while inside the chat view
  useEffect(() => {
    setDockMode('chat');
    return () => setDockMode('default');
  }, [setDockMode]);

  // Check backend AI availability on mount
  useEffect(() => {
    let active = true;
    fetch(apiUrl('/api/health'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        setHealthState(data?.aiConfigured ? 'ready' : 'offline');
      })
      .catch(() => {
        if (active) setHealthState('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  // Auto-scroll smoothly when messages update
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, error]);

  // Auto-resize composer textarea cleanly like a modern AI chat box
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [question]);

  const toggleAutoRead = () => {
    const next = !autoReadRef.current;
    autoReadRef.current = next;
    setAutoRead(next);
    if (next) {
      // Direct user tap unlocks persistent audio element for mobile Safari autoplay
      unlockAudio();
    }
  };

  // Smart context selection: compact index of ALL 28 cases + full excerpts for top 6 matching cases
  const buildSmartContext = (query: string) => {
    const tokens = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2);

    const scored = cases
      .map((c) => {
        const haystack = `${c.caseNumber} ${c.title} ${c.municipality} ${c.category} ${c.subcategory} ${c.summary} ${c.alternateNames?.join(' ') || ''}`.toLowerCase();
        let score = 0;
        for (const t of tokens) {
          if (haystack.includes(t)) score += t.length;
        }
        return { c, score };
      })
      .sort((a, b) => b.score - a.score);

    const topCases = scored.filter((s) => s.score > 0).slice(0, 6).map((s) => s.c);
    const chosen = topCases.length > 0 ? topCases : cases.slice(0, 5);

    const indexHeader =
      `ARCHIVE INDEX (${cases.length} published Chester County case files):\n` +
      cases
        .map((c) => `[${c.caseNumber}] ${c.title} — ${c.municipality} (${c.category}, ${c.accessStatus})`)
        .join('\n');

    const detailedExcerpts = chosen
      .map(
        (c) =>
          `\n[${c.caseNumber}] ${c.title} | ${c.municipality} | ${c.category} | Access: ${c.accessStatus}\nSummary: ${c.summary}\nHistorical Facts: ${c.factVsFolklore.historicalFact.join('; ')}\nFolklore: ${c.factVsFolklore.documentedFolklore.join('; ')}\nReported: ${c.factVsFolklore.reportedExperience.join('; ') || 'None'}\nDisputed: ${c.factVsFolklore.disputedClaim.join('; ') || 'None'}\nUnknown: ${c.factVsFolklore.unknown.join('; ') || 'None'}\nAlternatives: ${c.alternativeExplanations.join('; ')}\nSources: ${c.sources.map((s) => `${s.title} (${s.publisher})`).join(' | ')}`
      )
      .join('\n---');

    return `${indexHeader}\n\nRELEVANT DETAILED CASE FILES:${detailedExcerpts}`;
  };

  const askArchivist = async (rawQuery: string, isRetry = false) => {
    const q = rawQuery.trim();
    if (!q || loading) return;

    // MUST run synchronously inside the user's Send / Prompt click gesture for iOS Safari autoplay
    if (autoReadRef.current) {
      unlockAudio();
    }

    setError('');
    setLastFailedQuery('');
    setLoading(true);

    const userMsgId = `u-${Date.now()}`;
    const timeLabel = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

    if (!isRetry) {
      setMessages((prev) => [...prev, { id: userMsgId, role: 'user', text: q, timestamp: timeLabel }]);
      setQuestion('');
    }

    const historyPayload = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 55000);

      const res = await fetch(apiUrl('/api/archivist'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: q,
          archiveContext: buildSmartContext(q),
          allowWebGrounding: allowWeb,
          history: historyPayload,
        }),
      });
      window.clearTimeout(timeoutId);

      const rawText = await res.text();
      let data: { answer?: string; error?: string; citations?: Array<{ url: string; title?: string }> } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('The Archivist AI backend is not connected on this static deployment. All archive dossiers, maps, photos, and device audio still work offline.');
      }

      if (!res.ok) {
        setLastFailedQuery(q);
        setError(data.error || `The Archivist could not answer (status ${res.status}).`);
      } else if (!data.answer) {
        setLastFailedQuery(q);
        setError('The Archivist returned an empty response. Please try rephrasing your question.');
      } else {
        const msgId = `a-${Date.now()}`;
        const replyTime = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            text: data.answer!,
            citations: data.citations || [],
            timestamp: replyTime,
          },
        ]);
        if (autoReadRef.current) {
          void playText(`archivist-${msgId}`, 'The Archivist', data.answer, { isAutoPlay: true });
        }
      }
    } catch (err) {
      setLastFailedQuery(q);
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('The Archivist took too long to respond. Try turning off web search or asking a shorter question.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach the research service. Please check your connection and try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const findMentionedCases = (text: string): CaseFile[] => {
    return cases.filter((c) => text.includes(c.caseNumber));
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard denials
    }
  };

  const handleNewChat = () => {
    stop();
    setMessages([]);
    setError('');
    setLastFailedQuery('');
    textareaRef.current?.focus();
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-118px)] md:h-[calc(100vh-58px)] w-full max-w-3xl mx-auto">
      {/* Clean Compact AI Chat Header */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-2 sm:px-0 py-3 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={ARCHIVE_CONSTANTS.logoPath}
            alt="The Archivist"
            className="w-9 h-9 rounded-full border border-[#9B8050]/45 object-cover shrink-0"
          />
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-editorial font-semibold text-[#E5E5E5] leading-none truncate">
              The Archivist
            </h2>
            <p className="text-xs text-[#9B8050] mt-1 truncate">
              {healthState === 'offline'
                ? 'Research service unavailable'
                : `${cases.length} Chester County dossiers · ${autoRead ? 'Auto-speak on' : 'Facts & folklore separated'}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleAutoRead}
            aria-label={autoRead ? 'Turn off auto-speak' : 'Turn on auto-speak'}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              autoRead
                ? 'bg-[#8B0000]/25 border-[#B32632] text-[#E5E5E5]'
                : 'bg-[#15171B] hover:bg-[#1D2026] border-white/12 text-[#D8C7A3]'
            }`}
          >
            {autoRead ? <Volume2 className="w-3.5 h-3.5 text-[#B32632]" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Auto-Speak {autoRead ? 'On' : 'Off'}</span>
            <span className="sm:hidden">{autoRead ? 'On' : 'Off'}</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Start new chat"
              className="min-h-[38px] min-w-[38px] sm:px-3 bg-[#15171B] hover:bg-[#1D2026] border border-white/12 text-[#D8C7A3] hover:text-[#E5E5E5] rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <SquarePen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline text-xs font-medium">New</span>
            </button>
          )}
        </div>
      </div>

      {healthState === 'offline' && (
        <div className="mt-3 mx-2 sm:mx-0 p-3 bg-[#8B0000]/15 border border-[#B32632]/45 rounded-xl flex items-start gap-2.5 text-xs text-[#E5E5E5]">
          <AlertTriangle className="w-4 h-4 text-[#B32632] shrink-0 mt-0.5" />
          <span>
            The Archivist AI requires the separately hosted <span className="font-mono">server.ts</span> backend (set <span className="font-mono">VITE_API_BASE_URL</span> when ready). All {cases.length} case files, maps, photos, TikTok episodes, citations, and device narration work independently.
          </span>
        </div>
      )}

      {/* Scrollable AI Conversation Stream */}
      <div className="flex-1 overflow-y-auto px-2 sm:px-1 py-5 space-y-6 overscroll-contain">
        {messages.length === 0 && (
          <div className="min-h-full flex flex-col items-center justify-center text-center px-2 py-6 max-w-xl mx-auto">
            <img
              src={ARCHIVE_CONSTANTS.logoPath}
              alt="Chestco. After Dark Archivist"
              className="w-16 h-16 rounded-full border border-[#9B8050]/50 object-cover mb-5 shadow-lg"
            />
            <h3 className="text-3xl sm:text-4xl font-editorial font-semibold text-[#E5E5E5] leading-tight">
              Ask anything about Chester County’s haunted history
            </h3>
            <p className="text-sm text-[#E5E5E5]/65 mt-2.5 max-w-md leading-relaxed">
              Conversational research across all {cases.length} published dossiers, separating historical facts from documented folklore and unknowns.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full mt-7 text-left">
              {SUGGESTED_QUESTIONS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => void askArchivist(item.prompt)}
                  className="p-3.5 bg-[#15171B] hover:bg-[#1D2026] border border-white/10 hover:border-[#9B8050]/45 rounded-2xl transition-colors cursor-pointer group"
                >
                  <p className="text-[13px] font-medium text-[#D8C7A3] group-hover:text-[#E5E5E5]">
                    {item.title}
                  </p>
                  <p className="text-xs text-[#E5E5E5]/55 mt-1 line-clamp-2 leading-snug">
                    {item.prompt}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => {
          const isUser = m.role === 'user';
          const mentioned = !isUser ? findMentionedCases(m.text) : [];

          if (isUser) {
            return (
              <div key={m.id} className="flex justify-end items-end gap-2">
                <div className="max-w-[82%] sm:max-w-[74%] bg-[#22191A] border border-[#B32632]/30 text-[#F0EAE0] rounded-3xl rounded-br-md px-4 py-2.5 shadow-sm">
                  <p className="text-[14.5px] sm:text-[15px] leading-relaxed whitespace-pre-wrap">
                    {m.text}
                  </p>
                </div>
                {userAvatar && (
                  <img
                    src={userAvatar}
                    alt="You"
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full border border-[#9B8050]/40 object-cover shrink-0 mb-0.5"
                  />
                )}
              </div>
            );
          }

          return (
            <div key={m.id} className="flex items-start gap-3">
              <img
                src={ARCHIVE_CONSTANTS.logoPath}
                alt="The Archivist"
                className="w-8 h-8 rounded-full border border-[#9B8050]/40 object-cover shrink-0 mt-0.5"
              />
              <div className="flex-1 min-w-0 space-y-3">
                <div className="flex items-center gap-2 text-xs text-[#9B8050]">
                  <span className="font-medium text-[#D8C7A3]">The Archivist</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{m.timestamp}</span>
                </div>

                <FormattedArchivistText text={m.text} />

                {mentioned.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {mentioned.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onOpenCase(c)}
                        className="px-3 py-1.5 text-xs bg-[#15171B] hover:bg-[#8B0000]/25 border border-[#9B8050]/35 text-[#D8C7A3] hover:text-[#E5E5E5] rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[230px]">
                          {c.caseNumber}: {c.title}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {m.citations && m.citations.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1">
                    <p className="text-[11px] font-medium text-[#9B8050]">Web Sources</p>
                    {m.citations.map((cit) => (
                      <a
                        key={cit.url}
                        href={cit.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs text-[#D8C7A3] hover:text-[#E5E5E5] truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{cit.title || cit.url}</span>
                      </a>
                    ))}
                  </div>
                )}

                {/* Subtle AI Assistant Action Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <NarrateButton
                    compact
                    id={`archivist-${m.id}`}
                    title="The Archivist"
                    label="Listen"
                    text={m.text}
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(m.id, m.text)}
                    aria-label="Copy response"
                    className="px-2.5 py-1.5 text-[11px] bg-[#15171B] hover:bg-[#1D2026] border border-white/10 hover:border-[#9B8050]/45 text-[#D8C7A3] hover:text-[#E5E5E5] rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {copiedId === m.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex items-start gap-3">
            <img
              src={ARCHIVE_CONSTANTS.logoPath}
              alt="The Archivist thinking"
              className="w-8 h-8 rounded-full border border-[#9B8050]/40 object-cover shrink-0 mt-0.5"
            />
            <div className="pt-1.5 flex items-center gap-2.5 text-sm text-[#D8C7A3]/80">
              <div className="flex items-center gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-[#B32632] animate-bounce [animation-delay:-0.25s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#D8C7A3] animate-bounce [animation-delay:-0.1s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#9B8050] animate-bounce" />
              </div>
              <span className="text-xs text-[#E5E5E5]/60">
                Searching archive{allowWeb ? ' and web citations' : ''}...
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3.5 bg-[#8B0000]/15 border border-[#B32632]/45 rounded-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-[#E5E5E5]">
              <AlertTriangle className="w-4 h-4 text-[#B32632] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {lastFailedQuery && (
              <button
                type="button"
                onClick={() => void askArchivist(lastFailedQuery, true)}
                className="min-h-[36px] px-3 text-xs font-medium bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/45 text-[#D8C7A3] rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry
              </button>
            )}
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Modern Rounded AI Chat Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askArchivist(question);
        }}
        className="shrink-0 pt-2 pb-2 md:pb-4 px-1 sm:px-0"
      >
        <div className="bg-[#15171B] border border-white/15 focus-within:border-[#9B8050]/70 rounded-3xl p-2 pl-4 shadow-2xl transition-colors">
          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!loading && question.trim().length >= 2) {
                    void askArchivist(question);
                  }
                }
              }}
              placeholder="Ask The Archivist anything..."
              rows={1}
              maxLength={1000}
              className="flex-1 bg-transparent py-2 text-[15px] text-[#E5E5E5] placeholder:text-[#E5E5E5]/40 focus:outline-none resize-none leading-relaxed max-h-[128px]"
            />

            <button
              type="submit"
              disabled={loading || question.trim().length < 2}
              aria-label="Send message"
              className="w-10 h-10 mb-0.5 rounded-full bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:hover:bg-[#8B0000] transition-colors shrink-0"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 mt-1 border-t border-white/5 pr-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAllowWeb((v) => !v)}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  allowWeb
                    ? 'bg-[#8B0000]/25 text-[#F0EAE0] border border-[#B32632]/60'
                    : 'text-[#D8C7A3]/70 hover:text-[#E5E5E5] hover:bg-white/5'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Web {allowWeb ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={toggleAutoRead}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  autoRead
                    ? 'bg-[#8B0000]/25 text-[#F0EAE0] border border-[#B32632]/60'
                    : 'text-[#D8C7A3]/70 hover:text-[#E5E5E5] hover:bg-white/5'
                }`}
              >
                {autoRead ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                Voice {autoRead ? 'On' : 'Off'}
              </button>
            </div>

            <span className="text-[11px] text-[#E5E5E5]/35 hidden sm:inline">
              Enter to send · Shift+Enter new line
            </span>
          </div>
        </div>
      </form>
    </div>
  );
};

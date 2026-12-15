import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  ExternalLink,
  Globe,
  Newspaper,
  ShieldCheck,
  Sparkles,
  Send,
  Trash2,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Loader2,
  Clock,
  Link2,
} from 'lucide-react';
import { audioFx } from '../../services/audioFx';
import { locationService } from '../../services/locationService';
import { auth } from '../../services/firebaseAuth';
import { logUserSearchQuery } from '../../services/firestoreDb';

interface GoogleHubProps {
  initialQuery?: string;
  onVoiceCommandHint?: (hint: string) => void;
}

type SearchAgentMode = 'current_events' | 'news' | 'fact_check';

interface AgentSource {
  title: string;
  uri: string;
  domain: string;
}

interface AgentTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  mode: SearchAgentMode;
  verdict?: string | null;
  grounded?: boolean;
  sources?: AgentSource[];
  searchQueries?: string[];
  timestamp: string;
  latencyMs?: number;
  isError?: boolean;
}

const MODE_META: Record<
  SearchAgentMode,
  {
    label: string;
    subtitle: string;
    placeholder: string;
    prompts: string[];
  }
> = {
  current_events: {
    label: 'Current Events',
    subtitle: 'Discuss live global developments, sports, markets, and technology with web citations.',
    placeholder: 'Ask about any current event, live score, market trend, or breaking development...',
    prompts: [
      'What are the biggest global technology and AI developments this week?',
      'Summarize the latest major international space exploration milestones.',
      'What is happening in global financial markets today?',
      'Latest updates in international cricket and sports tournaments.',
    ],
  },
  news: {
    label: 'Recent News',
    subtitle: 'Generate cited news briefings grounded in live reporting and verifiable articles.',
    placeholder: 'Enter a topic to get a cited news digest (e.g., India economy, climate summit, tech)...',
    prompts: [
      'Top breaking news stories in India today with sources',
      'Latest science and clean energy breakthroughs in the news',
      'Recent cybersecurity alerts and major tech headlines',
      'Global electric vehicle and semiconductor industry news',
    ],
  },
  fact_check: {
    label: 'Fact-Check',
    subtitle: 'Verify viral claims, quotes, or statistics against real-time authoritative sources.',
    placeholder: 'Paste a claim, rumor, or statistic to verify (e.g., "Did NASA discover...")...',
    prompts: [
      'Fact-check: Did humans only ever explore less than 5% of Earth’s oceans?',
      'Fact-check: Does drinking warm lemon water cure high blood pressure?',
      'Fact-check: Is the Great Wall of China visible from the Moon with the naked eye?',
      'Fact-check: Did electric vehicles overtake gas cars in global sales this year?',
    ],
  },
};

function getVerdictBadge(verdict: string) {
  const v = verdict.toUpperCase();
  if (v === 'TRUE' || v === 'MOSTLY TRUE') {
    return {
      icon: CheckCircle2,
      cls: 'bg-emerald-950/70 text-emerald-300 border-emerald-500/50',
      label: `VERDICT: ${v}`,
    };
  }
  if (v === 'FALSE') {
    return {
      icon: XCircle,
      cls: 'bg-rose-950/70 text-rose-300 border-rose-500/50',
      label: `VERDICT: ${v}`,
    };
  }
  if (v === 'MIXED' || v === 'MISLEADING') {
    return {
      icon: AlertTriangle,
      cls: 'bg-amber-950/70 text-amber-300 border-amber-500/50',
      label: `VERDICT: ${v}`,
    };
  }
  return {
    icon: HelpCircle,
    cls: 'bg-slate-800/80 text-slate-300 border-slate-600/50',
    label: `VERDICT: ${v}`,
  };
}

export const GoogleHub: React.FC<GoogleHubProps> = ({ initialQuery = '', onVoiceCommandHint }) => {
  const [mode, setMode] = useState<SearchAgentMode>('current_events');
  const [query, setQuery] = useState(initialQuery);
  const [turns, setTurns] = useState<AgentTurn[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const lastAutoQueryRef = useRef<string>('');
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, isSearching]);

  const runSearchAgent = async (inputQuery: string, targetMode: SearchAgentMode = mode) => {
    const clean = inputQuery.trim();
    if (!clean || isSearching) return;

    audioFx.playClick();
    setQuery('');
    setIsSearching(true);
    void logUserSearchQuery(auth.currentUser, clean, 'search');
    const t0 = performance.now();

    const userTurn: AgentTurn = {
      id: `sa_u_${Date.now()}`,
      role: 'user',
      text: clean,
      mode: targetMode,
      timestamp: new Date().toISOString(),
    };

    const historyPayload = turns
      .filter((t) => !t.isError && t.text.trim().length > 0)
      .slice(-8)
      .map((t) => ({ role: t.role, text: t.text }));

    setTurns((prev) => [...prev, userTurn]);

    try {
      const res = await fetch('/api/gemini/search-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: clean,
          mode: targetMode,
          history: historyPayload,
          userLocation: locationService.getLocationPayload(),
        }),
      });

      const data: any = await res.json().catch(() => ({}));
      const elapsed = Math.round(performance.now() - t0);

      if (res.ok && data?.answer) {
        const modelTurn: AgentTurn = {
          id: `sa_m_${Date.now()}`,
          role: 'model',
          text: data.answer,
          mode: targetMode,
          verdict: data.verdict || null,
          grounded: Boolean(data.grounded),
          sources: Array.isArray(data.sources) ? data.sources : [],
          searchQueries: Array.isArray(data.searchQueries) ? data.searchQueries : [],
          timestamp: data.timestamp || new Date().toISOString(),
          latencyMs: elapsed,
        };
        setTurns((prev) => [...prev, modelTurn]);
        audioFx.playAcknowledge();
      } else {
        setTurns((prev) => [
          ...prev,
          {
            id: `sa_e_${Date.now()}`,
            role: 'model',
            text: data?.error || 'Live search agent could not complete the query right now. Please try again.',
            mode: targetMode,
            timestamp: new Date().toISOString(),
            isError: true,
          },
        ]);
      }
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          id: `sa_e_${Date.now()}`,
          role: 'model',
          text: 'Network interruption while contacting Vayonex Live Search Agent. Please retry.',
          mode: targetMode,
          timestamp: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setIsSearching(false);
    }
  };

  // Automatically research when launched with an initialQuery from voice/command HUD
  useEffect(() => {
    const trimmed = initialQuery.trim();
    if (trimmed && trimmed !== lastAutoQueryRef.current) {
      lastAutoQueryRef.current = trimmed;
      setQuery(trimmed);
      void runSearchAgent(trimmed, mode);
    }
  }, [initialQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearchAgent(query, mode);
  };

  const handleCopy = (turn: AgentTurn) => {
    const sourcesText =
      turn.sources && turn.sources.length > 0
        ? '\n\nSources:\n' + turn.sources.map((s) => `- ${s.title}: ${s.uri}`).join('\n')
        : '';
    navigator.clipboard.writeText(`${turn.verdict ? `VERDICT: ${turn.verdict}\n\n` : ''}${turn.text}${sourcesText}`);
    setCopiedId(turn.id);
    audioFx.playClick();
    window.setTimeout(() => setCopiedId((curr) => (curr === turn.id ? null : curr)), 1800);
  };

  const activeMeta = MODE_META[mode];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="p-4 rounded-xl bg-slate-900/90 border border-cyan-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-mono-tech text-cyan-400 uppercase tracking-widest flex items-center gap-2">
              <span>REAL-TIME WEB GROUNDING // LIVE RESEARCH ENGINE</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <h2 className="font-hud text-lg text-slate-100 uppercase tracking-wider font-bold">
              Vayonex Live Search, News & Fact-Check Agent
            </h2>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'current_events', label: 'Current Events', icon: Globe },
              { id: 'news', label: 'Recent News', icon: Newspaper },
              { id: 'fact_check', label: 'Fact-Check', icon: ShieldCheck },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  audioFx.playClick();
                  setMode(tab.id);
                }}
                className={`px-3 py-1.5 rounded-lg font-hud text-xs uppercase font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? tab.id === 'fact_check'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60'
                      : tab.id === 'news'
                      ? 'bg-blue-500/20 text-blue-300 border-blue-400/60'
                      : 'bg-cyan-500/20 text-cyan-300 border-cyan-400/60'
                    : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Research Conversation Area */}
      <div className="rounded-xl bg-slate-950/90 border border-cyan-500/25 flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800/90 bg-slate-900/70 flex items-center justify-between gap-2 text-xs font-mono-tech">
          <div className="flex items-center gap-2 text-slate-300 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate">{activeMeta.subtitle}</span>
          </div>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                audioFx.playClick();
                setTurns([]);
              }}
              className="flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 border border-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* Thread Body */}
        <div className="min-h-[320px] max-h-[480px] overflow-y-auto p-4 space-y-4">
          {turns.length === 0 ? (
            <div className="py-6 space-y-4">
              <div className="text-center space-y-1">
                <div className="font-hud text-sm uppercase tracking-wider text-cyan-300 font-semibold">
                  {activeMeta.label} Research Ready
                </div>
                <p className="text-xs text-slate-400 max-w-xl mx-auto">
                  Ask about live events, request a cited news briefing, or paste any claim to verify it against real-time web sources.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-w-3xl mx-auto">
                {activeMeta.prompts.map((promptText, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void runSearchAgent(promptText, mode)}
                    className="text-left p-3 rounded-lg bg-slate-900/80 hover:bg-cyan-950/40 border border-slate-800 hover:border-cyan-500/40 text-xs text-slate-200 transition-all flex items-start justify-between gap-2 cursor-pointer group"
                  >
                    <span className="leading-relaxed group-hover:text-cyan-200">{promptText}</span>
                    <Search className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 shrink-0 mt-0.5" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => {
              const verdictInfo = turn.verdict ? getVerdictBadge(turn.verdict) : null;
              const VerdictIcon = verdictInfo?.icon;

              return (
                <div
                  key={turn.id}
                  className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`w-full max-w-[92%] rounded-xl p-4 space-y-3 border ${
                      turn.role === 'user'
                        ? 'bg-cyan-950/35 border-cyan-500/35 text-cyan-100 md:max-w-[78%]'
                        : turn.isError
                        ? 'bg-rose-950/30 border-rose-500/40 text-rose-200'
                        : 'bg-slate-900/90 border-slate-800 text-slate-100'
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-tech border-b border-slate-800/80 pb-2">
                      <div className="flex items-center gap-2">
                        <span className={turn.role === 'user' ? 'text-cyan-300 font-bold' : 'text-emerald-400 font-bold'}>
                          {turn.role === 'user' ? 'YOU' : 'VAYONEX LIVE SEARCH AGENT'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300 uppercase">
                          {MODE_META[turn.mode].label}
                        </span>
                        {turn.role === 'model' && turn.grounded && (
                          <span className="px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 font-semibold">
                            <Globe className="w-2.5 h-2.5" />
                            LIVE WEB VERIFIED
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-slate-400">
                        {turn.latencyMs && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {(turn.latencyMs / 1000).toFixed(1)}s
                          </span>
                        )}
                        {turn.role === 'model' && !turn.isError && (
                          <button
                            type="button"
                            onClick={() => handleCopy(turn)}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                            title="Copy answer and citations"
                          >
                            {copiedId === turn.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Fact-Check Verdict Banner */}
                    {verdictInfo && VerdictIcon && (
                      <div
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-hud text-xs uppercase font-bold tracking-wider ${verdictInfo.cls}`}
                      >
                        <VerdictIcon className="w-4 h-4" />
                        <span>{verdictInfo.label}</span>
                      </div>
                    )}

                    {/* Answer Body */}
                    <div className="text-[13.5px] leading-relaxed whitespace-pre-wrap text-slate-100">
                      {turn.text}
                    </div>

                    {/* Search Queries Executed */}
                    {turn.searchQueries && turn.searchQueries.length > 0 && (
                      <div className="pt-2 border-t border-slate-800/70 flex flex-wrap items-center gap-1.5 text-[10px] font-mono-tech">
                        <span className="text-slate-500 uppercase">Queries run:</span>
                        {turn.searchQueries.map((sq, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-300"
                          >
                            "{sq}"
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Verified Cited Web Sources */}
                    {turn.sources && turn.sources.length > 0 && (
                      <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
                        <div className="text-[10px] font-mono-tech uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                          <Link2 className="w-3 h-3" />
                          <span>Cited Live Sources ({turn.sources.length})</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {turn.sources.map((src, i) => (
                            <a
                              key={i}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2.5 rounded-lg bg-slate-950/90 hover:bg-cyan-950/40 border border-slate-800 hover:border-cyan-500/40 transition-all flex items-start justify-between gap-2 group"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-medium text-slate-200 group-hover:text-cyan-200 truncate">
                                  {src.title}
                                </div>
                                <div className="text-[10px] font-mono-tech text-slate-500 truncate mt-0.5">
                                  {src.domain}
                                </div>
                              </div>
                              <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 shrink-0 mt-0.5" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {isSearching && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-900/80 border border-cyan-500/30 text-cyan-300 text-xs font-mono-tech">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              <span>
                {mode === 'fact_check'
                  ? 'Cross-checking claim against live web sources...'
                  : mode === 'news'
                  ? 'Gathering latest verified news articles and citations...'
                  : 'Searching real-time web results and synthesizing briefing...'}
              </span>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Query Input Bar */}
        <form onSubmit={handleSubmit} className="p-3 border-t border-slate-800 bg-slate-900/80 flex gap-2">
          <div className="relative flex-1 flex items-center">
            <Search className="absolute left-3.5 w-4 h-4 text-cyan-400 pointer-events-none" />
            <input
              type="text"
              placeholder={activeMeta.placeholder}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={isSearching}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-cyan-500/35 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-hud text-xs uppercase font-extrabold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{mode === 'fact_check' ? 'Verify' : 'Research'}</span>
          </button>
        </form>
      </div>

      {/* Voice Prompt Suggestions */}
      {onVoiceCommandHint && (
        <div className="p-3 bg-slate-900/60 rounded-lg border border-cyan-500/15 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tech text-slate-400">
          <span className="text-cyan-400 uppercase">Quick Voice Research:</span>
          <div className="flex flex-wrap gap-2">
            {[
              'Vayonex, search the web for latest tech news',
              'Vayonex, fact check recent space breakthroughs',
            ].map((cmd, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onVoiceCommandHint(cmd)}
                className="px-2.5 py-1 rounded bg-cyan-950/50 hover:bg-cyan-900/50 text-cyan-300 border border-cyan-500/30 transition-colors cursor-pointer"
              >
                "{cmd}"
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

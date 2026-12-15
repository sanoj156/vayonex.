import React, { useState } from 'react';
import { Compass, ExternalLink, Globe, ArrowRight, Bookmark, ShieldCheck, Terminal, Cpu, HardDrive, Wifi, CheckCircle, X } from 'lucide-react';
import { audioFx } from '../../services/audioFx';
import { voiceService } from '../../services/voiceService';
import { auth } from '../../services/firebaseAuth';
import { logUserSearchQuery } from '../../services/firestoreDb';

interface ChromeHubProps {
  onVoiceCommandHint?: (hint: string) => void;
}

export const ChromeHub: React.FC<ChromeHubProps> = ({ onVoiceCommandHint }) => {
  const [urlInput, setUrlInput] = useState('');
  const [showSpecs, setShowSpecs] = useState(false);

  const bookmarks = [
    { title: 'Cloud Infrastructure Console', url: 'https://console.cloud.google.com', category: 'Infrastructure' },
    { title: 'GitHub Code Repositories', url: 'https://github.com', category: 'Codebase' },
    { title: 'Neural Model Studio', url: 'https://aistudio.google.com', category: 'AI Models' },
    { title: 'arXiv Quantum Physics', url: 'https://arxiv.org', category: 'Research' },
    { title: 'NASA Jet Propulsion Lab', url: 'https://www.jpl.nasa.gov', category: 'Aerospace' },
    { title: 'Global Doppler Radar', url: 'https://weather.com', category: 'Atmosphere' },
  ];

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    audioFx.playClick();
    let target = urlInput.trim();
    void logUserSearchQuery(auth.currentUser, target, 'browser');
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      if (target.includes('.') && !target.includes(' ')) {
        target = `https://${target}`;
      } else {
        target = `https://www.google.com/search?q=${encodeURIComponent(target)}`;
      }
    }
    const a = document.createElement('a');
    a.href = target;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="p-4 rounded-lg bg-slate-900/90 border border-cyan-500/30 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <Compass className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-mono-tech text-amber-400 uppercase tracking-widest">
              CHROME BROWSING ENGINE // WEB RUNTIME
            </div>
            <div className="font-hud text-lg text-slate-100 uppercase tracking-wider font-semibold">
              Holographic Chrome Navigator
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono-tech text-emerald-400">
          <ShieldCheck className="w-4 h-4" />
          <span>V8 ENGINE: NOMINAL</span>
        </div>
      </div>

      {/* Omnibox / URL Bar */}
      <form onSubmit={handleNavigate} className="relative">
        <div className="relative flex items-center">
          <Globe className="absolute left-4 w-5 h-5 text-amber-400" />
          <input
            type="text"
            placeholder="Enter web address (URL) or search query to launch in Chrome..."
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            className="w-full pl-12 pr-28 py-3.5 bg-slate-900/90 border border-amber-500/40 rounded-lg text-slate-100 placeholder-slate-500 font-sans focus:outline-none focus:border-amber-400 focus:shadow-[0_0_20px_rgba(245,158,11,0.2)] text-base"
          />
          <button
            type="submit"
            className="absolute right-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-hud text-xs uppercase font-bold rounded transition-all flex items-center gap-1.5"
          >
            <span>Navigate</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>

      {/* Bookmarks Grid */}
      <div className="space-y-3">
        <div className="text-xs font-mono-tech text-amber-400 uppercase tracking-widest flex items-center gap-2">
          <Bookmark className="w-4 h-4" />
          <span>Stark Industries Mission Bookmarks</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {bookmarks.map((bm, idx) => (
            <a
              key={idx}
              href={bm.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => audioFx.playClick()}
              className="p-3.5 rounded-lg bg-slate-900/70 border border-amber-500/20 hover:border-amber-500/60 hover:bg-amber-950/20 transition-all flex items-center justify-between group"
            >
              <div>
                <div className="text-xs font-semibold text-slate-200 group-hover:text-amber-300 transition-colors">
                  {bm.title}
                </div>
                <div className="text-[10px] font-mono-tech text-slate-500">{bm.category}</div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-amber-400 transition-colors" />
            </a>
          ))}
        </div>
      </div>

      {/* Developer Toolkit Quick Launch */}
      <div className="p-4 rounded-lg bg-slate-900/80 border border-cyan-500/20 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs font-mono-tech text-slate-300">
          <Terminal className="w-4 h-4 text-cyan-400" />
          <span>Chrome DevTools & V8 Engine Diagnostics (F12)</span>
        </div>
        <button
          type="button"
          onClick={() => {
            audioFx.playClick();
            const next = !showSpecs;
            setShowSpecs(next);
            if (next) {
              const cores = navigator.hardwareConcurrency || 8;
              voiceService.speak(`Chrome browser runtime specs verified, Sir. Running with ${cores} hardware processing threads.`);
            }
          }}
          className="px-3.5 py-1.5 text-xs font-mono-tech uppercase bg-slate-800 hover:bg-cyan-950 text-cyan-300 border border-slate-700 hover:border-cyan-400 rounded transition-all cursor-pointer"
        >
          {showSpecs ? 'Hide Chrome Specs' : 'Check Chrome Specs'}
        </button>
      </div>

      {/* Holographic Chrome & Browser Architecture Readout Panel */}
      {showSpecs && (
        <div className="p-4 rounded-xl bg-slate-950/90 border border-cyan-500/40 space-y-3 font-mono-tech text-xs shadow-[0_0_20px_rgba(0,240,255,0.15)] animate-fade-in">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
            <span className="text-cyan-400 font-bold uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Chrome / WebKit Runtime Telemetry</span>
            </span>
            <button
              type="button"
              onClick={() => setShowSpecs(false)}
              className="p-1 text-slate-400 hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800">
              <span className="text-slate-500 text-[10px] block">HARDWARE CORES</span>
              <strong className="text-cyan-300 text-sm">{navigator.hardwareConcurrency || 8} Logical Threads</strong>
            </div>
            <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800">
              <span className="text-slate-500 text-[10px] block">ONLINE LINK</span>
              <strong className="text-emerald-400 text-sm flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" /> High-speed Online
              </strong>
            </div>
            <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800">
              <span className="text-slate-500 text-[10px] block">SCREEN RESOLUTION</span>
              <strong className="text-cyan-300 text-sm">{window.screen.width} × {window.screen.height} px</strong>
            </div>
            <div className="p-2.5 rounded bg-slate-900/80 border border-slate-800">
              <span className="text-slate-500 text-[10px] block">LANGUAGE LOCALE</span>
              <strong className="text-cyan-300 text-sm">{navigator.language || 'en-US'}</strong>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 bg-slate-900/60 p-2 rounded border border-slate-800 truncate">
            <span className="text-slate-500">USER AGENT: </span>
            {navigator.userAgent}
          </div>
        </div>
      )}

      {/* Voice Prompt Suggestions */}
      {onVoiceCommandHint && (
        <div className="p-3 bg-slate-950/60 rounded border border-cyan-500/15 flex items-center justify-between text-xs font-mono-tech text-slate-400">
          <span className="text-cyan-400 uppercase">Vayonex Browser Commands:</span>
          <div className="flex flex-wrap gap-2">
            {[
              'Vayonex, open GitHub in browser',
              'Vayonex, open Cloud Infrastructure console',
            ].map((cmd, i) => (
              <button
                key={i}
                onClick={() => onVoiceCommandHint(cmd)}
                className="px-2 py-0.5 rounded bg-cyan-950/50 hover:bg-cyan-900/50 text-cyan-300 border border-cyan-500/30 transition-colors"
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

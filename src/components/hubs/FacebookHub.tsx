import React, { useState } from 'react';
import { Share2, ExternalLink, MessageCircle, Users, Bell, Send } from 'lucide-react';
import { audioFx } from '../../services/audioFx';

interface FacebookHubProps {
  onVoiceCommandHint?: (hint: string) => void;
}

export const FacebookHub: React.FC<FacebookHubProps> = ({ onVoiceCommandHint }) => {
  const [postDraft, setPostDraft] = useState('');

  const openExternalSafely = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShareToFacebook = (e: React.FormEvent) => {
    e.preventDefault();
    audioFx.playAcknowledge();
    const shareUrl = postDraft.trim()
      ? `https://www.facebook.com/sharer/sharer.php?quote=${encodeURIComponent(postDraft.trim())}&u=${encodeURIComponent(window.location.href)}`
      : 'https://www.facebook.com';
    openExternalSafely(shareUrl);
  };

  const simulatedFeeds = [
    {
      author: 'Vayonex R&D Group',
      time: '18m ago',
      content: 'Clean Grid AI Initiative phase 4 deployment scheduled for regional telemetry sectors.',
      reactions: '1.2K likes • 84 comments',
    },
    {
      author: 'Vayonex Operations Desk',
      time: '2h ago',
      content: 'Status update: Global satellite communications relay sync completed without anomalies.',
      reactions: '4.8K likes • 312 comments',
    },
    {
      author: 'Vayonex Community',
      time: '5h ago',
      content: 'Annual developer showcase registration is now open for early members.',
      reactions: '950 likes • 45 comments',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header bar */}
      <div className="p-4 rounded-lg bg-slate-900/90 border border-cyan-500/30 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded bg-blue-600/20 border border-blue-500/40 text-blue-400">
            <Share2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xs font-mono-tech text-blue-400 uppercase tracking-widest">
              SOCIAL RADAR // GLOBAL REPUTATION MONITOR
            </div>
            <div className="font-hud text-lg text-slate-100 uppercase tracking-wider font-semibold">
              Facebook Social Dispatch & Feeds
            </div>
          </div>
        </div>

        <a
          href="https://www.facebook.com"
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono-tech uppercase bg-blue-600 hover:bg-blue-500 text-white font-bold rounded"
        >
          <span>Open Facebook</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Share / Broadcast Composer */}
      <form onSubmit={handleShareToFacebook} className="p-5 rounded-lg bg-slate-900/80 border border-blue-500/30 space-y-3">
        <div className="text-xs font-mono-tech text-blue-400 uppercase tracking-widest flex items-center gap-2">
          <Send className="w-4 h-4" />
          <span>Publish Public Transmission / Facebook Broadcast</span>
        </div>
        <textarea
          rows={3}
          placeholder="Draft announcement or broadcast to share on your Facebook timeline..."
          value={postDraft}
          onChange={(e) => setPostDraft(e.target.value)}
          className="w-full p-3 bg-slate-950 border border-blue-500/30 rounded-lg text-sm text-slate-100 focus:outline-none focus:border-blue-400 font-sans resize-none"
        />
        <div className="flex justify-between items-center">
          <span className="text-xs font-mono-tech text-slate-500">
            Transmits via official Facebook Sharer protocol
          </span>
          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-hud text-xs uppercase font-bold rounded flex items-center gap-2 transition-all"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Broadcast to Facebook</span>
          </button>
        </div>
      </form>

      {/* Social Feeds Monitoring */}
      <div className="space-y-3">
        <div className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest flex items-center gap-2">
          <Users className="w-4 h-4" />
          <span>Vayonex Social Feed Monitor</span>
        </div>

        <div className="space-y-3">
          {simulatedFeeds.map((feed, idx) => (
            <div
              key={idx}
              className="p-4 rounded-lg bg-slate-900/70 border border-cyan-500/20 hover:border-cyan-500/40 transition-all space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-200">{feed.author}</span>
                <span className="text-xs font-mono-tech text-slate-500">{feed.time}</span>
              </div>
              <p className="text-xs text-slate-300 font-sans leading-relaxed">{feed.content}</p>
              <div className="flex items-center gap-4 pt-1 text-[11px] font-mono-tech text-cyan-400/80">
                <span>{feed.reactions}</span>
                <a
                  href="https://www.facebook.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => audioFx.playClick()}
                  className="flex items-center gap-1 cursor-pointer hover:underline text-cyan-400 hover:text-cyan-300"
                >
                  <MessageCircle className="w-3 h-3" /> Discuss
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Voice Prompt Suggestions */}
      {onVoiceCommandHint && (
        <div className="p-3 bg-slate-950/60 rounded border border-cyan-500/15 flex items-center justify-between text-xs font-mono-tech text-slate-400">
          <span className="text-cyan-400 uppercase">Vayonex Facebook Commands:</span>
          <div className="flex flex-wrap gap-2">
            {[
              'Vayonex, open Facebook',
              'Vayonex, check social feed status',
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

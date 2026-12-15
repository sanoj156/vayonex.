import React, { useState, useEffect } from 'react';
import { Mail, MessageSquare, Bell, X, Volume2 } from 'lucide-react';
import { InboundNotification } from '../types';
import { notificationService } from '../services/notificationService';
import { voiceService } from '../services/voiceService';

interface NotificationToastProps {
  onOpenApp?: (sourceApp: string) => void;
}

export const NotificationToast: React.FC<NotificationToastProps> = ({ onOpenApp }) => {
  const [activeToast, setActiveToast] = useState<InboundNotification | null>(null);

  useEffect(() => {
    const unsub = notificationService.subscribe((_all, latest) => {
      if (latest && !latest.isRead) {
        setActiveToast(latest);

        // Auto dismiss after 7.5 seconds
        const timer = setTimeout(() => {
          setActiveToast((cur) => (cur?.id === latest.id ? null : cur));
        }, 7500);

        return () => clearTimeout(timer);
      }
    });

    return () => {
      unsub();
    };
  }, []);

  if (!activeToast) return null;

  const getIcon = () => {
    switch (activeToast.sourceApp) {
      case 'gmail':
        return <Mail className="w-5 h-5 text-rose-400" />;
      case 'messages':
      case 'chat':
        return <MessageSquare className="w-5 h-5 text-blue-400" />;
      default:
        return <Bell className="w-5 h-5 text-cyan-400" />;
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-sm w-full animate-bounce-in">
      <div className="p-4 rounded-xl bg-slate-950/95 border-2 border-cyan-400/80 shadow-[0_0_25px_rgba(0,240,255,0.35)] backdrop-blur-lg text-slate-100 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-slate-900 border border-slate-700">
              {getIcon()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono-tech px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/40 uppercase font-bold">
                  {activeToast.appName}
                </span>
                <span className="text-[10px] text-slate-400 font-mono-tech">Just now</span>
              </div>
              <h4 className="font-hud text-sm font-bold text-slate-100">{activeToast.sender}</h4>
            </div>
          </div>

          <button
            onClick={() => setActiveToast(null)}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="font-mono-tech text-xs font-semibold text-slate-200">
          {activeToast.title}
        </div>
        <p className="font-sans text-xs text-slate-300 leading-relaxed line-clamp-2">
          {activeToast.preview}
        </p>

        {/* Action buttons */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs font-mono-tech">
          <button
            onClick={() => {
              voiceService.speak(`Sir, ${activeToast.sender} ne message bheja: ${activeToast.preview}`);
            }}
            className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Replay Voice Alert</span>
          </button>

          <button
            onClick={() => {
              notificationService.markAsRead(activeToast.id);
              setActiveToast(null);
              if (onOpenApp) {
                onOpenApp(activeToast.sourceApp);
              }
            }}
            className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/40 text-cyan-300 border border-cyan-500/40 font-bold"
          >
            Open App
          </button>
        </div>
      </div>
    </div>
  );
};

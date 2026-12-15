import React from 'react';
import { AlertTriangle, ShieldCheck, X } from 'lucide-react';
import { audioFx } from '../services/audioFx';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  details?: { label: string; value: string }[];
  confirmLabel?: string;
  isDestructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  message,
  details = [],
  confirmLabel = 'Confirm Action',
  isDestructive = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  const handleConfirm = () => {
    audioFx.playAcknowledge();
    onConfirm();
  };

  const handleCancel = () => {
    audioFx.playClick();
    onCancel();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="relative w-full max-w-lg bg-slate-950/95 border border-cyan-500/50 rounded-lg p-6 shadow-[0_0_50px_rgba(0,240,255,0.25)] text-slate-100">
        {/* Top corner tech markers */}
        <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-cyan-400" />
        <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-cyan-400" />
        <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-cyan-400" />
        <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-cyan-400" />

        <div className="flex items-start justify-between pb-4 border-b border-cyan-500/20">
          <div className="flex items-center gap-3">
            {isDestructive ? (
              <div className="p-2 rounded bg-red-500/10 border border-red-500/40 text-red-400">
                <AlertTriangle className="w-5 h-5 animate-pulse" />
              </div>
            ) : (
              <div className="p-2 rounded bg-cyan-500/10 border border-cyan-500/40 text-cyan-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
            )}
            <div>
              <h3 className="font-hud text-lg tracking-wider text-cyan-300 uppercase">
                {title}
              </h3>
              <p className="text-xs font-mono-tech text-cyan-500/70">
                STARK SECURITY OVERRIDE REQUIRED
              </p>
            </div>
          </div>
          <button
            onClick={handleCancel}
            className="text-slate-400 hover:text-cyan-400 transition-colors p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-4 space-y-4">
          <p className="text-sm text-slate-300 leading-relaxed">{message}</p>

          {details.length > 0 && (
            <div className="bg-slate-900/80 border border-cyan-500/20 rounded p-3 space-y-2 text-xs font-mono-tech">
              {details.map((item, idx) => (
                <div key={idx} className="flex justify-between border-b border-cyan-500/10 pb-1 last:border-0 last:pb-0">
                  <span className="text-cyan-400/80 uppercase">{item.label}:</span>
                  <span className="text-slate-200 font-semibold truncate max-w-[280px]">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-cyan-500/20">
          <button
            onClick={handleCancel}
            className="px-4 py-2 text-xs font-mono-tech tracking-wider uppercase bg-slate-800/80 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded transition-colors"
          >
            Cancel / Abort
          </button>
          <button
            onClick={handleConfirm}
            className={`px-5 py-2 text-xs font-hud tracking-wider uppercase rounded transition-all shadow-md ${
              isDestructive
                ? 'bg-red-600 hover:bg-red-500 text-white border border-red-400 shadow-red-950/50'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold border border-cyan-300 shadow-cyan-900/50'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

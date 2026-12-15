import React, { useState, useEffect } from 'react';
import {
  X,
  Shield,
  UserRound,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import {
  googleSignInAccount,
  formatAuthError,
  enterGuestMode,
  FIREBASE_CONSOLE_PROVIDERS_URL,
} from '../services/firebaseAuth';
import { audioFx } from '../services/audioFx';

interface AuthSignInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess?: () => void;
  onContinueAsGuest?: () => void;
}

export const AuthSignInModal: React.FC<AuthSignInModalProps> = ({
  isOpen,
  onClose,
  onAuthSuccess,
  onContinueAsGuest,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsConsoleSetup, setNeedsConsoleSetup] = useState(false);
  const [consoleUrl, setConsoleUrl] = useState(FIREBASE_CONSOLE_PROVIDERS_URL);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setNeedsConsoleSetup(false);
      setSuccessMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setNeedsConsoleSetup(false);
    setSuccessMsg(null);
    setLoading(true);
    audioFx.playClick();
    try {
      const user = await googleSignInAccount();
      if (user) {
        audioFx.playAcknowledge();
        setSuccessMsg('Signed in with Google.');
        if (onAuthSuccess) onAuthSuccess();
        window.setTimeout(() => {
          onClose();
        }, 500);
      }
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Google');
      setErrorMsg(formatted.message);
      setNeedsConsoleSetup(formatted.needsConsoleSetup);
      if (formatted.consoleUrl) setConsoleUrl(formatted.consoleUrl);
    } finally {
      setLoading(false);
    }
  };

  const handleGuestMode = () => {
    audioFx.playAcknowledge();
    enterGuestMode();
    if (onContinueAsGuest) onContinueAsGuest();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#080e1d] border border-cyan-500/40 shadow-[0_20px_60px_rgba(0,0,0,0.75)] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-hud text-base font-bold uppercase tracking-wider text-white">
                Vayonex Sign-In
              </h2>
              <p className="text-[11px] font-mono-tech text-slate-400">
                Google or Guest Mode
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              audioFx.playClick();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/45 text-amber-200 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
              {needsConsoleSetup && (
                <a
                  href={consoleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-400/50 font-semibold transition-colors"
                >
                  <span>Open Firebase Auth Setup</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/45 text-emerald-200 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{successMsg}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 48 48">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
              )}
              <span>Continue with Google</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleGuestMode}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium text-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              <UserRound className="w-4 h-4 text-cyan-300" />
              <span>Continue as Guest</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

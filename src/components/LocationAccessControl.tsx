import React, { useState, useRef, useEffect } from 'react';
import {
  MapPin,
  LocateFixed,
  RefreshCw,
  Loader2,
  Check,
  Copy,
  AlertTriangle,
  Radio,
  X,
} from 'lucide-react';
import { useUserLocation } from '../services/locationService';
import { audioFx } from '../services/audioFx';

export const LocationAccessControl: React.FC = () => {
  const {
    status,
    latitude,
    longitude,
    accuracy,
    label,
    displayName,
    updatedAt,
    errorMessage,
    isWatching,
    shareWithOwner,
    lastSyncedAt,
    requestLocation,
    startLiveTracking,
    stopLiveTracking,
    clearLocation,
    setShareWithOwner,
  } = useUserLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handlePrimaryClick = () => {
    audioFx.playClick();
    if (status === 'idle' || status === 'error') {
      void requestLocation();
      setIsOpen(true);
    } else {
      setIsOpen((prev) => !prev);
    }
  };

  const handleCopyCoords = () => {
    if (latitude === null || longitude === null) return;
    navigator.clipboard
      .writeText(`${latitude.toFixed(6)}, ${longitude.toFixed(6)}${label ? ` (${label})` : ''}`)
      .catch(() => {});
    setCopied(true);
    audioFx.playClick();
    window.setTimeout(() => setCopied(false), 1800);
  };

  const shortLabel =
    status === 'requesting'
      ? 'Locating...'
      : status === 'granted'
      ? label || (latitude !== null && longitude !== null ? `${latitude.toFixed(2)}, ${longitude.toFixed(2)}` : 'Location Active')
      : status === 'denied'
      ? 'Location Blocked'
      : 'Allow Location';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handlePrimaryClick}
        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-mono-tech transition-colors cursor-pointer whitespace-nowrap border ${
          status === 'granted'
            ? 'bg-emerald-950/50 hover:bg-emerald-900/50 text-emerald-200 border-emerald-500/45'
            : status === 'denied'
            ? 'bg-amber-950/50 hover:bg-amber-900/50 text-amber-200 border-amber-500/45'
            : status === 'requesting'
            ? 'bg-cyan-950/60 text-cyan-200 border-cyan-400/50'
            : 'bg-slate-900/80 hover:bg-cyan-950/50 text-cyan-200 border-cyan-500/35 hover:border-cyan-400/60'
        }`}
        title={
          status === 'granted'
            ? `Location active: ${displayName || label}`
            : 'Grant Vayonex access to your live location'
        }
      >
        {status === 'requesting' ? (
          <Loader2 className="w-3.5 h-3.5 text-cyan-300 animate-spin shrink-0" />
        ) : status === 'granted' ? (
          <LocateFixed className={`w-3.5 h-3.5 text-emerald-400 shrink-0 ${isWatching ? 'animate-pulse' : ''}`} />
        ) : status === 'denied' ? (
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        ) : (
          <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        )}
        <span className="max-w-[130px] sm:max-w-[165px] truncate">{shortLabel}</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl bg-slate-950/95 border border-cyan-500/35 shadow-[0_12px_35px_rgba(0,0,0,0.65)] p-4 z-50 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2 font-hud uppercase tracking-wider text-cyan-300 font-bold">
              <MapPin className="w-4 h-4 text-cyan-400" />
              <span>Location Access</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {status === 'requesting' && (
            <div className="flex items-center gap-2.5 py-2 text-cyan-200">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400 shrink-0" />
              <span>Waiting for browser location permission and GPS lock...</span>
            </div>
          )}

          {status === 'granted' && latitude !== null && longitude !== null && (
            <div className="space-y-2.5">
              <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/30 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono-tech uppercase text-emerald-400 font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {isWatching ? 'Live GPS Tracking Active' : 'Location Access Granted'}
                  </span>
                  {accuracy !== null && (
                    <span className="text-[10px] font-mono-tech text-slate-400">±{accuracy}m</span>
                  )}
                </div>
                <div className="text-sm font-semibold text-white">
                  {label || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`}
                </div>
                {displayName && displayName !== label && (
                  <div className="text-[11px] text-slate-400 line-clamp-2">{displayName}</div>
                )}
                <div className="flex items-center justify-between pt-1 text-[11px] font-mono-tech text-cyan-300/90">
                  <span>
                    {latitude.toFixed(5)}, {longitude.toFixed(5)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCoords}
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    audioFx.playClick();
                    void requestLocation();
                  }}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-200 border border-cyan-500/30 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh GPS</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioFx.playClick();
                    if (isWatching) {
                      stopLiveTracking();
                    } else {
                      startLiveTracking();
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border cursor-pointer ${
                    isWatching
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>{isWatching ? 'Live: ON' : 'Live Track'}</span>
                </button>
              </div>

              <label className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-200">
                    Share with Owner View
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {shareWithOwner
                      ? lastSyncedAt
                        ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                        : 'Syncs automatically when signed in'
                      : 'Private (device only)'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={shareWithOwner}
                  onChange={(e) => {
                    audioFx.playClick();
                    setShareWithOwner(e.target.checked);
                  }}
                  className="accent-cyan-400"
                />
              </label>

              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                <span>
                  {updatedAt
                    ? `Updated ${new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : 'Active'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    audioFx.playClick();
                    clearLocation();
                  }}
                  className="text-rose-400 hover:text-rose-300 underline cursor-pointer"
                >
                  Turn Off
                </button>
              </div>
            </div>
          )}

          {(status === 'idle' || status === 'denied' || status === 'error' || status === 'unsupported') && (
            <div className="space-y-3">
              <p className="text-slate-300 leading-relaxed">
                {errorMessage ||
                  'Allow Vayonex to access your device GPS location for accurate local weather, nearby places, local news, and voice answers.'}
              </p>
              {status !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => {
                    audioFx.playClick();
                    void requestLocation();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-hud uppercase font-bold tracking-wider transition-colors cursor-pointer"
                >
                  <LocateFixed className="w-4 h-4" />
                  <span>{status === 'denied' ? 'Retry Location Access' : 'Allow Location Access'}</span>
                </button>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-slate-800/80 text-[10px] font-mono-tech text-slate-500">
            Synced automatically with Vayonex Chat, Live Voice, Neural Core & Live Search.
          </div>
        </div>
      )}
    </div>
  );
};

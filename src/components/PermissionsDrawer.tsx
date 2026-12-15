import React, { useState, useEffect } from 'react';
import {
  SlidersHorizontal,
  X,
  MapPin,
  Mic,
  Bell,
  Camera,
  ClipboardCheck,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Navigation,
  Copy,
  Check,
  Radio,
  Trash2,
} from 'lucide-react';
import { useAppPermissions, PermissionAccessState } from '../services/permissionsService';
import { useUserLocation } from '../services/locationService';
import { audioFx } from '../services/audioFx';

function renderStatusBadge(state: PermissionAccessState) {
  if (state === 'granted') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-mono-tech text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Allowed</span>
      </span>
    );
  }
  if (state === 'denied') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-mono-tech text-rose-300">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Blocked</span>
      </span>
    );
  }
  if (state === 'unsupported') {
    return (
      <span className="text-[11px] font-mono-tech text-slate-500">Unsupported</span>
    );
  }
  return <span className="text-[11px] font-mono-tech text-amber-300">Not allowed</span>;
}

export const PermissionsDrawer: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  const perms = useAppPermissions();
  const loc = useUserLocation();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const handleRequestLocation = async () => {
    audioFx.playClick();
    setBusyKey('location');
    try {
      await loc.requestLocation();
      await perms.refreshAllPermissions();
    } finally {
      setBusyKey(null);
    }
  };

  const handleRequestMic = async () => {
    audioFx.playClick();
    setBusyKey('microphone');
    try {
      await perms.requestMicrophone();
    } finally {
      setBusyKey(null);
    }
  };

  const handleRequestNotifications = async () => {
    audioFx.playClick();
    setBusyKey('notifications');
    try {
      await perms.requestNotifications();
    } finally {
      setBusyKey(null);
    }
  };

  const handleRequestCamera = async () => {
    audioFx.playClick();
    setBusyKey('camera');
    try {
      await perms.requestCamera();
    } finally {
      setBusyKey(null);
    }
  };

  const handleRefreshAll = async () => {
    audioFx.playClick();
    setBusyKey('refresh');
    try {
      await perms.refreshAllPermissions();
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopyCoords = () => {
    if (loc.latitude === null || loc.longitude === null) return;
    navigator.clipboard
      .writeText(`${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)} (${loc.label || 'GPS'})`)
      .catch(() => {});
    setCopiedCoords(true);
    audioFx.playClick();
    window.setTimeout(() => setCopiedCoords(false), 1800);
  };

  return (
    <>
      {/* Side Permissions Trigger Button in Header */}
      <button
        type="button"
        onClick={() => {
          audioFx.playClick();
          setIsOpen(true);
        }}
        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
          perms.essentialGrantedCount > 0
            ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/50'
            : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
        }`}
        title="Manage Location, Microphone, Notifications, and Camera permissions"
      >
        <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
        <span>Permissions</span>
        <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-slate-950/80 text-cyan-300 border border-cyan-500/30 tabular-nums">
          {perms.essentialGrantedCount}/{perms.essentialTotalCount}
        </span>
      </button>

      {/* Slide-Over Permissions Drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
            onClick={() => setIsOpen(false)}
          />

          {/* Right Drawer Panel */}
          <aside className="relative z-10 w-[390px] max-w-[94vw] h-full bg-[#080e1d] border-l border-cyan-500/35 shadow-[-16px_0_48px_rgba(0,0,0,0.75)] flex flex-col">
            {/* Drawer Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/85">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-hud text-sm font-bold uppercase tracking-wider text-white">
                    Permissions Center
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {perms.essentialGrantedCount} of {perms.essentialTotalCount} essential permissions active
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  audioFx.playClick();
                  setIsOpen(false);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close permissions drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Permissions Stack */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {/* 1. Location Access (GPS) */}
              <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Location (GPS)</div>
                      <div className="text-[11px] text-slate-400">
                        Local weather, nearby search & live check-in
                      </div>
                    </div>
                  </div>
                  {renderStatusBadge(perms.location)}
                </div>

                {loc.status === 'granted' && loc.latitude !== null && loc.longitude !== null && (
                  <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-cyan-200 font-medium truncate">
                        {loc.label || 'Verified GPS'}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyCoords}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer shrink-0"
                      >
                        {copiedCoords ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedCoords ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <div className="font-mono-tech text-[11px] text-slate-400">
                      {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                      {loc.accuracy !== null ? ` (±${loc.accuracy}m)` : ''}
                    </div>
                  </div>
                )}

                {loc.errorMessage && (
                  <p className="text-[11px] text-rose-300 leading-relaxed">{loc.errorMessage}</p>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyKey === 'location' || loc.status === 'requesting'}
                    onClick={handleRequestLocation}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    {busyKey === 'location' || loc.status === 'requesting' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Navigation className="w-3.5 h-3.5" />
                    )}
                    <span>{loc.status === 'granted' ? 'Refresh GPS' : 'Allow Location'}</span>
                  </button>

                  {loc.status === 'granted' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          audioFx.playClick();
                          if (loc.isWatching) {
                            loc.stopLiveTracking();
                          } else {
                            loc.startLiveTracking();
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          loc.isWatching
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                            : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>{loc.isWatching ? 'Live ON' : 'Live'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          audioFx.playClick();
                          loc.clearLocation();
                        }}
                        className="p-2 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-700 transition-colors cursor-pointer"
                        title="Clear saved location"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>

                <label className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs text-slate-300 cursor-pointer">
                  <span>Sync location with Vayonex</span>
                  <input
                    type="checkbox"
                    checked={loc.shareWithOwner}
                    onChange={(e) => loc.setShareWithOwner(e.target.checked)}
                    className="accent-cyan-400 w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>

              {/* 2. Microphone */}
              <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                      <Mic className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Microphone</div>
                      <div className="text-[11px] text-slate-400">
                        Live Voice Assistant & voice commands
                      </div>
                    </div>
                  </div>
                  {renderStatusBadge(perms.microphone)}
                </div>
                <button
                  type="button"
                  disabled={busyKey === 'microphone' || perms.microphone === 'unsupported'}
                  onClick={handleRequestMic}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-100 border border-slate-700 text-xs font-medium transition-colors cursor-pointer"
                >
                  {busyKey === 'microphone' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>
                    {perms.microphone === 'granted' ? 'Re-Verify Microphone' : 'Allow Microphone'}
                  </span>
                </button>
              </div>

              {/* 3. Notifications */}
              <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Notifications</div>
                      <div className="text-[11px] text-slate-400">
                        Real-time alerts & reminders from Vayonex
                      </div>
                    </div>
                  </div>
                  {renderStatusBadge(perms.notifications)}
                </div>
                <button
                  type="button"
                  disabled={busyKey === 'notifications' || perms.notifications === 'unsupported'}
                  onClick={handleRequestNotifications}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-100 border border-slate-700 text-xs font-medium transition-colors cursor-pointer"
                >
                  {busyKey === 'notifications' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Bell className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span>
                    {perms.notifications === 'granted'
                      ? 'Notifications Active'
                      : 'Allow Notifications'}
                  </span>
                </button>
              </div>

              {/* 4. Camera */}
              <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-300">
                      <Camera className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Camera</div>
                      <div className="text-[11px] text-slate-400">
                        Visual capture for Image & Video Analysis
                      </div>
                    </div>
                  </div>
                  {renderStatusBadge(perms.camera)}
                </div>
                <button
                  type="button"
                  disabled={busyKey === 'camera' || perms.camera === 'unsupported'}
                  onClick={handleRequestCamera}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-slate-100 border border-slate-700 text-xs font-medium transition-colors cursor-pointer"
                >
                  {busyKey === 'camera' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5 text-blue-400" />
                  )}
                  <span>{perms.camera === 'granted' ? 'Re-Verify Camera' : 'Allow Camera'}</span>
                </button>
              </div>

              {/* 5. Clipboard Status */}
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <ClipboardCheck className="w-4 h-4 text-slate-400" />
                  <div>
                    <div className="text-xs font-semibold text-slate-200">Clipboard</div>
                    <div className="text-[11px] text-slate-500">Quick copy for answers & code</div>
                  </div>
                </div>
                {renderStatusBadge(perms.clipboard)}
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/90 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Changes sync automatically
              </span>
              <button
                type="button"
                disabled={busyKey === 'refresh'}
                onClick={handleRefreshAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/35 text-xs font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busyKey === 'refresh' ? 'animate-spin' : ''}`} />
                <span>Refresh All</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

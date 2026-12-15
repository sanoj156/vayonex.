import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  UserRound,
  Loader2,
  AlertCircle,
  ExternalLink,
  Sparkles,
  Copy,
  Check,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  googleSignInAccount,
  completeGoogleRedirectIfPresent,
  formatAuthError,
  getOrCreateDeviceId,
  getDeviceFriendlyLabel,
  markDeviceRemembered,
  getRememberedDeviceInfo,
  markLampDeviceVerified,
  isLampDeviceVerified,
  clearLampDeviceVerified,
  enterGuestMode,
  logout,
  FIREBASE_CONSOLE_PROVIDERS_URL,
} from '../services/firebaseAuth';
import { ensureUserPrivateProfile, registerUserDevice } from '../services/firestoreDb';
import { audioFx } from '../services/audioFx';

interface LampEntryScreenProps {
  currentUser: User | null;
  authReady: boolean;
  onEnterApp: () => void;
  onEnterAsGuest: () => void;
}

const REST_X = 0;
const REST_Y = 122;
const ANCHOR_X = 0;
const ANCHOR_Y = 0;
const MAX_LEASH = 185;
const TRIGGER_DISPLACEMENT = 46;

export const LampEntryScreen: React.FC<LampEntryScreenProps> = ({
  currentUser,
  authReady,
  onEnterApp,
  onEnterAsGuest,
}) => {
  // Lamp illumination & pull-cord physics state
  const [lampOn, setLampOn] = useState(false);
  const [enteringWorkspace, setEnteringWorkspace] = useState(false);
  const [pullProgress, setPullProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [cordPos, setCordPos] = useState({ x: REST_X, y: REST_Y, cx: 0, cy: REST_Y * 0.55 });

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsConsoleSetup, setNeedsConsoleSetup] = useState(false);
  const [consoleUrl, setConsoleUrl] = useState<string>(FIREBASE_CONSOLE_PROVIDERS_URL);
  const [consoleLinkLabel, setConsoleLinkLabel] = useState<string>('Open Firebase Auth Settings');
  const [copyHostname, setCopyHostname] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);
  const [forceShowSignIn, setForceShowSignIn] = useState(false);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const rememberedInfo = getRememberedDeviceInfo();

  const isDeviceRememberedForDirectEntry =
    Boolean(currentUser) &&
    isLampDeviceVerified(currentUser?.uid) &&
    !forceShowSignIn;

  // Mutable physics state inside ref for smooth 60fps requestAnimationFrame
  const physRef = useRef({
    x: REST_X,
    y: REST_Y,
    vx: 0,
    vy: 0,
    cx: 0,
    cy: REST_Y * 0.55,
    dragging: false,
    pointerId: -1,
    startClientX: 0,
    startClientY: 0,
    movedEnoughToDrag: false,
    triggeredInDrag: false,
    rafId: 0,
  });

  const lampOnRef = useRef(lampOn);
  lampOnRef.current = lampOn;
  const onEnterAppRef = useRef(onEnterApp);
  onEnterAppRef.current = onEnterApp;
  const enteredRef = useRef(false);

  const triggerEnterAppOnce = useCallback(() => {
    if (enteredRef.current) return;
    enteredRef.current = true;
    onEnterAppRef.current();
  }, []);

  useEffect(() => {
    let active = true;
    completeGoogleRedirectIfPresent().then((redirectUser) => {
      if (active && redirectUser) {
        setLampOn(true);
        setEnteringWorkspace(true);
        window.setTimeout(() => {
          triggerEnterAppOnce();
        }, 450);
      }
    });
    return () => {
      active = false;
    };
  }, [triggerEnterAppOnce]);

  const toggleLamp = useCallback((forceState?: boolean) => {
    setLampOn((prev) => {
      const next = typeof forceState === 'boolean' ? forceState : !prev;
      if (next) {
        audioFx.playActivation();
      } else {
        audioFx.playClick();
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!lampOn || !authReady) return;
    if (isDeviceRememberedForDirectEntry && currentUser) {
      setEnteringWorkspace(true);
      markDeviceRemembered(currentUser);
      const timer = window.setTimeout(() => {
        triggerEnterAppOnce();
      }, 650);
      return () => window.clearTimeout(timer);
    }
  }, [lampOn, authReady, isDeviceRememberedForDirectEntry, currentUser, triggerEnterAppOnce]);

  useEffect(() => {
    return () => {
      if (physRef.current.rafId) {
        cancelAnimationFrame(physRef.current.rafId);
      }
    };
  }, []);

  const startSpringReturn = useCallback(() => {
    const p = physRef.current;
    if (p.rafId) cancelAnimationFrame(p.rafId);

    const step = () => {
      if (p.dragging) return;

      const stiffness = 0.14;
      const damping = 0.80;

      const dx = REST_X - p.x;
      const dy = REST_Y - p.y;
      p.vx = (p.vx + dx * stiffness) * damping;
      p.vy = (p.vy + dy * stiffness) * damping;
      p.x += p.vx;
      p.y += p.vy;

      const targetCx = (ANCHOR_X + p.x) * 0.5 - p.vx * 1.4;
      const targetCy = (ANCHOR_Y + p.y) * 0.52 + Math.abs(p.x) * 0.12;
      p.cx += (targetCx - p.cx) * 0.25;
      p.cy += (targetCy - p.cy) * 0.25;

      const distFromRest = Math.hypot(p.x - REST_X, p.y - REST_Y);
      setPullProgress(Math.min(1, distFromRest / TRIGGER_DISPLACEMENT));
      setCordPos({ x: p.x, y: p.y, cx: p.cx, cy: p.cy });

      if (distFromRest < 0.35 && Math.hypot(p.vx, p.vy) < 0.15) {
        p.x = REST_X;
        p.y = REST_Y;
        p.vx = 0;
        p.vy = 0;
        p.cx = 0;
        p.cy = REST_Y * 0.55;
        setPullProgress(0);
        setCordPos({ x: REST_X, y: REST_Y, cx: 0, cy: REST_Y * 0.55 });
        p.rafId = 0;
        return;
      }

      p.rafId = requestAnimationFrame(step);
    };

    p.rafId = requestAnimationFrame(step);
  }, []);

  const clientToSvgLocal = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: REST_X, y: REST_Y };
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const local = pt.matrixTransform(ctm.inverse());
      return { x: local.x, y: local.y };
    }
    const rect = svg.getBoundingClientRect();
    const scaleX = 420 / Math.max(rect.width, 1);
    const scaleY = 320 / Math.max(rect.height, 1);
    return {
      x: (clientX - rect.left) * scaleX - 210,
      y: (clientY - rect.top) * scaleY - 10,
    };
  }, []);

  const updateDragFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const p = physRef.current;
      if (!p.dragging) return;

      if (Math.hypot(clientX - p.startClientX, clientY - p.startClientY) > 6) {
        p.movedEnoughToDrag = true;
      }

      const raw = clientToSvgLocal(clientX, clientY);
      const distFromAnchor = Math.hypot(raw.x - ANCHOR_X, raw.y - ANCHOR_Y);
      let nx = raw.x;
      let ny = raw.y;
      if (distFromAnchor > MAX_LEASH) {
        const ratio = MAX_LEASH / distFromAnchor;
        nx = ANCHOR_X + (raw.x - ANCHOR_X) * ratio;
        ny = ANCHOR_Y + (raw.y - ANCHOR_Y) * ratio;
      }
      ny = Math.max(12, ny);

      const prevX = p.x;
      const prevY = p.y;
      p.x = nx;
      p.y = ny;
      p.vx = (nx - prevX) * 0.45;
      p.vy = (ny - prevY) * 0.45;

      const slack = Math.max(0, 1 - distFromAnchor / MAX_LEASH);
      p.cx = (ANCHOR_X + nx) * 0.45;
      p.cy = (ANCHOR_Y + ny) * 0.55 + slack * 24;

      const displacementFromRest = Math.hypot(nx - REST_X, ny - REST_Y);
      const progress = Math.min(1, displacementFromRest / TRIGGER_DISPLACEMENT);
      setPullProgress(progress);
      setCordPos({ x: p.x, y: p.y, cx: p.cx, cy: p.cy });

      if (!p.triggeredInDrag && displacementFromRest >= TRIGGER_DISPLACEMENT) {
        p.triggeredInDrag = true;
        toggleLamp();
      }
    },
    [clientToSvgLocal, toggleLamp]
  );

  const finishDrag = useCallback(() => {
    const p = physRef.current;
    if (!p.dragging) return;
    p.dragging = false;
    p.pointerId = -1;
    setIsDragging(false);

    if (!p.movedEnoughToDrag && !p.triggeredInDrag) {
      p.y = REST_Y + 34;
      p.x = REST_X + 10;
      p.vy = 4;
      toggleLamp();
    }

    startSpringReturn();
  }, [startSpringReturn, toggleLamp]);

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (ev: PointerEvent) => {
      if (physRef.current.pointerId === -1 || ev.pointerId === physRef.current.pointerId) {
        updateDragFromClient(ev.clientX, ev.clientY);
      }
    };
    const onUp = (ev: PointerEvent) => {
      if (physRef.current.pointerId === -1 || ev.pointerId === physRef.current.pointerId) {
        finishDrag();
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDragging, updateDragFromClient, finishDrag]);

  const handleKnobPointerDown = (e: React.PointerEvent<SVGGElement>) => {
    e.preventDefault();
    const p = physRef.current;
    if (p.rafId) {
      cancelAnimationFrame(p.rafId);
      p.rafId = 0;
    }
    p.dragging = true;
    p.pointerId = e.pointerId;
    p.startClientX = e.clientX;
    p.startClientY = e.clientY;
    p.movedEnoughToDrag = false;
    p.triggeredInDrag = false;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // window listeners handle fallback seamlessly
    }
  };

  const handleKnobPointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (physRef.current.dragging && physRef.current.pointerId === e.pointerId) {
      updateDragFromClient(e.clientX, e.clientY);
    }
  };

  const handleKnobPointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (physRef.current.dragging && physRef.current.pointerId === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      finishDrag();
    }
  };

  const finalizeUserLogin = async (user: User) => {
    markDeviceRemembered(user);
    markLampDeviceVerified(user.uid);
    const deviceId = getOrCreateDeviceId();
    const deviceLabel = getDeviceFriendlyLabel();
    void ensureUserPrivateProfile(user).catch(() => {});
    void registerUserDevice(user, deviceId, deviceLabel).catch(() => {});
    setEnteringWorkspace(true);
    window.setTimeout(() => {
      triggerEnterAppOnce();
    }, 450);
  };

  const handleSwitchAccount = async () => {
    audioFx.playClick();
    clearLampDeviceVerified();
    setForceShowSignIn(true);
    setEnteringWorkspace(false);
    await logout().catch(() => {});
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setNeedsConsoleSetup(false);
    setCopyHostname(null);
    setCopiedHost(false);
    setBusyAction('google');
    try {
      const user = await googleSignInAccount();
      if (user) {
        audioFx.playAcknowledge();
        await finalizeUserLogin(user);
      }
    } catch (err: any) {
      const formatted = formatAuthError(err, 'Google');
      setErrorMsg(formatted.message);
      setNeedsConsoleSetup(formatted.needsConsoleSetup);
      setConsoleUrl(formatted.consoleUrl || FIREBASE_CONSOLE_PROVIDERS_URL);
      setConsoleLinkLabel(formatted.consoleLinkLabel || 'Open Firebase Console');
      setCopyHostname(formatted.copyHostname || null);
      setCopiedHost(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGuestContinue = () => {
    audioFx.playAcknowledge();
    enterGuestMode();
    if (!enteredRef.current) {
      enteredRef.current = true;
      onEnterAsGuest();
    }
  };

  const returningDisplayName =
    currentUser?.displayName ||
    (currentUser?.email ? currentUser.email.split('@')[0] : currentUser?.phoneNumber) ||
    rememberedInfo?.displayName ||
    '';

  const cordPath = `M ${ANCHOR_X} ${ANCHOR_Y} Q ${cordPos.cx.toFixed(1)} ${cordPos.cy.toFixed(1)} ${cordPos.x.toFixed(1)} ${cordPos.y.toFixed(1)}`;
  const knobGlowOpacity = lampOn ? 0.95 : 0.45 + pullProgress * 0.55;
  const knobGlowRadius = lampOn ? 22 : 16 + pullProgress * 12;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between overflow-y-auto overflow-x-hidden select-none transition-colors duration-700 ${
        lampOn ? 'bg-[#0b0e17]' : 'bg-[#04060c]'
      }`}
    >
      {/* Warm Ambient Lamp Cone of Light */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 transition-opacity duration-700 ${
          lampOn ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(ellipse 68% 62% at 50% 130px, rgba(251, 191, 36, 0.22) 0%, rgba(245, 158, 11, 0.09) 38%, rgba(14, 165, 233, 0.04) 64%, rgba(4, 6, 12, 0) 85%)',
        }}
      />

      {!lampOn && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transition-opacity duration-500"
          style={{
            background:
              'radial-gradient(circle 220px at 50% 245px, rgba(251, 191, 36, 0.08) 0%, rgba(4, 6, 12, 0) 72%)',
          }}
        />
      )}

      {/* TOP HANGING PENDANT LAMP + FREE-HAND MOVABLE PULL CORD */}
      <div className="relative z-20 flex flex-col items-center w-full shrink-0">
        <div
          className={`w-[2px] transition-all duration-500 ${
            lampOn ? 'h-9 bg-slate-600' : 'h-16 bg-slate-800'
          }`}
        />

        <div className="relative flex flex-col items-center">
          <div className="w-9 h-3.5 rounded-t-md bg-gradient-to-b from-slate-600 to-slate-800 border border-slate-600/60" />

          <svg
            width="164"
            height="68"
            viewBox="0 0 164 68"
            className="overflow-visible drop-shadow-[0_14px_24px_rgba(0,0,0,0.75)]"
          >
            <defs>
              <linearGradient id="lampShadeGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={lampOn ? '#334155' : '#1e293b'} />
                <stop offset="50%" stopColor={lampOn ? '#1e293b' : '#0f172a'} />
                <stop offset="100%" stopColor="#090d16" />
              </linearGradient>
              <radialGradient id="bulbInnerGlow" cx="50%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#fef9c3" />
                <stop offset="45%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#d97706" stopOpacity="0" />
              </radialGradient>
            </defs>

            <path
              d="M 60 2 L 104 2 L 154 62 Q 82 70 10 62 Z"
              fill="url(#lampShadeGrad)"
              stroke={lampOn ? 'rgba(251,191,36,0.45)' : 'rgba(148,163,184,0.22)'}
              strokeWidth="1.2"
            />
            <ellipse
              cx="82"
              cy="62"
              rx="70"
              ry="7"
              fill={lampOn ? '#fde68a' : '#0b101d'}
              fillOpacity={lampOn ? 0.85 : 0.95}
              stroke={lampOn ? '#fcd34d' : '#1e293b'}
              strokeWidth="1"
            />
            <circle
              cx="82"
              cy="64"
              r={lampOn ? 15 : 9}
              fill={lampOn ? 'url(#bulbInnerGlow)' : '#1e293b'}
              className="transition-all duration-500"
            />
            {lampOn && (
              <circle
                cx="82"
                cy="64"
                r="26"
                fill="#fbbf24"
                fillOpacity="0.24"
                className="animate-pulse"
              />
            )}
          </svg>

          <div
            className="relative -mt-1.5"
            style={{
              width: 380,
              height: lampOn ? 155 : 275,
              transition: 'height 500ms ease',
            }}
          >
            <svg
              ref={svgRef}
              viewBox="-210 -10 420 320"
              className="w-full h-full overflow-visible touch-none"
              aria-label="Interactive lamp pull cord"
            >
              <defs>
                <radialGradient id="beadHalo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#fef08a" stopOpacity="0.95" />
                  <stop offset="45%" stopColor="#f59e0b" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="beadCore" cx="35%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="40%" stopColor="#fde047" />
                  <stop offset="100%" stopColor="#d97706" />
                </radialGradient>
              </defs>

              <circle
                cx={ANCHOR_X}
                cy={ANCHOR_Y}
                r="3.2"
                fill={lampOn ? '#fcd34d' : '#64748b'}
              />

              <path
                d={cordPath}
                fill="none"
                stroke={lampOn ? '#fde68a' : '#94a3b8'}
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d={cordPath}
                fill="none"
                stroke={lampOn ? '#fffbeb' : '#cbd5e1'}
                strokeOpacity="0.45"
                strokeWidth="0.9"
                strokeDasharray="3 3"
              />

              <g
                transform={`translate(${cordPos.x.toFixed(1)}, ${cordPos.y.toFixed(1)})`}
                onPointerDown={handleKnobPointerDown}
                onPointerMove={handleKnobPointerMove}
                onPointerUp={handleKnobPointerUp}
                onPointerCancel={handleKnobPointerUp}
                className={isDragging ? 'cursor-grabbing' : 'cursor-grab'}
                role="button"
                tabIndex={0}
                aria-label="Pull the lamp cord"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleLamp();
                  }
                }}
              >
                <circle cx="0" cy="0" r="34" fill="transparent" />
                <circle
                  cx="0"
                  cy="0"
                  r={knobGlowRadius}
                  fill="url(#beadHalo)"
                  opacity={knobGlowOpacity}
                  className={!isDragging ? 'animate-pulse' : ''}
                />
                {isDragging && pullProgress > 0.08 && (
                  <circle
                    cx="0"
                    cy="0"
                    r={13 + pullProgress * 8}
                    fill="none"
                    stroke="#fde047"
                    strokeOpacity={0.35 + pullProgress * 0.5}
                    strokeWidth="1.4"
                  />
                )}
                <circle
                  cx="0"
                  cy="0"
                  r={isDragging ? 9.5 : 8.5}
                  fill="url(#beadCore)"
                  stroke="#fef9c3"
                  strokeWidth="1.2"
                />
              </g>
            </svg>
          </div>
        </div>
      </div>

      {/* CENTER CONTENT AREA */}
      <div className="relative z-20 flex-1 w-full max-w-sm px-5 flex flex-col items-center justify-center my-2">
        {!lampOn ? (
          <div className="text-center space-y-2.5 opacity-85">
            <h1 className="font-hud text-3xl sm:text-4xl font-semibold tracking-[0.22em] text-slate-200/90 uppercase">
              VAYONEX
            </h1>
            {isDeviceRememberedForDirectEntry && returningDisplayName && (
              <div className="space-y-1.5">
                <p className="text-xs text-amber-200/80 tracking-wide">
                  Device remembered for {returningDisplayName}
                </p>
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="text-[11px] text-slate-400 hover:text-amber-200 underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Switch account
                </button>
              </div>
            )}
          </div>
        ) : enteringWorkspace || (authReady && isDeviceRememberedForDirectEntry) ? (
          <div className="w-full text-center space-y-4 py-8 animate-fade-in">
            <div className="w-12 h-12 mx-auto rounded-full bg-amber-400/15 border border-amber-300/40 flex items-center justify-center text-amber-200">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-2xl font-semibold text-white tracking-tight">
                Welcome back{returningDisplayName ? `, ${returningDisplayName}` : ''}
              </h2>
              <p className="text-sm text-amber-100/75">
                Opening your Vayonex workspace...
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs text-amber-200/80 pt-1">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Syncing workspace</span>
            </div>
          </div>
        ) : !authReady ? (
          <div className="flex items-center gap-2.5 text-sm text-amber-200/80 py-10">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Checking session...</span>
          </div>
        ) : (
          /* CLEAN ENTRY CARD: ONLY CONTINUE WITH GOOGLE + CONTINUE AS GUEST */
          <div className="w-full rounded-2xl bg-[#0d1323]/92 border border-amber-300/25 shadow-[0_24px_80px_rgba(0,0,0,0.7),0_0_60px_rgba(251,191,36,0.12)] backdrop-blur-md p-6 sm:p-7 space-y-5 select-text animate-fade-in">
            <div className="text-center space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-300/90">
                Vayonex
              </div>
              <h2 className="text-2xl font-semibold text-white tracking-tight">
                Welcome to Vayonex
              </h2>
              <p className="text-xs text-slate-400">
                Sign in with Google or jump right in as Guest
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed break-words">{errorMsg}</span>
                </div>
                {copyHostname && (
                  <div className="ml-6 flex items-center gap-2 bg-slate-950/80 border border-slate-700/80 rounded-md px-2.5 py-1.5">
                    <code className="text-[11px] text-amber-200 truncate flex-1">{copyHostname}</code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(copyHostname).catch(() => {});
                        setCopiedHost(true);
                        window.setTimeout(() => setCopiedHost(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 shrink-0 cursor-pointer"
                    >
                      {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedHost ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
                {needsConsoleSetup && (
                  <a
                    href={consoleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 underline underline-offset-2 ml-6"
                  >
                    <span>{consoleLinkLabel}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-900 font-semibold text-sm transition-colors cursor-pointer"
              >
                {busyAction === 'google' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleGuestContinue}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 hover:text-white font-medium text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                <UserRound className="w-4 h-4 text-amber-300" />
                <span>Continue as Guest</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM INSTRUCTION */}
      <div className="relative z-20 w-full text-center px-6 pb-7 pt-3 shrink-0">
        {!lampOn ? (
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-medium tracking-wide text-amber-100/90">
              Pull the lamp cord
            </p>
            <p className="text-xs text-slate-400">
              {isDeviceRememberedForDirectEntry
                ? 'Drag the glowing bead in any direction to open your Vayonex workspace'
                : 'Drag the glowing bead in any direction to turn on the light'}
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Pull the lamp cord again anytime to switch off the light
          </p>
        )}
      </div>
    </div>
  );
};

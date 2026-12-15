import React, { useState, useEffect, useCallback, memo } from 'react';
import {
  Cpu,
  Home,
  Calendar,
  Mail,
  Search,
  Youtube,
  Globe,
  Share2,
  Sparkles,
  Shield,
  Volume2,
  VolumeX,
  Clock,
  Zap,
  Activity,
  LogOut,
  Monitor,
  Radio,
  MessageSquare,
  Lightbulb,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import {
  SmartHomeState,
  AppHubTab,
  JarvisMessage,
} from './types';
import { VoiceCore } from './components/VoiceCore';
import { AiChatHub } from './components/AiChatHub';
import { SmartHomeHub } from './components/SmartHomeHub';
import { CalendarHub } from './components/CalendarHub';
import { MailHub } from './components/MailHub';
import { GoogleHub } from './components/hubs/GoogleHub';
import { YouTubeHub } from './components/hubs/YouTubeHub';
import { GeminiHub } from './components/hubs/GeminiHub';
import { ChromeHub } from './components/hubs/ChromeHub';
import { FacebookHub } from './components/hubs/FacebookHub';
import { WindowsAppsHub } from './components/hubs/WindowsAppsHub';
import { ChromeOSFlexHub } from './components/hubs/ChromeOSFlexHub';
import { SystemDiagnosticsHub } from './components/hubs/SystemDiagnosticsHub';
import { OwnerViewHub } from './components/hubs/OwnerViewHub';
import { CreatorHub } from './components/hubs/CreatorHub';
import { LampEntryScreen } from './components/LampEntryScreen';
import { LiveVoiceModal } from './components/LiveVoiceModal';
import { NotificationToast } from './components/NotificationToast';
import { PermissionsDrawer } from './components/PermissionsDrawer';
import { AuthSignInModal } from './components/AuthSignInModal';
import type { User } from 'firebase/auth';
import {
  initAuth,
  logout,
  completeEmailLinkSignInIfPresent,
  markDeviceRemembered,
  getOrCreateDeviceId,
  getDeviceFriendlyLabel,
  resendVerificationEmail,
  reloadCurrentUser,
  formatPublicContactLabel,
  enterGuestMode,
  isGuestModeActive,
  clearGuestMode,
} from './services/firebaseAuth';
import {
  PRIMARY_OWNER_EMAIL,
  fetchOwnerAppSettings,
  isPrimaryOwner,
  isUserCloudSyncEligible,
  ensureUserPrivateProfile,
  registerUserDevice,
  subscribeUserPersonalMemories,
  upsertDirectoryUser,
  logVisitOrLoginEvent,
  logPublicVisitEvent,
  logUserSearchQuery,
  getTodayDateKey,
  PersonalMemoryRecord,
} from './services/firestoreDb';
import { audioFx } from './services/audioFx';
import { voiceService } from './services/voiceService';
import { locationService } from './services/locationService';
import { permissionsService } from './services/permissionsService';

// Initial Smart Home State for Stark Tower & Workshop
const initialSmartHomeState: SmartHomeState = {
  protocol: 'normal',
  lights: [
    { id: 'living_room_lights', name: 'Living Room Arc Array', room: 'Main Penthouse', isOn: true, brightness: 80, color: 'cyan' },
    { id: 'lab_lights', name: 'Stark R&D Workshop Lights', room: 'Sub-Level 3 Lab', isOn: true, brightness: 95, color: 'cyan' },
    { id: 'bedroom_lights', name: 'Master Suite Illumination', room: 'Private Quarters', isOn: false, brightness: 40, color: 'warm' },
    { id: 'perimeter_lights', name: 'Perimeter Floodlights', room: 'Courtyard & Grounds', isOn: true, brightness: 70, color: 'cyan' },
  ],
  climate: {
    currentTemp: 71,
    targetTemp: 72,
    humidity: 44,
    mode: 'cool',
    fanSpeed: 'auto',
  },
  locks: [
    { id: 'tower_blast_doors', name: 'Main Tower Blast Doors', location: 'Ground Entryway', isLocked: false, type: 'door' },
    { id: 'lab_airlock', name: 'Sub-Level Lab Airlock', location: 'Lab Entrance', isLocked: false, type: 'airlock' },
    { id: 'garage_vault', name: 'Mark 85 Armor Vault', location: 'Sub-Level 4', isLocked: true, type: 'vault' },
    { id: 'perimeter_shield', name: 'Perimeter Force Field', location: 'Malibu Exterior', isLocked: false, type: 'shield' },
  ],
  cameras: [
    { id: 'cam_1', name: 'Sub-Level 3 Workshop Core', zone: 'Laboratory', status: 'active', nightVision: false },
    { id: 'cam_2', name: 'Penthouse Living 360', zone: 'Living Quarters', status: 'active', nightVision: false },
    { id: 'cam_3', name: 'Front Entrance & Perimeter', zone: 'Security Gate', status: 'active', nightVision: false },
    { id: 'cam_4', name: 'Tower Roof & Helipad', zone: 'Aviation Deck', status: 'active', nightVision: false },
  ],
  arcReactor: {
    outputMW: 99.4,
    coreTempC: 38.2,
    batteryLevel: 98.7,
    status: 'optimal',
  },
  audioSystem: {
    isPlaying: false,
    trackTitle: 'AC/DC - Back in Black',
    volume: 75,
  },
};

// Isolated clock component so the 1-second tick NEVER re-renders the entire application
const TacticalClock = memo(() => {
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleDateString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }) +
          ' // ' +
          now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        audioFx.playClick();
      }}
      className="flex items-center gap-2 text-cyan-400 hover:text-cyan-300 bg-slate-900/40 hover:bg-slate-900/80 px-2 py-1 rounded border border-cyan-500/20 transition-all cursor-pointer"
      title="Current date and time"
    >
      <Clock className="w-4 h-4 text-cyan-500" />
      <span>{currentTime || 'CALIBRATING CLOCK...'}</span>
    </button>
  );
});

TacticalClock.displayName = 'TacticalClock';

export default function App() {
  const [hasEnteredApp, setHasEnteredApp] = useState(false);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => isGuestModeActive());
  const [activeTab, setActiveTab] = useState<AppHubTab>('aichat');
  const [smartHomeState, setSmartHomeState] = useState<SmartHomeState>(initialSmartHomeState);
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userProfile, setUserProfile] = useState<{
    displayName?: string | null;
    email?: string | null;
    phoneNumber?: string | null;
  } | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [ownerBroadcastMessage, setOwnerBroadcastMessage] = useState<string>('');
  const [lastActionSummary, setLastActionSummary] = useState<string>('System online. All sensors calibrated.');
  const [personalMemories, setPersonalMemories] = useState<PersonalMemoryRecord[]>(() => {
    try {
      const raw = localStorage.getItem('vayonex_local_personal_memories_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [creatorChatPrompt, setCreatorChatPrompt] = useState<string>('');
  const [verifBannerBusy, setVerifBannerBusy] = useState(false);
  const [verifBannerMsg, setVerifBannerMsg] = useState<string | null>(null);

  // Pre-fill query for satellite hubs if launched via voice
  const [hubSearchQuery, setHubSearchQuery] = useState<string>('');
  const [isLiveVoiceOpen, setIsLiveVoiceOpen] = useState<boolean>(false);

  // Communications log
  const [messages, setMessages] = useState<JarvisMessage[]>([
    {
      id: 'msg_1',
      sender: 'jarvis',
      text: 'Good day, Sir. Vayonex is online with Deep Research and real-time web verification active. How may I assist you?',
      timestamp: new Date(),
    },
  ]);

  // Complete passwordless email verification link sign-in if returning from inbox link
  useEffect(() => {
    void completeEmailLinkSignInIfPresent();
  }, []);

  // Initialize Firebase Auth listener, remember device, sync profile, and load owner broadcast
  useEffect(() => {
    const unsubscribe = initAuth(
      (user) => {
        setAuthReady(true);
        setCurrentUser(user);
        setIsAuthenticated(true);
        setIsGuestMode(false);
        clearGuestMode();
        setUserProfile({
          displayName: user.displayName,
          email: user.email,
          phoneNumber: user.phoneNumber,
        });
        markDeviceRemembered(user);
        void ensureUserPrivateProfile(user).catch(() => {});
        void registerUserDevice(user, getOrCreateDeviceId(), getDeviceFriendlyLabel()).catch(() => {});
        void locationService.syncCurrentLocationToCloud(false);

        // Record verified user directory file + visit/login analytics (deduplicated per tab/day)
        if (isUserCloudSyncEligible(user)) {
          const today = getTodayDateKey();
          const loginSessionKey = `vayonex_login_logged_${today}_${user.uid}`;
          const alreadyLoggedLogin =
            typeof sessionStorage !== 'undefined' && sessionStorage.getItem(loginSessionKey) === '1';
          const permSnap = permissionsService.toFirestoreMap();
          const locLabel = locationService.getState().label || '';
          void upsertDirectoryUser(user, {
            permissions: permSnap,
            locationLabel: locLabel,
            incrementVisit: !alreadyLoggedLogin,
            incrementLogin: !alreadyLoggedLogin,
          });
          void logPublicVisitEvent(user);
          if (!alreadyLoggedLogin) {
            try {
              sessionStorage.setItem(loginSessionKey, '1');
            } catch {}
            void logVisitOrLoginEvent(user, 'login');
          }
        } else {
          void logPublicVisitEvent(null);
        }

        fetchOwnerAppSettings()
          .then((cfg) => setOwnerBroadcastMessage(cfg.ownerBannerMessage || ''))
          .catch(() => {});
      },
      () => {
        setAuthReady(true);
        setCurrentUser(null);
        setIsAuthenticated(false);
        setUserProfile(null);
        setOwnerBroadcastMessage('');
        // Count normal / guest visitor immediately upon opening Vayonex (deduplicated per tab/day)
        void logPublicVisitEvent(null);
      }
    );

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, []);

  // Live Firestore Personal Memory subscription for verified signed-in users
  const userSyncEligible = isUserCloudSyncEligible(currentUser);
  useEffect(() => {
    if (!currentUser || !userSyncEligible) return;
    const unsub = subscribeUserPersonalMemories(
      currentUser.uid,
      (items) => {
        setPersonalMemories(items);
        try {
          localStorage.setItem('vayonex_local_personal_memories_v1', JSON.stringify(items));
        } catch {
          // ignore
        }
      },
      () => {
        // fallback gracefully to cached local memories
      }
    );
    return () => unsub();
  }, [currentUser?.uid, userSyncEligible]);

  // Universal Jarvis Command Processor
  const processJarvisCommand = async (userPrompt: string): Promise<string> => {
    void logUserSearchQuery(currentUser, userPrompt, 'voice');
    // Add user message to log
    const userMsg: JarvisMessage = {
      id: 'usr_' + Date.now(),
      sender: 'user',
      text: userPrompt,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);

    // Helper to format search results and responses as concise, conversational speech for Text-To-Speech
    const formatAsConversationalSpeech = (rawText: string): string => {
      if (!rawText) return 'Sir, real-time research telemetry has been synchronized.';

      let cleaned = rawText
        // Remove citations like [1], [2], [1, 2], [source: ...]
        .replace(/\[\s*(?:\d+(?:\s*,\s*\d+)*|source:[^\]]+)\s*\]/gi, '')
        // Remove markdown bold, italic, code
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        // Remove markdown headers
        .replace(/^#+\s+/gm, '')
        // Remove bullet lists and numbers
        .replace(/^[\*\-\+]\s+/gm, '')
        .replace(/^\d+\.\s+/gm, '')
        // Remove raw URLs
        .replace(/https?:\/\/[^\s]+/gi, '')
        // Remove emojis and non-standard symbols
        .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
        // Normalize multiple spaces and line breaks
        .replace(/\s+/g, ' ')
        .trim();

      // Ensure concise conversational length (1 to 2 crisp spoken sentences)
      const sentences = cleaned.split(/(?<=[.?!])\s+/);
      if (sentences.length > 2) {
        cleaned = sentences.slice(0, 2).join(' ').trim();
      }

      // Add conversational honorific if not present
      if (!cleaned.toLowerCase().includes('sir') && !cleaned.toLowerCase().includes('boss')) {
        cleaned = `Sir, ${cleaned}`;
      }

      return cleaned;
    };

    // Google Search Tool Real-Time Information Retrieval Intent Detection
    // 1. Trending Songs & Music Telemetry
    const isTrendingSongQuery =
      /(?:trending|trend|popular|latest|new|hit|chartbuster|top\s*\d+|billboard|viral)\s*(?:song|songs|gaana|gaane|track|tracks|music|playlist|album)/i.test(userPrompt) ||
      /(?:badshah|arijit|sidhu|diljit|honey singh|karan aujla|shubh)\s+(?:ka|ki|ke|top|latest|trending|new)/i.test(userPrompt);

    // 2. Product Availability & E-Commerce Telemetry (Amazon, Flipkart, sample papers, stocks)
    const isProductAvailabilityQuery =
      /(?:available|availability|in\s*stock|out\s*of\s*stock|price|cost|kitne\s*ka|rate|buy|kharidna|sample\s*paper|sample\s*papers|amazon|amason|flipkart|meesho|myntra)/i.test(userPrompt);

    // 3. General Knowledge, Current Affairs & Real-Time Facts
    const isGeneralKnowledgeQuery =
      /(?:who\s*is|what\s*is|where\s*is|when\s*was|why\s*is|how\s*does|explain|tell\s*me\s*about|meaning\s*of|kaun\s*hai|kya\s*hai|kyun|kaise|kahan|kab|history|science|news|score|weather|capital|fact|president|prime\s*minister|currency|population)/i.test(userPrompt);

    // Always connect every question to Live Google Search unless explicit Maps/local action
    const isSearchIntent = true;

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.sender === 'user' ? 'user' : 'model',
        text: m.text,
      }));

      const activeLocation = locationService.getLocationPayload();
      const memoryPayload = personalMemories
        .slice(0, 15)
        .map((m) => ({ title: m.title, content: m.content }));
      let res = await fetch('/api/gemini/grounded-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userPrompt,
          history: historyPayload,
          mode: 'search',
          enableGoogleSearch: true,
          userLocation: activeLocation,
          personalMemories: memoryPayload,
          searchCategory: isTrendingSongQuery
            ? 'trending_songs'
            : isProductAvailabilityQuery
            ? 'product_availability'
            : isGeneralKnowledgeQuery
            ? 'general_knowledge'
            : 'general',
        }),
      });

      let data: any = await res.json().catch(() => ({}));

      if (!res.ok || !data?.text) {
        const backupRes = await fetch('/api/gemini/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: userPrompt,
            history: historyPayload,
            userLocation: activeLocation,
            personalMemories: memoryPayload,
          }),
        });
        const backupData: any = await backupRes.json().catch(() => ({}));
        if (backupRes.ok && backupData?.text) {
          res = backupRes;
          data = {
            text: backupData.text,
            functionCalls: backupData.functionCalls || [],
            sources: [],
            searchQueries: [],
            groundingType: 'none',
          };
        }
      }

      if (!res.ok || !data?.text) {
        throw new Error(data?.error || 'Neural core communication failed');
      }

      const rawText = data.text || 'At your command, Sir.';
      let jarvisReplyText = formatAsConversationalSpeech(rawText);
      let executedAction = '';

      // Process any function call triggers
      if (data.functionCalls && data.functionCalls.length > 0) {
        for (const call of data.functionCalls) {
          const { name, args } = call;

          if (name === 'controlSmartHome') {
            const { target, action, value } = args;
            executedAction = `Smart Home: ${action} on ${target} ${value ? `(${value})` : ''}`;

            setSmartHomeState((prev) => {
              let updatedLights = [...prev.lights];
              let updatedClimate = { ...prev.climate };
              let updatedLocks = [...prev.locks];

              if (target === 'all_lights' || target.includes('lights')) {
                const turnOn = action === 'on' || (action === 'toggle' && !updatedLights[0]?.isOn);
                updatedLights = updatedLights.map((l) => {
                  if (target === 'all_lights' || l.id === target || target.includes(l.room.toLowerCase())) {
                    return {
                      ...l,
                      isOn: turnOn,
                      brightness: value ? parseInt(value, 10) : turnOn ? 80 : 0,
                    };
                  }
                  return l;
                });
              }

              if (target === 'thermostat' || action === 'set_temp') {
                const tempVal = parseInt(value, 10) || 72;
                updatedClimate.targetTemp = tempVal;
              }

              if (target.includes('lock') || target.includes('door') || target.includes('shield')) {
                const shouldLock = action === 'lock';
                updatedLocks = updatedLocks.map((lk) => {
                  if (target.includes(lk.id) || target.includes('all') || target.includes(lk.type)) {
                    return { ...lk, isLocked: shouldLock };
                  }
                  return lk;
                });
              }

              return {
                ...prev,
                lights: updatedLights,
                climate: updatedClimate,
                locks: updatedLocks,
              };
            });
          } else if (name === 'setProtocol') {
            const { protocol } = args;
            executedAction = `Protocol switch: ${protocol.toUpperCase()}`;
            setSmartHomeState((prev) => ({
              ...prev,
              protocol: protocol as any,
            }));
            if (protocol === 'defense') {
              audioFx.playAlert();
            } else {
              audioFx.playAcknowledge();
            }
          } else if (name === 'launchApp') {
            const { appName, query } = args;
            executedAction = `Launched satellite application: ${appName.toUpperCase()}`;
            if (query) {
              setHubSearchQuery(query);
            }
            const lowerApp = (appName || '').toLowerCase();
            const windowsApps = [
              'windows',
              'calculator',
              'calc',
              'notepad',
              'notes',
              'settings',
              'display-settings',
              'network-settings',
              'bluetooth-settings',
              'sound-settings',
              'windows-update',
              'camera',
              'terminal',
              'paint',
              'explorer',
              'clock',
              'photos',
              'snipping',
              'store',
              'vscode',
              'edge',
              'system-info',
              'xbox',
              'spotify',
              'whatsapp',
            ];

            if (windowsApps.includes(lowerApp)) {
              setActiveTab('windows');
              const uriMap: Record<string, string> = {
                calculator: 'calculator:',
                calc: 'calculator:',
                notepad: 'notepad:',
                notes: 'notepad:',
                settings: 'ms-settings:',
                'display-settings': 'ms-settings:display',
                'network-settings': 'ms-settings:network-wifi',
                'bluetooth-settings': 'ms-settings:bluetooth',
                'sound-settings': 'ms-settings:sound',
                'windows-update': 'ms-settings:windowsupdate',
                camera: 'microsoft.windows.camera:',
                terminal: 'wt:',
                paint: 'ms-paint:',
                explorer: 'search-ms:',
                clock: 'ms-clock:',
                photos: 'ms-photos:',
                snipping: 'ms-screenclip:',
                store: 'ms-windows-store:',
                vscode: 'vscode:',
                edge: 'microsoft-edge:',
                'system-info': 'ms-settings:about',
                xbox: 'xbox:',
                spotify: 'spotify:',
                whatsapp: 'whatsapp:',
              };
              const targetUri = uriMap[lowerApp];
              if (targetUri) {
                try {
                  const link = document.createElement('a');
                  link.href = targetUri;
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                } catch {}
              }
            } else if (lowerApp === 'chromeos' || lowerApp === 'flex' || lowerApp === 'messages' || lowerApp === 'ads' || lowerApp === 'googleads') {
              setActiveTab('chromeos');
            } else if (lowerApp === 'diagnostics' || lowerApp === 'brain' || lowerApp === 'telemetry') {
              if (isPrimaryOwner(currentUser)) {
                setActiveTab('diagnostics');
              }
            } else if (lowerApp === 'analyzer' || lowerApp === 'video' || lowerApp === 'channel') {
              setActiveTab('chromeos');
              setHubSearchQuery(query || 'analyze');
            } else if (appName === 'google') {
              setActiveTab('google');
            } else if (appName === 'youtube') {
              setActiveTab('youtube');
              setSmartHomeState((prev) => ({
                ...prev,
                audioSystem: {
                  ...prev.audioSystem,
                  isPlaying: true,
                  trackTitle: query || 'Streaming Track',
                },
              }));
            } else if (appName === 'chrome') {
              setActiveTab('chrome');
            } else if (lowerApp === 'aichat' || lowerApp === 'chat') {
              setActiveTab('aichat');
            } else if (appName === 'gemini') {
              setActiveTab('gemini');
            } else if (appName === 'facebook') {
              setActiveTab('facebook');
            } else if (appName === 'mail') {
              setActiveTab('mail');
            } else if (appName === 'calendar') {
              setActiveTab('calendar');
            } else if (appName === 'smarthome') {
              setActiveTab('smarthome');
            }
          } else if (name === 'manageCalendar') {
            executedAction = 'Accessed Calendar Schedule';
            setActiveTab('calendar');
          } else if (name === 'manageMail') {
            executedAction = 'Accessed Mail Communications';
            setActiveTab('mail');
          } else if (name === 'setQuietMode') {
            const { active } = args;
            voiceService.setQuietMode(Boolean(active));
            executedAction = active ? 'Sleep Mode Activated (Vayonex Quiet)' : 'Vayonex Awakened (Voice Active)';
            if (active) {
              audioFx.playClick();
            } else {
              audioFx.playAcknowledge();
            }
          } else if (name === 'requestLocation') {
            executedAction = 'Requested Device Location Access';
            locationService.requestLocation().then((loc) => {
              if (loc.status === 'granted') {
                setLastActionSummary(`Location synced: ${loc.label || `${loc.latitude?.toFixed(3)}, ${loc.longitude?.toFixed(3)}`}`);
                audioFx.playAcknowledge();
              }
            });
          }
        }
      }

      if (executedAction) {
        setLastActionSummary(executedAction);
      }

      // Add Jarvis reply to communications log
      const jarvisMsg: JarvisMessage = {
        id: 'jarvis_' + Date.now(),
        sender: 'jarvis',
        text: jarvisReplyText,
        timestamp: new Date(),
        actionTaken: executedAction,
        groundingType: data.groundingType && data.groundingType !== 'none'
          ? data.groundingType
          : (data.sources && data.sources.length > 0) || isSearchIntent
          ? 'search'
          : 'none',
        groundingSources: data.sources || [],
        searchQueries: data.searchQueries || [],
        modelUsed: data.modelUsed,
      };

      setMessages((prev) => [...prev, jarvisMsg]);
      return jarvisReplyText;
    } catch (err: any) {
      console.error('Error processing command:', err);
      const errorReply = 'Pardon me, Sir. A communication latency occurred with the central core.';
      setMessages((prev) => [
        ...prev,
        {
          id: 'err_' + Date.now(),
          sender: 'jarvis',
          text: errorReply,
          timestamp: new Date(),
        },
      ]);
      return errorReply;
    }
  };

  const handleLogout = async () => {
    audioFx.playClick();
    await logout();
    setCurrentUser(null);
    setIsAuthenticated(false);
    setIsGuestMode(false);
    setUserProfile(null);
    setHasEnteredApp(false);
  };

  const handleOpenSignIn = () => {
    audioFx.playClick();
    setIsAuthModalOpen(true);
  };

  const handleVoiceHint = async (cmd: string) => {
    await processJarvisCommand(cmd);
  };

  // Immediately prime audio output inside the user click gesture so Live Voice activates & speaks without extra taps
  const handleOpenLiveVoice = () => {
    audioFx.playActivation();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.getVoices();
      } catch {}
    }
    setIsLiveVoiceOpen(true);
  };

  const isOwnerUser = isPrimaryOwner(currentUser);

  // Strict Owner-only protection: never leave a non-owner on Owner View or Brain & Diagnostics
  useEffect(() => {
    if (!isOwnerUser && (activeTab === 'owner' || activeTab === 'diagnostics')) {
      setActiveTab('aichat');
    }
  }, [isOwnerUser, activeTab]);

  const navTabs: { id: AppHubTab; label: string; icon: any; badge?: string }[] = [
    { id: 'hud', label: 'Command HUD', icon: Zap },
    { id: 'aichat', label: 'AI Chat', icon: MessageSquare, badge: 'Image & Video' },
    { id: 'creator', label: 'Creator', icon: Sparkles, badge: personalMemories.length > 0 ? `${personalMemories.length} Mem` : 'Media & Mem' },
    ...(isOwnerUser
      ? [
          { id: 'owner' as AppHubTab, label: 'Owner View', icon: Shield, badge: 'Owner Only' },
          { id: 'diagnostics' as AppHubTab, label: 'Brain & Diagnostics', icon: Activity, badge: 'Owner Only' },
        ]
      : []),
    { id: 'chromeos', label: 'Cloud OS Suite', icon: Globe, badge: '20 Apps + Analyzer' },
    { id: 'live-voice', label: 'Live Voice', icon: Radio, badge: 'Real-Time' },
    { id: 'windows', label: 'Windows Apps', icon: Monitor, badge: 'Full Access' },
    { id: 'smarthome', label: 'Smart Home & Lab', icon: Home, badge: `${smartHomeState.lights.filter((l) => l.isOn).length} On` },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'mail', label: 'Mail Relay', icon: Mail },
    { id: 'google', label: 'Live Search & News', icon: Search, badge: 'Fact-Check' },
    { id: 'youtube', label: 'YouTube', icon: Youtube },
    { id: 'gemini', label: 'Neural Core', icon: Cpu, badge: 'AI Engine' },
    { id: 'chrome', label: 'Web Browser', icon: Globe },
    { id: 'facebook', label: 'Social Radar', icon: Share2 },
  ];

  const handleEnterFromLamp = useCallback(() => {
    setIsGuestMode(false);
    setHasEnteredApp(true);
    setActiveTab('aichat');
  }, []);

  const handleEnterAsGuest = useCallback(() => {
    enterGuestMode();
    setIsGuestMode(true);
    setHasEnteredApp(true);
    setActiveTab('aichat');
    void logPublicVisitEvent(null);
  }, []);

  // Interactive Dark-Room Pull-Cord Lamp Entry Screen
  if (!hasEnteredApp) {
    return (
      <LampEntryScreen
        currentUser={currentUser}
        authReady={authReady}
        onEnterApp={handleEnterFromLamp}
        onEnterAsGuest={handleEnterAsGuest}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#060913] text-[#e0f2fe] hud-scanlines relative flex flex-col selection:bg-cyan-500 selection:text-slate-950">
      {/* Background Subtle Tech Grid */}
      <div className="absolute inset-0 hud-grid pointer-events-none opacity-40" />

      {/* Top Holographic Navigation Bar */}
      <header className="relative z-20 border-b border-cyan-500/30 bg-slate-950/90 px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Logo & System Title */}
          <button
            type="button"
            onClick={() => {
              audioFx.playReactorPulse();
              setActiveTab('hud');
            }}
            className="flex items-center gap-3 text-left hover:opacity-95 transition-all cursor-pointer group active:scale-95"
            title="Return to Command HUD"
          >
            <div className="relative flex items-center justify-center w-10 h-10 rounded-lg bg-cyan-950/80 border border-cyan-400/50 shadow-[0_0_15px_rgba(0,240,255,0.3)] group-hover:border-cyan-300 transition-all">
              <Zap className="w-5 h-5 text-cyan-400 group-hover:scale-110 transition-transform" />
              <div className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-cyan-400" />
            </div>
            <div>
              <div className="font-hud text-lg font-bold tracking-wider text-cyan-300 flex items-center gap-2 group-hover:text-cyan-200 transition-colors">
                <span>Vayonex</span>
                <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 group-hover:bg-cyan-500/40">
                  DEEP RESEARCH
                </span>
              </div>
              <div className="text-[10px] font-mono-tech text-cyan-500/80 tracking-widest uppercase group-hover:text-cyan-400">
                VAYONEX INTELLIGENCE // TACTICAL VOICE ASSISTANT
              </div>
            </div>
          </button>

          {/* Center Tactical Readouts */}
          <div className="hidden md:flex items-center gap-6 text-xs font-mono-tech">
            <TacticalClock />
            {isOwnerUser && (
              <button
                type="button"
                onClick={() => {
                  audioFx.playClick();
                  setActiveTab('diagnostics');
                }}
                className="flex items-center gap-2 text-slate-300 hover:text-cyan-300 bg-slate-900/40 hover:bg-slate-900/80 px-2 py-1 rounded border border-cyan-500/20 transition-all cursor-pointer"
                title="Open System Diagnostics"
              >
                <Activity className="w-4 h-4 text-emerald-400" />
                <span>REACTOR: <strong className="text-cyan-300">99.4 MW</strong></span>
              </button>
            )}
          </div>

          {/* Right: Unified Permissions Side Drawer + Owner View (Owner Only) + AI Chat + Media Lab + Creator */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <PermissionsDrawer />
            {isOwnerUser && (
              <button
                type="button"
                onClick={() => {
                  audioFx.playClick();
                  setActiveTab(activeTab === 'owner' ? 'aichat' : 'owner');
                }}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                  activeTab === 'owner'
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                    : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                }`}
                title="Open Owner View Console"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Owner View</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                audioFx.playClick();
                setActiveTab(activeTab === 'aichat' ? 'hud' : 'aichat');
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                activeTab === 'aichat'
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/50'
              }`}
              title="Open AI Chat & Media Analysis"
            >
              <MessageSquare className="w-4 h-4" />
              <span>AI Chat</span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioFx.playClick();
                setActiveTab(activeTab === 'creator' ? 'aichat' : 'creator');
              }}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                activeTab === 'creator'
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/45'
              }`}
              title="Open Creator Studio, Image/Video Analyzer & Personal Memory"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Creator</span>
            </button>
            <button
              type="button"
              onClick={() => {
                audioFx.playClick();
                setHasEnteredApp(false);
              }}
              className="p-2 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-amber-300/90 hover:text-amber-200 border border-slate-700/80 transition-colors cursor-pointer"
              title="Return to Lamp Screen"
            >
              <Lightbulb className="w-4 h-4" />
            </button>
            {isAuthenticated && userProfile ? (
              <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-cyan-500/30 text-xs font-mono-tech">
                <div className="w-6 h-6 rounded-full bg-cyan-500/30 border border-cyan-400 text-cyan-300 flex items-center justify-center font-bold">
                  {(
                    userProfile.displayName ||
                    formatPublicContactLabel(userProfile.email, userProfile.phoneNumber) ||
                    'U'
                  )
                    .replace(/^@/, '')[0]
                    ?.toUpperCase() || 'U'}
                </div>
                <div className="hidden sm:block text-left">
                  <div className="text-slate-200 font-semibold truncate max-w-[120px]">
                    {userProfile.displayName ||
                      formatPublicContactLabel(userProfile.email, userProfile.phoneNumber) ||
                      'User Profile'}
                  </div>
                  <div className="text-[10px] text-cyan-400/80 truncate max-w-[140px]">
                    {formatPublicContactLabel(userProfile.email, userProfile.phoneNumber)}
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-1 text-slate-400 hover:text-red-400 transition-colors ml-1 cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : isGuestMode ? (
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-tech">
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <UserRound className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Guest</span>
                </span>
                <button
                  type="button"
                  onClick={handleOpenSignIn}
                  className="px-2 py-0.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] cursor-pointer transition-colors"
                >
                  Sign In
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Holographic Secondary Navigation Bar */}
      <nav className="relative z-10 border-b border-cyan-500/20 bg-slate-950/60 px-4">
        <div className="max-w-7xl mx-auto flex items-center gap-1 overflow-x-auto py-2">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  if (tab.id === 'live-voice') {
                    handleOpenLiveVoice();
                  } else {
                    audioFx.playClick();
                    setActiveTab(tab.id);
                  }
                }}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-mono-tech uppercase tracking-wider rounded-lg transition-all whitespace-nowrap border ${
                  isActive
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400 shadow-[0_0_15px_rgba(0,240,255,0.3)] font-semibold'
                    : 'bg-transparent text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/40 hover:border-cyan-500/30'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-400 border border-cyan-500/30">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Optional Owner Broadcast Banner */}
      {ownerBroadcastMessage && (
        <div className="relative z-10 bg-cyan-950/70 border-b border-cyan-500/30 px-4 py-2 text-center text-xs text-cyan-100">
          <span className="font-mono-tech uppercase text-cyan-400 mr-2">[Owner Notice]</span>
          <span>{ownerBroadcastMessage}</span>
        </div>
      )}

      {/* Email Verification Prompt for Email/Password accounts (unlocks Firestore cross-device sync) */}
      {currentUser && !userSyncEligible && (
        <div className="relative z-10 bg-amber-950/50 border-b border-amber-500/30 px-4 py-2 text-xs text-amber-100">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              {verifBannerMsg ||
                (currentUser.email?.toLowerCase() === PRIMARY_OWNER_EMAIL
                  ? `Verify ${currentUser.email} via your inbox link (or sign in with Google / +91 9263078543) to unlock Owner View and cloud sync.`
                  : `Verify ${currentUser.email} to sync your personal memory & chat history to the cloud across devices.`)}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={verifBannerBusy}
                onClick={async () => {
                  setVerifBannerBusy(true);
                  try {
                    await resendVerificationEmail();
                    setVerifBannerMsg('Verification email sent! Click the link in your inbox, then tap Refresh.');
                  } catch {
                    setVerifBannerMsg('Unable to send email right now. Please wait a moment and try again.');
                  } finally {
                    setVerifBannerBusy(false);
                  }
                }}
                className="px-2.5 py-1 rounded bg-slate-900/90 hover:bg-slate-800 border border-amber-400/40 text-amber-200 cursor-pointer"
              >
                Resend Email
              </button>
              <button
                type="button"
                disabled={verifBannerBusy}
                onClick={async () => {
                  setVerifBannerBusy(true);
                  try {
                    const refreshed = await reloadCurrentUser();
                    if (refreshed) {
                      setCurrentUser(refreshed);
                      if (refreshed.emailVerified) {
                        setVerifBannerMsg(null);
                      } else {
                        setVerifBannerMsg('Email is not verified yet. Please click the link in your inbox.');
                      }
                    }
                  } finally {
                    setVerifBannerBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${verifBannerBusy ? 'animate-spin' : ''}`} />
                <span>I&apos;ve Verified</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto p-4 md:p-6">
        {/* Unified Multi-Provider & OTP Sign-In Modal */}
        <AuthSignInModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onAuthSuccess={() => {
            setIsGuestMode(false);
            clearGuestMode();
            void locationService.syncCurrentLocationToCloud(true);
          }}
          onContinueAsGuest={() => {
            enterGuestMode();
            setIsGuestMode(true);
          }}
        />

        {/* Vayonex Live API Voice Modal */}
        <LiveVoiceModal
          isOpen={isLiveVoiceOpen}
          onClose={() => setIsLiveVoiceOpen(false)}
        />

        {activeTab === 'hud' && (
          <VoiceCore
            smartHomeState={smartHomeState}
            onProcessCommand={processJarvisCommand}
            messages={messages}
            lastActionSummary={lastActionSummary}
            isOwnerUser={isOwnerUser}
            onOpenLiveVoice={handleOpenLiveVoice}
            onQuickLaunchApp={(app, q) => {
              if ((app === 'owner' || app === 'diagnostics') && !isOwnerUser) return;
              if (q) setHubSearchQuery(q);
              setActiveTab(app as any);
            }}
          />
        )}

        {activeTab === 'aichat' && (
          <AiChatHub
            currentUser={currentUser}
            personalMemories={personalMemories}
            initialPrompt={creatorChatPrompt}
            onClearInitialPrompt={() => setCreatorChatPrompt('')}
            onOpenLiveVoice={handleOpenLiveVoice}
            onOpenCreator={() => setActiveTab('creator')}
          />
        )}

        {activeTab === 'creator' && (
          <CreatorHub
            currentUser={currentUser}
            memories={personalMemories}
            onLocalMemoriesChange={setPersonalMemories}
            onUserReloaded={(reloaded) => {
              if (reloaded) setCurrentUser(reloaded);
            }}
            onOpenAuthModal={handleOpenSignIn}
            onLaunchPromptInChat={(prompt) => {
              setCreatorChatPrompt(prompt);
              setActiveTab('aichat');
            }}
          />
        )}

        {activeTab === 'owner' && isOwnerUser && (
          <OwnerViewHub
            currentUser={currentUser}
            authReady={authReady}
            onOpenAuthModal={handleOpenSignIn}
          />
        )}

        {activeTab === 'diagnostics' && isOwnerUser && (
          <SystemDiagnosticsHub />
        )}

        {activeTab === 'chromeos' && (
          <ChromeOSFlexHub
            initialQuery={hubSearchQuery}
            onVoiceCommandHint={handleVoiceHint}
            onOpenAppTab={(tab) => {
              if ((tab === 'owner' || tab === 'diagnostics') && !isOwnerUser) return;
              setActiveTab(tab as any);
            }}
          />
        )}

        {activeTab === 'windows' && (
          <WindowsAppsHub
            onSpeak={(text) => {
              voiceService.speak(text).catch(console.warn);
            }}
          />
        )}

        {activeTab === 'smarthome' && (
          <SmartHomeHub
            state={smartHomeState}
            onUpdateState={setSmartHomeState}
            onVoiceCommandHint={handleVoiceHint}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarHub
            isAuthenticated={isAuthenticated}
            onAuthChange={setIsAuthenticated}
            onVoiceCommandHint={handleVoiceHint}
          />
        )}

        {activeTab === 'mail' && (
          <MailHub
            isAuthenticated={isAuthenticated}
            onAuthChange={setIsAuthenticated}
            onVoiceCommandHint={handleVoiceHint}
          />
        )}

        {activeTab === 'google' && (
          <GoogleHub
            initialQuery={hubSearchQuery}
            onVoiceCommandHint={handleVoiceHint}
          />
        )}

        {activeTab === 'youtube' && (
          <YouTubeHub
            initialQuery={hubSearchQuery}
            onVoiceCommandHint={handleVoiceHint}
            onTrackChanged={(title) => {
              setSmartHomeState((prev) => ({
                ...prev,
                audioSystem: {
                  ...prev.audioSystem,
                  isPlaying: true,
                  trackTitle: title,
                },
              }));
            }}
          />
        )}

        {activeTab === 'gemini' && (
          <GeminiHub
            onVoiceCommandHint={handleVoiceHint}
            onOpenLiveVoice={handleOpenLiveVoice}
          />
        )}

        {activeTab === 'chrome' && (
          <ChromeHub
            onVoiceCommandHint={handleVoiceHint}
          />
        )}

        {activeTab === 'facebook' && (
          <FacebookHub
            onVoiceCommandHint={handleVoiceHint}
          />
        )}
      </main>

      {/* Floating Real-time Inbound Notification Toast */}
      <NotificationToast onOpenApp={() => setActiveTab('chromeos')} />

      {/* Footer Status Bar */}
      <footer className="relative z-10 border-t border-cyan-500/20 bg-slate-950/90 px-4 py-2.5 text-xs font-mono-tech text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              audioFx.playClick();
              setActiveTab('hud');
            }}
            className="flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
            title="Jump to Command HUD"
          >
            <span className="w-2 h-2 rounded-full bg-cyan-400" />
            <span>VAYONEX VOICE RECOGNITION: ACTIVE</span>
          </button>
          {isOwnerUser && (
            <>
              <span className="hidden sm:inline text-slate-600">|</span>
              <button
                type="button"
                onClick={() => {
                  audioFx.playClick();
                  setActiveTab('diagnostics');
                }}
                className="hidden sm:inline hover:text-cyan-400 transition-colors cursor-pointer text-left"
                title="Inspect System Diagnostics"
              >
                VAYONEX INTELLIGENCE GRID
              </button>
            </>
          )}
        </div>
        <div className="flex items-center gap-4 text-cyan-500/80">
          {smartHomeState.audioSystem.isPlaying && (
            <button
              type="button"
              onClick={() => {
                audioFx.playClick();
                setActiveTab('youtube');
              }}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-950/50 hover:bg-red-900/50 text-red-300 border border-red-500/30 transition-colors cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
              <span className="truncate max-w-[200px]">NOW PLAYING: {smartHomeState.audioSystem.trackTitle}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              audioFx.playClick();
              setActiveTab('smarthome');
            }}
            className="hover:text-cyan-300 transition-colors cursor-pointer"
            title="Manage Smart Home Protocols"
          >
            PROTOCOL: <strong className="text-cyan-300">{smartHomeState.protocol.toUpperCase()}</strong>
          </button>
          <button
            type="button"
            onClick={() => {
              audioFx.playClick();
              setActiveTab('gemini');
            }}
            className="hover:text-cyan-300 transition-colors cursor-pointer"
            title="Open Neural Core"
          >
            VOICE ENGINE: <strong className="text-cyan-300">VAYONEX NEURAL VOICE</strong>
          </button>
        </div>
      </footer>
    </div>
  );
}

import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Monitor,
  Calculator,
  FileText,
  Settings,
  Camera,
  FolderOpen,
  Terminal,
  Palette,
  Music,
  MessageSquare,
  Mail,
  Globe,
  Youtube,
  ExternalLink,
  Play,
  Sparkles,
  CheckCircle,
  Video,
  VideoOff,
  Copy,
  Trash2,
  Search,
  Wifi,
  Bluetooth,
  Volume2,
  RefreshCw,
  Clock,
  Image,
  Scissors,
  ShoppingBag,
  Code2,
  Cpu,
  Gamepad2,
  MapPin,
  Calendar,
  Sliders,
  Pause,
  RotateCcw,
} from 'lucide-react';
import { audioFx } from '../../services/audioFx';
import { voiceService } from '../../services/voiceService';

type WindowsAppCategory = 'system' | 'productivity' | 'media' | 'communication' | 'developer';

interface WindowsAppItem {
  id: string;
  name: string;
  category: WindowsAppCategory;
  description: string;
  uriScheme: string;
  webFallbackUrl?: string;
  icon: React.ComponentType<{ className?: string }>;
  hotkey?: string;
  color: string;
  hasHudTool?: 'calc' | 'notepad' | 'terminal' | 'camera' | 'clock';
}

const WINDOWS_APPS: WindowsAppItem[] = [
  // Productivity
  {
    id: 'calc',
    name: 'Calculator',
    category: 'productivity',
    description: 'Standard, scientific, and programmer calculator',
    uriScheme: 'calculator:',
    icon: Calculator,
    hotkey: 'Win + Calc',
    color: 'from-amber-500/20 to-amber-950/40 border-amber-500/40 text-amber-300',
    hasHudTool: 'calc',
  },
  {
    id: 'notepad',
    name: 'Notepad',
    category: 'productivity',
    description: 'Fast text editor for notes, scripts, and logs',
    uriScheme: 'notepad:',
    icon: FileText,
    hotkey: 'Win + Notepad',
    color: 'from-blue-500/20 to-blue-950/40 border-blue-500/40 text-blue-300',
    hasHudTool: 'notepad',
  },
  {
    id: 'explorer',
    name: 'File Explorer',
    category: 'productivity',
    description: 'Browse local drives, downloads, documents, and network folders',
    uriScheme: 'search-ms:',
    icon: FolderOpen,
    hotkey: 'Win + E',
    color: 'from-sky-500/20 to-sky-950/40 border-sky-500/40 text-sky-300',
  },
  {
    id: 'clock',
    name: 'Clock & Alarms',
    category: 'productivity',
    description: 'Focus sessions, world clock, alarms, timers, and stopwatch',
    uriScheme: 'ms-clock:',
    icon: Clock,
    color: 'from-indigo-500/20 to-indigo-950/40 border-indigo-500/40 text-indigo-300',
    hasHudTool: 'clock',
  },
  {
    id: 'snipping',
    name: 'Snipping Tool',
    category: 'productivity',
    description: 'Instant screen capture, region screenshots, and annotations',
    uriScheme: 'ms-screenclip:',
    icon: Scissors,
    hotkey: 'Win + Shift + S',
    color: 'from-violet-500/20 to-violet-950/40 border-violet-500/40 text-violet-300',
  },
  {
    id: 'calendar',
    name: 'Windows Calendar',
    category: 'productivity',
    description: 'Desktop schedule, appointments, and reminders',
    uriScheme: 'outlookcal:',
    icon: Calendar,
    color: 'from-cyan-500/20 to-cyan-950/40 border-cyan-500/40 text-cyan-300',
  },

  // System & Settings
  {
    id: 'settings',
    name: 'Windows Settings',
    category: 'system',
    description: 'Main Windows system preferences and device control center',
    uriScheme: 'ms-settings:',
    icon: Settings,
    hotkey: 'Win + I',
    color: 'from-cyan-500/20 to-cyan-950/40 border-cyan-500/40 text-cyan-300',
  },
  {
    id: 'display-settings',
    name: 'Display & Monitors',
    category: 'system',
    description: 'Resolution, brightness, night light, and multi-monitor layout',
    uriScheme: 'ms-settings:display',
    icon: Monitor,
    color: 'from-sky-500/20 to-sky-950/40 border-sky-500/40 text-sky-300',
  },
  {
    id: 'network-settings',
    name: 'Network & Wi-Fi',
    category: 'system',
    description: 'Wi-Fi connections, Ethernet, VPN, and network diagnostics',
    uriScheme: 'ms-settings:network-wifi',
    icon: Wifi,
    color: 'from-emerald-500/20 to-emerald-950/40 border-emerald-500/40 text-emerald-300',
  },
  {
    id: 'bluetooth-settings',
    name: 'Bluetooth & Devices',
    category: 'system',
    description: 'Pair wireless headphones, keyboards, mice, and peripherals',
    uriScheme: 'ms-settings:bluetooth',
    icon: Bluetooth,
    color: 'from-blue-500/20 to-blue-950/40 border-blue-500/40 text-blue-300',
  },
  {
    id: 'sound-settings',
    name: 'Sound & Audio',
    category: 'system',
    description: 'Output speakers, microphone input levels, and audio mixer',
    uriScheme: 'ms-settings:sound',
    icon: Volume2,
    color: 'from-teal-500/20 to-teal-950/40 border-teal-500/40 text-teal-300',
  },
  {
    id: 'windows-update',
    name: 'Windows Update',
    category: 'system',
    description: 'Check for security patches, driver updates, and OS upgrades',
    uriScheme: 'ms-settings:windowsupdate',
    icon: RefreshCw,
    color: 'from-amber-500/20 to-amber-950/40 border-amber-500/40 text-amber-300',
  },
  {
    id: 'system-info',
    name: 'System Info & Specs',
    category: 'system',
    description: 'Processor, RAM, Windows edition, and device hardware details',
    uriScheme: 'ms-settings:about',
    icon: Cpu,
    color: 'from-slate-500/20 to-slate-900/60 border-slate-500/40 text-slate-300',
  },
  {
    id: 'store',
    name: 'Microsoft Store',
    category: 'system',
    description: 'Browse and install official Windows apps, utilities, and games',
    uriScheme: 'ms-windows-store:',
    icon: ShoppingBag,
    color: 'from-blue-500/20 to-indigo-950/40 border-blue-500/40 text-blue-300',
  },
  {
    id: 'personalization',
    name: 'Personalization',
    category: 'system',
    description: 'Themes, wallpaper, dark mode, taskbar, and accent colors',
    uriScheme: 'ms-settings:personalization',
    icon: Sliders,
    color: 'from-fuchsia-500/20 to-fuchsia-950/40 border-fuchsia-500/40 text-fuchsia-300',
  },

  // Developer
  {
    id: 'terminal',
    name: 'Windows Terminal',
    category: 'developer',
    description: 'PowerShell, Command Prompt, and developer CLI shell',
    uriScheme: 'wt:',
    icon: Terminal,
    hotkey: 'Win + X',
    color: 'from-purple-500/20 to-purple-950/40 border-purple-500/40 text-purple-300',
    hasHudTool: 'terminal',
  },
  {
    id: 'vscode',
    name: 'Visual Studio Code',
    category: 'developer',
    description: 'Code editor, integrated debugger, Git, and extensions',
    uriScheme: 'vscode:',
    icon: Code2,
    color: 'from-sky-500/20 to-blue-950/40 border-sky-500/40 text-sky-300',
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    category: 'developer',
    description: 'Native Windows Chromium browser and web inspector',
    uriScheme: 'microsoft-edge:',
    webFallbackUrl: 'https://www.bing.com',
    icon: Globe,
    color: 'from-teal-500/20 to-cyan-950/40 border-teal-500/40 text-teal-300',
  },

  // Media & Creative
  {
    id: 'camera',
    name: 'Windows Camera',
    category: 'media',
    description: 'Webcam photo capture, video recording, and optical feed',
    uriScheme: 'microsoft.windows.camera:',
    icon: Camera,
    color: 'from-emerald-500/20 to-emerald-950/40 border-emerald-500/40 text-emerald-300',
    hasHudTool: 'camera',
  },
  {
    id: 'paint',
    name: 'Paint (MS Paint)',
    category: 'media',
    description: 'Digital drawing, image editing, diagrams, and sketches',
    uriScheme: 'ms-paint:',
    icon: Palette,
    color: 'from-pink-500/20 to-pink-950/40 border-pink-500/40 text-pink-300',
  },
  {
    id: 'photos',
    name: 'Windows Photos',
    category: 'media',
    description: 'View, organize, and enhance photos and video libraries',
    uriScheme: 'ms-photos:',
    icon: Image,
    color: 'from-cyan-500/20 to-blue-950/40 border-cyan-500/40 text-cyan-300',
  },
  {
    id: 'spotify',
    name: 'Spotify Music',
    category: 'media',
    description: 'Music streaming, playlists, podcasts, and soundtracks',
    uriScheme: 'spotify:',
    webFallbackUrl: 'https://open.spotify.com',
    icon: Music,
    color: 'from-emerald-500/20 to-emerald-950/40 border-emerald-500/40 text-emerald-300',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'media',
    description: 'Videos, music, tutorials, and live broadcasts',
    uriScheme: 'https://www.youtube.com',
    webFallbackUrl: 'https://www.youtube.com',
    icon: Youtube,
    color: 'from-red-500/20 to-red-950/40 border-red-500/40 text-red-300',
  },
  {
    id: 'xbox',
    name: 'Xbox & Gaming',
    category: 'media',
    description: 'PC Game Pass, gaming library, and social party hub',
    uriScheme: 'xbox:',
    icon: Gamepad2,
    color: 'from-green-500/20 to-green-950/40 border-green-500/40 text-green-300',
  },
  {
    id: 'maps',
    name: 'Windows Maps',
    category: 'media',
    description: 'Desktop street maps, satellite imagery, and navigation',
    uriScheme: 'bingmaps:',
    icon: MapPin,
    color: 'from-orange-500/20 to-orange-950/40 border-orange-500/40 text-orange-300',
  },

  // Communication
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'communication',
    description: 'Instant messaging, voice and video calls, and file sharing',
    uriScheme: 'whatsapp:',
    webFallbackUrl: 'https://web.whatsapp.com',
    icon: MessageSquare,
    color: 'from-teal-500/20 to-teal-950/40 border-teal-500/40 text-teal-300',
  },
  {
    id: 'mail',
    name: 'Windows Mail / Outlook',
    category: 'communication',
    description: 'Desktop email client and communications gateway',
    uriScheme: 'mailto:',
    icon: Mail,
    color: 'from-indigo-500/20 to-indigo-950/40 border-indigo-500/40 text-indigo-300',
  },
];

interface WindowsAppsHubProps {
  onSpeak?: (text: string) => void;
}

const NOTEPAD_STORAGE_KEY = 'aigpt_windows_notepad_v1';

export const WindowsAppsHub: React.FC<WindowsAppsHubProps> = ({ onSpeak }) => {
  const [selectedFilter, setSelectedFilter] = useState<'all' | WindowsAppCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastLaunchedApp, setLastLaunchedApp] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<'none' | 'calc' | 'notepad' | 'terminal' | 'camera' | 'clock'>('none');

  // Built-in Calculator State
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [calcMemory, setCalcMemory] = useState<number | null>(null);
  const [calcOp, setCalcOp] = useState<string | null>(null);
  const [calcClearNext, setCalcClearNext] = useState(false);

  // Built-in Notepad State (persisted to localStorage)
  const [scratchNotes, setScratchNotes] = useState(() => {
    try {
      const saved = localStorage.getItem(NOTEPAD_STORAGE_KEY);
      if (saved !== null) return saved;
    } catch {
      // ignore storage errors
    }
    return '// Vayonex Windows Quick Notepad\n- All notes save automatically in your browser\n- Launch native Windows apps or use built-in HUD tools anytime';
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(NOTEPAD_STORAGE_KEY, scratchNotes);
      } catch {
        // ignore quota errors
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [scratchNotes]);

  // Built-in Terminal Shell
  const [terminalInput, setTerminalInput] = useState('');
  const [terminalLogs, setTerminalLogs] = useState<string[]>([
    'Microsoft Windows [Version 10.0.22631]',
    'Vayonex Windows Command Bridge: CONNECTED',
    'Type "help" for available commands (calc, notepad, settings, wifi, bluetooth, vscode, clock, cls).',
  ]);

  // Built-in Camera Feed
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Built-in Stopwatch / Timer State
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setTimerSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning]);

  // Clean up camera on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const openHrefSafely = (href: string, openInNewTab: boolean) => {
    const link = document.createElement('a');
    link.href = href;
    if (openInNewTab) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const triggerLaunchApp = (app: WindowsAppItem) => {
    audioFx.playClick();
    setLastLaunchedApp(app.name);

    const voiceAnnouncement = `Launching ${app.name}.`;
    if (onSpeak) {
      onSpeak(voiceAnnouncement);
    } else {
      voiceService.speak(voiceAnnouncement).catch(() => {});
    }

    try {
      if (app.uriScheme.startsWith('http')) {
        openHrefSafely(app.uriScheme, true);
      } else {
        openHrefSafely(app.uriScheme, false);
        if (app.hasHudTool) {
          setActiveTool(app.hasHudTool);
        }
      }
    } catch (e) {
      console.warn('Failed to launch URI directly:', e);
      if (app.webFallbackUrl && app.webFallbackUrl !== '#') {
        openHrefSafely(app.webFallbackUrl, true);
      }
    }
  };

  const handleLaunchPreset = (presetName: string, appIds: string[]) => {
    audioFx.playAcknowledge();
    const appNames = appIds
      .map((id) => WINDOWS_APPS.find((a) => a.id === id)?.name || id)
      .join(', ');
    const voiceMsg = `${presetName} activated. Launching ${appNames}.`;
    if (onSpeak) onSpeak(voiceMsg);
    else voiceService.speak(voiceMsg).catch(() => {});

    appIds.forEach((id, idx) => {
      const app = WINDOWS_APPS.find((a) => a.id === id);
      if (app) {
        setTimeout(() => {
          triggerLaunchApp(app);
        }, idx * 400);
      }
    });
  };

  // Calculator Logic
  const executeCalcOp = (a: number, b: number, op: string): number => {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '×': return a * b;
      case '÷': return b !== 0 ? a / b : 0;
      default: return b;
    }
  };

  const handleCalcNumber = (num: string) => {
    audioFx.playClick();
    if (calcClearNext || calcDisplay === '0') {
      setCalcDisplay(num === '.' ? '0.' : num);
      setCalcClearNext(false);
    } else {
      if (num === '.' && calcDisplay.includes('.')) return;
      setCalcDisplay(calcDisplay + num);
    }
  };

  const handleCalcOp = (op: string) => {
    audioFx.playClick();
    const current = parseFloat(calcDisplay);
    if (calcMemory === null) {
      setCalcMemory(current);
    } else if (calcOp) {
      const res = executeCalcOp(calcMemory, current, calcOp);
      setCalcMemory(res);
      setCalcDisplay(String(res));
    }
    setCalcOp(op);
    setCalcClearNext(true);
  };

  const handleCalcEquals = () => {
    audioFx.playAcknowledge();
    if (calcMemory !== null && calcOp) {
      const current = parseFloat(calcDisplay);
      const res = executeCalcOp(calcMemory, current, calcOp);
      setCalcDisplay(String(res));
      setCalcMemory(null);
      setCalcOp(null);
      setCalcClearNext(true);
    }
  };

  const handleCalcClear = () => {
    audioFx.playClick();
    setCalcDisplay('0');
    setCalcMemory(null);
    setCalcOp(null);
  };

  // Terminal Logic
  const handleTerminalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim()) return;
    const cmd = terminalInput.trim();
    setTerminalInput('');
    audioFx.playClick();

    const newLogs = [...terminalLogs, `C:\\Users\\Vayonex> ${cmd}`];
    const lower = cmd.toLowerCase();

    if (lower === 'help') {
      newLogs.push(
        'Available Windows Bridge commands:',
        '  status       - Check Windows host & Vayonex subsystems',
        '  list         - List all available Windows app protocols',
        '  calc         - Launch Windows Calculator',
        '  notepad      - Launch Notepad',
        '  settings     - Open Windows Settings',
        '  wifi         - Open Network & Wi-Fi Settings',
        '  bluetooth    - Open Bluetooth & Devices',
        '  vscode       - Launch Visual Studio Code',
        '  clock        - Open Clock & Stopwatch HUD',
        '  camera       - Activate Optical Camera HUD',
        '  cls / clear  - Clear terminal screen'
      );
    } else if (lower === 'cls' || lower === 'clear') {
      setTerminalLogs([]);
      return;
    } else if (lower === 'list') {
      newLogs.push(
        `Registered Windows Apps (${WINDOWS_APPS.length}):`,
        WINDOWS_APPS.map((a) => `  ${a.id.padEnd(18)} -> ${a.uriScheme}`).join('\n')
      );
    } else if (lower === 'status') {
      newLogs.push(
        '[OK] Host OS: Windows 11 / Windows 10 Compatible',
        '[OK] Vayonex Core: Neural Engine Online',
        `[OK] Registered App Protocols: ${WINDOWS_APPS.length} Active`,
        '[OK] Companion HUD Tools: Calculator, Notepad, Terminal, Camera, Clock'
      );
    } else {
      const matched = WINDOWS_APPS.find(
        (a) =>
          lower === a.id ||
          lower.includes(a.id) ||
          lower.includes(a.name.toLowerCase()) ||
          (lower.includes('wifi') && a.id === 'network-settings') ||
          (lower.includes('bluetooth') && a.id === 'bluetooth-settings') ||
          (lower.includes('sound') && a.id === 'sound-settings') ||
          (lower.includes('display') && a.id === 'display-settings') ||
          (lower.includes('update') && a.id === 'windows-update')
      );
      if (matched) {
        newLogs.push(`Executing ${matched.name} (${matched.uriScheme})...`);
        triggerLaunchApp(matched);
      } else {
        newLogs.push(`Command executed: "${cmd}". Type "help" for registered Windows protocols.`);
      }
    }

    setTerminalLogs(newLogs);
  };

  // Camera Toggle
  const toggleCamera = async () => {
    audioFx.playClick();
    if (cameraActive) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setCameraActive(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraActive(true);
      } catch (err) {
        console.warn('Camera access denied or unavailable:', err);
      }
    }
  };

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return WINDOWS_APPS.filter((app) => {
      const matchesCategory = selectedFilter === 'all' || app.category === selectedFilter;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q) ||
        app.uriScheme.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q)
      );
    });
  }, [selectedFilter, searchQuery]);

  const formatTimer = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="p-5 rounded-lg bg-slate-900/90 border border-cyan-500/30 backdrop-blur-md shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-cyan-400 shadow-[0_0_15px_rgba(0,240,255,0.3)]">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-hud text-lg font-bold text-slate-100 tracking-wider">
                  WINDOWS APPLICATIONS & FULL SYSTEM ACCESS
                </h2>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono-tech uppercase bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
                  {WINDOWS_APPS.length} APPS READY
                </span>
              </div>
              <p className="text-xs font-mono-tech text-slate-400 mt-0.5">
                Launch native Windows apps, system settings, and developer tools directly via URI protocols or built-in HUD tools.
              </p>
            </div>
          </div>

          {/* Quick Preset Launchers */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => handleLaunchPreset('Productivity Suite', ['notepad', 'calc', 'explorer'])}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase bg-cyan-950/60 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/40 shadow-sm transition-all"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span>Productivity</span>
            </button>
            <button
              onClick={() => handleLaunchPreset('Developer Workstation', ['terminal', 'vscode', 'notepad'])}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase bg-purple-950/60 hover:bg-purple-900/80 text-purple-300 border border-purple-500/40 shadow-sm transition-all"
            >
              <Terminal className="w-3.5 h-3.5 text-purple-400" />
              <span>Dev Station</span>
            </button>
            <button
              onClick={() => handleLaunchPreset('System Control', ['settings', 'display-settings', 'network-settings'])}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase bg-sky-950/60 hover:bg-sky-900/80 text-sky-300 border border-sky-500/40 shadow-sm transition-all"
            >
              <Settings className="w-3.5 h-3.5 text-sky-400" />
              <span>System Control</span>
            </button>
            <button
              onClick={() => handleLaunchPreset('Media & Entertainment', ['youtube', 'spotify'])}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase bg-red-950/60 hover:bg-red-900/80 text-red-300 border border-red-500/40 shadow-sm transition-all"
            >
              <Play className="w-3.5 h-3.5 text-red-400 fill-current" />
              <span>Media</span>
            </button>
          </div>
        </div>

        {/* Search + Filter Tabs & Status Bar */}
        <div className="mt-5 pt-4 border-t border-cyan-500/20 space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All Apps (${WINDOWS_APPS.length})` },
                  { id: 'system', label: 'System & Settings' },
                  { id: 'productivity', label: 'Productivity' },
                  { id: 'developer', label: 'Developer' },
                  { id: 'media', label: 'Media & Creative' },
                  { id: 'communication', label: 'Communication' },
                ] as const
              ).map((filter) => (
                <button
                  key={filter.id}
                  onClick={() => {
                    audioFx.playClick();
                    setSelectedFilter(filter.id);
                  }}
                  className={`px-3 py-1.5 rounded text-xs font-mono-tech uppercase transition-all ${
                    selectedFilter === filter.id
                      ? 'bg-cyan-500 text-slate-950 font-bold shadow-[0_0_10px_rgba(0,240,255,0.4)]'
                      : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[240px]">
              <Search className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Windows apps or settings..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-cyan-500/30 text-xs font-mono-tech text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tech text-slate-400">
            <span className="text-[11px] text-slate-400">
              Voice Commands: "Open Calculator", "Open Display Settings", "Open VS Code", "Open Snipping Tool", "Open Wi-Fi Settings"
            </span>
            {lastLaunchedApp && (
              <span className="text-cyan-300 flex items-center gap-1.5 bg-cyan-950/60 px-2.5 py-0.5 rounded border border-cyan-500/30">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Last launched: {lastLaunchedApp}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Built-in Companion Tools Panel (placed above grid when active for instant access) */}
      {activeTool !== 'none' && (
        <div className="p-5 rounded-lg bg-slate-900/95 border-2 border-cyan-500/50 shadow-[0_0_30px_rgba(0,240,255,0.2)]">
          <div className="flex items-center justify-between border-b border-cyan-500/30 pb-3 mb-4">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping" />
              <h3 className="font-hud text-sm font-bold text-cyan-300 tracking-wider uppercase">
                Built-In HUD Tool: {activeTool.toUpperCase()}
              </h3>
            </div>
            <button
              onClick={() => {
                audioFx.playClick();
                setActiveTool('none');
              }}
              className="text-xs font-mono-tech text-slate-400 hover:text-red-400 px-2.5 py-1 rounded border border-slate-700 hover:border-red-500/50 transition-colors"
            >
              Close Tool [X]
            </button>
          </div>

          {/* Interactive In-HUD Calculator */}
          {activeTool === 'calc' && (
            <div className="max-w-xs mx-auto p-4 rounded-lg bg-slate-950 border border-amber-500/40 shadow-xl">
              <div className="p-3 bg-slate-900 rounded border border-amber-500/30 text-right font-mono-tech text-2xl text-amber-300 mb-4 overflow-x-auto">
                {calcDisplay}
              </div>
              <div className="grid grid-cols-4 gap-2 font-mono-tech text-sm">
                <button
                  onClick={handleCalcClear}
                  className="col-span-2 p-2.5 bg-red-950/60 hover:bg-red-900/60 text-red-300 rounded border border-red-500/40 font-bold"
                >
                  CLEAR (C)
                </button>
                <button
                  onClick={() => handleCalcOp('÷')}
                  className="p-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded border border-amber-500/30 font-bold"
                >
                  ÷
                </button>
                <button
                  onClick={() => handleCalcOp('×')}
                  className="p-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded border border-amber-500/30 font-bold"
                >
                  ×
                </button>

                {['7', '8', '9'].map((n) => (
                  <button
                    key={n}
                    onClick={() => handleCalcNumber(n)}
                    className="p-2.5 bg-slate-900 hover:bg-slate-800 text-slate-100 rounded border border-slate-700 font-bold"
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => handleCalcOp('-')}
                  className="p-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded border border-amber-500/30 font-bold"
                >
                  -
                </button>

                {['4', '5', '6'].map((n) => (
                  <button
                    key={n}
                    onClick={() => handleCalcNumber(n)}
                    className="p-2.5 bg-slate-900 hover:bg-slate-800 text-slate-100 rounded border border-slate-700 font-bold"
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => handleCalcOp('+')}
                  className="p-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded border border-amber-500/30 font-bold"
                >
                  +
                </button>

                {['1', '2', '3'].map((n) => (
                  <button
                    key={n}
                    onClick={() => handleCalcNumber(n)}
                    className="p-2.5 bg-slate-900 hover:bg-slate-800 text-slate-100 rounded border border-slate-700 font-bold"
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={handleCalcEquals}
                  className="row-span-2 p-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded font-bold shadow-[0_0_10px_rgba(245,158,11,0.5)]"
                >
                  =
                </button>

                <button
                  onClick={() => handleCalcNumber('0')}
                  className="col-span-2 p-2.5 bg-slate-900 hover:bg-slate-800 text-slate-100 rounded border border-slate-700 font-bold"
                >
                  0
                </button>
                <button
                  onClick={() => handleCalcNumber('.')}
                  className="p-2.5 bg-slate-900 hover:bg-slate-800 text-slate-100 rounded border border-slate-700 font-bold"
                >
                  .
                </button>
              </div>
            </div>
          )}

          {/* Interactive In-HUD Notepad */}
          {activeTool === 'notepad' && (
            <div className="space-y-3 max-w-3xl mx-auto">
              <div className="flex items-center justify-between text-xs font-mono-tech text-slate-400">
                <span>Vayonex Quick Notepad (Auto-saved locally)</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      audioFx.playClick();
                      navigator.clipboard.writeText(scratchNotes);
                      if (onSpeak) onSpeak('Notes copied to clipboard.');
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Text</span>
                  </button>
                  <button
                    onClick={() => {
                      audioFx.playClick();
                      setScratchNotes('');
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-red-950/50 hover:bg-red-900/50 text-red-300 border border-red-500/30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>
              <textarea
                value={scratchNotes}
                onChange={(e) => setScratchNotes(e.target.value)}
                rows={8}
                className="w-full p-4 bg-slate-950 border border-blue-500/40 rounded-lg text-slate-100 font-mono-tech text-xs focus:outline-none focus:border-cyan-400"
                placeholder="Type your notes, tasks, or snippets here..."
              />
            </div>
          )}

          {/* Interactive In-HUD Terminal */}
          {activeTool === 'terminal' && (
            <div className="max-w-3xl mx-auto rounded-lg bg-black border border-purple-500/40 p-4 font-mono-tech text-xs shadow-2xl">
              <div className="max-h-56 overflow-y-auto space-y-1 mb-3 text-purple-300 whitespace-pre-wrap">
                {terminalLogs.map((log, i) => (
                  <div key={i} className="leading-relaxed">
                    {log}
                  </div>
                ))}
              </div>
              <form
                onSubmit={handleTerminalSubmit}
                className="flex items-center gap-2 border-t border-purple-500/30 pt-2"
              >
                <span className="text-purple-400 font-bold">&gt;</span>
                <input
                  type="text"
                  value={terminalInput}
                  onChange={(e) => setTerminalInput(e.target.value)}
                  placeholder="Type command (help, list, status, calc, notepad, wifi, vscode, cls)..."
                  className="flex-1 bg-transparent text-purple-200 outline-none text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded text-xs uppercase font-bold"
                >
                  Run
                </button>
              </form>
            </div>
          )}

          {/* Interactive In-HUD Camera */}
          {activeTool === 'camera' && (
            <div className="max-w-xl mx-auto space-y-3">
              <div className="aspect-video bg-black rounded-lg border border-emerald-500/40 flex items-center justify-center relative overflow-hidden">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                {!cameraActive && (
                  <div className="text-center p-6 text-slate-500 font-mono-tech text-xs">
                    <Camera className="w-10 h-10 mx-auto mb-2 text-slate-600" />
                    <span>Camera feed is in standby mode.</span>
                  </div>
                )}
                {cameraActive && (
                  <div className="absolute top-3 left-3 flex items-center gap-2 bg-slate-950/80 px-2.5 py-1 rounded border border-emerald-500/40 font-mono-tech text-[10px] text-emerald-300">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    <span>LIVE CAMERA FEED</span>
                  </div>
                )}
              </div>
              <div className="flex justify-center">
                <button
                  onClick={toggleCamera}
                  className={`flex items-center gap-2 px-6 py-2 rounded-lg font-mono-tech text-xs uppercase font-bold transition-all border ${
                    cameraActive
                      ? 'bg-red-500/20 text-red-300 border-red-500/40'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.3)]'
                  }`}
                >
                  {cameraActive ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                  <span>{cameraActive ? 'Turn Off Camera' : 'Activate Live Camera'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Interactive In-HUD Stopwatch / Focus Clock */}
          {activeTool === 'clock' && (
            <div className="max-w-md mx-auto p-6 rounded-xl bg-slate-950 border border-indigo-500/40 text-center space-y-4">
              <div className="text-[11px] font-mono-tech uppercase tracking-widest text-indigo-400">
                Focus Stopwatch & Session Timer
              </div>
              <div className="font-mono-tech text-4xl font-bold text-cyan-200 tracking-wider">
                {formatTimer(timerSeconds)}
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={() => {
                    audioFx.playClick();
                    setTimerRunning((r) => !r);
                  }}
                  className={`px-5 py-2 rounded-lg font-hud text-xs uppercase font-bold flex items-center gap-1.5 transition-all ${
                    timerRunning
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{timerRunning ? 'Pause' : 'Start'}</span>
                </button>
                <button
                  onClick={() => {
                    audioFx.playClick();
                    setTimerRunning(false);
                    setTimerSeconds(0);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-hud text-xs uppercase font-bold flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Apps Grid */}
      {filteredApps.length === 0 ? (
        <div className="p-10 text-center rounded-xl bg-slate-900/70 border border-slate-800 font-mono-tech text-sm text-slate-400">
          No Windows applications matched "{searchQuery}". Try clearing the search filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredApps.map((app) => {
            const Icon = app.icon;
            return (
              <div
                key={app.id}
                className={`p-4 rounded-lg bg-gradient-to-br ${app.color} border transition-all hover:scale-[1.015] flex flex-col justify-between group shadow-lg`}
              >
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-950/70 border border-current/30 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    {app.hotkey ? (
                      <span className="text-[10px] font-mono-tech uppercase px-2 py-0.5 rounded bg-slate-950/70 border border-current/20 text-slate-300">
                        {app.hotkey}
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono-tech uppercase px-2 py-0.5 rounded bg-slate-950/50 text-slate-400">
                        {app.category}
                      </span>
                    )}
                  </div>
                  <h3 className="font-hud text-sm font-bold tracking-wide text-slate-100 group-hover:text-cyan-300 transition-colors">
                    {app.name}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">{app.description}</p>
                  <div className="mt-2 text-[10px] font-mono-tech text-slate-500 truncate">
                    Protocol: <code className="text-cyan-300">{app.uriScheme}</code>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-700/50 flex items-center gap-2">
                  <button
                    onClick={() => triggerLaunchApp(app)}
                    className="flex-1 py-1.5 px-3 rounded bg-slate-950/90 hover:bg-slate-900 border border-cyan-500/40 text-cyan-300 hover:text-cyan-200 text-xs font-mono-tech uppercase font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Launch</span>
                  </button>

                  {app.hasHudTool && (
                    <button
                      onClick={() => {
                        audioFx.playClick();
                        setActiveTool(activeTool === app.hasHudTool ? 'none' : app.hasHudTool!);
                      }}
                      className={`py-1.5 px-2.5 rounded border text-xs font-mono-tech uppercase transition-all ${
                        activeTool === app.hasHudTool
                          ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-400'
                          : 'bg-slate-950/60 hover:bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                      title="Open built-in companion tool"
                    >
                      HUD Tool
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

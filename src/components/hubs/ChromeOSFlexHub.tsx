import React, { useState, useEffect, useRef } from 'react';
import {
  Globe,
  Mail,
  MessageSquare,
  Calendar,
  Folder,
  FileText,
  Table,
  Presentation,
  CheckSquare,
  Video,
  MapPin,
  Youtube,
  Image,
  Settings,
  Terminal,
  Camera,
  Calculator,
  Activity,
  ShoppingBag,
  Bell,
  BellOff,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  Search,
  Wifi,
  Bluetooth,
  Battery,
  Volume2,
  RefreshCw,
  Zap,
  Play,
  Send,
  Plus,
  Trash2,
  Check,
  X,
  Maximize2,
  Minimize2,
  Cpu,
  HardDrive,
  Radio,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { ChromeOSApp, InboundNotification } from '../../types';
import { notificationService } from '../../services/notificationService';
import { audioFx } from '../../services/audioFx';
import { voiceService } from '../../services/voiceService';

interface ChromeOSFlexHubProps {
  onVoiceCommandHint?: (hint: string) => void;
  onOpenAppTab?: (tabName: string) => void;
  initialQuery?: string;
}

export const ChromeOSFlexHub: React.FC<ChromeOSFlexHubProps> = ({
  onVoiceCommandHint,
  onOpenAppTab,
  initialQuery,
}) => {
  // Master app connection state
  const [apps, setApps] = useState<ChromeOSApp[]>([
    {
      id: 'chrome',
      name: 'Web Browser',
      category: 'workspace',
      icon: 'Globe',
      description: 'Fast, secure, cloud-first web browser with tab sync and bookmarks.',
      webUrl: 'https://www.google.com/chrome/',
      isConnected: true,
      badge: 'Default',
    },
    {
      id: 'googleads',
      name: 'Ad Campaign Manager',
      category: 'workspace',
      icon: 'Zap',
      description: 'PPC ad campaigns, keyword performance, conversions, and ad spend telemetry.',
      webUrl: 'https://ads.google.com/',
      isConnected: true,
      badge: 'Ad Campaigns',
    },
    {
      id: 'gmail',
      name: 'Cloud Mail',
      category: 'communication',
      icon: 'Mail',
      description: 'Full-featured email communications relay with smart spam protection.',
      webUrl: 'https://mail.google.com/',
      isConnected: true,
      unreadCount: 3,
    },
    {
      id: 'messages',
      name: 'Messages (SMS/Text)',
      category: 'communication',
      icon: 'MessageSquare',
      description: 'Real-time text & SMS messaging synced directly with your phone.',
      webUrl: 'https://messages.google.com/web',
      isConnected: true,
      unreadCount: 2,
    },
    {
      id: 'calendar',
      name: 'Cloud Calendar',
      category: 'workspace',
      icon: 'Calendar',
      description: 'Schedule meetings, view daily itinerary, and set reminders.',
      webUrl: 'https://calendar.google.com/',
      isConnected: true,
      badge: 'Today',
    },
    {
      id: 'files',
      name: 'Files App',
      category: 'utilities',
      icon: 'Folder',
      description: 'Cloud OS native file manager: Cloud Drive, Downloads, and Linux.',
      webUrl: 'https://drive.google.com/',
      isConnected: true,
    },
    {
      id: 'docs',
      name: 'Cloud Docs',
      category: 'workspace',
      icon: 'FileText',
      description: 'Cloud document processor for reports, drafting, and notes.',
      webUrl: 'https://docs.google.com/',
      isConnected: true,
    },
    {
      id: 'sheets',
      name: 'Cloud Sheets',
      category: 'workspace',
      icon: 'Table',
      description: 'Collaborative spreadsheets, charts, formulas, and telemetry logs.',
      webUrl: 'https://sheets.google.com/',
      isConnected: true,
    },
    {
      id: 'slides',
      name: 'Cloud Slides',
      category: 'workspace',
      icon: 'Presentation',
      description: 'Presentation deck creator for executive briefings.',
      webUrl: 'https://slides.google.com/',
      isConnected: true,
    },
    {
      id: 'keep',
      name: 'Quick Notes',
      category: 'workspace',
      icon: 'CheckSquare',
      description: 'Fast sticky notes, to-do checklists, and voice memo scratchpad.',
      webUrl: 'https://keep.google.com/',
      isConnected: true,
    },
    {
      id: 'meet',
      name: 'Video Meet',
      category: 'communication',
      icon: 'Video',
      description: 'Secure enterprise video conferencing with high-definition audio.',
      webUrl: 'https://meet.google.com/',
      isConnected: true,
    },
    {
      id: 'maps',
      name: 'World Maps',
      category: 'utilities',
      icon: 'MapPin',
      description: 'Satellite navigation, traffic conditions, and local place discovery.',
      webUrl: 'https://maps.google.com/',
      isConnected: true,
    },
    {
      id: 'youtube',
      name: 'YouTube & Music',
      category: 'media',
      icon: 'Youtube',
      description: 'Streaming video hub and background music playback.',
      webUrl: 'https://youtube.com/',
      isConnected: true,
    },
    {
      id: 'photos',
      name: 'Cloud Photos',
      category: 'media',
      icon: 'Image',
      description: 'Cloud backup, automated albums, and high-res image visualizer.',
      webUrl: 'https://photos.google.com/',
      isConnected: true,
    },
    {
      id: 'settings',
      name: 'Chrome OS Settings',
      category: 'system',
      icon: 'Settings',
      description: 'Network, Wi-Fi 6, Bluetooth 5.3, Displays, and OS Flex preferences.',
      webUrl: 'chrome://settings',
      isConnected: true,
    },
    {
      id: 'terminal',
      name: 'Terminal (Crostini Linux)',
      category: 'linux',
      icon: 'Terminal',
      description: 'Integrated Linux bash container with Debian command shell.',
      webUrl: 'chrome://terminal',
      isConnected: true,
      badge: 'Debian 12',
    },
    {
      id: 'camera',
      name: 'Camera Sensor',
      category: 'utilities',
      icon: 'Camera',
      description: 'Optical webcam feed with snapshot capture and video recording.',
      webUrl: 'chrome://camera',
      isConnected: true,
    },
    {
      id: 'calculator',
      name: 'Calculator',
      category: 'utilities',
      icon: 'Calculator',
      description: 'Chrome OS material design basic & scientific math calculator.',
      webUrl: 'https://calculator.apps.chrome/',
      isConnected: true,
    },
    {
      id: 'diagnostics',
      name: 'System Diagnostics',
      category: 'system',
      icon: 'Activity',
      description: 'Hardware health: CPU stress test, RAM consumption, and Battery telemetry.',
      webUrl: 'chrome://diagnostics',
      isConnected: true,
    },
    {
      id: 'webstore',
      name: 'Chrome Web Store',
      category: 'system',
      icon: 'ShoppingBag',
      description: 'Catalog of verified Chrome extensions, PWAs, and productivity tools.',
      webUrl: 'https://chromewebstore.google.com/',
      isConnected: true,
    },
  ]);

  // Active view filters & Hub navigation
  const [hubTab, setHubTab] = useState<'apps' | 'analyzer'>('apps');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isConnectingAll, setIsConnectingAll] = useState(false);
  const [connectProgress, setConnectProgress] = useState(100);

  // Video & Channel AI Intelligence Analyzer state
  const [analyzerUrl, setAnalyzerUrl] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzerResult, setAnalyzerResult] = useState<any>(null);
  const [analyzerError, setAnalyzerError] = useState<string | null>(null);

  // Notifications state
  const [notifications, setNotifications] = useState<InboundNotification[]>([]);
  const [voiceAlertsEnabled, setVoiceAlertsEnabled] = useState(true);
  const [showNotificationPanel, setShowNotificationPanel] = useState(false);

  // Active Interactive In-App Viewer Modal
  const [activeAppViewer, setActiveAppViewer] = useState<string | null>(null);

  // App-specific mock interactive states
  const [messagesList, setMessagesList] = useState([
    { id: 'm1', from: 'Pepper Potts', text: 'Tony, call me when you reach the penthouse.', time: '10:42 AM', unread: true },
    { id: 'm2', from: 'Peter Parker', text: 'Mr. Stark, check out this nanotech formula!', time: '11:15 AM', unread: true },
    { id: 'm3', from: 'Bruce Banner', text: 'Gamma containment shield calibrated.', time: '12:04 PM', unread: false },
  ]);
  const [newMsgText, setNewMsgText] = useState('');

  // Keep Notes state
  const [notesList, setNotesList] = useState([
    { id: 'n1', title: 'Core Neural Upgrades', content: 'Optimize real-time streaming response cycle by 12%', done: false },
    { id: 'n2', title: 'Vayonex Security Check', content: 'Verify perimeter smart home sensors at 18:00', done: true },
    { id: 'n3', title: 'Daily Supplies', content: 'Coffee beans, notebooks, USB-C hub', done: false },
  ]);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteContent, setNewNoteContent] = useState('');

  // Linux Terminal state
  const [terminalLines, setTerminalLines] = useState<string[]>([
    'Linux chromeos-flex 6.6.137-08722 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux',
    'crostini@vayonex:~$ uptime',
    ' 13:30:15 up 4 days,  6:42,  1 user,  load average: 0.18, 0.22, 0.15',
    'crostini@vayonex:~$ uname -a',
    'Linux Crostini 6.6 Cloud OS Vayonex Core v5.0',
    'crostini@vayonex:~$ ',
  ]);
  const [terminalInput, setTerminalInput] = useState('');

  // Diagnostics simulated live telemetry
  const [cpuUsage, setCpuUsage] = useState(18);
  const [ramUsage, setRamUsage] = useState(42);
  const [batteryLevel, setBatteryLevel] = useState(98);

  // Subscribe to notificationService
  useEffect(() => {
    const unsub = notificationService.subscribe((list) => {
      setNotifications(list);
    });
    setVoiceAlertsEnabled(notificationService.getVoiceAlertsEnabled());

    return () => {
      unsub();
    };
  }, []);

  // Update CPU/RAM telemetry periodically for diagnostics
  useEffect(() => {
    const interval = setInterval(() => {
      setCpuUsage((prev) => Math.max(12, Math.min(88, prev + Math.floor(Math.random() * 9) - 4)));
      setRamUsage((prev) => Math.max(35, Math.min(65, prev + Math.floor(Math.random() * 5) - 2)));
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  // Handle initialQuery if triggered via voice command
  useEffect(() => {
    if (initialQuery) {
      if (initialQuery.startsWith('analyze:')) {
        setHubTab('analyzer');
        const parts = initialQuery.split(':');
        const target = parts.slice(2).join(':');
        if (target) {
          setAnalyzerUrl(target);
          handleRunAnalysis(target);
        }
      } else if (initialQuery === 'analyze') {
        setHubTab('analyzer');
      }
    }
  }, [initialQuery]);

  // Execute YouTube Video / Channel Deep Analysis via Gemini 3.8 Flash backend
  const handleRunAnalysis = async (urlOverride?: string) => {
    const targetUrl = (urlOverride || analyzerUrl).trim();
    if (!targetUrl) return;

    audioFx.playClick();
    setIsAnalyzing(true);
    setAnalyzerError(null);

    try {
      const res = await fetch('/api/analyze-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });

      const data: any = await res.json().catch(() => ({}));
      if (res.ok && data?.analysis) {
        setAnalyzerResult(data.analysis);
        audioFx.playAcknowledge();
      } else {
        setAnalyzerError(data?.error || `Analysis failed with status ${res.status}. Please check link validity.`);
      }
    } catch (err: any) {
      setAnalyzerError(err.message || 'Error communicating with analysis core.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // One-Click "Connect All Cloud OS Apps" with realistic scan sequence
  const handleConnectAllApps = () => {
    audioFx.playClick();
    setIsConnectingAll(true);
    setConnectProgress(0);

    let progress = 0;
    const interval = setInterval(() => {
      progress += 20;
      setConnectProgress(progress);
      if (progress >= 100) {
        clearInterval(interval);
        setIsConnectingAll(false);
        setApps((prev) => prev.map((app) => ({ ...app, isConnected: true })));
        notificationService.setAllAppsConnected(true);
        audioFx.playAcknowledge();
      }
    }, 250);
  };

  // Toggle single app connection
  const handleToggleAppConnection = (id: string) => {
    audioFx.playClick();
    setApps((prev) =>
      prev.map((app) => {
        if (app.id === id) {
          const next = !app.isConnected;
          return { ...app, isConnected: next };
        }
        return app;
      })
    );
  };

  // Toggle Voice Alerts
  const handleToggleVoiceAlerts = () => {
    const next = !voiceAlertsEnabled;
    setVoiceAlertsEnabled(next);
    notificationService.setVoiceAlertsEnabled(next);
    audioFx.playClick();
    if (next) {
      voiceService.speak("Vayonex voice alerts are now enabled. I will notify you aloud whenever a new message or email arrives.");
    }
  };

  // Execute command in Crostini Linux Terminal
  const handleTerminalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim()) return;
    const cmd = terminalInput.trim();
    setTerminalInput('');

    let output = '';
    const lower = cmd.toLowerCase();
    if (lower === 'clear') {
      setTerminalLines(['crostini@vayonex-os:~$ ']);
      return;
    } else if (lower === 'ls' || lower === 'ls -la') {
      output = 'total 48\ndrwxr-xr-x 4 crostini crostini 4096 Oct 29 12:40 .\ndrwxr-xr-x 3 root     root     4096 Oct 29 10:00 ..\n-rw-r--r-- 1 crostini crostini  220 Oct 29 10:00 .bash_logout\n-rw-r--r-- 1 crostini crostini 3526 Oct 29 10:00 .bashrc\ndrwxr-xr-x 2 crostini crostini 4096 Oct 29 11:20 neural_logs\n-rwxr-xr-x 1 crostini crostini 8912 Oct 29 12:40 vayonex_core.bin';
    } else if (lower.startsWith('echo ')) {
      output = cmd.slice(5);
    } else if (lower === 'whoami') {
      output = 'crostini (Vayonex Admin)';
    } else if (lower === 'date') {
      output = new Date().toUTCString();
    } else if (lower.includes('ping')) {
      output = 'PING cloud-relay.net (142.250.190.46) 56(84) bytes of data.\n64 bytes from cloud-relay: icmp_seq=1 ttl=118 time=4.12 ms\n64 bytes from cloud-relay: icmp_seq=2 ttl=118 time=4.08 ms';
    } else {
      output = `crostini: command executed successfully: ${cmd}`;
    }

    setTerminalLines((prev) => [
      ...prev,
      `crostini@stark-tower:~$ ${cmd}`,
      output,
    ]);
  };

  // Send message in Google Messages interactive viewer
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMsgText.trim()) return;
    const msg = {
      id: 'm_' + Date.now(),
      from: 'You (Tony)',
      text: newMsgText.trim(),
      time: 'Just now',
      unread: false,
    };
    setMessagesList((prev) => [...prev, msg]);
    setNewMsgText('');
    audioFx.playClick();
  };

  // Add Keep note
  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteTitle.trim() && !newNoteContent.trim()) return;
    setNotesList((prev) => [
      {
        id: 'n_' + Date.now(),
        title: newNoteTitle || 'Untitled Note',
        content: newNoteContent || 'No details',
        done: false,
      },
      ...prev,
    ]);
    setNewNoteTitle('');
    setNewNoteContent('');
    audioFx.playAcknowledge();
  };

  // Filter apps
  const filteredApps = apps.filter((app) => {
    const matchesCategory = selectedCategory === 'all' || app.category === selectedCategory;
    const matchesSearch =
      app.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Render Icon helper
  const renderAppIcon = (iconName: string, className = 'w-6 h-6') => {
    switch (iconName) {
      case 'Globe': return <Globe className={className} />;
      case 'Mail': return <Mail className={className} />;
      case 'MessageSquare': return <MessageSquare className={className} />;
      case 'Calendar': return <Calendar className={className} />;
      case 'Folder': return <Folder className={className} />;
      case 'FileText': return <FileText className={className} />;
      case 'Table': return <Table className={className} />;
      case 'Presentation': return <Presentation className={className} />;
      case 'CheckSquare': return <CheckSquare className={className} />;
      case 'Video': return <Video className={className} />;
      case 'MapPin': return <MapPin className={className} />;
      case 'Youtube': return <Youtube className={className} />;
      case 'Image': return <Image className={className} />;
      case 'Settings': return <Settings className={className} />;
      case 'Terminal': return <Terminal className={className} />;
      case 'Camera': return <Camera className={className} />;
      case 'Calculator': return <Calculator className={className} />;
      case 'Activity': return <Activity className={className} />;
      case 'ShoppingBag': return <ShoppingBag className={className} />;
      default: return <Zap className={className} />;
    }
  };

  const unreadNotificationCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      {/* Chrome OS Flex Top Header & Quick Connect Banner */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900/95 via-slate-900/90 to-cyan-950/40 border-2 border-cyan-500/40 shadow-xl shadow-cyan-500/10 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="relative flex items-center justify-center w-12 h-12 rounded-xl bg-cyan-950 border-2 border-cyan-400 text-cyan-300 shadow-[0_0_20px_rgba(0,240,255,0.3)]">
              <Globe className="w-7 h-7 text-cyan-400 animate-spin-slow" />
              <div className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-950 animate-ping" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono-tech uppercase tracking-widest text-cyan-400 font-bold">
                  CHROME OS FLEX // STARK TOWER ECOSYSTEM
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-500/40 font-mono-tech">
                  v126.0 CLOUD EDITION
                </span>
              </div>
              <h2 className="font-hud text-xl text-slate-100 font-extrabold uppercase tracking-wider flex items-center gap-2">
                Chrome OS Flex Integrated Suite
              </h2>
            </div>
          </div>

          {/* Quick Connect & Notification Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* One-Click Connect All Apps Button */}
            <button
              onClick={handleConnectAllApps}
              disabled={isConnectingAll}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 text-slate-950 font-hud text-xs uppercase font-extrabold shadow-lg shadow-cyan-500/25 transition-all flex items-center gap-2 disabled:opacity-50"
              title="Connect and synchronize all Chrome OS Flex apps at once"
            >
              <RefreshCw className={`w-4 h-4 ${isConnectingAll ? 'animate-spin' : ''}`} />
              <span>{isConnectingAll ? 'Connecting All Apps...' : 'Connect All Apps (One-Click)'}</span>
            </button>

            {/* Vocal Alerts Toggle Button */}
            <button
              onClick={handleToggleVoiceAlerts}
              className={`px-3 py-2 rounded-xl font-mono-tech text-xs uppercase border transition-all flex items-center gap-2 ${
                voiceAlertsEnabled
                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50 shadow-sm'
                  : 'bg-slate-900 text-slate-400 border-slate-700'
              }`}
              title="Toggle vocal audio announcements for incoming messages & emails"
            >
              {voiceAlertsEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400 animate-pulse" />
              ) : (
                <BellOff className="w-4 h-4 text-slate-500" />
              )}
              <span>Voice Notify: {voiceAlertsEnabled ? 'ON' : 'OFF'}</span>
            </button>

            {/* Notification Bell Pill */}
            <button
              onClick={() => {
                setShowNotificationPanel(!showNotificationPanel);
                audioFx.playClick();
              }}
              className="relative p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-cyan-500/30 text-cyan-400 transition-colors"
              title="Open Notifications Panel"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-600 text-white font-mono-tech text-[10px] font-bold flex items-center justify-center border-2 border-slate-950 animate-bounce">
                  {unreadNotificationCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Connection status progress indicator */}
        {isConnectingAll && (
          <div className="space-y-1 font-mono-tech text-xs text-cyan-400">
            <div className="flex justify-between text-[11px]">
              <span>AUTHENTICATING & SYNCING CHROME OS FLEX CORE...</span>
              <span>{connectProgress}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${connectProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Telemetry quick bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-cyan-500/20 text-xs font-mono-tech">
          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
            <span className="text-slate-400 uppercase text-[10px]">Total Apps</span>
            <span className="text-cyan-400 font-bold">{apps.length} Native</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
            <span className="text-slate-400 uppercase text-[10px]">Synced Apps</span>
            <span className="text-emerald-400 font-bold">
              {apps.filter((a) => a.isConnected).length} / {apps.length}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
            <span className="text-slate-400 uppercase text-[10px]">Inbound Relay</span>
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
              VOICE ACTIVE
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
            <span className="text-slate-400 uppercase text-[10px]">Unread Alerts</span>
            <span className="text-amber-400 font-bold">{unreadNotificationCount} Pending</span>
          </div>
        </div>
      </div>

      {/* Real-time Inbound Notification Testing Banner */}
      <div className="p-4 rounded-xl bg-slate-900/80 border border-cyan-500/30 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <Radio className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="text-xs font-mono-tech text-cyan-300 font-bold uppercase tracking-wider">
              Live Inbound Notification Simulator
            </div>
            <p className="text-[11px] text-slate-400">
              Koi bhi message, mail, ya text aane par Vayonex automatically bolkar notify karta hai. Test it below:
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => notificationService.simulateGmail()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/30 text-xs font-mono-tech flex items-center gap-1.5 transition-colors"
          >
            <Mail className="w-3.5 h-3.5 text-rose-400" />
            <span>Test Incoming Mail (Gmail)</span>
          </button>

          <button
            onClick={() => notificationService.simulateText()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 border border-blue-500/30 text-xs font-mono-tech flex items-center gap-1.5 transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
            <span>Test Incoming SMS (Messages)</span>
          </button>

          <button
            onClick={() => notificationService.simulateGoogleChat()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 text-xs font-mono-tech flex items-center gap-1.5 transition-colors"
          >
            <Zap className="w-3.5 h-3.5 text-emerald-400" />
            <span>Test Lab Chat</span>
          </button>
        </div>
      </div>

      {/* Notifications Drawer if open */}
      {showNotificationPanel && (
        <div className="p-4 rounded-xl bg-slate-950 border-2 border-cyan-500/50 space-y-3 font-mono-tech text-xs shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-bold text-slate-200 uppercase flex items-center gap-2">
              <Bell className="w-4 h-4 text-cyan-400" />
              Incoming Communications & Notifications Tray ({notifications.length})
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => notificationService.markAllAsRead()}
                className="text-[11px] text-cyan-400 hover:underline"
              >
                Mark all read
              </button>
              <button
                onClick={() => notificationService.clearAll()}
                className="text-[11px] text-rose-400 hover:underline ml-2"
              >
                Clear all
              </button>
              <button
                onClick={() => setShowNotificationPanel(false)}
                className="p-1 rounded text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
            {notifications.length === 0 ? (
              <div className="text-center py-6 text-slate-500">
                No new notifications. All channels are clear.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-lg border transition-all flex items-start justify-between gap-3 ${
                    !n.isRead
                      ? 'bg-slate-900 border-cyan-500/40 text-slate-100'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 uppercase font-bold">
                        {n.appName}
                      </span>
                      <span className="font-bold text-slate-200">{n.sender}</span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(n.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-200 text-xs">{n.title}</div>
                    <p className="text-xs text-slate-400 leading-snug">{n.preview}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        voiceService.speak(`New message from ${n.sender}: ${n.preview}`);
                      }}
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-400"
                      title="Speak with Vayonex voice"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    {!n.isRead && (
                      <button
                        onClick={() => notificationService.markAsRead(n.id)}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-400"
                        title="Mark as read"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-navigation: Apps Shelf vs. YouTube Video & Channel AI Analyzer */}
      <div className="flex items-center gap-2 border-b border-cyan-500/20 pb-2">
        <button
          onClick={() => {
            setHubTab('apps');
            audioFx.playClick();
          }}
          className={`px-4 py-2 rounded-xl font-hud text-xs uppercase tracking-wider font-bold transition-all flex items-center gap-2 border ${
            hubTab === 'apps'
              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-md shadow-cyan-500/20'
              : 'bg-slate-900/60 text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Globe className="w-4 h-4 text-cyan-400" />
          <span>Chrome OS Flex Apps ({apps.length} Apps)</span>
        </button>

        <button
          onClick={() => {
            setHubTab('analyzer');
            audioFx.playClick();
          }}
          className={`px-4 py-2 rounded-xl font-hud text-xs uppercase tracking-wider font-bold transition-all flex items-center gap-2 border ${
            hubTab === 'analyzer'
              ? 'bg-gradient-to-r from-red-600/30 to-rose-600/30 text-rose-300 border-red-500 shadow-md shadow-red-500/20'
              : 'bg-slate-900/60 text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Youtube className="w-4 h-4 text-rose-500 animate-pulse" />
          <span>YouTube Video & Channel AI Analyzer</span>
        </button>
      </div>

      {/* VIEW 1: Apps Shelf */}
      {hubTab === 'apps' && (
        <div className="space-y-4">
          {/* Chrome OS Launcher Search Bar */}
          <div className="p-4 rounded-xl bg-slate-900/90 border border-cyan-500/30 space-y-4">
            <div className="relative">
              <Search className="w-5 h-5 absolute left-3.5 top-3.5 text-cyan-400" />
              <input
                type="text"
                placeholder="Search your device, apps, web, settings, or files (Everything button)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-4 py-3 bg-slate-950 border border-cyan-500/30 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 font-mono-tech"
              />
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-mono-tech">
              {[
                { id: 'all', label: 'All Apps' },
                { id: 'workspace', label: 'Cloud Workspace & Ads' },
                { id: 'communication', label: 'Communication (Mail/Messages)' },
                { id: 'utilities', label: 'Utilities & Camera' },
                { id: 'media', label: 'Media & Creation' },
                { id: 'system', label: 'Cloud OS System' },
                { id: 'linux', label: 'Linux (Crostini)' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    audioFx.playClick();
                  }}
                  className={`px-3 py-1.5 rounded-lg border whitespace-nowrap transition-all uppercase ${
                    selectedCategory === cat.id
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400 font-bold'
                      : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Chrome OS Flex Apps Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredApps.map((app) => (
              <div
                key={app.id}
                className={`p-4 rounded-xl border transition-all flex flex-col justify-between space-y-3 ${
                  app.isConnected
                    ? 'bg-slate-900/80 border-cyan-500/30 hover:border-cyan-400/60 shadow-lg'
                    : 'bg-slate-950/60 border-slate-800 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`p-3 rounded-xl border flex items-center justify-center ${
                        app.isConnected
                          ? 'bg-cyan-950 text-cyan-300 border-cyan-500/40 shadow-md shadow-cyan-950'
                          : 'bg-slate-900 text-slate-500 border-slate-800'
                      }`}
                    >
                      {renderAppIcon(app.icon, 'w-6 h-6')}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-hud text-base font-bold text-slate-100">{app.name}</h3>
                        {app.unreadCount && app.unreadCount > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white font-mono-tech text-[10px] font-bold">
                            {app.unreadCount} unread
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-mono-tech text-slate-400 uppercase tracking-widest">
                        {app.category}
                      </span>
                    </div>
                  </div>

                  {/* Status Switch */}
                  <button
                    onClick={() => handleToggleAppConnection(app.id)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono-tech uppercase border transition-all ${
                      app.isConnected
                        ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-800 text-slate-500 border-slate-700'
                    }`}
                    title="Toggle connect status"
                  >
                    {app.isConnected ? 'SYNCED' : 'OFFLINE'}
                  </button>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed font-sans">{app.description}</p>

                {/* Action buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                  <button
                    onClick={() => {
                      audioFx.playClick();
                      setActiveAppViewer(app.id);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-300 border border-cyan-500/30 text-xs font-hud uppercase font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Open Holographic App</span>
                  </button>

                  <a
                    href={app.webUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors"
                    title="Launch in new Chrome tab"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 2: YouTube Video & Channel AI Intelligence Analyzer */}
      {hubTab === 'analyzer' && (
        <div className="p-5 rounded-2xl bg-slate-900/90 border-2 border-red-500/40 space-y-6 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-red-500/20 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400">
                <Youtube className="w-7 h-7" />
              </div>
              <div>
                <div className="text-[11px] font-mono-tech text-red-400 uppercase tracking-widest flex items-center gap-2">
                  <span>VAYONEX MULTI-MODAL INTELLIGENCE ENGINE</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                </div>
                <h3 className="font-hud text-lg text-slate-100 font-bold uppercase tracking-wider">
                  YouTube Video & Channel Strategic Analyzer
                </h3>
              </div>
            </div>

            <span className="px-3 py-1 rounded-lg bg-red-950 text-red-300 border border-red-500/30 font-mono-tech text-xs">
              POWERED BY VAYONEX NEURAL CORE
            </span>
          </div>

          {/* URL Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunAnalysis();
            }}
            className="space-y-3"
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Paste YouTube Video URL or Channel Link (e.g., https://youtube.com/watch?v=... or https://youtube.com/@channel)..."
                value={analyzerUrl}
                onChange={(e) => setAnalyzerUrl(e.target.value)}
                disabled={isAnalyzing}
                className="flex-1 px-4 py-3 bg-slate-950 border border-red-500/40 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-red-400 font-mono-tech"
              />
              <button
                type="submit"
                disabled={isAnalyzing || !analyzerUrl.trim()}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-hud text-xs uppercase font-bold shadow-lg shadow-red-600/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Zap className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
                <span>{isAnalyzing ? 'Analyzing Video / Channel...' : 'Analyze Link'}</span>
              </button>
            </div>

            {/* Quick Preset Buttons */}
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tech text-slate-400 pt-1">
              <span className="text-[11px] text-slate-500 uppercase">Quick Presets:</span>
              {[
                { label: 'Video: Next-Gen Tech Keynote', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
                { label: 'Video: Modern AI Architecture', url: 'https://www.youtube.com/watch?v=wsIG9i56R7c' },
                { label: 'Channel: MKBHD Tech Strategy', url: 'https://www.youtube.com/@mkbhd' },
                { label: 'Channel: Developer Conference', url: 'https://www.youtube.com/@GoogleDevelopers' },
              ].map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setAnalyzerUrl(sample.url);
                    handleRunAnalysis(sample.url);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-950 hover:bg-red-950/60 text-slate-300 hover:text-red-300 border border-slate-800 transition-colors text-[11px]"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </form>

          {/* Loading Animation */}
          {isAnalyzing && (
            <div className="p-8 rounded-xl bg-slate-950 border border-red-500/30 flex flex-col items-center justify-center space-y-3">
              <div className="w-10 h-10 border-4 border-red-500 border-t-transparent rounded-full animate-spin" />
              <div className="font-hud text-sm text-red-400 uppercase tracking-widest animate-pulse">
                Deconstructing YouTube Metadata, Transcript & Strategy Vectors...
              </div>
              <p className="text-xs font-mono-tech text-slate-400">
                Consulting live web research index and evaluating content engagement metrics.
              </p>
            </div>
          )}

          {/* Error Notice */}
          {analyzerError && (
            <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs font-mono-tech">
              {analyzerError}
            </div>
          )}

          {/* Analysis Results Display Card */}
          {analyzerResult && !isAnalyzing && (
            <div className="p-5 rounded-xl bg-slate-950 border border-red-500/40 space-y-5 font-mono-tech">
              {/* Header result row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/40 text-[10px] uppercase font-bold">
                      {analyzerResult.type === 'channel' ? 'YOUTUBE CHANNEL REPORT' : 'VIDEO BREAKDOWN REPORT'}
                    </span>
                    <span className="text-[11px] text-emerald-400 font-bold">
                      STRATEGY SCORE: {analyzerResult.metrics?.strategyScore || 88}/100
                    </span>
                  </div>
                  <h4 className="font-hud text-lg font-bold text-slate-100 mt-1">
                    {analyzerResult.title}
                  </h4>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const summaryToSpeak = analyzerResult.summary;
                      if (summaryToSpeak) {
                        audioFx.playClick();
                        voiceService.speak(summaryToSpeak);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-red-300 border border-red-500/30 text-xs flex items-center gap-1.5 transition-colors"
                    title="Speak analysis with Vayonex Voice"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Listen via Vayonex</span>
                  </button>

                  <a
                    href={analyzerResult.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <span>Open in YouTube</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* Metrics Pill Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <span className="text-slate-500 text-[10px] block uppercase">Topic / Domain</span>
                  <span className="text-cyan-400 font-bold">{analyzerResult.metrics?.topicOrNiche || 'Technology'}</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <span className="text-slate-500 text-[10px] block uppercase">Target Audience</span>
                  <span className="text-emerald-400 font-bold">{analyzerResult.metrics?.estimatedAudience || 'Broad Digital'}</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                  <span className="text-slate-500 text-[10px] block uppercase">Audience Sentiment</span>
                  <span className="text-purple-400 font-bold">{analyzerResult.metrics?.sentiment || 'Highly Favorable'}</span>
                </div>
              </div>

              {/* Executive Summary */}
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
                <span className="text-red-400 text-[11px] uppercase font-bold flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  Executive Summary (Hinglish/English)
                </span>
                <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {analyzerResult.summary}
                </p>
              </div>

              {/* Key Insights & Strategic Recommendations */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Insights */}
                <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                  <span className="text-cyan-400 text-xs uppercase font-bold flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5 text-cyan-400" />
                    Key Insights & Observations
                  </span>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {analyzerResult.keyInsights?.map((item: string, i: number) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-cyan-400 font-bold">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Recommendations */}
                <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                  <span className="text-emerald-400 text-xs uppercase font-bold flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-emerald-400" />
                    Growth, SEO & Monetization Strategy
                  </span>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {analyzerResult.recommendations?.map((item: string, i: number) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-emerald-400 font-bold">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* SEO Tags */}
              {analyzerResult.seoTags && analyzerResult.seoTags.length > 0 && (
                <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider">
                    Recommended Keywords & SEO Tags:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {analyzerResult.seoTags.map((tag: string, i: number) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-slate-900 text-cyan-300 border border-cyan-500/20 text-[10px]"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Interactive In-App Companion Modals */}
      {activeAppViewer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="relative w-full max-w-3xl bg-slate-950 border-2 border-cyan-500/60 rounded-2xl p-6 shadow-2xl text-slate-100 flex flex-col max-h-[85vh] overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-cyan-500/20 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
                  {renderAppIcon(apps.find((a) => a.id === activeAppViewer)?.icon || 'Globe')}
                </span>
                <div>
                  <span className="text-[10px] font-mono-tech uppercase text-cyan-400 tracking-widest">
                    CHROME OS FLEX APP WINDOW
                  </span>
                  <h3 className="font-hud text-lg font-bold text-slate-100 uppercase">
                    {apps.find((a) => a.id === activeAppViewer)?.name}
                  </h3>
                </div>
              </div>

              <button
                onClick={() => setActiveAppViewer(null)}
                className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content - Dynamic by app */}
            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              {/* 1. Google Messages Viewer */}
              {activeAppViewer === 'messages' && (
                <div className="space-y-4">
                  <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 text-xs font-mono-tech text-cyan-300 flex items-center justify-between">
                    <span>STATUS: Connected to Phone (RCS Active)</span>
                    <button
                      onClick={() => notificationService.simulateText()}
                      className="text-xs text-emerald-400 hover:underline"
                    >
                      + Simulate incoming text
                    </button>
                  </div>

                  <div className="h-64 overflow-y-auto p-3 bg-slate-900/60 rounded-xl border border-slate-800 space-y-2">
                    {messagesList.map((m) => (
                      <div
                        key={m.id}
                        className={`p-2.5 rounded-lg text-xs font-mono-tech ${
                          m.from.includes('You')
                            ? 'bg-cyan-950/60 border border-cyan-500/30 ml-8 text-cyan-100'
                            : 'bg-slate-800/80 border border-slate-700 mr-8 text-slate-200'
                        }`}
                      >
                        <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                          <span className="font-bold">{m.from}</span>
                          <span>{m.time}</span>
                        </div>
                        <p>{m.text}</p>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleSendMessage} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Type SMS / RCS text message..."
                      value={newMsgText}
                      onChange={(e) => setNewMsgText(e.target.value)}
                      className="flex-1 p-2.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono-tech text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-lg text-xs font-hud uppercase flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </form>
                </div>
              )}

              {/* 2. Linux Crostini Terminal */}
              {activeAppViewer === 'terminal' && (
                <div className="p-4 bg-slate-950 rounded-xl border border-cyan-500/40 font-mono-tech text-xs text-slate-200 space-y-2">
                  <div className="flex justify-between text-slate-400 text-[10px] border-b border-slate-800 pb-1">
                    <span>Debian GNU/Linux 12 (bookworm) container</span>
                    <span>SSH: localhost:2222</span>
                  </div>
                  <div className="h-60 overflow-y-auto space-y-1">
                    {terminalLines.map((line, idx) => (
                      <div key={idx} className="whitespace-pre-wrap leading-relaxed">
                        {line}
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleTerminalSubmit} className="flex items-center gap-2 pt-2 border-t border-slate-800">
                    <span className="text-cyan-400 font-bold">crostini@stark-tower:~$</span>
                    <input
                      type="text"
                      value={terminalInput}
                      onChange={(e) => setTerminalInput(e.target.value)}
                      placeholder="Type linux command (e.g. 'ls', 'whoami', 'uname -a', 'date')..."
                      className="flex-1 bg-transparent text-slate-100 focus:outline-none text-xs"
                      autoFocus
                    />
                  </form>
                </div>
              )}

              {/* 3. System Diagnostics */}
              {activeAppViewer === 'diagnostics' && (
                <div className="space-y-4 font-mono-tech text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="p-4 rounded-xl bg-slate-900 border border-cyan-500/30 space-y-2">
                      <div className="flex justify-between items-center text-slate-400 text-[10px] uppercase">
                        <span className="flex items-center gap-1">
                          <Cpu className="w-3.5 h-3.5 text-cyan-400" /> CPU Load
                        </span>
                        <span>{cpuUsage}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-cyan-400 transition-all duration-300"
                          style={{ width: `${cpuUsage}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-500">Intel Core i9-14900K // 24 Cores</div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-900 border border-cyan-500/30 space-y-2">
                      <div className="flex justify-between items-center text-slate-400 text-[10px] uppercase">
                        <span className="flex items-center gap-1">
                          <Activity className="w-3.5 h-3.5 text-emerald-400" /> RAM Memory
                        </span>
                        <span>{ramUsage}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-300"
                          style={{ width: `${ramUsage}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-500">26.8 GB / 64.0 GB LPDDR5X</div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-900 border border-cyan-500/30 space-y-2">
                      <div className="flex justify-between items-center text-slate-400 text-[10px] uppercase">
                        <span className="flex items-center gap-1">
                          <Battery className="w-3.5 h-3.5 text-amber-400" /> Arc Battery
                        </span>
                        <span>{batteryLevel}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-400 transition-all duration-300"
                          style={{ width: `${batteryLevel}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-500">Health: 100% // Optimal</div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                    <span className="text-cyan-400 font-bold uppercase text-[10px]">
                      Storage & System Routine
                    </span>
                    <div className="flex justify-between text-slate-300">
                      <span>Internal SSD (NVMe):</span>
                      <span className="text-cyan-300">1.8 TB Free / 2.0 TB Total</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>Chrome OS Flex Channel:</span>
                      <span className="text-emerald-400">Stable 64-bit Verified</span>
                    </div>
                  </div>
                </div>
              )}

              {/* 4. Google Keep Notes */}
              {activeAppViewer === 'keep' && (
                <div className="space-y-4 font-mono-tech text-xs">
                  <form onSubmit={handleAddNote} className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-2">
                    <input
                      type="text"
                      placeholder="Title..."
                      value={newNoteTitle}
                      onChange={(e) => setNewNoteTitle(e.target.value)}
                      className="w-full bg-transparent text-slate-100 font-bold focus:outline-none text-xs border-b border-slate-800 pb-1"
                    />
                    <textarea
                      placeholder="Take a note or checklist item..."
                      value={newNoteContent}
                      onChange={(e) => setNewNoteContent(e.target.value)}
                      rows={2}
                      className="w-full bg-transparent text-slate-300 focus:outline-none text-xs resize-none"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="px-3 py-1 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded text-xs uppercase"
                      >
                        Add Note
                      </button>
                    </div>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {notesList.map((n) => (
                      <div
                        key={n.id}
                        className={`p-3 rounded-lg border transition-all ${
                          n.done
                            ? 'bg-slate-900/40 border-slate-800 text-slate-500 line-through'
                            : 'bg-slate-900 border-cyan-500/20 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-cyan-300">{n.title}</span>
                          <button
                            onClick={() => {
                              setNotesList((prev) =>
                                prev.map((item) =>
                                  item.id === n.id ? { ...item, done: !item.done } : item
                                )
                              );
                            }}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] leading-relaxed">{n.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. Files App */}
              {activeAppViewer === 'files' && (
                <div className="space-y-3 font-mono-tech text-xs">
                  <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between">
                    <span className="text-cyan-400">Files // Chrome OS Flex Virtual Mount</span>
                    <span className="text-slate-400">1.8 TB of 2.0 TB available</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { name: 'My Files', items: '14 items', icon: Folder },
                      { name: 'Downloads', items: '6 items', icon: Folder },
                      { name: 'Cloud Drive', items: 'Cloud Synced', icon: Globe },
                      { name: 'Linux Files', items: 'Debian Root', icon: Terminal },
                    ].map((f, i) => {
                      const Icon = f.icon;
                      return (
                        <div key={i} className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                          <Icon className="w-5 h-5 text-cyan-400" />
                          <div className="font-bold text-slate-200">{f.name}</div>
                          <div className="text-[10px] text-slate-500">{f.items}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 6. Generic or external launch viewer for other apps */}
              {['chrome', 'gmail', 'calendar', 'docs', 'sheets', 'slides', 'meet', 'maps', 'youtube', 'photos', 'settings', 'camera', 'calculator', 'webstore'].includes(
                activeAppViewer
              ) && (
                <div className="p-6 bg-slate-900/60 rounded-xl border border-slate-800 text-center space-y-4">
                  <div className="inline-flex p-4 rounded-2xl bg-cyan-950 border border-cyan-400 text-cyan-300">
                    {renderAppIcon(apps.find((a) => a.id === activeAppViewer)?.icon || 'Globe', 'w-10 h-10')}
                  </div>
                  <div>
                    <h4 className="font-hud text-lg font-bold text-slate-100 uppercase">
                      {apps.find((a) => a.id === activeAppViewer)?.name} Online
                    </h4>
                    <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
                      {apps.find((a) => a.id === activeAppViewer)?.description}
                    </p>
                  </div>
                  <div className="flex justify-center gap-3">
                    <a
                      href={apps.find((a) => a.id === activeAppViewer)?.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-hud text-xs uppercase font-extrabold rounded-lg flex items-center gap-2 shadow-lg shadow-cyan-500/20"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Launch In Full Chrome Browser</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

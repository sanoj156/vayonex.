export interface LightDevice {
  id: string;
  name: string;
  room: string;
  isOn: boolean;
  brightness: number; // 0 - 100
  color: string; // hex or preset name
}

export interface ClimateDevice {
  currentTemp: number;
  targetTemp: number;
  humidity: number;
  mode: 'cool' | 'heat' | 'eco' | 'off';
  fanSpeed: 'low' | 'med' | 'high' | 'auto';
}

export interface SecurityLock {
  id: string;
  name: string;
  location: string;
  isLocked: boolean;
  type: 'door' | 'airlock' | 'vault' | 'shield';
}

export interface CameraFeed {
  id: string;
  name: string;
  zone: string;
  status: 'active' | 'motion' | 'standby';
  nightVision: boolean;
}

export interface SmartHomeState {
  protocol: 'normal' | 'stealth' | 'defense' | 'party' | 'energy_saving';
  lights: LightDevice[];
  climate: ClimateDevice;
  locks: SecurityLock[];
  cameras: CameraFeed[];
  arcReactor: {
    outputMW: number;
    coreTempC: number;
    batteryLevel: number;
    status: 'optimal' | 'elevated' | 'critical';
  };
  audioSystem: {
    isPlaying: boolean;
    trackTitle: string;
    volume: number;
  };
}

export interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  location?: string;
}

export interface EmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  bodyText?: string;
  isUnread: boolean;
}

export type AppHubTab = 
  | 'hud'
  | 'aichat'
  | 'creator'
  | 'diagnostics'
  | 'chromeos'
  | 'windows'
  | 'smarthome' 
  | 'calendar' 
  | 'mail' 
  | 'google' 
  | 'youtube' 
  | 'gemini' 
  | 'chrome' 
  | 'facebook'
  | 'live-voice'
  | 'owner';

export interface LinkAnalysisResult {
  type: 'video' | 'channel' | 'generic';
  url: string;
  title: string;
  summary: string;
  keyInsights: string[];
  metrics?: {
    topicOrNiche?: string;
    estimatedAudience?: string;
    sentiment?: string;
    strategyScore?: number;
  };
  recommendations: string[];
  seoTags?: string[];
}

export interface GroundingSource {
  title: string;
  uri: string;
  type?: 'web' | 'maps';
}

export interface JarvisMessage {
  id: string;
  sender: 'user' | 'jarvis' | 'system';
  text: string;
  timestamp: Date;
  actionTaken?: string;
  groundingType?: 'search' | 'maps' | 'none';
  groundingSources?: GroundingSource[];
  searchQueries?: string[];
  modelUsed?: string;
}

export type GeminiModelTier = 
  | 'gemini-4-live'
  | 'gemini-4-hydrogen'
  | 'gemini-3.1-flash-lite'
  | 'gemini-4-argon'
  | 'gemini-3.5-transcribe';

export type GroundingMode = 'auto' | 'search' | 'maps' | 'fast' | 'complex';

export interface ChromeOSApp {
  id: string;
  name: string;
  category: 'workspace' | 'communication' | 'utilities' | 'media' | 'system' | 'linux';
  icon: string;
  description: string;
  webUrl: string;
  isConnected: boolean;
  unreadCount?: number;
  badge?: string;
}

export interface InboundNotification {
  id: string;
  sourceApp: 'gmail' | 'messages' | 'chat' | 'calendar' | 'system';
  appName: string;
  sender: string;
  title: string;
  preview: string;
  timestamp: Date;
  isRead: boolean;
  priority: 'normal' | 'urgent';
  avatar?: string;
}



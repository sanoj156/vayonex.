import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  Sparkles,
  Terminal,
  Activity,
  Bot,
  User,
  Globe,
  Play,
  RotateCcw,
  Radio,
  Monitor,
  Calculator,
  FileText,
  Settings,
  Camera,
  Search,
  MapPin,
  ExternalLink,
  Zap,
  Shield,
  CheckCircle2,
} from 'lucide-react';
import { ArcReactor } from './ArcReactor';
import { LiveAudioWaveform, WaveformMode } from './LiveAudioWaveform';
import { JarvisMessage, SmartHomeState } from '../types';
import { voiceService, VoiceMode, SpeechLang } from '../services/voiceService';
import { audioFx } from '../services/audioFx';

interface VoiceCoreProps {
  smartHomeState: SmartHomeState;
  onProcessCommand: (text: string) => Promise<string>;
  messages: JarvisMessage[];
  lastActionSummary?: string;
  isOwnerUser?: boolean;
  onQuickLaunchApp?: (appName: string, query?: string) => void;
  onOpenLiveVoice?: () => void;
}

export const VoiceCore: React.FC<VoiceCoreProps> = ({
  smartHomeState,
  onProcessCommand,
  messages,
  lastActionSummary,
  isOwnerUser = false,
  onQuickLaunchApp,
  onOpenLiveVoice,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [isAssistantActive, setIsAssistantActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [textInput, setTextInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('browser-speech');
  const [speechLang, setSpeechLang] = useState<SpeechLang>('en-IN');
  const [isBackground, setIsBackground] = useState(voiceService.getBackgroundMode());
  const [isAutoConversation, setIsAutoConversation] = useState(voiceService.getAutoConversationMode());
  const [isQuietMode, setIsQuietMode] = useState(voiceService.getQuietMode());
  const [isMuted, setIsMuted] = useState(false);
  const [isWakeWordOnly, setIsWakeWordOnly] = useState(false);
  const [ignoredSpeech, setIgnoredSpeech] = useState<string>('');
  const [wakeWordDetected, setWakeWordDetected] = useState<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const waveInputAnalyserRef = useRef<AnalyserNode | null>(null);
  const waveOutputAnalyserRef = useRef<AnalyserNode | null>(null);
  const waveFallbackLevelRef = useRef<number>(28);

  // Keep microphone OFF by default until the user explicitly clicks Talk to Vayonex or Live Voice
  useEffect(() => {
    setIsListening(false);
  }, []);

  // Concurrency & Deduplication locks
  const isProcessingRef = useRef(false);
  const lastCommandTimeRef = useRef(0);
  const lastCommandTextRef = useRef('');

  const executeCommand = async (command: string, silentReply: boolean = false) => {
    const trimmed = command.trim();
    if (!trimmed) return;

    const now = Date.now();
    // Prevent concurrent execution
    if (isProcessingRef.current) return;

    // Deduplicate if the exact same command fired within 2.5 seconds
    if (lastCommandTextRef.current === trimmed && now - lastCommandTimeRef.current < 2500) {
      return;
    }

    lastCommandTimeRef.current = now;
    lastCommandTextRef.current = trimmed;
    isProcessingRef.current = true;
    setIsProcessing(true);
    audioFx.playClick();

    try {
      const jarvisReply = await onProcessCommand(trimmed);
      isProcessingRef.current = false;
      setIsProcessing(false);
      // Normal typed text chat stays silent; voice commands speak back
      if (jarvisReply && !isMuted && !silentReply) {
        voiceService.speak(jarvisReply).catch(console.warn);
      }
    } catch (err) {
      console.error('Command processing error:', err);
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    // Wake Word Regex for phonetic flexibility (Vayonex, GPT, or legacy Jarvis)
    const WAKE_WORD_REGEX = /(?:hey\s+|ok\s+|okay\s+|sun\s+|suno\s+)?(?:vayonex|vayo\s*nex|bionex|bio\s*nex|ai\s*gpt|gpt|jarvis|service|jabbar|jervis|javis|zarvis|jarwis)\b/i;

    voiceService.registerCallbacks(
      (transcript, isFinal) => {
        if (isFinal) {
          setInterimText('');
          if (isWakeWordOnly) {
            const hasExplicitWakeWord = WAKE_WORD_REGEX.test(transcript);
            // Check for high-intent action directives (music, ecommerce, smarthome, search, date/time)
            const hasActionIntent = /(?:play|chalao|lagao|bajao|song|gaana|music|amazon|flipkart|check|search|khojo|pata|light|batti|temp|temperature|protocol|date|tarikh|time|samay|kholo|open)/i.test(transcript);

            if (hasExplicitWakeWord || hasActionIntent) {
              setIgnoredSpeech('');
              setWakeWordDetected(true);
              audioFx.playAcknowledge();
              setTimeout(() => setWakeWordDetected(false), 3000);

              // Extract directive after Vayonex
              const cleanDirective = transcript.replace(WAKE_WORD_REGEX, '').trim();
              executeCommand(cleanDirective || transcript);
            } else {
              // User spoke without saying Vayonex and no action verb: filter casual background murmur
              setIgnoredSpeech(transcript);
              console.log('[Wake-Word Guard] Casual chatter filtered:', transcript);
            }
          } else {
            executeCommand(transcript);
          }
        } else {
          setInterimText(transcript);
        }
      },
      (state) => {
        setIsListening(state.isListening);
        setIsSpeaking(state.isSpeaking);
        setIsAutoConversation(state.isAutoConversation);
        setIsQuietMode(state.isQuietMode);
      }
    );
  }, [isMuted, onProcessCommand, isWakeWordOnly]);

  const handleToggleWakeWordOnly = () => {
    audioFx.playClick();
    setIsWakeWordOnly(!isWakeWordOnly);
  };

  const handleToggleAutoConversation = () => {
    audioFx.playClick();
    const next = !isAutoConversation;
    setIsAutoConversation(next);
    voiceService.setAutoConversationMode(next);
  };

  const handleToggleQuietMode = () => {
    audioFx.playClick();
    const next = !isQuietMode;
    setIsQuietMode(next);
    voiceService.setQuietMode(next);
  };

  const [hudMode, setHudMode] = useState<'voice' | 'chat'>('voice');
  const chatScrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // Only scroll the internal chat container if the user is in chat mode. Never scroll the main window!
    if (hudMode === 'chat' && chatScrollContainerRef.current) {
      chatScrollContainerRef.current.scrollTop = chatScrollContainerRef.current.scrollHeight;
    }
  }, [messages, hudMode]);

  // Keep the voice wave dynamically reactive to speech, listening, and processing states
  useEffect(() => {
    if (isSpeaking) {
      waveFallbackLevelRef.current = 76;
    } else if (interimText) {
      waveFallbackLevelRef.current = 58 + Math.min(35, interimText.length * 2);
    } else if (isProcessing) {
      waveFallbackLevelRef.current = 54;
    } else if (isListening || isAssistantActive) {
      waveFallbackLevelRef.current = 38;
    } else {
      waveFallbackLevelRef.current = 26;
    }
  }, [isSpeaking, interimText, isProcessing, isListening, isAssistantActive]);

  const handleToggleMic = () => {
    audioFx.playClick();
    if (isAssistantActive || isListening) {
      setIsAssistantActive(false);
      setIsAutoConversation(false);
      voiceService.setAutoConversationMode(false);
      voiceService.stopListening();
      voiceService.stopSpeaking();
    } else {
      setIsAssistantActive(true);
      setIsAutoConversation(true);
      voiceService.setAutoConversationMode(true);
      voiceService.startListening();
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim() || isProcessing) return;
    const cmd = textInput.trim();
    setTextInput('');
    // Normal typed chat stays completely silent
    executeCommand(cmd, true);
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    audioFx.setMuted(next);
    if (next) {
      voiceService.stopSpeaking();
    }
  };

  const handleSwitchVoiceMode = () => {
    const next: VoiceMode = voiceMode === 'gemini-tts' ? 'browser-speech' : 'gemini-tts';
    setVoiceMode(next);
    voiceService.setVoiceMode(next);
    audioFx.playClick();
  };

  const handleSwitchLanguage = () => {
    audioFx.playClick();
    const nextLang: SpeechLang = speechLang === 'en-IN' ? 'en-US' : speechLang === 'en-US' ? 'hi-IN' : 'en-IN';
    setSpeechLang(nextLang);
    voiceService.setSpeechLang(nextLang);
  };

  const handleToggleBackground = () => {
    audioFx.playClick();
    const next = !isBackground;
    setIsBackground(next);
    voiceService.setBackgroundMode(next);
  };

  const handleTestVocalLink = () => {
    audioFx.playClick();
    const sampleEnglish = "Vayonex voice audio link is fully operational, Sir. Speech output and recognition are calibrated.";
    voiceService.speak(sampleEnglish);
  };

  const quickCommands = [
    'Vayonex, open AI Chat',
    'Vayonex, open Windows apps',
    'Vayonex, open Calculator',
    'Vayonex, open Notepad',
    'Vayonex, open Windows settings',
    'Vayonex, turn on all lights',
    'Vayonex, set temperature to 72',
    'Vayonex, activate House Party protocol',
    'Vayonex, activate Defense protocol',
    'Vayonex, play trending music on YouTube',
    'Vayonex, check my schedule today',
    'Vayonex, analyze video link',
    'Vayonex, quiet mode',
    'Vayonex, wake up',
  ];

  const latestJarvisMsg = [...messages].reverse().find((m) => m.sender === 'jarvis');

  return (
    <div className="space-y-6">
      {/* Top Telemetry & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-slate-900/80 border border-cyan-500/20 backdrop-blur-md">
        <button
          type="button"
          onClick={() => {
            audioFx.playReactorPulse();
          }}
          className="flex items-center gap-3 text-left hover:opacity-90 transition-all cursor-pointer group"
          title="Vayonex Core Status"
        >
          <div className="w-3 h-3 rounded-full bg-cyan-400 animate-pulse" />
          <div>
            <div className="text-[11px] font-mono-tech text-cyan-400 uppercase tracking-widest flex flex-wrap items-center gap-2 group-hover:text-cyan-300">
              <span className="font-bold underline decoration-cyan-500/50">VAYONEX CORE MARK 85</span>
              <span className="text-emerald-400 font-semibold">• CORE ACTIVE</span>
              {isAutoConversation ? (
                <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/50 text-[10px]">
                  AUTO-CONVERSATION ACTIVE // HANDS-FREE LOOP
                </span>
              ) : null}
            </div>
            <div className="font-hud text-base text-slate-100 font-semibold tracking-wider group-hover:text-white transition-colors">
              {isSpeaking
                ? 'SPEAKING (AUDIO TRANSMITTING)...'
                : isListening
                ? 'LISTENING FOR VOICE COMMANDS...'
                : isProcessing
                ? 'PROCESSING COMMAND...'
                : 'READY — CLICK LIVE VOICE TO TALK'}
            </div>
          </div>
        </button>

        {/* Audio settings & Language toggle */}
        <div className="flex flex-wrap items-center gap-2">

          {/* Wake-Word Only Reaction Guard Toggle */}
          <button
            onClick={handleToggleWakeWordOnly}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase border transition-all ${
              isWakeWordOnly
                ? 'bg-cyan-950/80 hover:bg-cyan-900/80 text-cyan-300 border-cyan-400 shadow-[0_0_12px_rgba(0,240,255,0.35)] font-semibold'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border-slate-700'
            }`}
            title="When active, Vayonex only responds when addressed as 'Vayonex'. Background conversation is ignored."
          >
            <Shield className={`w-3.5 h-3.5 ${isWakeWordOnly ? 'text-cyan-400' : 'text-slate-500'}`} />
            <span>Wake-Word: {isWakeWordOnly ? 'VAYONEX ONLY' : 'OPEN MIC'}</span>
          </button>

          {/* Automatic Continuous Conversation Toggle */}
          <button
            onClick={handleToggleAutoConversation}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase border transition-all ${
              isAutoConversation
                ? 'bg-cyan-950/70 hover:bg-cyan-900/70 text-cyan-300 border-cyan-400 shadow-[0_0_12px_rgba(0,240,255,0.35)]'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border-slate-700'
            }`}
            title="Continuous hands-free voice loop: listen, execute, respond, and resume listening"
          >
            <Activity className={`w-3.5 h-3.5 ${isAutoConversation ? 'text-cyan-400' : 'text-slate-500'}`} />
            <span>Auto-Listen: {isAutoConversation ? 'CONTINUOUS' : 'MANUAL'}</span>
          </button>

          {/* Live Voice Button */}
          {onOpenLiveVoice && (
            <button
              onClick={() => {
                audioFx.playClick();
                onOpenLiveVoice();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-hud font-bold uppercase bg-gradient-to-r from-cyan-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 text-slate-950 shadow-md shadow-cyan-500/20 border border-cyan-400/50 transition-all cursor-pointer"
              title="Launch Real-Time Live Voice Stream"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Live Voice</span>
            </button>
          )}

          {/* Background Listening Mode */}
          <button
            onClick={handleToggleBackground}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase border transition-all ${
              isBackground
                ? 'bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border-emerald-500/50 shadow-[0_0_10px_rgba(16,185,129,0.25)]'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border-slate-700'
            }`}
            title="Keep voice recognition active in the background"
          >
            <Radio className={`w-3.5 h-3.5 ${isBackground ? 'text-emerald-400' : 'text-slate-500'}`} />
            <span>Background: {isBackground ? 'ACTIVE' : 'PUSH TO TALK'}</span>
          </button>

          {/* Language Selector */}
          <button
            onClick={handleSwitchLanguage}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase bg-cyan-950/50 hover:bg-cyan-900/50 text-cyan-300 border border-cyan-500/40 transition-all"
            title="Switch Speech Recognition Language"
          >
            <Globe className="w-3.5 h-3.5 text-cyan-400" />
            <span>
              Lang: {speechLang === 'en-IN' ? 'English (IN)' : speechLang === 'hi-IN' ? 'Hindi (IN)' : 'English (US)'}
            </span>
          </button>

          {/* Test Vocal Output Button */}
          <button
            onClick={handleTestVocalLink}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-mono-tech uppercase bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 transition-all"
            title="Test Vayonex voice output"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Test Voice</span>
          </button>

          {/* Voice Mode Toggle */}
          <button
            onClick={handleSwitchVoiceMode}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 transition-all"
            title="Switch between Instant Browser Audio and Neural HD Voice"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Voice: {voiceMode === 'browser-speech' ? 'Instant Audio' : 'Neural HD'}</span>
          </button>

          {/* Quiet / Sleep Mode Button */}
          <button
            onClick={handleToggleQuietMode}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-mono-tech uppercase border transition-all ${
              isQuietMode
                ? 'bg-amber-950/70 hover:bg-amber-900/70 text-amber-300 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border-slate-700'
            }`}
            title="Silence voice output (Sleep Mode). Say 'Vayonex wake up' anytime to resume."
          >
            <VolumeX className={`w-3.5 h-3.5 ${isQuietMode ? 'text-amber-400' : 'text-slate-500'}`} />
            <span>{isQuietMode ? 'QUIET ACTIVE' : 'QUIET'}</span>
          </button>

          {/* Mute Toggle */}
          <button
            onClick={handleToggleMute}
            className={`p-2 rounded border transition-all ${
              isMuted
                ? 'bg-red-950/40 border-red-500/40 text-red-400'
                : 'bg-slate-800 hover:bg-slate-700 border-cyan-500/30 text-cyan-300'
            }`}
            title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Wake-Word Guard Status Banner */}
      <div
        className={`p-3 rounded-lg border transition-all text-xs font-mono-tech flex flex-wrap items-center justify-between gap-3 ${
          isWakeWordOnly
            ? 'bg-slate-900/90 border-cyan-500/40 text-cyan-300 shadow-[0_0_15px_rgba(0,240,255,0.15)]'
            : 'bg-slate-950/60 border-slate-800 text-slate-400'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <div
            className={`w-2.5 h-2.5 rounded-full ${
              isWakeWordOnly
                ? wakeWordDetected
                  ? 'bg-emerald-400 animate-ping'
                  : 'bg-cyan-400 animate-pulse'
                : 'bg-slate-600'
            }`}
          />
          <div>
            <div className="font-hud uppercase tracking-wider font-semibold flex items-center gap-2">
              <span>{isWakeWordOnly ? '🛡️ WAKE-WORD GUARD ACTIVE' : 'OPEN MIC MODE'}</span>
              {wakeWordDetected && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/30 text-emerald-300 border border-emerald-400/50 text-[10px] animate-pulse">
                  ⚡ "Vayonex" DETECTED // EXECUTING
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-300 font-mono-tech">
              {isWakeWordOnly
                ? 'Vayonex only reacts when you call its name: "Vayonex [command]". Casual room conversation is filtered out.'
                : 'Vayonex processes all spoken phrases continuously without requiring its name.'}
            </div>
          </div>
        </div>

        {isWakeWordOnly && ignoredSpeech && (
          <div className="px-2.5 py-1 rounded bg-slate-950/80 border border-slate-800 text-[11px] text-slate-400 italic max-w-md truncate">
            <span className="text-slate-500 not-italic mr-1.5">Casual chatter ignored:</span>
            "{ignoredSpeech}"
          </div>
        )}
      </div>

      {/* Active Quiet / Sleep Mode Alert Banner */}
      {isQuietMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-amber-950/60 border border-amber-500/50 text-amber-200 text-xs font-mono-tech shadow-[0_0_20px_rgba(245,158,11,0.25)]">
          <div className="flex items-center gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
            <div>
              <strong className="text-amber-300 uppercase tracking-wider block">
                VAYONEX IS QUIET // SLEEP MODE ACTIVE
              </strong>
              <span className="text-amber-400/80 text-[11px]">
                Voice output is silenced. Say "Vayonex wake up" or click Wake Up to resume speaking.
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              audioFx.playClick();
              setIsQuietMode(false);
              voiceService.setQuietMode(false);
              voiceService.speak("Vayonex is awake and online, Sir. How may I assist you?");
            }}
            className="px-4 py-1.5 rounded bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold uppercase text-[11px] shadow-md transition-all cursor-pointer"
          >
            Wake Up Vayonex
          </button>
        </div>
      )}

      {/* Center Section: Arc Reactor & Voice Visualizer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left Telemetry Feed */}
        <div className="lg:col-span-3 space-y-4 hidden lg:block">
          <div className="p-4 rounded-lg bg-slate-900/60 border border-cyan-500/20 space-y-2 font-mono-tech text-xs">
            <div className="text-cyan-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-cyan-500/20 pb-1">
              <Activity className="w-3.5 h-3.5" />
              <span>Acoustic Neural Bus</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>LANGUAGE ENGINE:</span>
              <span className="text-cyan-300 font-semibold">Multilingual Auto</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>SPEECH RESPONSE:</span>
              <span className="text-emerald-400 font-semibold">Direct Voice Output</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>LATENCY:</span>
              <span className="text-emerald-400">&lt; 50ms</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>MIC STATUS:</span>
              <span className={isListening ? 'text-cyan-400 font-bold' : 'text-slate-500'}>
                {isListening ? 'LISTENING' : 'IDLE'}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-900/60 border border-cyan-500/20 space-y-2 font-mono-tech text-xs">
            <div className="text-cyan-400 uppercase tracking-wider border-b border-cyan-500/20 pb-1">
              Language Decoder
            </div>
            <div className="text-slate-300">
              Model: <strong className="text-cyan-300">Vayonex Multilingual Matrix</strong>
            </div>
            <div className="text-slate-400 text-[11px]">
              Supports English, Hindi, Hinglish, and global languages seamlessly.
            </div>
          </div>
        </div>

        {/* Center: Arc Reactor & Activation Button */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center space-y-4">
          <ArcReactor
            isListening={isListening || isAssistantActive}
            isSpeaking={isSpeaking}
            powerLevel={smartHomeState.arcReactor.batteryLevel}
            protocol={smartHomeState.protocol}
            onClick={onOpenLiveVoice ? onOpenLiveVoice : handleToggleMic}
          />

          {/* Live Voice Assistant & Voice Controls */}
          <div className="flex flex-col items-center gap-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {onOpenLiveVoice && (
                <button
                  type="button"
                  onClick={() => {
                    audioFx.playClick();
                    onOpenLiveVoice();
                  }}
                  className="px-6 py-3 rounded-lg font-hud text-xs sm:text-sm uppercase tracking-wider font-bold transition-all flex items-center gap-2.5 border bg-cyan-500 hover:bg-cyan-400 border-cyan-300 text-slate-950 shadow-[0_0_24px_rgba(0,240,255,0.35)] whitespace-nowrap cursor-pointer"
                >
                  <Radio className="w-4 h-4" />
                  <span>LIVE VOICE ASSISTANT</span>
                </button>
              )}

              <button
                onClick={handleToggleMic}
                className={`relative group px-5 py-3 rounded-lg font-hud text-xs sm:text-sm uppercase tracking-wider font-bold transition-all flex items-center gap-2 border shadow-lg whitespace-nowrap cursor-pointer ${
                  isAssistantActive || isListening
                    ? 'bg-red-500/20 border-red-400 text-red-200 shadow-[0_0_24px_rgba(239,68,68,0.4)]'
                    : 'bg-slate-900 hover:bg-slate-800 border-cyan-500/40 text-cyan-200'
                }`}
              >
                {isAssistantActive || isListening ? (
                  <>
                    <MicOff className="w-4 h-4 text-red-400" />
                    <span>STOP ASSISTANT</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>QUICK MIC</span>
                  </>
                )}
              </button>
            </div>
            <span className="text-[11px] font-mono-tech text-slate-400 uppercase tracking-wider text-center">
              {isAssistantActive || isListening
                ? 'Voice Assistant Active — speak naturally, click Stop Assistant anytime'
                : 'Click Live Voice Assistant or Quick Mic to talk with Vayonex'}
            </span>
          </div>

          {/* Always-Active Real-Time Voice Waveform */}
          <div className="w-full max-w-xl mx-auto">
            <LiveAudioWaveform
              mode={
                (isSpeaking
                  ? 'speaking'
                  : isProcessing
                  ? 'thinking'
                  : isAssistantActive || isListening
                  ? 'listening'
                  : 'idle') as WaveformMode
              }
              inputAnalyserRef={waveInputAnalyserRef}
              outputAnalyserRef={waveOutputAnalyserRef}
              fallbackLevelRef={waveFallbackLevelRef}
            />
          </div>

          {/* Holographic Voice Live Conversation Subtitles */}
          <div className="w-full max-w-xl mx-auto p-4 rounded-xl bg-slate-900/90 border border-cyan-500/40 shadow-[0_0_25px_rgba(0,240,255,0.15)] text-center space-y-2">
            {interimText ? (
              <div className="space-y-1">
                <span className="text-[10px] font-mono-tech text-cyan-400 uppercase tracking-widest block animate-pulse">
                  🎙️ LISTENING TO YOUR VOICE...
                </span>
                <p className="text-sm font-hud text-cyan-200 font-bold">
                  "{interimText}"
                </p>
              </div>
            ) : isSpeaking ? (
              <div className="space-y-1">
                <span className="text-[10px] font-mono-tech text-emerald-400 uppercase tracking-widest block animate-pulse">
                  🔊 VAYONEX IS SPEAKING OUT LOUD...
                </span>
                <p className="text-sm font-sans text-slate-100 font-medium">
                  {latestJarvisMsg?.text || 'Transmitting neural audio response...'}
                </p>
              </div>
            ) : latestJarvisMsg ? (
              <div className="space-y-1">
                <div className="flex items-center justify-center gap-2">
                  <span className="text-[10px] font-mono-tech text-cyan-400 uppercase tracking-widest">
                    LAST SPOKEN RESPONSE
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      audioFx.playClick();
                      voiceService.speak(latestJarvisMsg.text);
                    }}
                    className="text-[10px] text-cyan-300 hover:text-cyan-200 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-500/30 flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>Replay Voice</span>
                  </button>
                </div>
                <p className="text-sm font-sans text-slate-200">
                  {latestJarvisMsg.text}
                </p>
                {latestJarvisMsg.actionTaken && (
                  <div className="text-[11px] font-mono-tech text-cyan-300 flex items-center justify-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{latestJarvisMsg.actionTaken}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs font-mono-tech text-slate-400">
                Awaiting voice command, Sir. Speak naturally or say <code className="text-cyan-300">"Vayonex [command]"</code>. Pure voice mode active.
              </div>
            )}
          </div>
        </div>

        {/* Right Telemetry Feed */}
        <div className="lg:col-span-3 space-y-4 hidden lg:block">
          <div className="p-4 rounded-lg bg-slate-900/60 border border-cyan-500/20 space-y-2 font-mono-tech text-xs">
            <div className="text-cyan-400 uppercase tracking-wider border-b border-cyan-500/20 pb-1">
              Active Environment
            </div>
            <div className="flex justify-between text-slate-400">
              <span>PROTOCOL:</span>
              <span className="text-cyan-300 uppercase">{smartHomeState.protocol}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>TEMPERATURE:</span>
              <span className="text-cyan-300">{smartHomeState.climate.currentTemp}°F</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>LIGHTS ACTIVE:</span>
              <span className="text-cyan-300">
                {smartHomeState.lights.filter((l) => l.isOn).length} / {smartHomeState.lights.length}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>SECURITY LOCKS:</span>
              <span className="text-cyan-300">
                {smartHomeState.locks.filter((lk) => lk.isLocked).length} Locked
              </span>
            </div>
          </div>

          {lastActionSummary && (
            <div className="p-4 rounded-lg bg-cyan-950/30 border border-cyan-500/40 text-xs font-mono-tech text-cyan-200">
              <span className="text-cyan-400 block mb-1 uppercase font-semibold">
                LAST EXECUTED PROTOCOL:
              </span>
              <p>{lastActionSummary}</p>
            </div>
          )}
        </div>
      </div>

      {/* Mode Switcher: Pure Voice Conversation vs Text Chat Terminal */}
      <div className="flex flex-wrap items-center justify-center gap-3 py-1">
        <button
          type="button"
          onClick={() => {
            audioFx.playClick();
            setHudMode('voice');
          }}
          className={`px-5 py-2.5 rounded-xl text-xs font-hud uppercase tracking-wider font-bold transition-all flex items-center gap-2 border ${
            hudMode === 'voice'
              ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_20px_rgba(0,240,255,0.4)]'
              : 'bg-slate-900/80 text-slate-400 border-slate-700 hover:text-cyan-300'
          }`}
          title="Pure Voice Mode: Keeps focus on the Arc Reactor without scrolling or opening chat box"
        >
          <Mic className="w-4 h-4" />
          <span>🎙️ Voice Conversation (Pure Voice)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            audioFx.playClick();
            setHudMode('chat');
          }}
          className={`px-5 py-2.5 rounded-xl text-xs font-hud uppercase tracking-wider font-bold transition-all flex items-center gap-2 border cursor-pointer ${
            hudMode === 'chat'
              ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_20px_rgba(0,240,255,0.4)]'
              : 'bg-slate-900/80 text-slate-400 border-slate-700 hover:text-cyan-300'
          }`}
          title="Text Chat Mode: Open text terminal to type and view full message history"
        >
          <Terminal className="w-4 h-4" />
          <span>Quick HUD Chat ({messages.length})</span>
        </button>

        {onQuickLaunchApp && (
          <button
            type="button"
            onClick={() => {
              audioFx.playClick();
              onQuickLaunchApp('aichat');
            }}
            className="px-5 py-2.5 rounded-xl text-xs font-hud uppercase tracking-wider font-bold transition-all flex items-center gap-2 border bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/50 cursor-pointer"
            title="Open Full AI Chat Workspace with streaming responses and saved history"
          >
            <Sparkles className="w-4 h-4 text-cyan-300" />
            <span>Open Full AI Chat</span>
          </button>
        )}
      </div>

      {/* Communications Transcript & Prompt Input (Only rendered when user chooses Text Chat mode!) */}
      {hudMode === 'chat' && (
        <div className="p-5 rounded-lg bg-slate-900/90 border border-cyan-500/30 space-y-4 shadow-xl animate-fade-in">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
            <div className="flex items-center gap-2 text-xs font-mono-tech text-cyan-400 uppercase tracking-widest">
              <Terminal className="w-4 h-4" />
              <span>Holographic Communications Log (Voice & Transcript)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                audioFx.playClick();
                setHudMode('voice');
              }}
              className="text-[11px] font-mono-tech text-cyan-400 hover:text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-500/30"
            >
              Switch to Pure Voice
            </button>
          </div>

          {/* Scrolling Chat Log (Internal container scroll only, NEVER window jump) */}
          <div ref={chatScrollContainerRef} className="max-h-60 overflow-y-auto space-y-3 pr-2">
            {messages.map((msg) => {
              const isUser = msg.sender === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 text-sm ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-7 h-7 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-xl p-3 rounded-lg font-sans text-sm ${
                      isUser
                        ? 'bg-cyan-950/60 border border-cyan-500/40 text-cyan-100'
                        : 'bg-slate-950/80 border border-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 mb-1 text-[10px] font-mono-tech">
                      <span className={isUser ? 'text-cyan-400 uppercase font-semibold' : 'text-slate-400 uppercase font-semibold'}>
                        {isUser ? 'YOU' : 'Vayonex'}
                      </span>
                      <div className="flex items-center gap-2">
                        {!isUser && (
                          <button
                            type="button"
                            onClick={() => {
                              audioFx.playClick();
                              voiceService.speak(msg.text);
                            }}
                            className="flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300 bg-cyan-950/80 px-1.5 py-0.5 rounded border border-cyan-500/30"
                            title="Replay Voice Speech"
                          >
                            <Volume2 className="w-3 h-3" />
                            <span>Listen</span>
                          </button>
                        )}
                        <span className="text-slate-500">
                          {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                    {msg.actionTaken && (
                      <div className="mt-2 pt-1 border-t border-cyan-500/20 text-[11px] font-mono-tech text-cyan-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                        <span>{msg.actionTaken}</span>
                      </div>
                    )}

                    {/* Grounding Badges & Citations (Brand-free) */}
                    {msg.groundingType === 'search' && (
                      <div className="mt-2 pt-1.5 border-t border-blue-500/20 space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-blue-300">
                          <Search className="w-3 h-3 text-blue-400" />
                          <span className="font-bold uppercase bg-blue-950 px-1.5 py-0.5 rounded border border-blue-500/30">
                            Web Verified
                          </span>
                        </div>
                        {msg.groundingSources && msg.groundingSources.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {msg.groundingSources.map((src, i) => (
                              <a
                                key={i}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-blue-950 text-cyan-300 border border-blue-500/20 text-[10px] transition-colors"
                              >
                                <span>{src.title || 'Web Source'}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {msg.groundingType === 'maps' && (
                      <div className="mt-2 pt-1.5 border-t border-emerald-500/20 space-y-1">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono-tech text-emerald-300">
                          <MapPin className="w-3 h-3 text-emerald-400" />
                          <span className="font-bold uppercase bg-emerald-950 px-1.5 py-0.5 rounded border border-emerald-500/30">
                            Location Verified
                          </span>
                        </div>
                        {msg.groundingSources && msg.groundingSources.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {msg.groundingSources.map((src, i) => (
                              <a
                                key={i}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-emerald-950 text-emerald-300 border border-emerald-500/20 text-[10px] transition-colors"
                              >
                                <span>{src.title || 'Place'}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {isUser && (
                    <div className="w-7 h-7 rounded bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })}

            {isProcessing && (
              <div className="flex gap-3 justify-start text-sm">
                <div className="w-7 h-7 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Bot className="w-4 h-4 animate-spin" />
                </div>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-cyan-400 text-xs font-mono-tech flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                  <span>Processing your command...</span>
                </div>
              </div>
            )}
          </div>

          {/* Text Directive Input */}
          <form onSubmit={handleTextSubmit} className="relative flex items-center">
            <span className="absolute left-3.5 font-hud text-xs text-cyan-400 pointer-events-none">
              Vayonex &gt;
            </span>
            <input
              type="text"
              placeholder="Type a command or question (e.g., 'Turn on all lights' or 'Open Calculator')..."
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={isProcessing}
              className="w-full pl-24 pr-14 py-3 bg-slate-950 border border-cyan-500/40 rounded-lg text-slate-100 placeholder-slate-500 font-sans text-sm focus:outline-none focus:border-cyan-400 focus:shadow-[0_0_15px_rgba(0,240,255,0.25)]"
            />
            <button
              type="submit"
              disabled={!textInput.trim() || isProcessing}
              className="absolute right-2 p-2 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-30 text-slate-950 rounded transition-all"
              title="Execute and Speak"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

        {/* Windows Apps Tactical Quick Ribbon */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-cyan-500/20">
          <span className="text-[11px] font-mono-tech text-amber-400 uppercase font-semibold flex items-center gap-1.5">
            <Monitor className="w-3.5 h-3.5" />
            <span>Windows Apps:</span>
          </span>
          <button
            type="button"
            onClick={() => onQuickLaunchApp ? onQuickLaunchApp('windows') : executeCommand('Vayonex open Windows apps')}
            className="text-[11px] font-mono-tech text-cyan-300 bg-cyan-950/60 hover:bg-cyan-900/80 border border-cyan-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <Monitor className="w-3 h-3 text-cyan-400" />
            <span>All Windows Apps Hub</span>
          </button>
          <button
            type="button"
            onClick={() => executeCommand('Vayonex open Calculator')}
            className="text-[11px] font-mono-tech text-amber-300 bg-amber-950/40 hover:bg-amber-900/60 border border-amber-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <Calculator className="w-3 h-3 text-amber-400" />
            <span>Calculator</span>
          </button>
          <button
            type="button"
            onClick={() => executeCommand('Vayonex open Notepad')}
            className="text-[11px] font-mono-tech text-blue-300 bg-blue-950/40 hover:bg-blue-900/60 border border-blue-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <FileText className="w-3 h-3 text-blue-400" />
            <span>Notepad</span>
          </button>
          <button
            type="button"
            onClick={() => executeCommand('Vayonex open Windows settings')}
            className="text-[11px] font-mono-tech text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <Settings className="w-3 h-3 text-cyan-400" />
            <span>Settings</span>
          </button>
          <button
            type="button"
            onClick={() => executeCommand('Vayonex open Camera')}
            className="text-[11px] font-mono-tech text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <Camera className="w-3 h-3 text-emerald-400" />
            <span>Camera</span>
          </button>
        </div>

        {/* Core Ecosystem Quick Ribbon */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-cyan-500/20">
          <span className="text-[11px] font-mono-tech text-cyan-400 uppercase font-semibold flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" />
            <span>Core Ecosystem:</span>
          </span>
          <button
            type="button"
            onClick={() => onQuickLaunchApp ? onQuickLaunchApp('chromeos') : executeCommand('Vayonex open Cloud OS Suite')}
            className="text-[11px] font-mono-tech text-cyan-300 bg-cyan-950/60 hover:bg-cyan-900/80 border border-cyan-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <Globe className="w-3 h-3 text-cyan-400" />
            <span>Cloud OS Suite (20 Apps)</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickLaunchApp ? onQuickLaunchApp('chromeos', 'analyze') : executeCommand('Vayonex analyze video link')}
            className="text-[11px] font-mono-tech text-purple-300 bg-purple-950/50 hover:bg-purple-900/70 border border-purple-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-purple-400" />
            <span>Video & Channel Analyzer</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickLaunchApp ? onQuickLaunchApp('chromeos') : executeCommand('Vayonex open Campaign Manager')}
            className="text-[11px] font-mono-tech text-amber-300 bg-amber-950/50 hover:bg-amber-900/70 border border-amber-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
          >
            <Zap className="w-3 h-3 text-amber-400" />
            <span>Campaign Manager</span>
          </button>
          {isOwnerUser && (
            <button
              type="button"
              onClick={() => onQuickLaunchApp ? onQuickLaunchApp('diagnostics') : executeCommand('Vayonex show system diagnostics')}
              className="text-[11px] font-mono-tech text-emerald-300 bg-emerald-950/50 hover:bg-emerald-900/70 border border-emerald-500/40 px-2.5 py-1 rounded flex items-center gap-1 transition-all cursor-pointer"
            >
              <Activity className="w-3 h-3 text-emerald-400" />
              <span>Brain & Diagnostics</span>
            </button>
          )}
        </div>

        {/* Quick Voice & Command Presets */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-mono-tech text-cyan-400 uppercase font-semibold">
            Quick Commands:
          </span>
          {quickCommands.map((cmd, i) => (
            <button
              key={i}
              type="button"
              onClick={() => executeCommand(cmd)}
              className="text-[11px] font-mono-tech text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/30 px-2.5 py-1 rounded transition-colors cursor-pointer"
            >
              "{cmd}"
            </button>
          ))}
        </div>
      </div>
  );
};

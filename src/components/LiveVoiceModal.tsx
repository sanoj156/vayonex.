import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  Radio,
  X,
  Volume2,
  VolumeX,
  Activity,
  Zap,
  Wifi,
  Send,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { audioFx } from '../services/audioFx';
import { voiceService } from '../services/voiceService';
import { locationService } from '../services/locationService';
import { LiveAudioWaveform, WaveformMode } from './LiveAudioWaveform';

interface LiveVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTranscriptAction?: (text: string) => void;
}

interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'model';
  text: string;
  latencyMs?: number;
}

export const LiveVoiceModal: React.FC<LiveVoiceModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [isTalking, setIsTalking] = useState(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [liveLang, setLiveLang] = useState<'auto' | 'english' | 'hinglish'>('auto');
  const [voiceStyle, setVoiceStyle] = useState<'neural-hd' | 'instant'>('instant');
  const [statusMessage, setStatusMessage] = useState('Starting Live Voice Assistant...');
  const [interimSpoken, setInterimSpoken] = useState('');
  const [quickPrompt, setQuickPrompt] = useState('');
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);

  // Audio Context, WebSocket, Speech, and mutable refs (prevents stale closures & eliminates re-render lag)
  const wsRef = useRef<WebSocket | null>(null);
  const liveEngineRef = useRef<'connecting' | 'native-live' | 'fast-relay'>('connecting');
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const fallbackLevelRef = useRef<number>(0);
  const activeTtsSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const micStreamPromiseRef = useRef<Promise<MediaStream> | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);
  const pcmWatchdogRef = useRef<number | null>(null);
  const nativeReplyWatchdogRef = useRef<number | null>(null);
  const pcmFramesSentRef = useRef<number>(0);
  const nativeSpeechActiveRef = useRef<boolean>(false);
  const nativeSpeechStartAtRef = useRef<number>(0);
  const nativeSilenceSinceRef = useRef<number | null>(null);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef(0);
  const currentTtsAudioRef = useRef<HTMLAudioElement | null>(null);
  const speechRecRef = useRef<any>(null);
  const silenceCommitTimerRef = useRef<number | null>(null);
  const pendingInterimRef = useRef('');
  const ttsAbortRef = useRef<AbortController | null>(null);
  const speechTokenRef = useRef(0);
  const speechKeepAliveRef = useRef<number | null>(null);
  const rapidExitCountRef = useRef(0);

  const isMutedRef = useRef(false);
  const isTalkingRef = useRef(false);
  const isThinkingRef = useRef(false);
  const isModalOpenRef = useRef(false);
  const liveLangRef = useRef<'auto' | 'english' | 'hinglish'>('auto');
  const voiceStyleRef = useRef<'neural-hd' | 'instant'>('instant');
  const receivedNativeAudioInTurnRef = useRef(false);
  const currentTurnTextRef = useRef('');
  const ttsBufferRef = useRef('');
  const ttsQueueRef = useRef<string[]>([]);
  const ttsDrainingRef = useRef(false);
  const turnStreamFinishedRef = useRef(false);
  const lastQuestionSentAtRef = useRef<number | null>(null);
  const lastSentUtteranceRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const queuedSpokenRef = useRef<string | null>(null);
  const activeUserMsgIdRef = useRef<string | null>(null);
  const activeModelMsgIdRef = useRef<string | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  // Automatic hands-free VAD MediaRecorder fallback when Web Speech API is unavailable or blocked
  const useVadFallbackRef = useRef(false);
  const vadIntervalRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const vadChunksRef = useRef<Blob[]>([]);
  const vadSpeechActiveRef = useRef(false);
  const vadSilenceSinceRef = useRef<number | null>(null);
  const vadRecordStartedAtRef = useRef<number>(0);
  const vadTranscribingRef = useRef(false);

  liveLangRef.current = liveLang;
  voiceStyleRef.current = voiceStyle;

  useEffect(() => {
    const el = transcriptContainerRef.current;
    if (!el) return;
    const raf = window.requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [transcripts, interimSpoken]);

  const releaseRawMicStream = () => {
    if (pcmWatchdogRef.current !== null) {
      window.clearTimeout(pcmWatchdogRef.current);
      pcmWatchdogRef.current = null;
    }
    if (nativeReplyWatchdogRef.current !== null) {
      window.clearTimeout(nativeReplyWatchdogRef.current);
      nativeReplyWatchdogRef.current = null;
    }
    pcmFramesSentRef.current = 0;
    nativeSpeechActiveRef.current = false;
    nativeSilenceSinceRef.current = null;
    micStreamPromiseRef.current = null;

    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch (_) {}
      processorRef.current = null;
    }
    if (muteGainRef.current) {
      try {
        muteGainRef.current.disconnect();
      } catch (_) {}
      muteGainRef.current = null;
    }
    if (inputAnalyserRef.current) {
      try {
        inputAnalyserRef.current.disconnect();
      } catch (_) {}
      inputAnalyserRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
  };

  const stopVadListening = () => {
    if (vadIntervalRef.current !== null) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      mediaRecorderRef.current = null;
    }
    vadChunksRef.current = [];
    vadSpeechActiveRef.current = false;
    vadSilenceSinceRef.current = null;
    vadTranscribingRef.current = false;
    setIsUserSpeaking(false);
  };

  const stopRelayRecognition = () => {
    if (silenceCommitTimerRef.current !== null) {
      window.clearTimeout(silenceCommitTimerRef.current);
      silenceCommitTimerRef.current = null;
    }
    pendingInterimRef.current = '';
    setInterimSpoken('');
    setIsListening(false);
    setIsUserSpeaking(false);
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onresult = null;
        speechRecRef.current.abort();
      } catch {
        try {
          speechRecRef.current.stop();
        } catch {}
      }
      speechRecRef.current = null;
    }
  };

  const stopActiveVoiceInput = () => {
    stopRelayRecognition();
    stopVadListening();
  };

  const commitSpokenTurn = (rawSpoken: string) => {
    const spoken = rawSpoken.trim();
    if (!spoken || spoken.length < 2) return;

    // Deduplicate identical phrase committed within 2.5s
    const now = Date.now();
    if (
      lastSentUtteranceRef.current.text.toLowerCase() === spoken.toLowerCase() &&
      now - lastSentUtteranceRef.current.at < 2500
    ) {
      return;
    }

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      // Queue voice command spoken immediately while Live WS is still finishing handshake
      queuedSpokenRef.current = spoken;
      pendingInterimRef.current = '';
      setInterimSpoken(spoken);
      setStatusMessage('Connecting Live Assistant — sending your voice command...');
      return;
    }

    queuedSpokenRef.current = null;
    lastSentUtteranceRef.current = { text: spoken, at: now };
    pendingInterimRef.current = '';
    setInterimSpoken('');
    setIsUserSpeaking(false);
    fallbackLevelRef.current = 0;

    // Pause voice capture while thinking + replying so Vayonex never hears itself
    stopActiveVoiceInput();
    stopModelPlayback(false);

    isThinkingRef.current = true;
    setIsThinking(true);
    activeUserMsgIdRef.current = null;
    activeModelMsgIdRef.current = null;
    currentTurnTextRef.current = '';
    receivedNativeAudioInTurnRef.current = false;
    lastQuestionSentAtRef.current = performance.now();

    const userMsgId = 'live_u_' + Date.now();
    setTranscripts((prev) => [...prev.slice(-30), { id: userMsgId, role: 'user', text: spoken }]);
    setStatusMessage('Vayonex is answering...');
    audioFx.playClick();

    ws.send(JSON.stringify({ text: spoken }));
  };

  const startVadListening = async () => {
    if (
      !isModalOpenRef.current ||
      isTalkingRef.current ||
      isThinkingRef.current ||
      liveEngineRef.current === 'native-live'
    ) {
      return;
    }
    if (vadIntervalRef.current !== null) return;

    try {
      if (!mediaStreamRef.current || !inputAnalyserRef.current) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          setIsListening(false);
          setStatusMessage('Microphone unavailable in this browser. Type your question below.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        if (!isModalOpenRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;

        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const inputCtx = new AudioCtx();
        inputAudioCtxRef.current = inputCtx;
        if (inputCtx.state === 'suspended') {
          await inputCtx.resume().catch(() => {});
        }
        const source = inputCtx.createMediaStreamSource(stream);
        const analyser = inputCtx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.82;
        source.connect(analyser);
        inputAnalyserRef.current = analyser;
      }

      if (!isModalOpenRef.current || isTalkingRef.current || isThinkingRef.current) {
        return;
      }

      setIsListening(true);
      setStatusMessage('Listening — ask anything, I will answer right away.');

      const analyser = inputAnalyserRef.current;
      const sampleBuf = new Uint8Array(analyser ? analyser.fftSize : 512);

      const startRecorderClip = () => {
        const stream = mediaStreamRef.current;
        if (!stream || typeof MediaRecorder === 'undefined') return;
        try {
          const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';
          const recorder = preferredMime
            ? new MediaRecorder(stream, { mimeType: preferredMime })
            : new MediaRecorder(stream);

          vadChunksRef.current = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              vadChunksRef.current.push(ev.data);
            }
          };

          recorder.onstop = () => {
            const chunks = vadChunksRef.current;
            vadChunksRef.current = [];
            if (mediaRecorderRef.current === recorder) {
              mediaRecorderRef.current = null;
            }
            if (!isModalOpenRef.current || isTalkingRef.current || isThinkingRef.current) {
              return;
            }
            const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
            if (blob.size < 1600) {
              setStatusMessage('Listening — ask anything, I will answer right away.');
              return;
            }

            vadTranscribingRef.current = true;
            setStatusMessage('Processing your voice command...');

            const reader = new FileReader();
            reader.onloadend = async () => {
              try {
                const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
                if (!base64 || !isModalOpenRef.current) {
                  vadTranscribingRef.current = false;
                  return;
                }
                const res = await fetch('/api/gemini/transcribe', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    audioBase64: base64,
                    mimeType: blob.type || 'audio/webm',
                  }),
                });
                vadTranscribingRef.current = false;
                if (!isModalOpenRef.current) return;

                if (res.ok) {
                  const data = await res.json();
                  const spokenText = (data.transcript || '').trim();
                  if (spokenText && spokenText.length >= 2) {
                    commitSpokenTurn(spokenText);
                    return;
                  }
                }
                if (!isTalkingRef.current && !isThinkingRef.current) {
                  setStatusMessage('Listening — ask anything, I will answer right away.');
                }
              } catch {
                vadTranscribingRef.current = false;
                if (isModalOpenRef.current && !isTalkingRef.current && !isThinkingRef.current) {
                  setStatusMessage('Listening — ask anything, I will answer right away.');
                }
              }
            };
            reader.readAsDataURL(blob);
          };

          mediaRecorderRef.current = recorder;
          recorder.start(150);
          vadSpeechActiveRef.current = true;
          vadRecordStartedAtRef.current = Date.now();
          vadSilenceSinceRef.current = null;
          setIsUserSpeaking(true);
          setStatusMessage('Listening to your voice...');
        } catch {
          vadSpeechActiveRef.current = false;
        }
      };

      vadIntervalRef.current = window.setInterval(() => {
        if (!isModalOpenRef.current) {
          stopVadListening();
          return;
        }
        if (isTalkingRef.current || isThinkingRef.current || vadTranscribingRef.current) {
          fallbackLevelRef.current = 0;
          return;
        }

        const activeAnalyser = inputAnalyserRef.current;
        if (!activeAnalyser) return;
        activeAnalyser.getByteTimeDomainData(sampleBuf);

        let sumSq = 0;
        for (let i = 0; i < sampleBuf.length; i++) {
          const v = (sampleBuf[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / sampleBuf.length);
        fallbackLevelRef.current = Math.min(100, Math.round(rms * 420));

        const now = Date.now();
        if (!vadSpeechActiveRef.current) {
          if (rms > 0.022) {
            startRecorderClip();
          }
        } else {
          if (rms > 0.015) {
            vadSilenceSinceRef.current = null;
          } else if (vadSilenceSinceRef.current === null) {
            vadSilenceSinceRef.current = now;
          }

          const silenceElapsed =
            vadSilenceSinceRef.current !== null ? now - vadSilenceSinceRef.current : 0;
          const totalElapsed = now - vadRecordStartedAtRef.current;

          if (silenceElapsed >= 550 || totalElapsed >= 9500) {
            vadSpeechActiveRef.current = false;
            vadSilenceSinceRef.current = null;
            setIsUserSpeaking(false);
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
              try {
                mediaRecorderRef.current.stop();
              } catch {}
            }
          }
        }
      }, 60);
    } catch {
      setIsListening(false);
      setStatusMessage('Allow microphone permission in your browser to use voice commands.');
    }
  };

  const startActiveVoiceInput = () => {
    if (
      !isModalOpenRef.current ||
      isTalkingRef.current ||
      isThinkingRef.current ||
      liveEngineRef.current === 'native-live'
    ) {
      return;
    }

    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (useVadFallbackRef.current || !SpeechRecognitionAPI) {
      useVadFallbackRef.current = true;
      void startVadListening();
      return;
    }

    startRelayRecognition();
  };

  const startRelayRecognition = () => {
    if (
      !isModalOpenRef.current ||
      isTalkingRef.current ||
      isThinkingRef.current ||
      liveEngineRef.current === 'native-live'
    ) {
      return;
    }
    if (speechRecRef.current) return;

    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionAPI) {
      useVadFallbackRef.current = true;
      void startVadListening();
      return;
    }

    try {
      const recognition = new SpeechRecognitionAPI();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = liveLangRef.current === 'english' ? 'en-US' : 'en-IN';

      let recStartedAt = Date.now();
      let recFailed = false;

      recognition.onstart = () => {
        recStartedAt = Date.now();
        if (!isModalOpenRef.current || isTalkingRef.current || isThinkingRef.current) {
          try {
            recognition.abort();
          } catch {}
          return;
        }
        setIsListening(true);
        setStatusMessage('Listening — ask anything, I will answer right away.');
      };

      recognition.onspeechstart = () => {
        setIsUserSpeaking(true);
        fallbackLevelRef.current = 62;
      };

      recognition.onspeechend = () => {
        setIsUserSpeaking(false);
        fallbackLevelRef.current = 0;
      };

      recognition.onresult = (event: any) => {
        if (isTalkingRef.current || isThinkingRef.current) return;
        rapidExitCountRef.current = 0;

        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += piece;
          } else {
            interimTranscript += piece;
          }
        }

        if (finalTranscript.trim()) {
          if (silenceCommitTimerRef.current !== null) {
            window.clearTimeout(silenceCommitTimerRef.current);
            silenceCommitTimerRef.current = null;
          }
          commitSpokenTurn(finalTranscript);
          return;
        }

        if (interimTranscript.trim()) {
          const cleanInterim = interimTranscript.trim();
          pendingInterimRef.current = cleanInterim;
          setInterimSpoken(cleanInterim);
          setIsUserSpeaking(true);
          fallbackLevelRef.current = 50 + Math.min(45, cleanInterim.length * 2);

          // Ultra-fast 450ms silence auto-commit for sub-second conversational voice replies
          if (silenceCommitTimerRef.current !== null) {
            window.clearTimeout(silenceCommitTimerRef.current);
          }
          silenceCommitTimerRef.current = window.setTimeout(() => {
            silenceCommitTimerRef.current = null;
            const pending = pendingInterimRef.current.trim();
            if (pending && !isTalkingRef.current && !isThinkingRef.current) {
              commitSpokenTurn(pending);
            }
          }, 450);
        }
      };

      recognition.onerror = (event: any) => {
        setIsUserSpeaking(false);
        fallbackLevelRef.current = 0;
        if (
          event?.error === 'not-allowed' ||
          event?.error === 'service-not-allowed' ||
          event?.error === 'audio-capture' ||
          event?.error === 'network' ||
          event?.error === 'aborted'
        ) {
          recFailed = true;
          useVadFallbackRef.current = true;
        }
      };

      recognition.onend = () => {
        speechRecRef.current = null;
        setIsUserSpeaking(false);

        const ranMs = Date.now() - recStartedAt;
        if (ranMs < 550) {
          rapidExitCountRef.current++;
        } else {
          rapidExitCountRef.current = 0;
        }

        // Flush any spoken words captured right before browser ended recognition
        const leftover = pendingInterimRef.current.trim();
        if (leftover && !isTalkingRef.current && !isThinkingRef.current) {
          commitSpokenTurn(leftover);
          return;
        }

        if (!isModalOpenRef.current || isTalkingRef.current || isThinkingRef.current) {
          setIsListening(false);
          return;
        }

        // Automatically switch to hands-free VAD MediaRecorder fallback if Web Speech fails or exits immediately
        if (recFailed || rapidExitCountRef.current >= 2) {
          useVadFallbackRef.current = true;
          void startVadListening();
          return;
        }

        if (liveEngineRef.current !== 'native-live') {
          window.setTimeout(() => {
            startActiveVoiceInput();
          }, 220);
        } else {
          setIsListening(false);
        }
      };

      speechRecRef.current = recognition;
      recognition.start();
    } catch {
      speechRecRef.current = null;
      useVadFallbackRef.current = true;
      void startVadListening();
    }
  };

  // Pick cleanest voice for fallback browser TTS
  const pickBrowserVoice = (): SpeechSynthesisVoice | null => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    if (liveLangRef.current === 'english') {
      return (
        voices.find((v) => v.lang.toLowerCase() === 'en-us' && /natural|samantha|aria|guy|alex|david|zira/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === 'en-us') ||
        voices.find((v) => v.lang.startsWith('en')) ||
        voices[0]
      );
    }
    return (
      voices.find((v) => v.lang.toLowerCase().includes('en-in') || /rishi|neerja|india/i.test(v.name)) ||
      voices.find((v) => v.lang.toLowerCase().includes('en-gb') || v.lang.toLowerCase().includes('en-us')) ||
      voices.find((v) => v.lang.startsWith('en')) ||
      voices[0]
    );
  };

  // Speak browser TTS with zero-delay launch when idle & Chromium watchdog protection
  const speakWithBrowserTts = (cleanText: string, myToken: number): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve(false);
        return;
      }
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        const needsCancel = window.speechSynthesis.speaking || window.speechSynthesis.pending;
        if (needsCancel) {
          window.speechSynthesis.cancel();
        }

        const startSpeechNow = () => {
          if (myToken !== speechTokenRef.current || isMutedRef.current) {
            resolve(true);
            return;
          }

          try {
            const utterance = new SpeechSynthesisUtterance(cleanText.slice(0, 500));
            const chosen = pickBrowserVoice();
            if (chosen) utterance.voice = chosen;
            utterance.lang = liveLangRef.current === 'english' ? 'en-US' : 'en-IN';
            utterance.rate = 1.1;
            utterance.pitch = 1.0;

            let started = false;
            let settled = false;

            const done = (ok: boolean) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(startWatchdog);
              window.clearTimeout(maxGuard);
              if (speechKeepAliveRef.current !== null) {
                window.clearInterval(speechKeepAliveRef.current);
                speechKeepAliveRef.current = null;
              }
              resolve(ok);
            };

            const startWatchdog = window.setTimeout(() => {
              if (!started && !window.speechSynthesis.speaking) {
                try {
                  window.speechSynthesis.cancel();
                } catch {}
                done(false);
              }
            }, 900);

            const maxGuard = window.setTimeout(() => {
              done(started);
            }, Math.max(6000, Math.min(28000, cleanText.length * 105)));

            utterance.onstart = () => {
              started = true;
              window.clearTimeout(startWatchdog);
              isTalkingRef.current = true;
              setIsTalking(true);
              fallbackLevelRef.current = 58;
              setStatusMessage('Vayonex is speaking — click Interrupt anytime.');
              if (speechKeepAliveRef.current !== null) {
                window.clearInterval(speechKeepAliveRef.current);
              }
              speechKeepAliveRef.current = window.setInterval(() => {
                if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
                  window.speechSynthesis.pause();
                  window.speechSynthesis.resume();
                }
              }, 10000);
            };

            utterance.onboundary = () => {
              fallbackLevelRef.current = 45 + Math.round(Math.random() * 42);
            };

            utterance.onend = () => done(true);
            utterance.onerror = () => done(started);

            window.speechSynthesis.speak(utterance);
          } catch {
            resolve(false);
          }
        };

        if (needsCancel) {
          window.setTimeout(startSpeechNow, 30);
        } else {
          startSpeechNow();
        }
      } catch {
        resolve(false);
      }
    });
  };

  // Speak with human-like Neural HD Voice (/api/gemini/tts)
  const speakWithNeuralHdTts = async (cleanText: string, myToken: number): Promise<boolean> => {
    try {
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 2400);

      const res = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText.slice(0, 550), voice: 'Zephyr' }),
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      if (ttsAbortRef.current === controller) ttsAbortRef.current = null;

      if (myToken !== speechTokenRef.current || isMutedRef.current) return true;

      if (res.ok) {
        const data = await res.json();
        if (data.audio) {
          // Decode WAV through Web Audio API + outputAnalyser so the Canvas waveform reacts live to every syllable
          const outCtx = outputAudioCtxRef.current;
          const outAnalyser = outputAnalyserRef.current;
          if (outCtx && outAnalyser) {
            try {
              if (outCtx.state === 'suspended') {
                await outCtx.resume();
              }
              const binary = atob(data.audio);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
              }
              const decodedBuffer = await outCtx.decodeAudioData(bytes.buffer.slice(0));
              if (myToken !== speechTokenRef.current || isMutedRef.current) return true;

              const src = outCtx.createBufferSource();
              src.buffer = decodedBuffer;
              src.connect(outAnalyser);
              activeTtsSourceRef.current = src;

              return await new Promise<boolean>((resolve) => {
                const safety = window.setTimeout(() => {
                  if (activeTtsSourceRef.current === src) {
                    try { src.stop(); } catch (_) {}
                    activeTtsSourceRef.current = null;
                  }
                  resolve(true);
                }, Math.max(8000, Math.ceil(decodedBuffer.duration * 1000) + 3000));

                src.onended = () => {
                  window.clearTimeout(safety);
                  if (activeTtsSourceRef.current === src) activeTtsSourceRef.current = null;
                  resolve(true);
                };

                isTalkingRef.current = true;
                setIsTalking(true);
                setStatusMessage('Vayonex is speaking — click Interrupt anytime.');
                src.start(0);
              });
            } catch {
              // Fall back to standard HTMLAudioElement if decodeAudioData fails
            }
          }

          const audioUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audio}`;
          const audio = new Audio(audioUrl);
          currentTtsAudioRef.current = audio;

          return await new Promise<boolean>((resolve) => {
            const safety = window.setTimeout(() => {
              if (currentTtsAudioRef.current === audio) {
                audio.pause();
                currentTtsAudioRef.current = null;
              }
              resolve(true);
            }, 35000);

            audio.onplay = () => {
              isTalkingRef.current = true;
              setIsTalking(true);
              setStatusMessage('Vayonex is speaking — click Interrupt anytime.');
            };
            audio.onended = () => {
              window.clearTimeout(safety);
              if (currentTtsAudioRef.current === audio) currentTtsAudioRef.current = null;
              resolve(true);
            };
            audio.onerror = () => {
              window.clearTimeout(safety);
              if (currentTtsAudioRef.current === audio) currentTtsAudioRef.current = null;
              resolve(false);
            };
            audio.play().catch(() => {
              window.clearTimeout(safety);
              if (currentTtsAudioRef.current === audio) currentTtsAudioRef.current = null;
              resolve(false);
            });
          });
        }
      }
    } catch {
      // Fall back to instant browser speech cleanly
    }
    return false;
  };

  const cleanForSpeech = (rawText: string): string =>
    rawText
      .replace(/```[\s\S]*?```/g, ' Code shown on screen. ')
      .replace(/[*#_`]/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const finishSpeakingAndResumeListening = () => {
    isTalkingRef.current = false;
    setIsTalking(false);
    fallbackLevelRef.current = 0;

    if (liveEngineRef.current !== 'native-live') {
      setStatusMessage('Listening — ask your next question...');
      window.setTimeout(() => {
        if (isModalOpenRef.current && !isTalkingRef.current && !isThinkingRef.current) {
          rapidExitCountRef.current = 0;
          startActiveVoiceInput();
        }
      }, 120);
    } else {
      setStatusMessage('Listening — speak your next question.');
    }
  };

  // Drains queued streamed sentences back-to-back with zero wait for full turn completion (<1s first word!)
  const drainTtsQueue = async () => {
    if (ttsDrainingRef.current) return;
    ttsDrainingRef.current = true;
    const myToken = speechTokenRef.current;

    try {
      while (ttsQueueRef.current.length > 0) {
        if (myToken !== speechTokenRef.current || isMutedRef.current || !isModalOpenRef.current) {
          ttsQueueRef.current = [];
          return;
        }
        const nextChunk = ttsQueueRef.current.shift();
        if (!nextChunk) continue;

        stopActiveVoiceInput();
        isTalkingRef.current = true;
        setIsTalking(true);
        setStatusMessage('Vayonex is speaking — click Interrupt anytime.');

        let spoke = false;
        if (voiceStyleRef.current === 'neural-hd') {
          spoke = await speakWithNeuralHdTts(nextChunk, myToken);
          if (!spoke && myToken === speechTokenRef.current && !isMutedRef.current) {
            spoke = await speakWithBrowserTts(nextChunk, myToken);
          }
        } else {
          spoke = await speakWithBrowserTts(nextChunk, myToken);
          if (!spoke && myToken === speechTokenRef.current && !isMutedRef.current) {
            await speakWithNeuralHdTts(nextChunk, myToken);
          }
        }
      }
    } finally {
      ttsDrainingRef.current = false;
    }

    if (myToken !== speechTokenRef.current || !isModalOpenRef.current) return;

    if (ttsQueueRef.current.length > 0) {
      void drainTtsQueue();
      return;
    }

    if (turnStreamFinishedRef.current) {
      turnStreamFinishedRef.current = false;
      finishSpeakingAndResumeListening();
    }
  };

  // Incremental sentence-streaming TTS: starts speaking the very first clause/sentence within <1s!
  const enqueueStreamedSpeech = (delta: string, isFinalFlush: boolean) => {
    if (receivedNativeAudioInTurnRef.current) return;

    if (isMutedRef.current) {
      ttsBufferRef.current = '';
      ttsQueueRef.current = [];
      if (isFinalFlush) {
        turnStreamFinishedRef.current = false;
        finishSpeakingAndResumeListening();
      }
      return;
    }

    if (delta) {
      ttsBufferRef.current += delta;
    }

    // Extract completed sentences/clauses immediately while tokens are still streaming
    while (true) {
      const buf = ttsBufferRef.current;
      const sentenceMatch = buf.match(/^([\s\S]{6,}?[.!?।\n])(?:\s+|$)/);
      if (sentenceMatch) {
        const piece = cleanForSpeech(sentenceMatch[1]);
        ttsBufferRef.current = buf.slice(sentenceMatch[0].length);
        if (piece) {
          ttsQueueRef.current.push(piece);
          void drainTtsQueue();
        }
        continue;
      }

      // For the very first spoken chunk of a turn, break even faster on a comma/colon or ~45 chars so audio starts in <1s
      const isFirstChunk = !ttsDrainingRef.current && ttsQueueRef.current.length === 0;
      if (isFirstChunk && buf.length >= 26) {
        const clauseMatch = buf.match(/^([\s\S]{18,}?[,;:])(?:\s+)/);
        if (clauseMatch) {
          const piece = cleanForSpeech(clauseMatch[1]);
          ttsBufferRef.current = buf.slice(clauseMatch[0].length);
          if (piece) {
            ttsQueueRef.current.push(piece);
            void drainTtsQueue();
          }
          continue;
        }
        if (buf.length >= 52) {
          const spaceIdx = buf.lastIndexOf(' ', 52);
          if (spaceIdx >= 20) {
            const piece = cleanForSpeech(buf.slice(0, spaceIdx));
            ttsBufferRef.current = buf.slice(spaceIdx + 1);
            if (piece) {
              ttsQueueRef.current.push(piece);
              void drainTtsQueue();
            }
            continue;
          }
        }
      }
      break;
    }

    if (isFinalFlush) {
      turnStreamFinishedRef.current = true;
      const tail = cleanForSpeech(ttsBufferRef.current);
      ttsBufferRef.current = '';
      if (tail) {
        ttsQueueRef.current.push(tail);
        void drainTtsQueue();
      } else if (!ttsDrainingRef.current && ttsQueueRef.current.length === 0) {
        turnStreamFinishedRef.current = false;
        finishSpeakingAndResumeListening();
      }
    }
  };

  // Linearly resample any browser hardware sample rate (e.g. 48kHz / 44.1kHz) to exact 16,000Hz for Live API
  const downsampleTo16kHz = (input: Float32Array, sourceRate: number): Float32Array => {
    if (!sourceRate || sourceRate === 16000) return input;
    const ratio = sourceRate / 16000;
    const newLength = Math.max(1, Math.round(input.length / ratio));
    const result = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = input[Math.min(idx, input.length - 1)];
      const s1 = input[Math.min(idx + 1, input.length - 1)];
      result[i] = s0 + (s1 - s0) * frac;
    }
    return result;
  };

  // Convert Float32Array PCM to 16-bit PCM ArrayBuffer (Little Endian)
  const floatTo16BitPCM = (input: Float32Array): ArrayBuffer => {
    const output = new DataView(new ArrayBuffer(input.length * 2));
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      output.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return output.buffer;
  };

  const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  };

  // Stop queued and active audio sources on interruption
  const stopModelPlayback = (notifyServer: boolean = false) => {
    speechTokenRef.current++;
    ttsBufferRef.current = '';
    ttsQueueRef.current = [];
    ttsDrainingRef.current = false;
    turnStreamFinishedRef.current = false;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (speechKeepAliveRef.current !== null) {
      window.clearInterval(speechKeepAliveRef.current);
      speechKeepAliveRef.current = null;
    }
    if (activeTtsSourceRef.current) {
      try {
        activeTtsSourceRef.current.stop();
      } catch (_) {}
      activeTtsSourceRef.current = null;
    }
    if (currentTtsAudioRef.current) {
      try {
        currentTtsAudioRef.current.pause();
      } catch (_) {}
      currentTtsAudioRef.current = null;
    }
    scheduledSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch (_) {}
    });
    scheduledSourcesRef.current = [];
    nextStartTimeRef.current = 0;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }

    if (notifyServer && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ interrupt: true }));
      } catch (_) {}
    }

    isTalkingRef.current = false;
    setIsTalking(false);
    fallbackLevelRef.current = 0;

    if (notifyServer) {
      isThinkingRef.current = false;
      setIsThinking(false);
      if (liveEngineRef.current !== 'native-live') {
        setStatusMessage('Interrupted — listening to you...');
        rapidExitCountRef.current = 0;
        window.setTimeout(() => startActiveVoiceInput(), 150);
      }
    }
  };

  // Play incoming 24kHz raw PCM little-endian audio chunk gaplessly
  const playAudioChunk = (base64Data: string) => {
    receivedNativeAudioInTurnRef.current = true;
    if (isMutedRef.current || !outputAudioCtxRef.current) return;
    const ctx = outputAudioCtxRef.current;

    const scheduleBuffer = () => {
      if (isMutedRef.current || !isModalOpenRef.current || outputAudioCtxRef.current !== ctx) return;
      try {
        const binary = atob(base64Data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const dataView = new DataView(bytes.buffer);
        const numSamples = Math.floor(bytes.length / 2);
        if (numSamples <= 0) return;
        const float32Data = new Float32Array(numSamples);

        for (let i = 0; i < numSamples; i++) {
          const int16 = dataView.getInt16(i * 2, true);
          float32Data[i] = int16 < 0 ? int16 / 32768 : int16 / 32767;
        }

        const audioBuffer = ctx.createBuffer(1, numSamples, 24000);
        audioBuffer.copyToChannel(float32Data, 0);

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        if (outputAnalyserRef.current) {
          source.connect(outputAnalyserRef.current);
        } else {
          source.connect(ctx.destination);
        }

        const currentTime = ctx.currentTime;
        if (nextStartTimeRef.current < currentTime) {
          nextStartTimeRef.current = currentTime + 0.015;
        }

        source.start(nextStartTimeRef.current);
        nextStartTimeRef.current += audioBuffer.duration;
        scheduledSourcesRef.current.push(source);

        isTalkingRef.current = true;
        setIsTalking(true);
        setStatusMessage('Vayonex is speaking — click Interrupt anytime.');

        source.onended = () => {
          const idx = scheduledSourcesRef.current.indexOf(source);
          if (idx > -1) {
            scheduledSourcesRef.current.splice(idx, 1);
          }
          if (scheduledSourcesRef.current.length === 0) {
            isTalkingRef.current = false;
            setIsTalking(false);
            if (isModalOpenRef.current && !isThinkingRef.current) {
              setStatusMessage('Listening — speak your next question.');
            }
          }
        };
      } catch (err) {
        console.error('Failed to decode/play audio chunk:', err);
      }
    };

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => scheduleBuffer())
        .catch(() => scheduleBuffer());
    } else {
      scheduleBuffer();
    }
  };

  // Send instant typed question directly over active Live Neural WebSocket
  const handleSendQuickQuestion = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = quickPrompt.trim();
    if (!text) return;

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setStatusMessage('Reconnecting Live Neural link...');
      return;
    }

    audioFx.playClick();
    stopActiveVoiceInput();
    stopModelPlayback(false);
    setQuickPrompt('');
    isThinkingRef.current = true;
    setIsThinking(true);
    activeUserMsgIdRef.current = null;
    activeModelMsgIdRef.current = null;
    currentTurnTextRef.current = '';
    receivedNativeAudioInTurnRef.current = false;
    lastQuestionSentAtRef.current = performance.now();

    if (outputAudioCtxRef.current?.state === 'suspended') {
      outputAudioCtxRef.current.resume().catch(() => {});
    }

    const userMsgId = 'live_u_' + Date.now();
    setTranscripts((prev) => [...prev.slice(-30), { id: userMsgId, role: 'user', text }]);
    setStatusMessage('Vayonex is answering...');

    ws.send(JSON.stringify({ text }));
  };

  const startLiveSession = async () => {
    try {
      isModalOpenRef.current = true;
      useVadFallbackRef.current = false;
      queuedSpokenRef.current = null;
      rapidExitCountRef.current = 0;

      // Yield VoiceCore's background mic so Live Neural has 100% exclusive microphone control
      voiceService.pauseForExternalSession(true);
      voiceService.stopSpeaking();

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      liveEngineRef.current = 'connecting';

      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      outputAudioCtxRef.current = outputCtx;
      if (outputCtx.state === 'suspended') {
        outputCtx.resume().catch(() => {});
      }
      const outAnalyser = outputCtx.createAnalyser();
      outAnalyser.fftSize = 512;
      outAnalyser.smoothingTimeConstant = 0.82;
      outAnalyser.connect(outputCtx.destination);
      outputAnalyserRef.current = outAnalyser;

      setStatusMessage('Connecting Live Voice Assistant...');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const activeLoc = locationService.getLocationPayload();
      const locParams = activeLoc
        ? `&lat=${encodeURIComponent(activeLoc.latitude)}&lng=${encodeURIComponent(activeLoc.longitude)}${
            activeLoc.label ? `&loc=${encodeURIComponent(activeLoc.label)}` : ''
          }`
        : '';
      const wsUrl = `${proto}//${window.location.host}/live?lang=${encodeURIComponent(liveLang)}&mode=voice${locParams}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      // Warm up microphone stream ONCE immediately (no SpeechRecognition contention while connecting)
      const acquireMicStreamOnce = async (): Promise<MediaStream> => {
        if (mediaStreamRef.current && mediaStreamRef.current.active) {
          return mediaStreamRef.current;
        }
        if (!micStreamPromiseRef.current) {
          micStreamPromiseRef.current = navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
        }
        const stream = await micStreamPromiseRef.current;
        micStreamPromiseRef.current = null;
        if (!isModalOpenRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          throw new Error('Session closed');
        }
        mediaStreamRef.current = stream;
        return stream;
      };

      // Begin acquiring mic permission right away in parallel with the WS handshake
      if (typeof navigator.mediaDevices?.getUserMedia === 'function') {
        acquireMicStreamOnce().catch(() => {
          micStreamPromiseRef.current = null;
        });
      }

      const startNativePcmCapture = async () => {
        try {
          const stream = await acquireMicStreamOnce();
          if (!isModalOpenRef.current || liveEngineRef.current !== 'native-live') {
            return;
          }

          // Safely create input AudioContext (many browsers/Bluetooth devices run at 48kHz/44.1kHz — we resample accurately to 16kHz)
          let inputCtx: AudioContext;
          try {
            inputCtx = new AudioCtx({ sampleRate: 16000 });
          } catch {
            inputCtx = new AudioCtx();
          }
          inputAudioCtxRef.current = inputCtx;
          if (inputCtx.state === 'suspended') {
            await inputCtx.resume().catch(() => {});
          }

          const source = inputCtx.createMediaStreamSource(stream);
          const inAnalyser = inputCtx.createAnalyser();
          inAnalyser.fftSize = 512;
          inAnalyser.smoothingTimeConstant = 0.82;
          inputAnalyserRef.current = inAnalyser;

          // Larger buffer for 48kHz devices keeps frame duration ~85-128ms
          const bufSize = inputCtx.sampleRate > 24000 ? 4096 : 2048;
          const processor = inputCtx.createScriptProcessor(bufSize, 1, 1);
          processorRef.current = processor;

          // Route through a 0-gain node so onaudioprocess runs cleanly with ZERO speaker loopback
          const muteGain = inputCtx.createGain();
          muteGain.gain.value = 0;
          muteGainRef.current = muteGain;

          source.connect(inAnalyser);
          inAnalyser.connect(processor);
          processor.connect(muteGain);
          muteGain.connect(inputCtx.destination);

          pcmFramesSentRef.current = 0;
          nativeSpeechActiveRef.current = false;
          nativeSilenceSinceRef.current = null;
          setIsListening(true);

          // Health watchdog: if browser suspends ScriptProcessor (0 frames in 2.6s), switch smoothly to Fast Relay!
          if (pcmWatchdogRef.current !== null) {
            window.clearTimeout(pcmWatchdogRef.current);
          }
          pcmWatchdogRef.current = window.setTimeout(() => {
            pcmWatchdogRef.current = null;
            if (
              isModalOpenRef.current &&
              liveEngineRef.current === 'native-live' &&
              pcmFramesSentRef.current === 0 &&
              ws.readyState === WebSocket.OPEN
            ) {
              console.warn('[Live Neural] PCM capture stalled — switching seamlessly to Fast Relay.');
              releaseRawMicStream();
              ws.send(JSON.stringify({ forceRelay: true }));
            }
          }, 2600);

          let prevSpeaking = false;
          const hardwareRate = inputCtx.sampleRate || 16000;

          processor.onaudioprocess = (e) => {
            if (ws.readyState !== WebSocket.OPEN || liveEngineRef.current !== 'native-live') return;
            pcmFramesSentRef.current++;

            const rawInput = e.inputBuffer.getChannelData(0);
            let sumSq = 0;
            for (let i = 0; i < rawInput.length; i += 2) {
              const s = rawInput[i];
              sumSq += s * s;
            }
            const rms = Math.sqrt(sumSq / (rawInput.length / 2));
            const level = Math.min(100, Math.round(rms * 460));

            // Echo protection: while Vayonex is speaking out of speakers, suppress speaker bleed into mic
            // unless user speaks loudly (intentional barge-in)
            if (isTalkingRef.current && rms < 0.095) {
              fallbackLevelRef.current = 0;
              if (prevSpeaking) {
                prevSpeaking = false;
                setIsUserSpeaking(false);
              }
              return;
            }

            const speaking = rms > 0.015;
            fallbackLevelRef.current = level;
            const now = Date.now();

            if (speaking) {
              lastQuestionSentAtRef.current = performance.now();
              if (!nativeSpeechActiveRef.current) {
                nativeSpeechActiveRef.current = true;
                nativeSpeechStartAtRef.current = now;
              }
              nativeSilenceSinceRef.current = null;
            } else if (nativeSpeechActiveRef.current) {
              if (nativeSilenceSinceRef.current === null) {
                nativeSilenceSinceRef.current = now;
              }
              const silenceMs = now - nativeSilenceSinceRef.current;
              const speechDurationMs = nativeSilenceSinceRef.current - nativeSpeechStartAtRef.current;

              // Once user finishes speaking (700ms quiet), explicitly notify Live API so it replies immediately even in noisy rooms!
              if (silenceMs >= 700 && speechDurationMs >= 180) {
                nativeSpeechActiveRef.current = false;
                nativeSilenceSinceRef.current = null;
                isThinkingRef.current = true;
                setIsThinking(true);
                setStatusMessage('Vayonex is answering...');
                try {
                  ws.send(JSON.stringify({ audioStreamEnd: true }));
                } catch {}
                if (nativeReplyWatchdogRef.current !== null) {
                  window.clearTimeout(nativeReplyWatchdogRef.current);
                }
                nativeReplyWatchdogRef.current = window.setTimeout(() => {
                  nativeReplyWatchdogRef.current = null;
                  if (isModalOpenRef.current && isThinkingRef.current && !isTalkingRef.current) {
                    isThinkingRef.current = false;
                    setIsThinking(false);
                    setStatusMessage('Listening — speak clearly or ask again.');
                  }
                }, 5500);
              }
            }

            if (speaking !== prevSpeaking) {
              prevSpeaking = speaking;
              setIsUserSpeaking(speaking);
            }

            // Resample cleanly from hardwareRate (e.g. 48kHz / 44.1kHz) -> exact 16,000Hz PCM
            const resampled16k = downsampleTo16kHz(rawInput, hardwareRate);

            // Gentle noise floor gate when quiet so server VAD always gets crisp silence between turns
            let frameToSend = resampled16k;
            if (!speaking && rms < 0.007) {
              frameToSend = new Float32Array(resampled16k.length);
            }

            const pcmBuffer = floatTo16BitPCM(frameToSend);
            const base64 = arrayBufferToBase64(pcmBuffer);
            ws.send(JSON.stringify({ audio: base64 }));
          };
        } catch {
          setIsListening(false);
          if (ws.readyState === WebSocket.OPEN && liveEngineRef.current === 'native-live') {
            ws.send(JSON.stringify({ forceRelay: true }));
          } else {
            setStatusMessage('Microphone unavailable — allow mic access or type below for spoken replies.');
          }
        }
      };

      ws.onopen = () => {
        setIsConnected(true);
        audioFx.playAcknowledge();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.ready) {
            setIsConnected(true);
            liveEngineRef.current = msg.engine === 'fast-relay' ? 'fast-relay' : 'native-live';

            const queued = queuedSpokenRef.current;
            if (liveEngineRef.current === 'native-live') {
              stopActiveVoiceInput();
              void startNativePcmCapture();
              if (queued) {
                commitSpokenTurn(queued);
              } else {
                setStatusMessage('Listening — ask anything for instant voice replies.');
              }
            } else {
              if (!useVadFallbackRef.current) {
                releaseRawMicStream();
              }
              rapidExitCountRef.current = 0;
              if (queued) {
                commitSpokenTurn(queued);
              } else {
                setStatusMessage('Listening — ask anything, I will answer right away.');
                startActiveVoiceInput();
              }
            }
          }

          if (msg.audio) {
            if (nativeReplyWatchdogRef.current !== null) {
              window.clearTimeout(nativeReplyWatchdogRef.current);
              nativeReplyWatchdogRef.current = null;
            }
            isThinkingRef.current = false;
            setIsThinking(false);
            if (lastQuestionSentAtRef.current !== null) {
              const latency = Math.max(50, Math.round(performance.now() - lastQuestionSentAtRef.current));
              setLastLatencyMs(latency);
              lastQuestionSentAtRef.current = null;
            }
            playAudioChunk(msg.audio);
          }

          if (msg.inputTranscript) {
            activeModelMsgIdRef.current = null;
            const chunkText: string = msg.inputTranscript;
            setTranscripts((prev) => {
              const currentId = activeUserMsgIdRef.current;
              if (currentId) {
                return prev.map((item) =>
                  item.id === currentId
                    ? { ...item, text: (item.text + chunkText).replace(/\s+/g, ' ') }
                    : item
                );
              }
              const newId = 'live_u_' + Date.now();
              activeUserMsgIdRef.current = newId;
              return [...prev.slice(-30), { id: newId, role: 'user', text: chunkText.trimStart() }];
            });
          }

          if (msg.outputTranscript) {
            isThinkingRef.current = false;
            setIsThinking(false);
            activeUserMsgIdRef.current = null;
            const chunkText: string = msg.outputTranscript;
            currentTurnTextRef.current += chunkText;
            let measuredLatency: number | undefined;
            if (lastQuestionSentAtRef.current !== null) {
              measuredLatency = Math.max(50, Math.round(performance.now() - lastQuestionSentAtRef.current));
              setLastLatencyMs(measuredLatency);
              lastQuestionSentAtRef.current = null;
            }
            setTranscripts((prev) => {
              const currentId = activeModelMsgIdRef.current;
              if (currentId) {
                return prev.map((item) =>
                  item.id === currentId
                    ? { ...item, text: item.text + chunkText }
                    : item
                );
              }
              const newId = 'live_m_' + Date.now();
              activeModelMsgIdRef.current = newId;
              return [
                ...prev.slice(-30),
                { id: newId, role: 'model', text: chunkText.trimStart(), latencyMs: measuredLatency },
              ];
            });

            // Stream spoken audio sentence-by-sentence immediately while reply is still generating!
            if (!receivedNativeAudioInTurnRef.current && liveEngineRef.current !== 'native-live') {
              enqueueStreamedSpeech(chunkText, false);
            }
          }

          if (msg.turnComplete) {
            isThinkingRef.current = false;
            setIsThinking(false);
            const usedNativeAudio = receivedNativeAudioInTurnRef.current;
            currentTurnTextRef.current = '';
            receivedNativeAudioInTurnRef.current = false;
            activeUserMsgIdRef.current = null;
            activeModelMsgIdRef.current = null;

            if (!usedNativeAudio && liveEngineRef.current !== 'native-live') {
              enqueueStreamedSpeech('', true);
            } else {
              setStatusMessage('Listening — speak your next question.');
            }
          }

          if (msg.interrupted) {
            stopModelPlayback(false);
            activeModelMsgIdRef.current = null;
            setStatusMessage('Interrupted. Listening to you...');
          }

          if (msg.error) {
            isThinkingRef.current = false;
            setIsThinking(false);
            console.warn('Live Neural server warning:', msg.error);
            setStatusMessage(`Live Neural: ${msg.error}`);
            if (liveEngineRef.current !== 'native-live') {
              window.setTimeout(() => startActiveVoiceInput(), 400);
            }
          }
        } catch (e) {
          console.error('Error handling live message:', e);
        }
      };

      ws.onerror = (err) => {
        console.error('Live Neural WS error:', err);
        setStatusMessage('Live Neural connection error. Reopen to reconnect.');
      };

      ws.onclose = () => {
        stopActiveVoiceInput();
        setIsConnected(false);
        setStatusMessage('Live Neural session closed.');
      };
    } catch (err: any) {
      console.error('Error starting live neural session:', err);
      setStatusMessage('Connection error: ' + err.message);
    }
  };

  const cleanupSession = () => {
    isModalOpenRef.current = false;
    queuedSpokenRef.current = null;
    useVadFallbackRef.current = false;
    stopActiveVoiceInput();
    stopModelPlayback(false);
    releaseRawMicStream();
    liveEngineRef.current = 'connecting';
    rapidExitCountRef.current = 0;

    if (outputAnalyserRef.current) {
      try {
        outputAnalyserRef.current.disconnect();
      } catch (_) {}
      outputAnalyserRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    isMutedRef.current = false;
    setIsMuted(false);
    isTalkingRef.current = false;
    isThinkingRef.current = false;
    setIsConnected(false);
    setIsListening(false);
    setIsThinking(false);
    setIsTalking(false);
    setIsUserSpeaking(false);
    setInterimSpoken('');
    fallbackLevelRef.current = 0;
    currentTurnTextRef.current = '';
    receivedNativeAudioInTurnRef.current = false;
    activeUserMsgIdRef.current = null;
    activeModelMsgIdRef.current = null;
    lastQuestionSentAtRef.current = null;

    // Return mic control cleanly back to Vayonex Core
    voiceService.pauseForExternalSession(false);
  };

  useEffect(() => {
    if (isOpen) {
      startLiveSession();
    } else {
      cleanupSession();
    }
    return () => {
      cleanupSession();
    };
  }, [isOpen, liveLang]);

  const unlockAudioContexts = () => {
    if (inputAudioCtxRef.current?.state === 'suspended') {
      inputAudioCtxRef.current.resume().catch(() => {});
    }
    if (outputAudioCtxRef.current?.state === 'suspended') {
      outputAudioCtxRef.current.resume().catch(() => {});
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/92"
      onPointerDown={unlockAudioContexts}
      onKeyDown={unlockAudioContexts}
    >
      <div className="relative w-full max-w-3xl max-h-[92vh] bg-slate-950 border-2 border-cyan-500/50 rounded-2xl p-5 shadow-2xl shadow-cyan-500/20 text-slate-100 flex flex-col overflow-hidden">
        {/* Holographic background glow */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(6,182,212,0.16),transparent_60%)] pointer-events-none" />

        {/* Header telemetry */}
        <div className="relative z-10 w-full flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/20 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Radio className="w-4 h-4 animate-pulse" />
            </span>
            <div>
              <div className="text-[10px] font-mono-tech uppercase tracking-widest text-cyan-400">
                HANDS-FREE LIVE VOICE ASSISTANT // REAL-TIME VOICE REPLY
              </div>
              <h2 className="font-hud text-lg font-bold uppercase tracking-wider text-slate-100 flex items-center gap-2">
                Vayonex Live Neural
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono-tech">
            {lastLatencyMs !== null && (
              <span className="px-2.5 py-1 rounded border text-cyan-300 bg-cyan-950/50 border-cyan-500/40 whitespace-nowrap">
                {lastLatencyMs}ms
              </span>
            )}
            <span
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded border whitespace-nowrap ${
                isConnected
                  ? 'text-emerald-400 bg-emerald-950/40 border-emerald-500/30'
                  : 'text-amber-400 bg-amber-950/40 border-amber-500/30'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              {isConnected ? 'LIVE ASSISTANT' : 'CONNECTING'}
            </span>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-cyan-400 bg-slate-900 border border-slate-700 rounded-lg transition-colors cursor-pointer"
              title="Close Live Session"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Real-Time Canvas Audio Waveform Stage + Compact Telemetry */}
        <div className="relative z-10 space-y-3 mb-4">
          <LiveAudioWaveform
            mode={
              (isTalking
                ? 'speaking'
                : isThinking
                ? 'thinking'
                : 'listening') as WaveformMode
            }
            inputAnalyserRef={inputAnalyserRef}
            outputAnalyserRef={outputAnalyserRef}
            fallbackLevelRef={fallbackLevelRef}
          />

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs font-mono-tech items-stretch">
            <div className="md:col-span-6 px-3 py-2 rounded-lg bg-slate-900/80 border border-cyan-500/30 text-cyan-300 flex items-center gap-2">
              {isTalking ? (
                <Volume2 className="w-4 h-4 text-cyan-400 shrink-0 animate-pulse" />
              ) : isThinking ? (
                <Sparkles className="w-4 h-4 text-indigo-400 shrink-0 animate-spin" />
              ) : isListening ? (
                <Mic className="w-4 h-4 text-emerald-400 shrink-0 animate-pulse" />
              ) : (
                <Activity className="w-4 h-4 text-cyan-500 shrink-0" />
              )}
              <span className="truncate">{statusMessage}</span>
            </div>

            <div className="md:col-span-6 grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                <span className="text-slate-500 uppercase text-[10px] block mb-1">Assistant Voice</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      audioFx.playClick();
                      setVoiceStyle('neural-hd');
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                      voiceStyle === 'neural-hd'
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:text-cyan-300'
                    }`}
                  >
                    HD Neural
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioFx.playClick();
                      setVoiceStyle('instant');
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                      voiceStyle === 'instant'
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:text-cyan-300'
                    }`}
                  >
                    Instant
                  </button>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                <span className="text-slate-500 uppercase text-[10px] block mb-1">Voice Language</span>
                <div className="flex items-center gap-1">
                  {(['auto', 'english', 'hinglish'] as const).map((langOpt) => (
                    <button
                      key={langOpt}
                      type="button"
                      onClick={() => {
                        audioFx.playClick();
                        setLiveLang(langOpt);
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                        liveLang === langOpt
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:text-cyan-300'
                      }`}
                    >
                      {langOpt === 'auto' ? 'Auto' : langOpt === 'english' ? 'EN' : 'Hinglish'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Real-Time Live Voice Conversation Stream */}
        <div className="relative z-10 flex-1 min-h-[170px] max-h-[260px] flex flex-col rounded-xl bg-slate-900/80 border border-cyan-500/25 overflow-hidden mb-3">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800 text-[11px] font-mono-tech">
            <span className="text-cyan-400 uppercase tracking-wider font-semibold">
              Live Voice Conversation
            </span>
            {transcripts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  audioFx.playClick();
                  setTranscripts([]);
                }}
                className="flex items-center gap-1 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            )}
          </div>

          <div ref={transcriptContainerRef} className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-sm">
            {transcripts.length === 0 && !interimSpoken ? (
              <div className="h-full flex items-center justify-center text-center text-xs font-mono-tech text-slate-400 px-4">
                Just speak naturally — Vayonex listens, answers in real time, speaks the reply out loud, and automatically listens for your next question.
              </div>
            ) : (
              <>
                {transcripts.map((item) => (
                  <div
                    key={item.id}
                    className={`flex flex-col ${item.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] px-3.5 py-2 rounded-xl text-[13px] leading-relaxed ${
                        item.role === 'user'
                          ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-500/35'
                          : 'bg-slate-950/90 text-slate-100 border border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-[10px] font-mono-tech mb-0.5 opacity-75">
                        <span className={item.role === 'user' ? 'text-cyan-300' : 'text-emerald-400'}>
                          {item.role === 'user' ? 'YOU' : 'VAYONEX LIVE'}
                        </span>
                        {item.latencyMs && (
                          <span className="text-cyan-400">{item.latencyMs}ms</span>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap">{item.text}</p>
                    </div>
                  </div>
                ))}

                {interimSpoken && (
                  <div className="flex flex-col items-end">
                    <div className="max-w-[85%] px-3.5 py-2 rounded-xl text-[13px] bg-emerald-500/15 text-emerald-200 border border-emerald-400/40 animate-pulse">
                      <div className="text-[10px] font-mono-tech text-emerald-400 mb-0.5">
                        LISTENING TO YOU...
                      </div>
                      <p>{interimSpoken}</p>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Instant Live Text Question Bar (works even when Mic is OFF) */}
        <form onSubmit={handleSendQuickQuestion} className="relative z-10 flex items-center gap-2 mb-3">
          <input
            type="text"
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            placeholder="Speak naturally or type any question for an instant spoken reply..."
            disabled={!isConnected}
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-cyan-500/40 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={!isConnected || !quickPrompt.trim()}
            className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-hud text-xs uppercase font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>Ask Live</span>
          </button>
        </form>

        {/* Control Action Buttons */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const nextMuted = !isMutedRef.current;
              isMutedRef.current = nextMuted;
              setIsMuted(nextMuted);
              if (nextMuted) {
                stopModelPlayback(false);
                if (!isThinkingRef.current && liveEngineRef.current !== 'native-live') {
                  startActiveVoiceInput();
                }
              }
            }}
            className={`px-3.5 py-2 rounded-lg font-hud text-xs uppercase font-semibold flex items-center gap-1.5 border transition-all whitespace-nowrap cursor-pointer ${
              isMuted
                ? 'bg-amber-950/60 text-amber-400 border-amber-500/40'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-cyan-400'
            }`}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{isMuted ? 'Speaker Muted' : 'Mute Speaker'}</span>
          </button>

          <button
            type="button"
            onClick={() => stopModelPlayback(true)}
            className="px-3.5 py-2 rounded-lg font-hud text-xs uppercase font-semibold bg-cyan-950/60 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-900/60 transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Interrupt</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg font-hud text-xs uppercase font-bold bg-rose-600/80 hover:bg-rose-500 text-white transition-all whitespace-nowrap cursor-pointer"
          >
            End Live Voice
          </button>
        </div>
      </div>
    </div>
  );
};

import { audioFx } from './audioFx';

export type VoiceMode = 'browser-speech' | 'gemini-tts';
export type SpeechLang = 'en-IN' | 'hi-IN' | 'en-US';

class JarvisVoiceService {
  private recognition: any = null;
  private isListening: boolean = false;
  private isSpeaking: boolean = false;
  private isExplicitlyStopped: boolean = true; // Never hijack mic until user explicitly starts listening
  private currentAudio: HTMLAudioElement | null = null;
  private voiceMode: VoiceMode = 'browser-speech';
  private selectedBrowserVoice: SpeechSynthesisVoice | null = null;
  private speechLang: SpeechLang = 'en-IN'; // Default to Indian English / Hinglish
  private isBackgroundMode: boolean = false; // User-controlled opt-in continuous listening
  private isAutoConversationMode: boolean = false; // User-controlled hands-free loop
  private isQuietMode: boolean = false; // Quiet/Sleep mode (stops vocal output until wake up)
  private externalSessionActive: boolean = false; // True when Live Voice holds microphone
  private micPermissionDenied: boolean = false; // Stop restart loops if browser blocks mic permission
  private onTranscriptCallback: ((transcript: string, isFinal: boolean) => void) | null = null;
  private onStateChangeCallback: ((state: { isListening: boolean; isSpeaking: boolean; isAutoConversation: boolean; isQuietMode: boolean }) => void) | null = null;
  private silenceTimer: any = null;
  private restartTimeout: any = null;
  private pendingInterimText: string = '';
  private speechKeepAliveTimer: any = null;
  private activeSpeechToken: number = 0;
  private lastStartTimestamp: number = 0;
  private rapidEndCount: number = 0;

  constructor() {
    this.initRecognition();
    this.initBrowserVoices();
  }

  public pauseForExternalSession(paused: boolean) {
    this.externalSessionActive = paused;
    if (paused) {
      if (this.silenceTimer) {
        clearTimeout(this.silenceTimer);
        this.silenceTimer = null;
      }
      if (this.restartTimeout) {
        clearTimeout(this.restartTimeout);
        this.restartTimeout = null;
      }
      this.pendingInterimText = '';
      if (this.recognition) {
        try {
          this.recognition.abort();
        } catch {
          try {
            this.recognition.stop();
          } catch {}
        }
      }
      this.isListening = false;
      this.notifyState();
    } else {
      if (
        (this.isBackgroundMode || this.isAutoConversationMode) &&
        !this.isExplicitlyStopped &&
        !this.isSpeaking &&
        !this.micPermissionDenied
      ) {
        setTimeout(() => {
          if (
            !this.externalSessionActive &&
            !this.isExplicitlyStopped &&
            !this.isSpeaking
          ) {
            this.startListening(true);
          }
        }, 350);
      }
    }
  }

  private pickVoiceForLang(lang: SpeechLang): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return this.selectedBrowserVoice;

    if (lang === 'hi-IN') {
      return (
        voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ||
        voices.find((v) => v.lang.toLowerCase().includes('in')) ||
        voices.find((v) => v.lang.startsWith('en')) ||
        voices[0]
      );
    }

    if (lang === 'en-US') {
      return (
        voices.find((v) => v.lang.toLowerCase() === 'en-us' && /natural|samantha|aria|guy|alex|david|zira/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === 'en-us') ||
        voices.find((v) => v.lang.startsWith('en')) ||
        voices[0]
      );
    }

    // en-IN default: natural Indian English or crisp English voice
    return (
      voices.find(
        (v) =>
          v.lang.toLowerCase().includes('en-in') ||
          v.name.toLowerCase().includes('india') ||
          v.name.toLowerCase().includes('rishi') ||
          v.name.toLowerCase().includes('neerja')
      ) ||
      voices.find((v) => v.lang.toLowerCase().includes('en-gb') || v.lang.toLowerCase().includes('en-us')) ||
      voices.find((v) => v.lang.startsWith('en')) ||
      voices[0]
    );
  }

  private initBrowserVoices() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const loadVoices = () => {
        this.selectedBrowserVoice = this.pickVoiceForLang(this.speechLang);
      };

      loadVoices();
      if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }
    }
  }

  private initRecognition() {
    if (typeof window === 'undefined') return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      return;
    }

    try {
      this.recognition = new SpeechRecognition();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.lang = this.speechLang;

      this.recognition.onstart = () => {
        if (this.isExplicitlyStopped || this.externalSessionActive) {
          try {
            this.recognition.abort();
          } catch {}
          this.isListening = false;
          this.notifyState();
          return;
        }
        this.lastStartTimestamp = Date.now();
        this.isListening = true;
        this.notifyState();
      };

      this.recognition.onend = () => {
        const ranMs = Date.now() - this.lastStartTimestamp;
        if (ranMs < 900) {
          this.rapidEndCount++;
        } else {
          this.rapidEndCount = 0;
        }

        // Flush any spoken interim transcript if recognition ended cleanly before isFinal arrived
        const leftover = this.pendingInterimText.trim();
        this.pendingInterimText = '';
        if (this.silenceTimer) {
          clearTimeout(this.silenceTimer);
          this.silenceTimer = null;
        }
        if (
          leftover.length >= 2 &&
          this.onTranscriptCallback &&
          !this.isSpeaking &&
          !this.isExplicitlyStopped &&
          !this.externalSessionActive
        ) {
          this.onTranscriptCallback(leftover, true);
        }

        // If stopped, external session active, or failing rapidly: stay OFF cleanly (no ON/OFF flicker!)
        if (
          this.isExplicitlyStopped ||
          this.externalSessionActive ||
          this.micPermissionDenied ||
          this.rapidEndCount >= 2
        ) {
          this.isListening = false;
          if (this.rapidEndCount >= 2) {
            this.isExplicitlyStopped = true;
          }
          this.notifyState();
          return;
        }

        // Continuous listening mode: only auto-restart if user explicitly enabled it and is not speaking
        if ((this.isBackgroundMode || this.isAutoConversationMode) && !this.isSpeaking) {
          if (this.restartTimeout) clearTimeout(this.restartTimeout);
          this.restartTimeout = setTimeout(() => {
            try {
              if (
                !this.isExplicitlyStopped &&
                !this.externalSessionActive &&
                (this.isBackgroundMode || this.isAutoConversationMode) &&
                !this.isSpeaking
              ) {
                this.recognition.start();
              }
            } catch {
              this.isListening = false;
              this.notifyState();
            }
          }, 300);
        } else {
          this.isListening = false;
          this.isExplicitlyStopped = true;
          this.notifyState();
        }
      };

      this.recognition.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed' || event.error === 'audio-capture') {
          this.micPermissionDenied = true;
          this.isExplicitlyStopped = true;
          this.isListening = false;
          this.notifyState();
          return;
        }
        if (event.error === 'aborted') {
          this.isListening = false;
          this.notifyState();
          return;
        }
        if (event.error !== 'no-speech') {
          this.isListening = false;
          this.notifyState();
        }
      };

      this.recognition.onresult = (event: any) => {
        // Ignore mic results if Vayonex is speaking, stopped, or external session active
        if (this.isSpeaking || this.isExplicitlyStopped || this.externalSessionActive) return;

        let interimTranscript = '';
        let finalTranscript = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += piece;
          } else {
            interimTranscript += piece;
          }
        }

        if (this.onTranscriptCallback) {
          if (finalTranscript.trim()) {
            this.pendingInterimText = '';
            if (this.silenceTimer) {
              clearTimeout(this.silenceTimer);
              this.silenceTimer = null;
            }
            const trimmed = finalTranscript.trim();
            if (trimmed.length >= 2) {
              this.onTranscriptCallback(trimmed, true);
            }
          } else if (interimTranscript.trim()) {
            const trimmedInterim = interimTranscript.trim();
            this.pendingInterimText = trimmedInterim;
            this.onTranscriptCallback(trimmedInterim, false);

            // Fast adaptive 1100ms silence debounce: rapid voice-assistant execution right after user pauses
            if (this.silenceTimer) clearTimeout(this.silenceTimer);
            this.silenceTimer = setTimeout(() => {
              const committed = this.pendingInterimText.trim();
              this.pendingInterimText = '';
              if (
                this.onTranscriptCallback &&
                committed.length >= 2 &&
                !this.isSpeaking &&
                !this.isExplicitlyStopped &&
                !this.externalSessionActive
              ) {
                this.onTranscriptCallback(committed, true);
              }
            }, 1100);
          }
        }
      };
    } catch {
      // Ignore initialization errors gracefully
    }
  }

  public registerCallbacks(
    onTranscript: (transcript: string, isFinal: boolean) => void,
    onStateChange: (state: { isListening: boolean; isSpeaking: boolean; isAutoConversation: boolean; isQuietMode: boolean }) => void
  ) {
    this.onTranscriptCallback = onTranscript;
    this.onStateChangeCallback = onStateChange;
  }

  private notifyState() {
    if (this.onStateChangeCallback) {
      this.onStateChangeCallback({
        isListening: this.isListening,
        isSpeaking: this.isSpeaking,
        isAutoConversation: this.isAutoConversationMode,
        isQuietMode: this.isQuietMode,
      });
    }
  }

  public setQuietMode(quiet: boolean) {
    this.isQuietMode = quiet;
    if (quiet) {
      this.stopSpeaking();
    }
    this.notifyState();
  }

  public getQuietMode(): boolean {
    return this.isQuietMode;
  }

  public setAutoConversationMode(enabled: boolean) {
    this.isAutoConversationMode = enabled;
    this.isBackgroundMode = enabled;
    if (enabled) {
      this.isExplicitlyStopped = false;
      if (!this.isListening && !this.externalSessionActive) {
        this.startListening();
      }
    }
    this.notifyState();
  }

  public getAutoConversationMode(): boolean {
    return this.isAutoConversationMode;
  }

  public setBackgroundMode(enabled: boolean) {
    this.isBackgroundMode = enabled;
    if (enabled && !this.isListening && !this.externalSessionActive) {
      this.startListening();
    } else if (!enabled && this.isListening) {
      this.stopListening();
    }
  }

  public getBackgroundMode(): boolean {
    return this.isBackgroundMode;
  }

  public setSpeechLang(lang: SpeechLang) {
    this.speechLang = lang;
    this.selectedBrowserVoice = this.pickVoiceForLang(lang);
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  public getSpeechLang(): SpeechLang {
    return this.speechLang;
  }

  public startListening(silent: boolean = false) {
    if (this.externalSessionActive) {
      this.isListening = false;
      this.notifyState();
      return;
    }
    if (!silent) {
      this.micPermissionDenied = false;
      this.rapidEndCount = 0;
    }
    if (this.micPermissionDenied) {
      return;
    }
    this.isExplicitlyStopped = false;
    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }
    if (!this.recognition) {
      this.initRecognition();
    }
    if (this.recognition && !this.isListening) {
      try {
        if (!silent) audioFx.playActivation();
        this.recognition.lang = this.speechLang;
        this.recognition.start();
      } catch {
        this.isListening = false;
        this.notifyState();
      }
    }
  }

  public stopListening() {
    this.isExplicitlyStopped = true;
    this.isBackgroundMode = false;
    this.isAutoConversationMode = false;
    this.pendingInterimText = '';
    this.rapidEndCount = 0;
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.restartTimeout) {
      clearTimeout(this.restartTimeout);
      this.restartTimeout = null;
    }
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        try {
          this.recognition.stop();
        } catch {}
      }
    }
    this.isListening = false;
    this.notifyState();
  }

  public toggleListening(): boolean {
    if (this.isListening) {
      this.stopListening();
      return false;
    } else {
      this.isBackgroundMode = true;
      this.isAutoConversationMode = true;
      this.startListening();
      return true;
    }
  }

  public stopSpeaking() {
    this.activeSpeechToken++;
    if (this.speechKeepAliveTimer) {
      clearInterval(this.speechKeepAliveTimer);
      this.speechKeepAliveTimer = null;
    }
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    this.isSpeaking = false;
    this.notifyState();
  }

  private async playNeuralTtsAudio(cleanSpeech: string, voiceName: string, token: number): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch('/api/gemini/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanSpeech.slice(0, 600), voice: voiceName }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (token !== this.activeSpeechToken) return true;

      if (response.ok) {
        const data = await response.json();
        if (data.audio) {
          const audioUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audio}`;
          const audio = new Audio(audioUrl);
          this.currentAudio = audio;

          return await new Promise<boolean>((resolve) => {
            const safety = setTimeout(() => {
              if (this.currentAudio === audio) {
                audio.pause();
                this.currentAudio = null;
              }
              resolve(true);
            }, 30000);

            audio.onended = () => {
              clearTimeout(safety);
              if (this.currentAudio === audio) this.currentAudio = null;
              resolve(true);
            };
            audio.onerror = () => {
              clearTimeout(safety);
              if (this.currentAudio === audio) this.currentAudio = null;
              resolve(false);
            };
            audio.play().catch(() => {
              clearTimeout(safety);
              if (this.currentAudio === audio) this.currentAudio = null;
              resolve(false);
            });
          });
        }
      }
    } catch {
      // Fall through cleanly
    }
    return false;
  }

  // Speak aloud via voice guaranteed (Browser Speech + automatic Neural TTS fallback)
  public async speak(text: string, voiceName: string = 'Puck'): Promise<void> {
    if (!text || !text.trim() || this.isQuietMode) return;

    this.stopSpeaking();
    const myToken = ++this.activeSpeechToken;
    this.isSpeaking = true;
    this.notifyState();

    // Temporarily pause mic so Vayonex doesn't hear its own vocal response
    if (this.recognition && this.isListening) {
      try {
        this.recognition.stop();
      } catch {}
    }

    // Clean text: strip markdown characters (*, #, _, `, URLs)
    const cleanSpeech = text
      .replace(/```[\s\S]*?```/g, ' Code shown on screen. ')
      .replace(/[*#_`]/g, '')
      .replace(/https?:\/\/\S+/g, 'link')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanSpeech) {
      this.isSpeaking = false;
      this.notifyState();
      return;
    }

    const onSpeechFinished = () => {
      if (myToken !== this.activeSpeechToken) return;
      if (this.speechKeepAliveTimer) {
        clearInterval(this.speechKeepAliveTimer);
        this.speechKeepAliveTimer = null;
      }
      this.isSpeaking = false;
      this.notifyState();
      // Rapid hands-free loop: Resume mic listening in 350ms unless stopped/external
      if (
        (this.isBackgroundMode || this.isAutoConversationMode) &&
        !this.isExplicitlyStopped &&
        !this.externalSessionActive
      ) {
        setTimeout(() => {
          try {
            if (
              (this.isBackgroundMode || this.isAutoConversationMode) &&
              !this.isSpeaking &&
              !this.isExplicitlyStopped &&
              !this.externalSessionActive
            ) {
              this.recognition?.start();
              this.isListening = true;
              this.notifyState();
            }
          } catch {}
        }, 350);
      }
    };

    // If Neural HD voice is explicitly chosen, try server TTS first
    if (this.voiceMode === 'gemini-tts') {
      const played = await this.playNeuralTtsAudio(cleanSpeech, voiceName, myToken);
      if (played) {
        onSpeechFinished();
        return;
      }
    }

    // Try fast browser SpeechSynthesis first; if Chrome silently fails to start, fall back to Neural TTS audio!
    const browserSpoke = await this.fallbackBrowserSpeak(cleanSpeech, myToken);
    if (!browserSpoke && myToken === this.activeSpeechToken) {
      await this.playNeuralTtsAudio(cleanSpeech, voiceName, myToken);
    }

    onSpeechFinished();
  }

  private fallbackBrowserSpeak(text: string, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve(false);
        return;
      }

      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        window.speechSynthesis.cancel();

        // Short 60ms delay after cancel() prevents Chromium's notorious silent speech-drop bug
        setTimeout(() => {
          if (token !== this.activeSpeechToken) {
            resolve(true);
            return;
          }

          try {
            const utterance = new SpeechSynthesisUtterance(text.slice(0, 750));
            const chosenVoice = this.pickVoiceForLang(this.speechLang);
            if (chosenVoice) {
              utterance.voice = chosenVoice;
              this.selectedBrowserVoice = chosenVoice;
            }
            utterance.lang = this.speechLang;
            utterance.pitch = 1.0;
            utterance.rate = 1.04;

            let started = false;
            let settled = false;

            const finish = (ok: boolean) => {
              if (settled) return;
              settled = true;
              clearTimeout(startWatchdog);
              clearTimeout(maxDurationGuard);
              if (this.speechKeepAliveTimer) {
                clearInterval(this.speechKeepAliveTimer);
                this.speechKeepAliveTimer = null;
              }
              resolve(ok);
            };

            // If browser speechSynthesis never starts within 1100ms, fall back to Neural TTS WAV audio
            const startWatchdog = setTimeout(() => {
              if (!started && !window.speechSynthesis.speaking) {
                try {
                  window.speechSynthesis.cancel();
                } catch {}
                finish(false);
              }
            }, 1100);

            // Prevent stuck speaking state if browser drops onend
            const maxDurationGuard = setTimeout(() => {
              finish(started);
            }, Math.max(8000, Math.min(35000, text.length * 110)));

            utterance.onstart = () => {
              started = true;
              clearTimeout(startWatchdog);
              // Keep Chromium speechSynthesis alive on longer utterances
              if (this.speechKeepAliveTimer) clearInterval(this.speechKeepAliveTimer);
              this.speechKeepAliveTimer = setInterval(() => {
                if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
                  window.speechSynthesis.pause();
                  window.speechSynthesis.resume();
                }
              }, 10000);
            };

            utterance.onend = () => {
              finish(true);
            };

            utterance.onerror = () => {
              finish(started);
            };

            window.speechSynthesis.speak(utterance);
          } catch {
            resolve(false);
          }
        }, 60);
      } catch {
        resolve(false);
      }
    });
  }

  public setVoiceMode(mode: VoiceMode) {
    this.voiceMode = mode;
  }

  public getVoiceMode(): VoiceMode {
    return this.voiceMode;
  }
}

export const voiceService = new JarvisVoiceService();

import React, { useEffect, useRef, memo } from 'react';

export type WaveformMode = 'speaking' | 'listening' | 'thinking' | 'muted' | 'idle';

interface LiveAudioWaveformProps {
  mode: WaveformMode;
  inputAnalyserRef: React.RefObject<AnalyserNode | null>;
  outputAnalyserRef: React.RefObject<AnalyserNode | null>;
  fallbackLevelRef: React.RefObject<number>;
}

const PALETTES: Record<
  WaveformMode,
  {
    glow: string;
    outerRibbons: [string, string];
    ribbons: [string, string, string];
    core: string;
    bars: string;
    label: string;
    labelColor: string;
  }
> = {
  speaking: {
    glow: 'rgba(56, 189, 248, 0.24)',
    outerRibbons: ['rgba(34, 211, 238, 0.22)', 'rgba(96, 165, 250, 0.16)'],
    ribbons: ['rgba(34, 211, 238, 0.92)', 'rgba(96, 165, 250, 0.72)', 'rgba(167, 139, 250, 0.56)'],
    core: 'rgba(224, 242, 254, 0.94)',
    bars: 'rgba(56, 189, 248, 0.36)',
    label: 'VAYONEX SPEAKING',
    labelColor: 'text-cyan-300',
  },
  listening: {
    glow: 'rgba(16, 185, 129, 0.22)',
    outerRibbons: ['rgba(52, 211, 153, 0.20)', 'rgba(45, 212, 191, 0.14)'],
    ribbons: ['rgba(52, 211, 153, 0.90)', 'rgba(45, 212, 191, 0.68)', 'rgba(56, 189, 248, 0.50)'],
    core: 'rgba(209, 250, 229, 0.92)',
    bars: 'rgba(52, 211, 153, 0.34)',
    label: 'LISTENING LIVE',
    labelColor: 'text-emerald-300',
  },
  thinking: {
    glow: 'rgba(129, 140, 248, 0.22)',
    outerRibbons: ['rgba(129, 140, 248, 0.20)', 'rgba(56, 189, 248, 0.14)'],
    ribbons: ['rgba(129, 140, 248, 0.88)', 'rgba(56, 189, 248, 0.70)', 'rgba(192, 132, 252, 0.50)'],
    core: 'rgba(224, 231, 255, 0.90)',
    bars: 'rgba(129, 140, 248, 0.32)',
    label: 'THINKING',
    labelColor: 'text-indigo-300',
  },
  muted: {
    glow: 'rgba(245, 158, 11, 0.12)',
    outerRibbons: ['rgba(251, 191, 36, 0.14)', 'rgba(245, 158, 11, 0.10)'],
    ribbons: ['rgba(251, 191, 36, 0.58)', 'rgba(245, 158, 11, 0.34)', 'rgba(148, 163, 184, 0.22)'],
    core: 'rgba(254, 243, 199, 0.62)',
    bars: 'rgba(245, 158, 11, 0.18)',
    label: 'SPEAKER MUTED',
    labelColor: 'text-amber-300',
  },
  idle: {
    glow: 'rgba(16, 185, 129, 0.18)',
    outerRibbons: ['rgba(52, 211, 153, 0.18)', 'rgba(34, 211, 238, 0.12)'],
    ribbons: ['rgba(52, 211, 153, 0.72)', 'rgba(34, 211, 238, 0.48)', 'rgba(59, 130, 246, 0.32)'],
    core: 'rgba(209, 250, 229, 0.78)',
    bars: 'rgba(52, 211, 153, 0.24)',
    label: 'LIVE VOICE ACTIVE',
    labelColor: 'text-emerald-300',
  },
};

export const LiveAudioWaveform: React.FC<LiveAudioWaveformProps> = memo(
  ({ mode, inputAnalyserRef, outputAnalyserRef, fallbackLevelRef }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const modeRef = useRef<WaveformMode>(mode);
    modeRef.current = mode;

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: true });
      if (!ctx) return;

      let rafId = 0;
      let lastFrame = 0;
      let phase = 0;
      let smoothEnergy = 0.08;
      let cssWidth = 600;
      let cssHeight = 128;

      const timeBuf = new Uint8Array(128);
      const freqBuf = new Uint8Array(64);
      const samples = 56;
      const windowEnvs = new Float32Array(samples + 1);
      for (let s = 0; s <= samples; s++) {
        windowEnvs[s] = Math.pow(Math.sin((s / samples) * Math.PI), 1.55);
      }

      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        cssWidth = Math.max(1, rect.width);
        cssHeight = Math.max(1, rect.height);
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const targetW = Math.floor(cssWidth * dpr);
        const targetH = Math.floor(cssHeight * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);

      const draw = (now: number) => {
        rafId = window.requestAnimationFrame(draw);

        const currentMode = modeRef.current;
        // Smooth continuous ~33fps animation so the voice wave stays lively and active at all times
        const frameBudget = 30;
        if (document.hidden || now - lastFrame < frameBudget) {
          return;
        }
        lastFrame = now;

        const width = cssWidth;
        const height = cssHeight;
        const midY = height / 2;
        const palette = PALETTES[currentMode];

        const activeAnalyser =
          currentMode === 'speaking'
            ? outputAnalyserRef.current
            : currentMode === 'listening'
            ? inputAnalyserRef.current
            : null;

        let hasLiveSamples = false;
        let measuredEnergy = 0;

        if (activeAnalyser) {
          try {
            activeAnalyser.getByteTimeDomainData(timeBuf);
            activeAnalyser.getByteFrequencyData(freqBuf);
            let sumSq = 0;
            for (let i = 0; i < timeBuf.length; i += 2) {
              const norm = (timeBuf[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / (timeBuf.length / 2));
            if (rms > 0.004) {
              hasLiveSamples = true;
              measuredEnergy = Math.min(1, rms * 3.8);
            }
          } catch {
            hasLiveSamples = false;
          }
        }

        // Organic modulation when browser SpeechSynthesis is speaking (no Web Audio analyser samples)
        const syntheticVoicePulse =
          currentMode === 'speaking' && !hasLiveSamples
            ? 0.45 + 0.35 * Math.abs(Math.sin(now * 0.009)) + 0.2 * Math.abs(Math.cos(now * 0.017))
            : 0;

        const fallbackNorm = Math.max(
          syntheticVoicePulse,
          Math.max(0, Math.min(1, (fallbackLevelRef.current || 0) / 100))
        );

        const baseFloor =
          currentMode === 'speaking'
            ? 0.34
            : currentMode === 'thinking'
            ? 0.32
            : currentMode === 'listening'
            ? 0.24
            : currentMode === 'muted'
            ? 0.14
            : 0.22;

        const targetEnergy = hasLiveSamples
          ? Math.max(baseFloor, measuredEnergy)
          : Math.max(baseFloor, fallbackNorm * 0.9);

        smoothEnergy += (targetEnergy - smoothEnergy) * 0.24;
        phase += currentMode === 'thinking' ? 0.13 : 0.075 + smoothEnergy * 0.085;

        ctx.clearRect(0, 0, width, height);

        // 1. Lightweight radial ambient glow (zero shadowBlur overhead)
        const auraRadius = Math.max(width, height) * (0.36 + smoothEnergy * 0.16);
        const auraGrad = ctx.createRadialGradient(
          width * 0.5,
          midY,
          4,
          width * 0.5,
          midY,
          auraRadius
        );
        auraGrad.addColorStop(0, palette.glow);
        auraGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
        ctx.fillStyle = auraGrad;
        ctx.fillRect(0, 0, width, height);

        // 2. Symmetrical centerline spectrum bars
        const barCount = 32;
        const barSpacing = width / (barCount + 4);
        ctx.fillStyle = palette.bars;
        for (let i = 0; i < barCount; i++) {
          const t = i / (barCount - 1);
          const env = Math.pow(Math.sin(t * Math.PI), 1.5);
          const freqIdx = Math.min(freqBuf.length - 1, Math.floor(Math.abs(t - 0.5) * 2 * 36));
          const specVal = hasLiveSamples
            ? freqBuf[freqIdx] / 255
            : 0.35 + 0.65 * Math.abs(Math.sin(phase * 1.3 + i * 0.4));
          const barH = Math.max(2, env * (height * 0.4) * smoothEnergy * (0.45 + specVal * 0.85));
          const x = barSpacing * (i + 2);
          ctx.fillRect(x - 1, midY - barH / 2, 2, barH);
        }

        // 3. Three layered fluid ribbons (fast soft-halo double stroke instead of slow shadowBlur)
        const ribbonConfigs = [
          { freq: 1.8, speed: 1.0, ampScale: 0.42, lineWidth: 2.5, haloColor: palette.outerRibbons[0], color: palette.ribbons[0], blendReal: 0.72 },
          { freq: 2.7, speed: -1.35, ampScale: 0.34, lineWidth: 1.9, haloColor: palette.outerRibbons[1], color: palette.ribbons[1], blendReal: 0.42 },
          { freq: 3.6, speed: 0.75, ampScale: 0.25, lineWidth: 1.4, haloColor: '', color: palette.ribbons[2], blendReal: 0.22 },
        ];

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (const cfg of ribbonConfigs) {
          ctx.beginPath();
          for (let s = 0; s <= samples; s++) {
            const t = s / samples;
            const x = t * width;
            const windowEnv = windowEnvs[s];

            const harmonic =
              Math.sin(t * Math.PI * 2 * cfg.freq + phase * cfg.speed) * 0.65 +
              Math.sin(t * Math.PI * 2 * (cfg.freq * 1.9) - phase * cfg.speed * 1.2) * 0.35;

            let realSample = 0;
            if (hasLiveSamples) {
              const bufIdx = Math.min(timeBuf.length - 1, Math.floor(t * (timeBuf.length - 1)));
              realSample = (timeBuf[bufIdx] - 128) / 128;
            }

            const combined = hasLiveSamples
              ? realSample * cfg.blendReal * 1.5 + harmonic * (1 - cfg.blendReal)
              : harmonic;

            const y = midY + combined * windowEnv * (height * cfg.ampScale) * (0.25 + smoothEnergy * 1.05);
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }

          if (cfg.haloColor) {
            ctx.strokeStyle = cfg.haloColor;
            ctx.lineWidth = cfg.lineWidth + 6;
            ctx.stroke();
          }

          ctx.strokeStyle = cfg.color;
          ctx.lineWidth = cfg.lineWidth;
          ctx.stroke();
        }

        // 4. Crisp luminous center core filament
        ctx.beginPath();
        for (let s = 0; s <= samples; s++) {
          const t = s / samples;
          const x = t * width;
          const windowEnv = windowEnvs[s];
          let coreVal = Math.sin(t * Math.PI * 4 + phase * 1.4) * 0.55;
          if (hasLiveSamples) {
            const bufIdx = Math.min(timeBuf.length - 1, Math.floor(t * (timeBuf.length - 1)));
            coreVal = ((timeBuf[bufIdx] - 128) / 128) * 1.3;
          }
          const y = midY + coreVal * windowEnv * (height * 0.32) * (0.18 + smoothEnergy);
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = palette.core;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      };

      rafId = window.requestAnimationFrame(draw);

      return () => {
        window.cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }, [inputAnalyserRef, outputAnalyserRef, fallbackLevelRef]);

    const palette = PALETTES[mode];

    return (
      <div className="relative w-full h-32 rounded-2xl bg-slate-950/95 border border-cyan-500/30 overflow-hidden">
        <canvas ref={canvasRef} className="w-full h-full block" />
        <div className="absolute top-2.5 left-3.5 flex items-center gap-2 pointer-events-none">
          <span
            className={`w-2 h-2 rounded-full ${
              mode === 'speaking'
                ? 'bg-cyan-400 animate-ping'
                : mode === 'listening'
                ? 'bg-emerald-400 animate-pulse'
                : mode === 'thinking'
                ? 'bg-indigo-400 animate-pulse'
                : mode === 'muted'
                ? 'bg-amber-400'
                : 'bg-emerald-400 animate-pulse'
            }`}
          />
          <span className={`text-[10px] font-mono-tech uppercase tracking-widest font-semibold ${palette.labelColor}`}>
            {palette.label}
          </span>
        </div>
        <div className="absolute bottom-2 right-3 text-[10px] font-mono-tech text-slate-400 pointer-events-none">
          {mode === 'speaking' ? 'Vayonex voice reply' : mode === 'thinking' ? 'Processing voice command' : 'Hands-free mic active'}
        </div>
      </div>
    );
  }
);

LiveAudioWaveform.displayName = 'LiveAudioWaveform';

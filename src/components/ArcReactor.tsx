import React, { useEffect, useRef, memo } from 'react';
import { audioFx } from '../services/audioFx';

interface ArcReactorProps {
  isListening: boolean;
  isSpeaking: boolean;
  powerLevel: number;
  protocol: string;
  onClick?: () => void;
}

export const ArcReactor: React.FC<ArcReactorProps> = memo(({
  isListening,
  isSpeaking,
  powerLevel,
  protocol,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let lastFrameTime = 0;
    let angle1 = 0;
    let angle2 = 0;
    let angle3 = 0;
    let pulsePhase = 0;

    const render = (now: number) => {
      animationFrameId = requestAnimationFrame(render);

      // Pause rendering while tab is hidden and cap to ~30fps to eliminate lag
      if (document.hidden || now - lastFrameTime < 33) {
        return;
      }
      lastFrameTime = now;

      const width = canvas.width;
      const height = canvas.height;
      const cx = width / 2;
      const cy = height / 2;
      const baseRadius = Math.min(cx, cy) - 20;

      ctx.clearRect(0, 0, width, height);

      // Color theme based on protocol
      let primaryColor = '0, 240, 255';
      let secondaryColor = '0, 120, 255';
      if (protocol === 'stealth') {
        primaryColor = '245, 158, 11';
        secondaryColor = '217, 119, 6';
      } else if (protocol === 'defense') {
        primaryColor = '239, 68, 68';
        secondaryColor = '185, 28, 28';
      } else if (protocol === 'party') {
        const hue = (now / 20) % 360;
        primaryColor = `hsl(${hue}, 100%, 65%)`;
        secondaryColor = `hsl(${(hue + 60) % 360}, 100%, 50%)`;
      }

      const isHsl = primaryColor.startsWith('hsl');
      const rgbPrimary = isHsl ? '0, 240, 255' : primaryColor;
      const rgbSecondary = isHsl ? '0, 120, 255' : secondaryColor;

      // Voice activity multiplier
      const activityFactor = isSpeaking ? 1.5 : isListening ? 1.25 : 1.0;
      pulsePhase += 0.08 * activityFactor;
      const pulse = Math.sin(pulsePhase) * 5 * activityFactor;

      angle1 += 0.014 * activityFactor;
      angle2 -= 0.02 * activityFactor;
      angle3 += 0.03 * activityFactor;

      // 1. Outermost telemetry ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${rgbPrimary}, 0.15)`;
      ctx.lineWidth = 2;
      ctx.stroke();

      const numTicks = 60;
      for (let i = 0; i < numTicks; i++) {
        const a = (i / numTicks) * Math.PI * 2;
        const tickLen = i % 5 === 0 ? 10 : 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (baseRadius - tickLen), cy + Math.sin(a) * (baseRadius - tickLen));
        ctx.lineTo(cx + Math.cos(a) * baseRadius, cy + Math.sin(a) * baseRadius);
        ctx.strokeStyle = i % 5 === 0 ? `rgba(${rgbPrimary}, 0.7)` : `rgba(${rgbPrimary}, 0.25)`;
        ctx.lineWidth = i % 5 === 0 ? 2 : 1;
        ctx.stroke();
      }
      ctx.restore();

      // 2. Rotating Segmented Ring 1
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle1);
      const r1 = baseRadius * 0.82;
      const segments = 12;
      ctx.strokeStyle = `rgba(${rgbPrimary}, 0.6)`;
      ctx.lineWidth = 4;
      for (let i = 0; i < segments; i++) {
        const startA = (i / segments) * Math.PI * 2;
        const endA = startA + ((Math.PI * 2) / segments) * 0.65;
        ctx.beginPath();
        ctx.arc(0, 0, r1, startA, endA);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Counter-Rotating Gear Ring 2
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle2);
      const r2 = baseRadius * 0.65;
      const coils = 10;
      ctx.fillStyle = `rgba(${rgbSecondary}, 0.85)`;
      ctx.strokeStyle = `rgba(${rgbPrimary}, 0.9)`;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < coils; i++) {
        const a = (i / coils) * Math.PI * 2;
        ctx.save();
        ctx.translate(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillRect(-6, -10, 12, 20);
        ctx.strokeRect(-6, -10, 12, 20);
        ctx.restore();
      }
      ctx.restore();

      // 4. Inner High-Speed Ring 3
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle3);
      const r3 = baseRadius * 0.45;
      ctx.beginPath();
      ctx.arc(0, 0, r3, 0, Math.PI * 1.4);
      ctx.strokeStyle = `rgba(${rgbPrimary}, 0.9)`;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, r3 - 4, Math.PI * 0.8, Math.PI * 1.9);
      ctx.strokeStyle = `rgba(${rgbPrimary}, 0.5)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // 5. Central Reactor Core Glow (radial gradient only — avoids slow shadowBlur every frame)
      const coreR = Math.max(12, baseRadius * 0.28 + pulse);
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 2.1);
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.35, `rgba(${rgbPrimary}, 0.95)`);
      gradient.addColorStop(0.65, `rgba(${rgbSecondary}, 0.42)`);
      gradient.addColorStop(1, 'transparent');

      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 2.1, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();

      // Core Solid Center
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Inner Core Triangular Accent
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle1 * 1.5);
      const triangleR = coreR * 0.65;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * Math.PI) / 3 - Math.PI / 2;
        const tx = Math.cos(a) * triangleR;
        const ty = Math.sin(a) * triangleR;
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(6, 9, 19, 0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // Audio ripples when active
      if (isListening || isSpeaking) {
        ctx.save();
        ctx.beginPath();
        const rippleR = baseRadius * (0.88 + 0.08 * Math.sin(pulsePhase * 2));
        ctx.arc(cx, cy, rippleR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgbPrimary}, ${0.35 + 0.3 * Math.sin(pulsePhase)})`;
        ctx.setLineDash([4, 8]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isListening, isSpeaking, powerLevel, protocol]);

  const handleReactorClick = () => {
    audioFx.playReactorPulse();
    if (onClick) onClick();
  };

  return (
    <div
      onClick={handleReactorClick}
      className="relative flex flex-col items-center justify-center cursor-pointer group"
      title="Click to pulse Arc Reactor core"
    >
      <canvas
        ref={canvasRef}
        width={320}
        height={320}
        className="max-w-full transition-transform duration-300 group-hover:scale-105"
      />
      <div className="absolute bottom-2 text-center pointer-events-none">
        <span className="text-[11px] font-mono-tech tracking-widest uppercase text-cyan-400/80 bg-cyan-950/70 px-2.5 py-0.5 rounded border border-cyan-500/30">
          ARC CORE // {powerLevel.toFixed(1)}% OUTPUT
        </span>
      </div>
    </div>
  );
});

ArcReactor.displayName = 'ArcReactor';

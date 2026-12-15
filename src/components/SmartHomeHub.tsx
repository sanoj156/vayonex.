import React, { useState } from 'react';
import {
  Lightbulb,
  Thermometer,
  Shield,
  Video,
  Zap,
  Music,
  Power,
  Sliders,
  Lock,
  Unlock,
  Radio,
  Eye,
  Flame,
  Snowflake,
  Wind,
  AlertTriangle,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SmartHomeState } from '../types';
import { audioFx } from '../services/audioFx';

interface SmartHomeHubProps {
  state: SmartHomeState;
  onUpdateState: (updater: (prev: SmartHomeState) => SmartHomeState) => void;
  onVoiceCommandHint?: (hint: string) => void;
}

export const SmartHomeHub: React.FC<SmartHomeHubProps> = ({
  state,
  onUpdateState,
  onVoiceCommandHint,
}) => {
  const [activeCategory, setActiveCategory] = useState<'lights' | 'climate' | 'security' | 'cameras' | 'energy'>('lights');

  // Toggle single light
  const toggleLight = (id: string) => {
    audioFx.playClick();
    onUpdateState((prev) => ({
      ...prev,
      lights: prev.lights.map((l) => (l.id === id ? { ...l, isOn: !l.isOn } : l)),
    }));
  };

  // Set brightness
  const setLightBrightness = (id: string, brightness: number) => {
    onUpdateState((prev) => ({
      ...prev,
      lights: prev.lights.map((l) => (l.id === id ? { ...l, brightness, isOn: brightness > 0 } : l)),
    }));
  };

  // Toggle lock
  const toggleLock = (id: string) => {
    audioFx.playClick();
    onUpdateState((prev) => ({
      ...prev,
      locks: prev.locks.map((lk) => (lk.id === id ? { ...lk, isLocked: !lk.isLocked } : lk)),
    }));
  };

  // Switch protocol mode
  const switchProtocol = (protocol: SmartHomeState['protocol']) => {
    if (protocol === 'defense') {
      audioFx.playAlert();
    } else {
      audioFx.playAcknowledge();
    }

    onUpdateState((prev) => {
      let updatedLights = prev.lights;
      let updatedLocks = prev.locks;

      if (protocol === 'stealth') {
        updatedLights = prev.lights.map((l) => ({ ...l, isOn: true, brightness: 25, color: 'amber' }));
        updatedLocks = prev.locks.map((lk) => ({ ...lk, isLocked: true }));
      } else if (protocol === 'defense') {
        updatedLights = prev.lights.map((l) => ({ ...l, isOn: true, brightness: 90, color: 'red' }));
        updatedLocks = prev.locks.map((lk) => ({ ...lk, isLocked: true }));
      } else if (protocol === 'party') {
        updatedLights = prev.lights.map((l) => ({ ...l, isOn: true, brightness: 100, color: 'party' }));
        updatedLocks = prev.locks.map((lk) => ({ ...lk, isLocked: false }));
      } else if (protocol === 'energy_saving') {
        updatedLights = prev.lights.map((l, idx) => ({ ...l, isOn: idx === 0, brightness: 35, color: 'cyan' }));
      } else {
        // normal
        updatedLights = prev.lights.map((l) => ({ ...l, isOn: true, brightness: 80, color: 'cyan' }));
        updatedLocks = prev.locks.map((lk) => ({ ...lk, isLocked: lk.type === 'vault' }));
      }

      return {
        ...prev,
        protocol,
        lights: updatedLights,
        locks: updatedLocks,
      };
    });
  };

  return (
    <div className="space-y-6">
      {/* Protocol Banner & Quick Status Bar */}
      <div className="p-4 rounded-lg bg-slate-900/90 border border-cyan-500/30 backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 rounded-full bg-cyan-400 animate-ping" />
          <div>
            <div className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest">
              STARK AUTOMATION NETWORK // ACTIVE PROTOCOL
            </div>
            <div className="font-hud text-xl text-cyan-200 tracking-wider uppercase font-semibold">
              {state.protocol === 'defense'
                ? 'CRIMSON DEFENSE PROTOCOL'
                : state.protocol === 'stealth'
                ? 'STEALTH SHADOW PROTOCOL'
                : state.protocol === 'party'
                ? 'HOUSE PARTY PROTOCOL'
                : state.protocol === 'energy_saving'
                ? 'ENERGY CONSERVATION'
                : 'STANDARD PROTOCOL - ALL SYSTEMS NOMINAL'}
            </div>
          </div>
        </div>

        {/* Protocol Selector Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {(['normal', 'stealth', 'defense', 'party', 'energy_saving'] as const).map((proto) => {
            const isActive = state.protocol === proto;
            return (
              <button
                key={proto}
                onClick={() => switchProtocol(proto)}
                className={`px-3 py-1.5 text-xs font-mono-tech uppercase tracking-wider rounded transition-all border ${
                  isActive
                    ? proto === 'defense'
                      ? 'bg-red-500/20 text-red-300 border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.4)]'
                      : proto === 'stealth'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.4)]'
                      : proto === 'party'
                      ? 'bg-purple-500/20 text-purple-300 border-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.4)]'
                      : 'bg-cyan-500/20 text-cyan-300 border-cyan-400 shadow-[0_0_15px_rgba(0,240,255,0.4)]'
                    : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-cyan-500/50 hover:text-cyan-300'
                }`}
              >
                {proto.replace('_', ' ')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex border-b border-cyan-500/20 gap-2 pb-2 overflow-x-auto">
        {[
          { id: 'lights', label: 'Illumination', icon: Lightbulb, count: state.lights.filter((l) => l.isOn).length },
          { id: 'climate', label: 'Atmosphere & HVAC', icon: Thermometer, count: `${state.climate.targetTemp}°F` },
          { id: 'security', label: 'Access & Defense', icon: Shield, count: state.locks.filter((lk) => lk.isLocked).length + ' Locked' },
          { id: 'cameras', label: 'Surveillance Feeds', icon: Video, count: '4 Active' },
          { id: 'energy', label: 'Arc Power Grid', icon: Zap, count: `${state.arcReactor.outputMW} MW` },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                audioFx.playClick();
                setActiveCategory(tab.id as any);
              }}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-mono-tech uppercase tracking-wider rounded transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-cyan-500/15 text-cyan-300 border-b-2 border-cyan-400'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-400">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Category Views */}

      {/* 1. LIGHTS VIEW */}
      {activeCategory === 'lights' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {state.lights.map((light) => {
            return (
              <div
                key={light.id}
                className={`p-4 rounded-lg border transition-all ${
                  light.isOn
                    ? light.color === 'red'
                      ? 'bg-red-950/20 border-red-500/50 shadow-[0_0_20px_rgba(239,68,68,0.2)]'
                      : light.color === 'amber'
                      ? 'bg-amber-950/20 border-amber-500/50 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
                      : light.color === 'party'
                      ? 'bg-purple-950/20 border-purple-500/50 shadow-[0_0_20px_rgba(168,85,247,0.2)]'
                      : 'bg-cyan-950/20 border-cyan-500/50 shadow-[0_0_20px_rgba(0,240,255,0.2)]'
                    : 'bg-slate-950/60 border-slate-800/80'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div
                      className={`p-2 rounded-full ${
                        light.isOn
                          ? 'bg-cyan-400/20 text-cyan-300'
                          : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      <Lightbulb className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-100">{light.name}</div>
                      <div className="text-[11px] font-mono-tech text-slate-400">{light.room}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => toggleLight(light.id)}
                    className={`p-2 rounded-full border transition-all ${
                      light.isOn
                        ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_10px_rgba(0,240,255,0.6)]'
                        : 'bg-slate-900 text-slate-500 border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <Power className="w-4 h-4" />
                  </button>
                </div>

                {/* Brightness Dimmer Slider */}
                <div className="space-y-1.5 mt-3 pt-3 border-t border-cyan-500/10">
                  <div className="flex justify-between text-xs font-mono-tech text-slate-400">
                    <span>LUMENS INTENSITY</span>
                    <span className="text-cyan-400">{light.isOn ? `${light.brightness}%` : 'OFF'}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={light.isOn ? light.brightness : 0}
                    onChange={(e) => setLightBrightness(light.id, parseInt(e.target.value, 10))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 2. CLIMATE / HVAC VIEW */}
      {activeCategory === 'climate' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="p-6 rounded-lg bg-slate-900/90 border border-cyan-500/30 flex flex-col items-center justify-center text-center">
            <span className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest mb-1">
              CURRENT TOWER TEMPERATURE
            </span>
            <div className="font-hud text-6xl text-cyan-100 font-bold tracking-tight my-2">
              {state.climate.currentTemp}°<span className="text-2xl text-cyan-400 font-normal">F</span>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono-tech text-slate-300">
              <span className="flex items-center gap-1">
                <Wind className="w-3.5 h-3.5 text-cyan-400" /> Humidity {state.climate.humidity}%
              </span>
              <span className="flex items-center gap-1">
                <Radio className="w-3.5 h-3.5 text-emerald-400" /> Air Quality: Clean
              </span>
            </div>
          </div>

          <div className="p-6 rounded-lg bg-slate-900/90 border border-cyan-500/30 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest">
                TARGET TEMPERATURE
              </span>
              <span className="font-hud text-2xl text-cyan-200">{state.climate.targetTemp}°F</span>
            </div>

            <div className="flex items-center justify-center gap-4 py-2">
              <button
                onClick={() => {
                  audioFx.playClick();
                  onUpdateState((prev) => ({
                    ...prev,
                    climate: { ...prev.climate, targetTemp: Math.max(60, prev.climate.targetTemp - 1) },
                  }));
                }}
                className="w-12 h-12 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-hud text-xl border border-cyan-500/30 flex items-center justify-center transition-all"
              >
                -
              </button>
              <div className="text-center">
                <div className="text-xs font-mono-tech text-slate-400">SET POINT</div>
                <div className="font-hud text-3xl text-cyan-100">{state.climate.targetTemp}°</div>
              </div>
              <button
                onClick={() => {
                  audioFx.playClick();
                  onUpdateState((prev) => ({
                    ...prev,
                    climate: { ...prev.climate, targetTemp: Math.min(85, prev.climate.targetTemp + 1) },
                  }));
                }}
                className="w-12 h-12 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-hud text-xl border border-cyan-500/30 flex items-center justify-center transition-all"
              >
                +
              </button>
            </div>

            <input
              type="range"
              min="60"
              max="85"
              value={state.climate.targetTemp}
              onChange={(e) => {
                const targetTemp = parseInt(e.target.value, 10);
                onUpdateState((prev) => ({
                  ...prev,
                  climate: { ...prev.climate, targetTemp },
                }));
              }}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
            />
          </div>

          <div className="p-6 rounded-lg bg-slate-900/90 border border-cyan-500/30 space-y-4">
            <span className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest block">
              HVAC MODE SELECT
            </span>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'cool', label: 'AC Cooling', icon: Snowflake },
                { id: 'heat', label: 'Thermal Heat', icon: Flame },
                { id: 'eco', label: 'Eco Circulation', icon: Wind },
                { id: 'off', label: 'Standby Off', icon: Power },
              ].map((m) => {
                const Icon = m.icon;
                const isActive = state.climate.mode === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      audioFx.playClick();
                      onUpdateState((prev) => ({
                        ...prev,
                        climate: { ...prev.climate, mode: m.id as any },
                      }));
                    }}
                    className={`flex items-center gap-2 p-2.5 rounded border text-xs font-mono-tech uppercase transition-all ${
                      isActive
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-cyan-400" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 3. SECURITY & DEFENSE VIEW */}
      {activeCategory === 'security' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {state.locks.map((lk) => (
            <div
              key={lk.id}
              className={`p-5 rounded-lg border transition-all ${
                lk.isLocked
                  ? 'bg-slate-900/90 border-cyan-500/40'
                  : 'bg-amber-950/20 border-amber-500/50'
              }`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-100">{lk.name}</div>
                  <div className="text-[11px] font-mono-tech text-slate-400 uppercase">{lk.location}</div>
                </div>
                <div className={`p-2 rounded-full ${lk.isLocked ? 'text-cyan-400 bg-cyan-950/50' : 'text-amber-400 bg-amber-950/50'}`}>
                  {lk.isLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-cyan-500/10 flex items-center justify-between">
                <span className="text-xs font-mono-tech text-slate-400">
                  STATUS: <strong className={lk.isLocked ? 'text-cyan-400' : 'text-amber-400'}>{lk.isLocked ? 'SECURED' : 'UNLOCKED'}</strong>
                </span>
                <button
                  onClick={() => toggleLock(lk.id)}
                  className={`px-3 py-1 text-xs font-mono-tech uppercase rounded border transition-all ${
                    lk.isLocked
                      ? 'bg-slate-800 text-slate-300 border-slate-700 hover:border-amber-400'
                      : 'bg-cyan-500 text-slate-950 font-bold border-cyan-300'
                  }`}
                >
                  {lk.isLocked ? 'Unlock' : 'Lock Down'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4. SURVEILLANCE CAMERAS VIEW */}
      {activeCategory === 'cameras' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {state.cameras.map((cam) => (
            <div
              key={cam.id}
              className="relative rounded-lg overflow-hidden border border-cyan-500/30 bg-slate-950 group"
            >
              {/* Simulated camera viewfinder canvas / screen */}
              <div className="h-44 w-full bg-slate-900 relative flex items-center justify-center hud-scanlines">
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-slate-950/40" />

                {/* HUD Camera Crosshairs */}
                <div className="w-24 h-24 border border-cyan-400/20 rounded-full flex items-center justify-center">
                  <div className="w-4 h-4 border-t border-b border-cyan-400/50" />
                  <div className="h-4 w-4 border-l border-r border-cyan-400/50" />
                </div>

                {/* Corner markers */}
                <div className="absolute top-2 left-2 text-[10px] font-mono-tech text-cyan-400/70 bg-black/60 px-1.5 py-0.5 rounded">
                  CAM_0{cam.id.slice(-1)} // LIVE FEED [24 FPS]
                </div>
                <div className="absolute top-2 right-2 flex items-center gap-1.5 text-[10px] font-mono-tech text-red-400 bg-black/60 px-2 py-0.5 rounded">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  REC
                </div>

                <div className="absolute bottom-2 left-2 text-xs font-hud text-slate-200 bg-black/60 px-2 py-0.5 rounded">
                  {cam.name}
                </div>

                <div className="absolute bottom-2 right-2 text-[10px] font-mono-tech text-cyan-400 bg-black/60 px-2 py-0.5 rounded">
                  ZONE: {cam.zone}
                </div>
              </div>

              {/* Feed Control Bar */}
              <div className="p-2.5 bg-slate-950 border-t border-cyan-500/20 flex items-center justify-between text-xs font-mono-tech">
                <span className="text-emerald-400 flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" /> Sensor Motion: Negative
                </span>
                <button
                  onClick={() => {
                    audioFx.playClick();
                    onUpdateState((prev) => ({
                      ...prev,
                      cameras: prev.cameras.map((c) =>
                        c.id === cam.id ? { ...c, nightVision: !c.nightVision } : c
                      ),
                    }));
                  }}
                  className={`px-2 py-1 rounded text-[11px] border uppercase ${
                    cam.nightVision
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500'
                      : 'bg-slate-900 text-slate-400 border-slate-800'
                  }`}
                >
                  {cam.nightVision ? 'Thermal IR: ON' : 'Thermal IR: OFF'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 5. ENERGY / ARC POWER GRID VIEW */}
      {activeCategory === 'energy' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-5 rounded-lg bg-slate-900/90 border border-cyan-500/30 space-y-3">
            <span className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest">
              ARC REACTOR GENERATION
            </span>
            <div className="font-hud text-4xl text-cyan-200">{state.arcReactor.outputMW} MW</div>
            <p className="text-xs text-slate-400">
              Palladium-free vibranium composite core operating at zero emissions with 99.4% peak efficiency.
            </p>
            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-cyan-400 rounded-full" style={{ width: '99%' }} />
            </div>
          </div>

          <div className="p-5 rounded-lg bg-slate-900/90 border border-cyan-500/30 space-y-3">
            <span className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest">
              CORE THERMAL REGULATION
            </span>
            <div className="font-hud text-4xl text-cyan-200">{state.arcReactor.coreTempC}°C</div>
            <p className="text-xs text-slate-400">
              Cryogenic magnetic confinement keeps plasma core well below threshold limit (120°C).
            </p>
            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-400 rounded-full" style={{ width: '32%' }} />
            </div>
          </div>

          <div className="p-5 rounded-lg bg-slate-900/90 border border-cyan-500/30 space-y-3">
            <span className="text-xs font-mono-tech text-cyan-400 uppercase tracking-widest">
              BATTERY STORAGE MATRIX
            </span>
            <div className="font-hud text-4xl text-cyan-200">{state.arcReactor.batteryLevel}%</div>
            <p className="text-xs text-slate-400">
              Auxiliary capacitors fully charged. Emergency bunker power endurance: 420 days.
            </p>
            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${state.arcReactor.batteryLevel}%` }} />
            </div>
          </div>
        </div>
      )}

      {/* Voice Prompt Suggestions footer */}
      {onVoiceCommandHint && (
        <div className="p-3 bg-slate-950/60 rounded border border-cyan-500/15 flex items-center justify-between text-xs font-mono-tech text-slate-400">
          <span className="text-cyan-400 uppercase">Vayonex Voice Commands:</span>
          <div className="flex flex-wrap gap-2">
            {[
              'Vayonex, activate House Party Protocol',
              'Vayonex, turn off the lab lights',
              'Vayonex, set temperature to 72 degrees',
              'Vayonex, lock all perimeter doors',
            ].map((cmd, i) => (
              <button
                key={i}
                onClick={() => onVoiceCommandHint(cmd)}
                className="px-2 py-0.5 rounded bg-cyan-950/50 hover:bg-cyan-900/50 text-cyan-300 border border-cyan-500/30 transition-colors"
              >
                "{cmd}"
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

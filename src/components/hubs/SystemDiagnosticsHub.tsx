import React, { useState, useEffect } from 'react';
import {
  Activity,
  Cpu,
  HardDrive,
  Wifi,
  Zap,
  Sparkles,
  Layers,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  Terminal,
  Radio,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts';
import { audioFx } from '../../services/audioFx';
import { voiceService } from '../../services/voiceService';

interface BrainNode {
  id: string;
  name: string;
  role: string;
  x: number;
  y: number;
  activity: number;
  status: 'optimal' | 'high' | 'processing';
  color: string;
}

export const SystemDiagnosticsHub: React.FC = () => {
  const [cpuUsage, setCpuUsage] = useState(24);
  const [ramUsage, setRamUsage] = useState(48);
  const [networkLatency, setNetworkLatency] = useState(14);
  const [fps, setFps] = useState(60);
  const [synapticFireCount, setSynapticFireCount] = useState(1482);
  const [selectedLobe, setSelectedLobe] = useState<BrainNode | null>(null);
  const [isStressTesting, setIsStressTesting] = useState(false);

  // Time-series history for Recharts
  const [perfHistory, setPerfHistory] = useState([
    { time: '10s', cpu: 18, ram: 45, latency: 12, gpu: 22 },
    { time: '8s', cpu: 22, ram: 46, latency: 15, gpu: 28 },
    { time: '6s', cpu: 28, ram: 47, latency: 13, gpu: 35 },
    { time: '4s', cpu: 24, ram: 48, latency: 14, gpu: 30 },
    { time: '2s', cpu: 26, ram: 49, latency: 16, gpu: 32 },
    { time: 'now', cpu: 24, ram: 48, latency: 14, gpu: 29 },
  ]);

  // Memory breakdown data
  const memoryBreakdown = [
    { name: 'Core OS', used: 14, color: '#38bdf8' },
    { name: 'AI Models', used: 22, color: '#06b6d4' },
    { name: 'Synapses', used: 8, color: '#10b981' },
    { name: 'Buffers', used: 6, color: '#a855f7' },
    { name: 'Free', used: 50, color: '#1e293b' },
  ];

  // Artificial Brain Neural Nodes
  const [brainNodes, setBrainNodes] = useState<BrainNode[]>([
    { id: 'n1', name: 'Frontal Cortex', role: 'Executive Decisions & Multilingual NLP', x: 200, y: 80, activity: 94, status: 'optimal', color: '#06b6d4' },
    { id: 'n2', name: 'Temporal Lobe', role: 'Audio In/Out & Speech Synthesis', x: 120, y: 150, activity: 88, status: 'optimal', color: '#10b981' },
    { id: 'n3', name: 'Parietal Lobe', role: 'Smart Home & Spatial Telemetry', x: 280, y: 140, activity: 76, status: 'optimal', color: '#3b82f6' },
    { id: 'n4', name: 'Occipital Node', role: 'Visual Sensors & Optical HUD', x: 200, y: 220, activity: 82, status: 'optimal', color: '#8b5cf6' },
    { id: 'n5', name: 'Limbic Core', role: 'Voice Persona & Wit Matrix', x: 200, y: 150, activity: 96, status: 'high', color: '#ec4899' },
    { id: 'n6', name: 'Cerebellum Gateway', role: 'Motor Skills & Background Execution', x: 200, y: 290, activity: 79, status: 'optimal', color: '#f59e0b' },
    { id: 'n7', name: 'Left Synapse Hub', role: 'Cloud Workspace & Mail Relay', x: 90, y: 220, activity: 85, status: 'optimal', color: '#14b8a6' },
    { id: 'n8', name: 'Right Synapse Hub', role: 'Live Web & Spatial Index', x: 310, y: 220, activity: 91, status: 'optimal', color: '#6366f1' },
  ]);

  // Live telemetry pulse
  useEffect(() => {
    const interval = setInterval(() => {
      const deltaCpu = Math.floor(Math.random() * 7) - 3;
      const deltaRam = Math.floor(Math.random() * 3) - 1;
      const deltaLat = Math.floor(Math.random() * 5) - 2;

      setCpuUsage((prev) => Math.max(12, Math.min(isStressTesting ? 92 : 65, prev + deltaCpu)));
      setRamUsage((prev) => Math.max(40, Math.min(80, prev + deltaRam)));
      setNetworkLatency((prev) => Math.max(8, Math.min(35, prev + deltaLat)));
      setSynapticFireCount((prev) => prev + Math.floor(Math.random() * 12) + 4);

      setPerfHistory((prev) => {
        const next = [...prev.slice(1)];
        const currentCpu = Math.max(12, Math.min(isStressTesting ? 92 : 65, prev[prev.length - 1].cpu + deltaCpu));
        const currentRam = Math.max(40, Math.min(80, prev[prev.length - 1].ram + deltaRam));
        const currentLat = Math.max(8, Math.min(35, prev[prev.length - 1].latency + deltaLat));
        const currentGpu = Math.max(15, Math.min(75, currentCpu + 5));

        next.push({
          time: new Date().toLocaleTimeString([], { second: '2-digit' }) + 's',
          cpu: currentCpu,
          ram: currentRam,
          latency: currentLat,
          gpu: currentGpu,
        });
        return next;
      });

      // Fluctuate node activities slightly
      setBrainNodes((nodes) =>
        nodes.map((node) => ({
          ...node,
          activity: Math.max(60, Math.min(99, node.activity + Math.floor(Math.random() * 5) - 2)),
        }))
      );
    }, 1500);

    return () => clearInterval(interval);
  }, [isStressTesting]);

  const handleRunStressTest = () => {
    audioFx.playClick();
    setIsStressTesting(true);
    voiceService.speak("Stark Artificial Brain stress test initiated. All 8 neural lobes operating at peak clock cycle.");
    setTimeout(() => {
      setIsStressTesting(false);
      audioFx.playAcknowledge();
      voiceService.speak("Stress diagnostic complete. All synaptic pathways verified 100% nominal, Sir.");
    }, 6000);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="p-4 rounded-xl bg-slate-900/90 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
            <Activity className="w-7 h-7" />
          </div>
          <div>
            <div className="text-[11px] font-mono-tech text-cyan-400 uppercase tracking-widest flex items-center gap-2">
              <span>SYSTEM DIAGNOSTICS & TELEMETRY</span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            </div>
            <h2 className="font-hud text-xl text-slate-100 font-bold uppercase tracking-wider">
              Vayonex Artificial Brain & Performance Matrix
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleRunStressTest}
            disabled={isStressTesting}
            className={`px-4 py-2 rounded-lg font-hud text-xs uppercase font-bold flex items-center gap-2 transition-all ${
              isStressTesting
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 animate-pulse'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/20'
            }`}
          >
            <Zap className="w-4 h-4" />
            <span>{isStressTesting ? 'Running Stress Diagnostic...' : 'Run Neural Stress Test'}</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Artificial Brain on Left, Real-Time Recharts on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Holographic Artificial Brain Visualizer (5 Cols) */}
        <div className="lg:col-span-5 p-5 rounded-xl bg-slate-900/80 border border-cyan-500/30 space-y-4 flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
            <span className="font-hud text-xs uppercase tracking-wider text-cyan-300 flex items-center gap-2 font-bold">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span>Holographic Artificial Brain Core</span>
            </span>
            <span className="text-[10px] font-mono-tech text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/30">
              SYNAPSES: {synapticFireCount.toLocaleString()} /sec
            </span>
          </div>

          {/* SVG Animated Brain Graphic with Pulsing Lobes & Neural Arcs */}
          <div className="relative flex items-center justify-center py-2">
            <svg viewBox="0 0 400 360" className="w-full max-w-[360px] h-auto drop-shadow-[0_0_20px_rgba(6,182,212,0.3)]">
              <defs>
                <radialGradient id="brainGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.3" />
                  <stop offset="70%" stopColor="#0891b2" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="#060913" stopOpacity="0" />
                </radialGradient>
                <filter id="glowEffect" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Central Neural Field Glow */}
              <circle cx="200" cy="180" r="160" fill="url(#brainGlow)" />

              {/* Brain Silhouette Outline Arcs */}
              <path
                d="M 120 120 C 100 60, 160 30, 200 45 C 240 30, 300 60, 280 120 C 310 160, 310 240, 260 270 C 220 310, 180 310, 140 270 C 90 240, 90 160, 120 120 Z"
                fill="none"
                stroke="#0891b2"
                strokeWidth="1.5"
                strokeDasharray="4 4"
                className="opacity-40 animate-pulse"
              />

              {/* Synaptic Pathway Lines connecting nodes */}
              {brainNodes.map((node, i) =>
                brainNodes.slice(i + 1).map((targetNode, j) => {
                  const dist = Math.hypot(node.x - targetNode.x, node.y - targetNode.y);
                  if (dist < 160) {
                    return (
                      <line
                        key={`${i}-${j}`}
                        x1={node.x}
                        y1={node.y}
                        x2={targetNode.x}
                        y2={targetNode.y}
                        stroke={selectedLobe?.id === node.id || selectedLobe?.id === targetNode.id ? '#38bdf8' : '#0e7490'}
                        strokeWidth={selectedLobe?.id === node.id || selectedLobe?.id === targetNode.id ? '2' : '1'}
                        strokeOpacity="0.45"
                        strokeDasharray={isStressTesting ? '2 2' : undefined}
                      />
                    );
                  }
                  return null;
                })
              )}

              {/* Central Pulsing Arc Core */}
              <circle cx="200" cy="180" r="30" fill="none" stroke="#22d3ee" strokeWidth="2" className="animate-ping opacity-30" />
              <circle cx="200" cy="180" r="16" fill="#0891b2" fillOpacity="0.5" stroke="#67e8f9" strokeWidth="2" filter="url(#glowEffect)" />

              {/* Interactive Neural Nodes */}
              {brainNodes.map((node) => {
                const isSelected = selectedLobe?.id === node.id;
                return (
                  <g
                    key={node.id}
                    onClick={() => {
                      audioFx.playClick();
                      setSelectedLobe(node);
                    }}
                    className="cursor-pointer transition-transform hover:scale-110"
                  >
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isSelected ? 14 : 10}
                      fill={node.color}
                      fillOpacity={isSelected ? 0.9 : 0.7}
                      stroke="#ffffff"
                      strokeWidth={isSelected ? 2.5 : 1.5}
                      filter="url(#glowEffect)"
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isSelected ? 20 : 16}
                      fill="none"
                      stroke={node.color}
                      strokeWidth="1"
                      strokeOpacity="0.6"
                      className="animate-pulse"
                    />
                    <text
                      x={node.x}
                      y={node.y - 14}
                      fill="#e0f2fe"
                      fontSize="9"
                      fontFamily="monospace"
                      textAnchor="middle"
                      className="font-bold pointer-events-none drop-shadow"
                    >
                      {node.name.split(' ')[0]}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Selected Lobe Detail Card */}
          <div className="p-3 rounded-lg bg-slate-950 border border-cyan-500/30 text-xs font-mono-tech space-y-1">
            {selectedLobe ? (
              <>
                <div className="flex items-center justify-between text-cyan-400 font-bold uppercase">
                  <span>{selectedLobe.name}</span>
                  <span className="text-emerald-400">{selectedLobe.activity}% SYNERGY</span>
                </div>
                <p className="text-slate-300 text-[11px]">{selectedLobe.role}</p>
                <div className="text-[10px] text-slate-500 pt-1">
                  Status: All quantum synapto-memories operational at sub-millisecond latencies.
                </div>
              </>
            ) : (
              <div className="text-slate-400 text-center py-1">
                Click any glowing neural lobe above to view specific cerebral telemetry.
              </div>
            )}
          </div>
        </div>

        {/* Real-Time Performance Graphs with Recharts (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Top Quick Metric Gauges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-900/80 border border-cyan-500/20 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono-tech text-cyan-400 uppercase">
                <span>CPU Load</span>
                <Cpu className="w-3.5 h-3.5" />
              </div>
              <div className="font-hud text-xl text-slate-100 font-bold">{cpuUsage}%</div>
              <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div className="bg-cyan-400 h-full rounded-full transition-all duration-500" style={{ width: `${cpuUsage}%` }} />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/80 border border-cyan-500/20 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono-tech text-cyan-400 uppercase">
                <span>RAM Usage</span>
                <HardDrive className="w-3.5 h-3.5" />
              </div>
              <div className="font-hud text-xl text-slate-100 font-bold">{ramUsage}%</div>
              <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div className="bg-emerald-400 h-full rounded-full transition-all duration-500" style={{ width: `${ramUsage}%` }} />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/80 border border-cyan-500/20 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono-tech text-cyan-400 uppercase">
                <span>Ping Latency</span>
                <Wifi className="w-3.5 h-3.5" />
              </div>
              <div className="font-hud text-xl text-slate-100 font-bold">{networkLatency} ms</div>
              <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div className="bg-purple-400 h-full rounded-full transition-all duration-500" style={{ width: `${(networkLatency / 50) * 100}%` }} />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-900/80 border border-cyan-500/20 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono-tech text-cyan-400 uppercase">
                <span>Neural Clock</span>
                <Zap className="w-3.5 h-3.5" />
              </div>
              <div className="font-hud text-xl text-slate-100 font-bold">4.8 GHz</div>
              <div className="text-[10px] text-emerald-400">ARC REACTOR FED</div>
            </div>
          </div>

          {/* D3 / Recharts Area Chart: Real-Time CPU & GPU Load */}
          <div className="p-4 rounded-xl bg-slate-900/80 border border-cyan-500/30 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono-tech">
              <span className="text-cyan-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <span>Real-Time CPU & GPU Processing Load (Live D3/Recharts)</span>
              </span>
              <span className="text-slate-500 text-[10px]">INTERVAL: 1500ms</span>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={perfHistory} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.6} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="gpuGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.5} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#64748b" fontSize={10} tickLine={false} />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={10} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#020617', borderColor: '#0891b2', borderRadius: '8px', fontSize: '11px' }}
                    labelStyle={{ color: '#38bdf8' }}
                  />
                  <Area type="monotone" dataKey="cpu" stroke="#06b6d4" strokeWidth={2} fillOpacity={1} fill="url(#cpuGradient)" name="CPU %" />
                  <Area type="monotone" dataKey="gpu" stroke="#a855f7" strokeWidth={2} fillOpacity={1} fill="url(#gpuGradient)" name="GPU %" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* D3 / Recharts Bar Chart: Memory Allocation Breakdown */}
          <div className="p-4 rounded-xl bg-slate-900/80 border border-cyan-500/30 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono-tech">
              <span className="text-emerald-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-emerald-400" />
                <span>Memory Allocation Breakdown (GB)</span>
              </span>
              <span className="text-slate-500 text-[10px]">TOTAL: 128 GB QUANTUM RAM</span>
            </div>

            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={memoryBreakdown} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={10} tickLine={false} />
                  <YAxis domain={[0, 60]} stroke="#64748b" fontSize={10} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#020617', borderColor: '#10b981', borderRadius: '8px', fontSize: '11px' }}
                  />
                  <Bar dataKey="used" fill="#10b981" radius={[4, 4, 0, 0]} name="Allocated (GB)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useRef } from 'react';
import {
  Image as ImageIcon,
  Film,
  UploadCloud,
  Sparkles,
  Loader2,
  X,
  Copy,
  Check,
  Volume2,
  VolumeX,
  MessageSquare,
  FileText,
  Calculator,
  Wand2,
  Eye,
  AlertCircle,
  Languages,
  BookmarkPlus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { audioFx } from '../../services/audioFx';
import { voiceService } from '../../services/voiceService';
import { locationService } from '../../services/locationService';
import {
  prepareMediaForAnalysis,
  PreparedMediaPayload,
} from '../../services/mediaProcessor';
import { PersonalMemoryRecord, logUserSearchQuery } from '../../services/firestoreDb';

interface MediaAnalyzerPanelProps {
  currentUser?: User | null;
  personalMemories?: PersonalMemoryRecord[];
  onContinueInChat?: (prompt: string) => void;
  onSaveToMemory?: (title: string, content: string) => Promise<void> | void;
}

const IMAGE_PRESETS = [
  {
    id: 'describe',
    label: 'Full Breakdown',
    icon: Eye,
    prompt: 'Analyze this image in detail: describe the scene, subjects, visible text, colors, and key takeaways.',
  },
  {
    id: 'ocr',
    label: 'Extract Text (OCR)',
    icon: FileText,
    prompt: 'Extract and transcribe all readable text from this image accurately, preserving headings and layout.',
  },
  {
    id: 'solve',
    label: 'Solve Question / Code',
    icon: Calculator,
    prompt: 'Read any question, math problem, diagram, or code in this image and solve or explain it step by step.',
  },
  {
    id: 'review',
    label: 'Creator Thumbnail Audit',
    icon: Wand2,
    prompt: 'Review this visual like a creative director: critique composition, thumbnail CTR appeal, readability, lighting, and give 3 specific upgrades.',
  },
];

const VIDEO_PRESETS = [
  {
    id: 'scenes',
    label: 'Scene-by-Scene',
    icon: Film,
    prompt: 'Analyze this video scene by scene, describing key actions, visual details, transitions, and an overall summary.',
  },
  {
    id: 'creator',
    label: 'Creator Hook & Pacing',
    icon: Wand2,
    prompt: 'Evaluate this video for social media performance: analyze the opening hook, pacing, framing, on-screen text, and suggest 3 concrete creator improvements.',
  },
  {
    id: 'text',
    label: 'On-Screen Text & Script',
    icon: FileText,
    prompt: 'Extract all visible text, captions, slides, or spoken points in this video and write a clean structured summary.',
  },
  {
    id: 'highlights',
    label: 'Key Highlights',
    icon: Eye,
    prompt: 'Identify the most important moments, objects, and actions in this video as concise bullet points.',
  },
];

export const MediaAnalyzerHub: React.FC<MediaAnalyzerPanelProps> = ({
  currentUser,
  personalMemories = [],
  onContinueInChat,
  onSaveToMemory,
}) => {
  const [preparedMedia, setPreparedMedia] = useState<PreparedMediaPayload | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [languageMode, setLanguageMode] = useState<'auto' | 'english' | 'hinglish' | 'hindi'>('auto');
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [resultText, setResultText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedMemoryToast, setSavedMemoryToast] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const clearMedia = () => {
    audioFx.playClick();
    if (preparedMedia?.previewUrl) {
      URL.revokeObjectURL(preparedMedia.previewUrl);
    }
    setPreparedMedia(null);
    setResultText('');
    setErrorMsg(null);
    setSavedMemoryToast(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelected = async (file: File) => {
    setErrorMsg(null);
    setResultText('');
    setSavedMemoryToast(false);
    setPreparing(true);

    try {
      const prepared = await prepareMediaForAnalysis(file);
      if (preparedMedia?.previewUrl) {
        URL.revokeObjectURL(preparedMedia.previewUrl);
      }
      setPreparedMedia(prepared);
      audioFx.playAcknowledge();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load this image or video. Please try JPG, PNG, WebP, or MP4.');
    } finally {
      setPreparing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const runAnalysis = async (promptOverride?: string) => {
    if (!preparedMedia || isAnalyzing || preparing) return;
    const effectivePrompt = (promptOverride ?? prompt).trim();

    audioFx.playClick();
    setErrorMsg(null);
    setSavedMemoryToast(false);
    setIsAnalyzing(true);

    const logLabel = `[Creator ${preparedMedia.kind === 'video' ? 'Video' : 'Image'} Analysis: ${
      preparedMedia.name
    }] ${effectivePrompt || 'Full media breakdown'}`;
    void logUserSearchQuery(currentUser, logLabel, 'aichat');

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 95000);

    try {
      const res = await fetch('/api/gemini/analyze-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataBase64: preparedMedia.dataBase64 || '',
          mimeType: preparedMedia.mimeType,
          frames: preparedMedia.frames || [],
          durationSec: preparedMedia.durationSec ?? null,
          mediaKind: preparedMedia.kind,
          prompt: effectivePrompt,
          languageMode,
          userLocation: locationService.getLocationPayload(),
          personalMemories: personalMemories.slice(0, 12).map((m) => ({
            title: m.title,
            content: m.content,
          })),
        }),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.text) {
        throw new Error(data?.error || 'Could not analyze this file right now.');
      }

      setResultText(data.text);
      audioFx.playAcknowledge();
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setErrorMsg('Analysis timed out. Please try a shorter video clip or retry.');
      } else {
        setErrorMsg(err?.message || 'Unable to analyze media right now. Please try again.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsAnalyzing(false);
    }
  };

  const handleCopy = () => {
    if (!resultText) return;
    navigator.clipboard.writeText(resultText).catch(() => {});
    setCopied(true);
    audioFx.playClick();
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleSpeak = () => {
    if (!resultText) return;
    if (isSpeaking) {
      voiceService.stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    setIsSpeaking(true);
    const clean = resultText.replace(/[*#`_]/g, '').trim();
    voiceService
      .speak(clean)
      .catch(() => {})
      .finally(() => setIsSpeaking(false));
  };

  const handleSaveMemory = async () => {
    if (!resultText || !onSaveToMemory) return;
    const title = `${preparedMedia?.kind === 'video' ? 'Video' : 'Image'} Notes: ${
      (preparedMedia?.name || 'Media').slice(0, 50)
    }`;
    await onSaveToMemory(title, resultText.slice(0, 580));
    setSavedMemoryToast(true);
    audioFx.playAcknowledge();
    window.setTimeout(() => setSavedMemoryToast(false), 2400);
  };

  const presets = preparedMedia?.kind === 'video' ? VIDEO_PRESETS : IMAGE_PRESETS;

  return (
    <div
      onPaste={(e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.kind === 'file' && (item.type.startsWith('image/') || item.type.startsWith('video/'))) {
            const pastedFile = item.getAsFile();
            if (pastedFile) {
              e.preventDefault();
              void handleFileSelected(pastedFile);
              break;
            }
          }
        }
      }}
      className="rounded-xl border border-cyan-500/30 bg-[#0a1020]/95 p-5 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white tracking-tight">
              Creator Image &amp; Video Analyzer
            </h2>
            <p className="text-xs text-slate-400">
              Upload, drop, or paste (Ctrl+V) any photo, thumbnail, screenshot, or video clip for instant creator audit, OCR, or breakdown.
            </p>
          </div>
        </div>

        {/* Language Mode Switcher */}
        <div className="flex items-center p-0.5 rounded-lg bg-slate-900 border border-slate-800 text-xs">
          <span className="px-2 text-slate-500">
            <Languages className="w-3.5 h-3.5" />
          </span>
          {(
            [
              { id: 'auto', label: 'Auto' },
              { id: 'english', label: 'English' },
              { id: 'hinglish', label: 'Hinglish' },
              { id: 'hindi', label: 'Hindi' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                audioFx.playClick();
                setLanguageMode(opt.id);
              }}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                languageMode === opt.id
                  ? 'bg-cyan-500/20 text-cyan-200 font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Upload, Preview & Controls */}
        <div className="lg:col-span-5 space-y-3.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileSelected(f);
            }}
          />

          {preparing ? (
            <div className="min-h-[220px] rounded-xl border border-cyan-500/35 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center gap-3">
              <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
              <div className="text-sm font-semibold text-white">Preparing your media...</div>
              <p className="text-xs text-slate-400 max-w-xs">
                Optimizing image resolution or extracting timeline keyframes for smooth video analysis.
              </p>
            </div>
          ) : !preparedMedia ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFileSelected(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
              className={`min-h-[220px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center p-6 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-cyan-400 bg-cyan-500/10'
                  : 'border-slate-700 hover:border-cyan-500/60 bg-slate-950/90 hover:bg-slate-900/70'
              }`}
            >
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 mb-3">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-white">
                Upload or Drop Image / Video
              </div>
              <p className="text-xs text-slate-400 mt-1 max-w-xs leading-relaxed">
                Supports phone photos, thumbnails, screenshots &amp; MP4 / WebM / MOV videos (up to 250 MB via smart frame sampling).
              </p>
              <div className="flex items-center gap-2.5 mt-4 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700">
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Images</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700">
                  <Film className="w-3.5 h-3.5 text-amber-400" />
                  <span>Videos</span>
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-950/90 border border-cyan-500/30 overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900/90 border-b border-slate-800 text-xs gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {preparedMedia.kind === 'video' ? (
                    <Film className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-white truncate">{preparedMedia.name}</div>
                    <div className="text-[11px] text-cyan-300/90 truncate">
                      {preparedMedia.summaryLabel}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearMedia}
                  className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-rose-950/50 transition-colors cursor-pointer shrink-0"
                  title="Remove file"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-black/70 flex items-center justify-center max-h-[250px] overflow-hidden p-2">
                {preparedMedia.kind === 'video' ? (
                  <video
                    src={preparedMedia.previewUrl}
                    controls
                    className="max-h-[235px] w-full rounded-lg object-contain"
                  />
                ) : (
                  <img
                    src={preparedMedia.previewUrl}
                    alt={preparedMedia.name}
                    className="max-h-[235px] w-auto rounded-lg object-contain"
                  />
                )}
              </div>
            </div>
          )}

          {/* Prompt & Presets */}
          <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                preparedMedia?.kind === 'video'
                  ? 'Ask anything about this video (hook, pacing, summary, captions)...'
                  : 'Ask anything about this image (audit thumbnail, OCR, solve problem)...'
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-400 text-xs text-white placeholder-slate-500 outline-none resize-none"
            />

            <div className="grid grid-cols-2 gap-2">
              {presets.map((preset) => {
                const Icon = preset.icon;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!preparedMedia || isAnalyzing || preparing}
                    onClick={() => {
                      setPrompt(preset.prompt);
                      void runAnalysis(preset.prompt);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-45 border border-slate-800 hover:border-cyan-500/40 text-xs text-slate-200 text-left transition-colors cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={!preparedMedia || isAnalyzing || preparing}
              onClick={() => void runAnalysis()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing {preparedMedia?.kind === 'video' ? 'Video' : 'Image'}...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Analyze {preparedMedia?.kind === 'video' ? 'Video' : preparedMedia?.kind === 'image' ? 'Image' : 'Media'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Structured Result Panel */}
        <div className="lg:col-span-7 rounded-xl bg-slate-950/75 border border-slate-800 flex flex-col min-h-[360px] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900/70">
            <div className="text-xs font-semibold text-white">Analysis Result</div>
            {resultText && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSpeak}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-xs text-slate-200 border border-slate-700 cursor-pointer"
                >
                  {isSpeaking ? (
                    <VolumeX className="w-3 h-3 text-amber-400" />
                  ) : (
                    <Volume2 className="w-3 h-3 text-cyan-400" />
                  )}
                  <span>{isSpeaking ? 'Stop' : 'Listen'}</span>
                </button>
                {onSaveToMemory && (
                  <button
                    type="button"
                    onClick={() => void handleSaveMemory()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-xs text-amber-200 border border-amber-400/40 cursor-pointer"
                  >
                    <BookmarkPlus className="w-3 h-3" />
                    <span>{savedMemoryToast ? 'Saved!' : 'Save to Memory'}</span>
                  </button>
                )}
                {onContinueInChat && (
                  <button
                    type="button"
                    onClick={() => {
                      audioFx.playClick();
                      onContinueInChat(
                        `Based on my ${preparedMedia?.kind || 'media'} analysis (${preparedMedia?.name || 'file'}):\n\n${resultText.slice(
                          0,
                          1200
                        )}\n\nHelp me build on this:`
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 text-xs text-cyan-200 border border-cyan-400/45 font-medium cursor-pointer"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Open in AI Chat</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 p-4 overflow-y-auto max-h-[430px]">
            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 mb-3">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
            )}

            {isAnalyzing ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-2.5 text-center">
                <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
                <div className="text-sm font-semibold text-white">
                  Analyzing {preparedMedia?.kind === 'video' ? 'video frames & timeline' : 'image details'}...
                </div>
                <p className="text-xs text-slate-400 max-w-xs">
                  Vayonex is inspecting visuals, text, and creative structure.
                </p>
              </div>
            ) : resultText ? (
              <div className="text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                {resultText}
              </div>
            ) : (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center space-y-1.5 text-slate-500">
                <Eye className="w-7 h-7 text-slate-700" />
                <div className="text-sm font-medium text-slate-300">Ready to analyze</div>
                <p className="text-xs text-slate-500 max-w-xs">
                  Upload any photo or video on the left, then tap a quick preset or enter your question.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

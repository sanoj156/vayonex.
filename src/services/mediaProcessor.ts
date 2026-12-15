export interface ExtractedVideoFrame {
  timestampSec: number;
  dataBase64: string;
  mimeType: 'image/jpeg';
}

export interface PreparedMediaPayload {
  kind: 'image' | 'video';
  name: string;
  size: number;
  mimeType: string;
  previewUrl: string;
  dataBase64?: string;
  frames?: ExtractedVideoFrame[];
  durationSec?: number;
  mode: 'image' | 'video-direct' | 'video-frames';
  summaryLabel: string;
}

const IMAGE_EXT_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

const VIDEO_EXT_MAP: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  '3gp': 'video/3gpp',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  ogv: 'video/ogg',
  ogg: 'video/ogg',
};

const DIRECT_GEMINI_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/mpeg',
  'video/3gpp',
]);

// Keep raw video inline upload safely under 10 MB (~13.3 MB base64) to stay well within Cloud Run & Gemini inline limits
const MAX_DIRECT_VIDEO_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_FILE_BYTES = 250 * 1024 * 1024; // Up to 250 MB videos supported via keyframe extraction!
const MAX_IMAGE_FILE_BYTES = 40 * 1024 * 1024;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function detectMediaType(file: File): { kind: 'image' | 'video'; mimeType: string } | null {
  const rawType = (file.type || '').toLowerCase().trim();
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  if (rawType.startsWith('image/')) {
    return { kind: 'image', mimeType: rawType === 'image/jpg' ? 'image/jpeg' : rawType };
  }
  if (rawType.startsWith('video/')) {
    return { kind: 'video', mimeType: rawType };
  }
  if (IMAGE_EXT_MAP[ext]) {
    return { kind: 'image', mimeType: IMAGE_EXT_MAP[ext] };
  }
  if (VIDEO_EXT_MAP[ext]) {
    return { kind: 'video', mimeType: VIDEO_EXT_MAP[ext] };
  }
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

// Convert/compress large or exotic images via canvas so phone photos & screenshots always upload fast and cleanly
function optimizeImageViaCanvas(
  previewUrl: string,
  originalMime: string,
  originalSize: number
): Promise<{ dataBase64: string; mimeType: string } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1920;
        let { width, height } = img;
        const needsResize = width > maxDim || height > maxDim;
        const isStandardMime =
          originalMime === 'image/jpeg' ||
          originalMime === 'image/png' ||
          originalMime === 'image/webp';

        // If already compact standard image, skip re-encoding to keep crisp native quality
        if (!needsResize && isStandardMime && originalSize <= 1.5 * 1024 * 1024) {
          resolve(null);
          return;
        }

        if (needsResize) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataBase64 = canvas.toDataURL('image/jpeg', 0.86);
        resolve({ dataBase64, mimeType: 'image/jpeg' });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = previewUrl;
  });
}

// Extract evenly spaced JPEG keyframes from any HTML5-playable video (works for 50MB–250MB phone videos too!)
function extractVideoKeyframes(
  previewUrl: string,
  maxFrames: number = 10
): Promise<{ frames: ExtractedVideoFrame[]; durationSec: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    let settled = false;
    const cleanup = () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    const overallTimer = window.setTimeout(() => {
      fail('Video frame extraction timed out. Try a shorter or MP4-formatted video clip.');
    }, 28000);

    video.onerror = () => {
      window.clearTimeout(overallTimer);
      fail('This browser could not decode the video codec. Please try an MP4 or WebM video.');
    };

    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
        const frameCount = Math.min(maxFrames, Math.max(4, Math.ceil(duration / 4)));
        const maxWidth = 960;
        const natW = video.videoWidth || 640;
        const natH = video.videoHeight || 360;
        const scale = Math.min(1, maxWidth / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas 2D context unavailable.');
        }

        const timestamps: number[] = [];
        if (frameCount === 1 || duration <= 0.4) {
          timestamps.push(0);
        } else {
          const safeEnd = Math.max(0.1, duration - 0.15);
          for (let i = 0; i < frameCount; i++) {
            const t = (safeEnd * i) / (frameCount - 1);
            timestamps.push(Number(t.toFixed(2)));
          }
        }

        const frames: ExtractedVideoFrame[] = [];

        const seekTo = (sec: number) =>
          new Promise<void>((resSeek) => {
            let done = false;
            const finishSeek = () => {
              if (done) return;
              done = true;
              video.removeEventListener('seeked', finishSeek);
              resSeek();
            };
            video.addEventListener('seeked', finishSeek, { once: true });
            window.setTimeout(finishSeek, 2200);
            try {
              video.currentTime = Math.min(sec, Math.max(0, duration - 0.05));
            } catch {
              finishSeek();
            }
          });

        for (const t of timestamps) {
          await seekTo(t);
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const dataBase64 = canvas.toDataURL('image/jpeg', 0.78);
          if (dataBase64 && dataBase64.length > 60) {
            frames.push({
              timestampSec: t,
              dataBase64,
              mimeType: 'image/jpeg',
            });
          }
        }

        window.clearTimeout(overallTimer);
        if (!settled) {
          settled = true;
          cleanup();
          if (frames.length === 0) {
            reject(new Error('Could not capture frames from this video.'));
          } else {
            resolve({ frames, durationSec: duration });
          }
        }
      } catch (err: any) {
        window.clearTimeout(overallTimer);
        fail(err?.message || 'Failed to read video frames.');
      }
    };

    video.src = previewUrl;
  });
}

export async function prepareMediaForAnalysis(file: File): Promise<PreparedMediaPayload> {
  const detected = detectMediaType(file);
  if (!detected) {
    throw new Error('Please choose a valid image (JPG, PNG, WebP, GIF) or video (MP4, WebM, MOV) file.');
  }

  const previewUrl = URL.createObjectURL(file);

  try {
    if (detected.kind === 'image') {
      if (file.size > MAX_IMAGE_FILE_BYTES) {
        throw new Error('Image is larger than 40 MB. Please choose a smaller image.');
      }

      const optimized = await optimizeImageViaCanvas(previewUrl, detected.mimeType, file.size);
      if (optimized) {
        return {
          kind: 'image',
          name: file.name || 'image.jpg',
          size: file.size,
          mimeType: optimized.mimeType,
          previewUrl,
          dataBase64: optimized.dataBase64,
          mode: 'image',
          summaryLabel: `Image · ${formatBytes(file.size)} (optimized)`,
        };
      }

      const rawBase64 = await readFileAsDataUrl(file);
      return {
        kind: 'image',
        name: file.name || 'image',
        size: file.size,
        mimeType: detected.mimeType,
        previewUrl,
        dataBase64: rawBase64,
        mode: 'image',
        summaryLabel: `Image · ${formatBytes(file.size)}`,
      };
    }

    // Video processing
    if (file.size > MAX_VIDEO_FILE_BYTES) {
      throw new Error('Video exceeds 250 MB. Please select a shorter video clip.');
    }

    const canSendDirect =
      file.size <= MAX_DIRECT_VIDEO_BYTES && DIRECT_GEMINI_VIDEO_MIMES.has(detected.mimeType);

    if (canSendDirect) {
      const [rawBase64, extracted] = await Promise.all([
        readFileAsDataUrl(file),
        extractVideoKeyframes(previewUrl, 6).catch(() => null),
      ]);

      return {
        kind: 'video',
        name: file.name || 'video.mp4',
        size: file.size,
        mimeType: detected.mimeType,
        previewUrl,
        dataBase64: rawBase64,
        frames: extracted?.frames,
        durationSec: extracted?.durationSec,
        mode: 'video-direct',
        summaryLabel: `Video · ${formatBytes(file.size)}${
          extracted?.durationSec ? ` (${formatDuration(extracted.durationSec)})` : ''
        } · Full Audio & Frames`,
      };
    }

    // Large video (> 10 MB) or non-MP4 container: extract clean timeline keyframes so analysis ALWAYS works!
    const { frames, durationSec } = await extractVideoKeyframes(previewUrl, 10);
    return {
      kind: 'video',
      name: file.name || 'video',
      size: file.size,
      mimeType: detected.mimeType,
      previewUrl,
      frames,
      durationSec,
      mode: 'video-frames',
      summaryLabel: `Video · ${formatBytes(file.size)} (${formatDuration(durationSec)}) · ${frames.length} timeline frames ready`,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}

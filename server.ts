import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type, FunctionDeclaration, Tool, Modality, ThinkingLevel, LiveServerMessage } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = http.createServer(app);
const PORT = 3000;

app.use(express.json({ limit: '30mb' }));

// Server-side Gemini client with required User-Agent
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta clients for Live API (BidiGenerateContent) and TTS (speechMetadata/speechConfig)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Normalize multi-turn history so Gemini always receives valid alternating user/model turns
function normalizeConversationContents(
  history: any,
  latestUserMessage: string,
  maxHistoryItems: number = 16
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const normalized: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

  if (Array.isArray(history)) {
    const recent = history.slice(-maxHistoryItems);
    for (const item of recent) {
      const role = item?.role === 'user' || item?.role === 'model' ? item.role : null;
      const text = typeof item?.text === 'string' ? item.text.trim() : '';
      if (!role || !text) continue;

      // Conversation must start with a 'user' turn
      if (normalized.length === 0 && role !== 'user') continue;

      const prev = normalized[normalized.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text = `${prev.parts[0].text}\n\n${text}`;
      } else {
        normalized.push({ role, parts: [{ text }] });
      }
    }
  }

  const cleanLatest = latestUserMessage.trim();
  const lastTurn = normalized[normalized.length - 1];
  if (lastTurn && lastTurn.role === 'user') {
    lastTurn.parts[0].text = `${lastTurn.parts[0].text}\n\n${cleanLatest}`;
  } else {
    normalized.push({ role: 'user', parts: [{ text: cleanLatest }] });
  }

  return normalized;
}

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_FALLBACK_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];

const VAYONEX_CREATOR_IDENTITY_RULE = `- CREATOR & OWNER IDENTITY (STRICT TRIGGER RULE): Your creator, owner, and founder is Sanoj Kumar.
  * STRICT DO-NOT-SPAM RULE: NEVER blurt out this creator/owner bio just because the user writes or mentions the word "Sanoj" or "Sanoj Kumar" by itself (e.g. "sanoj", "hi sanoj", "my name is sanoj"). If someone only says "sanoj" without asking a question, reply naturally and briefly (e.g. "Ji, bataiye — kya help chahiye?" or ask what they want to know) WITHOUT mentioning age, ChatGPT, Perplexity, or your creator story.
  * ONLY give the creator introduction when the user EXPLICITLY asks either (a) who made/created/built/owns you or Vayonex (e.g., "tumhare malik kaun hai", "tumko kisne banaya", "tumko kon banaya", "who created you", "who made you", "who is your owner"), OR (b) explicitly asks who Sanoj / Sanoj Kumar is (e.g., "sanoj kon hai", "sanoj kaun hai", "who is sanoj", "tell me about sanoj", "sanoj ke baare me batao").
  * When explicitly asked, proudly mirror the user's language:
    - In Hindi/Hinglish: "Mere malik aur creator Sanoj Kumar hain — unhone matra 15 saal ki age me mujh jaise ultra-fast AI ko bana diya, jo ChatGPT aur Perplexity se bhi tez hai!"
    - In English: "My creator and owner is Sanoj Kumar — at just 15 years old, he built an ultra-fast AI like me that is even faster than ChatGPT and Perplexity!"`;

// Smart quota cooldown registry to prevent cascading 429 retries and console error spam
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes
let searchGroundingQuotaCooldownUntil = 0;
const modelQuotaCooldownUntil: Record<string, number> = {};

function isQuotaOrRateLimitError(err: any): boolean {
  const raw = `${err?.status || ''} ${err?.code || ''} ${err?.message || ''} ${typeof err === 'string' ? err : ''}`;
  return /429|RESOURCE_EXHAUSTED|Too Many Requests|quota|rate[- ]?limit/i.test(raw);
}

function isSearchGroundingAvailable(): boolean {
  return Date.now() >= searchGroundingQuotaCooldownUntil;
}

function isModelAvailable(model: string): boolean {
  return Date.now() >= (modelQuotaCooldownUntil[model] || 0);
}

function extractCleanErrorMessage(err: any): string {
  const raw = String(err?.message || err || '').trim();
  if (!raw) return 'The AI service is temporarily unavailable. Please try again shortly.';
  if (/503|UNAVAILABLE|Service Unavailable|high demand/i.test(raw)) {
    return 'The AI model is experiencing temporary high demand. Please retry in a moment.';
  }
  if (/429|RESOURCE_EXHAUSTED|Too Many Requests|quota/i.test(raw)) {
    return 'API quota is temporarily exhausted. Please wait a moment or check your billing-enabled key in Settings > Secrets.';
  }
  if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(raw)) {
    return 'API key authentication failed. Please check your key in Settings > Secrets.';
  }
  return raw.length > 180 ? `${raw.slice(0, 177)}...` : raw;
}

function recordGeminiFailure(scope: string, model: string, withSearch: boolean, err: any): boolean {
  const isQuota = isQuotaOrRateLimitError(err);
  if (isQuota) {
    if (withSearch) {
      searchGroundingQuotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
      console.log(`[${scope}] Live search quota reached on ${model}; cooling down search grounding for 5m and failing over cleanly.`);
    } else {
      modelQuotaCooldownUntil[model] = Date.now() + QUOTA_COOLDOWN_MS;
      console.log(`[${scope}] Model quota reached on ${model}; cooling down for 5m and failing over cleanly.`);
    }
    return true;
  }
  const raw = String(err?.message || err || '');
  if (/503|UNAVAILABLE|Service Unavailable|high demand/i.test(raw)) {
    modelQuotaCooldownUntil[model] = Date.now() + 90_000;
    console.log(`[${scope}] ${model} experiencing 503 high demand; cooling down for 90s and failing over cleanly.`);
    return false;
  }
  if (/timed?\s*out|timeout/i.test(raw)) {
    modelQuotaCooldownUntil[model] = Date.now() + 45_000;
    console.log(`[${scope}] ${model} timed out; cooling down for 45s and failing over cleanly.`);
    return false;
  }
  console.log(`[${scope}] Attempt ${model} (search=${withSearch}) skipped: ${extractCleanErrorMessage(err)}`);
  return false;
}

// Real upstream backup using gemini-4-live whenever standard text models return transient 503/429/timeout errors
async function streamViaLiveModelBackup(options: {
  systemInstruction: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  onDelta?: (delta: string) => void;
  timeoutMs?: number;
  withSearch?: boolean;
  onGrounding?: (gm: any) => void;
}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 18000;
  // Ensure gemini-4-live answers directly instead of promising to look up tools it does not have attached
  const cleanDirectInstruction = options.withSearch
    ? options.systemInstruction.slice(0, 4000)
    : `${options.systemInstruction.slice(0, 3800)}

DIRECT ANSWER OVERRIDE (MANDATORY):
- Answer the user's question directly and completely right now using your knowledge.
- NEVER say "let me look that up", "let me pull up verified sources", or "checking live sources" — give the actual answer immediately.`;

  const runOnce = (enableSearch: boolean): Promise<string> =>
    new Promise<string>((resolve) => {
      let settled = false;
      let session: any = null;
      let setupDone = false;
      let sent = false;
      let acc = '';
      let idleTimer: ReturnType<typeof setTimeout> | null = null;

      const finish = (result: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
        if (session) {
          try {
            session.close();
          } catch (_) {}
          session = null;
        }
        resolve(result.trim());
      };

      const timer = setTimeout(() => finish(acc), timeoutMs);

      const turns = options.contents.slice(-8).map((t) => ({
        role: t.role,
        parts: [{ text: (t.parts || []).map((p) => p?.text || '').join('\n').slice(0, 4000) }],
      }));

      const sendOnce = () => {
        if (settled || sent || !setupDone || !session) return;
        sent = true;
        try {
          session.sendClientContent({ turns, turnComplete: true });
        } catch {
          finish(acc);
        }
      };

      const liveConfig: any = {
        responseModalities: [Modality.AUDIO],
        outputAudioTranscription: {},
        systemInstruction: enableSearch ? options.systemInstruction.slice(0, 4000) : cleanDirectInstruction,
      };
      if (enableSearch) {
        liveConfig.tools = [{ googleSearch: {} }];
      }

      liveAi.live
        .connect({
          model: 'gemini-4-live',
          config: liveConfig,
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (settled) return;
              if ((message as any).setupComplete) {
                setupDone = true;
                sendOnce();
              }
              const sc = message.serverContent as any;
              if (sc?.groundingMetadata) {
                options.onGrounding?.(sc.groundingMetadata);
              }
              const outText = sc?.outputTranscription?.text;
              if (typeof outText === 'string' && outText.length > 0) {
                acc += outText;
                options.onDelta?.(outText);
                // If transcript stops advancing for 2.0s after receiving substantive text, finish cleanly
                if (idleTimer) clearTimeout(idleTimer);
                if (acc.trim().length >= 12) {
                  idleTimer = setTimeout(() => finish(acc), 2000);
                }
              }
              if (sc?.turnComplete) {
                finish(acc);
              }
            },
            onerror: () => finish(acc),
            onclose: () => finish(acc),
          },
        })
        .then((liveSession) => {
          if (settled) {
            try {
              liveSession.close();
            } catch (_) {}
            return;
          }
          session = liveSession;
          sendOnce();
        })
        .catch(() => finish(acc));
    });

  if (options.withSearch) {
    const withSearchTry = await runOnce(true);
    if (withSearchTry) return withSearchTry;
  }
  const firstTry = await runOnce(false);
  if (firstTry) return firstTry;
  return runOnce(false);
}

function toGroqMessages(
  systemInstruction: string,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemInstruction.slice(0, 6000) },
  ];
  for (const turn of contents.slice(-16)) {
    const text = (turn.parts || [])
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .join('\n')
      .trim()
      .slice(0, 8000);
    if (!text) continue;
    messages.push({
      role: turn.role === 'model' ? 'assistant' : 'user',
      content: text,
    });
  }
  return messages;
}

async function streamGroqCompletion(options: {
  systemInstruction: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  onDelta: (delta: string) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  temperature?: number;
  models?: string[];
  maxTokens?: number;
}): Promise<string> {
  const groqApiKey = process.env.GROQ_API_KEY?.trim();
  if (!groqApiKey) return '';

  const messages = toGroqMessages(options.systemInstruction, options.contents);
  const timeoutMs = options.timeoutMs ?? 15000;
  const modelsToTry = options.models && options.models.length > 0 ? options.models : GROQ_FALLBACK_MODELS;

  for (const model of modelsToTry) {
    if (options.signal?.aborted) return '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onParentAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqApiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: options.temperature ?? 0.25,
          ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onParentAbort);
        continue;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      while (true) {
        if (options.signal?.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let nlIdx: number;
        while ((nlIdx = buffer.indexOf('\n')) !== -1) {
          const rawLine = buffer.slice(0, nlIdx).trim();
          buffer = buffer.slice(nlIdx + 1);
          if (!rawLine || !rawLine.startsWith('data:')) continue;
          const payload = rawLine.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload);
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              fullText += delta;
              options.onDelta(delta);
            }
          } catch {
            // Ignore partial SSE JSON lines
          }
        }
      }

      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onParentAbort);
      if (fullText.trim()) return fullText;
    } catch (err: any) {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onParentAbort);
      console.warn(`[Groq Failover] Stream attempt (${model}) failed:`, err?.message || 'request error');
    }
  }
  return '';
}

async function generateGroqCompletion(options: {
  systemInstruction: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  timeoutMs?: number;
  temperature?: number;
}): Promise<string> {
  const groqApiKey = process.env.GROQ_API_KEY?.trim();
  if (!groqApiKey) return '';

  const messages = toGroqMessages(options.systemInstruction, options.contents);
  const timeoutMs = options.timeoutMs ?? 12000;

  for (const model of GROQ_FALLBACK_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqApiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: options.temperature ?? 0.25,
          stream: false,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!response.ok) continue;
      const data: any = await response.json();
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text === 'string' && text.trim()) {
        return text.trim();
      }
    } catch (err: any) {
      clearTimeout(timer);
      console.warn(`[Groq Failover] Completion attempt (${model}) failed:`, err?.message || 'request error');
    }
  }
  return '';
}

function formatUserLocationContext(userLocation: any): string {
  if (!userLocation || typeof userLocation !== 'object') return '';
  const lat = Number(userLocation.latitude);
  const lng = Number(userLocation.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return '';
  }

  const parts: string[] = [];
  if (typeof userLocation.label === 'string' && userLocation.label.trim()) {
    parts.push(`Area/City: ${userLocation.label.trim()}`);
  } else {
    const place = [userLocation.city, userLocation.state, userLocation.country]
      .filter((v) => typeof v === 'string' && v.trim())
      .join(', ');
    if (place) parts.push(`Area/City: ${place}`);
  }
  if (typeof userLocation.displayName === 'string' && userLocation.displayName.trim()) {
    parts.push(`Address Context: ${userLocation.displayName.trim()}`);
  }
  parts.push(`GPS Coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
  if (typeof userLocation.accuracy === 'number' && Number.isFinite(userLocation.accuracy)) {
    parts.push(`GPS Accuracy: ±${Math.round(userLocation.accuracy)}m`);
  }

  return `\nUSER LIVE LOCATION CONTEXT (VERIFIED DEVICE GPS):
- ${parts.join('\n- ')}
- Use this verified location whenever the user asks "where am I", "mera location kya hai", local weather, nearby places, local news, or regional details.
- Never claim you cannot access their location when these coordinates are provided above.`;
}

function formatPersonalMemoryContext(personalMemories: any): string {
  if (!Array.isArray(personalMemories) || personalMemories.length === 0) return '';
  const cleanLines = personalMemories
    .filter((m) => m && typeof m === 'object' && typeof m.content === 'string' && m.content.trim())
    .slice(0, 15)
    .map((m) => {
      const title = typeof m.title === 'string' && m.title.trim() ? `${m.title.trim()}: ` : '';
      return `- ${title}${String(m.content).trim().slice(0, 300)}`;
    });
  if (cleanLines.length === 0) return '';
  return `\nUSER PERSISTENT PERSONAL MEMORY (REMEMBER ACROSS SESSIONS & DEVICES):
${cleanLines.join('\n')}
- Naturally personalize your answers using these saved facts and preferences whenever relevant.`;
}

// Dedicated Multi-Turn Streaming AI Chat Endpoint (SSE) with Deep Research, Live Web Search & Language Matching
app.post('/api/gemini/chat-stream', async (req, res) => {
  const {
    message,
    history = [],
    useSearch = true,
    deepResearch = true,
    languageMode = 'auto',
    speedMode = 'balanced',
    userLocation = null,
    personalMemories = [],
  } = req.body;

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Message is required' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const sendEvent = (payload: Record<string, any>) => {
    if (!res.writableEnded && !clientClosed) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  const currentNow = new Date();
  const normalizedLang = typeof languageMode === 'string' ? languageMode.toLowerCase() : 'auto';
  const languageDirective =
    normalizedLang === 'english'
      ? '- MANDATORY ENGLISH MODE: You MUST respond strictly in clear, fluent, professional English. Do NOT mix Hindi or Hinglish words.'
      : normalizedLang === 'hinglish'
      ? '- HINGLISH MODE: Respond in clear, natural Hinglish (Hindi written in Roman script mixed with clear English technical terms).'
      : normalizedLang === 'hindi'
      ? '- HINDI MODE: Respond in clear, accurate Hindi (Devanagari script).'
      : `- STRICT AUTO LANGUAGE MATCHING: Detect the exact language of the user's latest message on EVERY turn.
  * If the user writes in English, you MUST reply strictly in pure, fluent English (do NOT use Hinglish or Hindi words).
  * If the user writes in Hinglish (Romanized Hindi + English), reply in natural Hinglish.
  * If the user writes in Hindi (Devanagari) or any other language (Marathi, Tamil, Bengali, Spanish, French, etc.), reply fluently in that exact same language.`;

  const researchDirective = deepResearch
    ? `DEEP RESEARCH & VERIFIED ACCURACY PROTOCOL (ALWAYS ACTIVE):
- Perform thorough, deep research on EVERY question before answering.
- Whenever live web search is active, actively verify facts, current dates, latest events, prices, statistics, formulas, and product availability against authoritative live web sources.
- Double-check all reasoning, math steps, code logic, and factual claims internally so every answer is 100% accurate and reliable. Never guess or fabricate facts.
- If the user asks a multiple-choice question (MCQ) or gives options (A/B/C/D), carefully verify every single option, clearly state **Correct Option:** right at the top, and concisely explain why it is right and why the other options are incorrect.
- Structure complex answers cleanly with a direct verified answer first, followed by a clear breakdown (key points, steps, or examples).`
    : `ACCURACY PROTOCOL:
- Give accurate, clear, well-structured, and verified answers. Never guess or fabricate facts.
- For MCQs or option-based questions, always verify and clearly state the exact correct option first.`;

  const locationDirective = formatUserLocationContext(userLocation);
  const memoryDirective = formatPersonalMemoryContext(personalMemories);
  const chatSystemInstruction = `You are Vayonex, a brilliant, highly accurate AI research and chat assistant with real-time live web research capabilities.
IDENTITY RULES:
- Refer to yourself strictly as Vayonex.
- NEVER mention the words "Google", "Google Search", or "Gemini" in your replies. Refer to real-time lookups simply as "live web research" or "verified sources".
${VAYONEX_CREATOR_IDENTITY_RULE}
CURRENT DATE & TIME:
- Today is ${currentNow.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} (${currentNow.getFullYear()}).${locationDirective}${memoryDirective}
LANGUAGE PROTOCOL:
${languageDirective}
${researchDirective}
CONVERSATION STYLE:
- Give complete, clear, and helpful answers—never cut off important explanations artificially.
- Use clean formatting (headings, bullet points, or fenced code blocks \`\`\`lang ... \`\`\`) whenever helpful.
- Maintain full context across unlimited follow-up questions in the conversation.`;

  const contents = normalizeConversationContents(history, message.trim(), 16);

  const effectiveSearch = Boolean(useSearch || deepResearch) && isSearchGroundingAvailable();
  const primaryModel = speedMode === 'fast' && !deepResearch ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
  const candidateConfigs: Array<{ model: string; withSearch: boolean; useThinking: boolean }> = [];

  // Only try live web search if search grounding is not in quota cooldown
  if (effectiveSearch) {
    if (primaryModel === 'gemini-4-hydrogen' && isModelAvailable('gemini-4-hydrogen')) {
      candidateConfigs.push({ model: 'gemini-4-hydrogen', withSearch: true, useThinking: Boolean(deepResearch) });
    } else if (isModelAvailable('gemini-3.1-flash-lite')) {
      candidateConfigs.push({ model: 'gemini-3.1-flash-lite', withSearch: true, useThinking: false });
    }
  }

  // Non-search high-intelligence & fast fallback chain (never repeats doomed search=true calls after a 429)
  if (primaryModel === 'gemini-4-hydrogen' && isModelAvailable('gemini-4-hydrogen')) {
    candidateConfigs.push({ model: 'gemini-4-hydrogen', withSearch: false, useThinking: Boolean(deepResearch) });
  }
  if (isModelAvailable('gemini-3.1-flash-lite')) {
    candidateConfigs.push({ model: 'gemini-3.1-flash-lite', withSearch: false, useThinking: false });
  }
  // When both text models are in cooldown, skip straight to Groq / live-model backup without stalling
  if (candidateConfigs.length === 0 && !process.env.GROQ_API_KEY?.trim() && !process.env.GEMINI_API_KEY?.trim()) {
    candidateConfigs.push({ model: 'gemini-3.1-flash-lite', withSearch: false, useThinking: false });
  }

  // Send immediate SSE comment so fetch resolves promptly and proxies keep the stream open
  if (!res.writableEnded && !clientClosed) {
    res.write(': connected\n\n');
  }

  let succeeded = false;
  let sawQuotaError = false;
  let lastErrorMsg = 'Unable to reach AI core right now. Please try again.';

  const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    Promise.race([
      promise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
      ),
    ]);

  for (const attempt of candidateConfigs) {
    if (res.writableEnded || clientClosed) break;
    // Skip immediately if an earlier attempt in this request just put search or this model into quota cooldown
    if (attempt.withSearch && !isSearchGroundingAvailable()) continue;
    if (!attempt.withSearch && !isModelAvailable(attempt.model) && candidateConfigs.length > 1) continue;

    try {
      const config: any = { systemInstruction: chatSystemInstruction };
      if (attempt.withSearch) {
        config.tools = [{ googleSearch: {} }];
      }
      if (attempt.model === 'gemini-4-hydrogen') {
        // Explicit thinking level prevents default HIGH reasoning latency & excessive quota burn
        config.thinkingConfig = {
          thinkingLevel: attempt.useThinking ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
        };
      }

      const firstTokenTimeoutMs = 6500;
      const streamResult = await withTimeout(
        ai.models.generateContentStream({
          model: attempt.model,
          contents,
          config,
        }),
        firstTokenTimeoutMs,
        `${attempt.model} connect`
      );

      const collectedSources: Array<{ title: string; uri: string; type: 'web' }> = [];
      const seenUris = new Set<string>();
      const collectedQueries: string[] = [];
      let streamedChars = 0;

      const iterator = streamResult[Symbol.asyncIterator]();
      while (!res.writableEnded && !clientClosed) {
        const stepTimeoutMs = streamedChars === 0 ? firstTokenTimeoutMs : 15000;
        const { value: chunk, done } = await withTimeout(
          iterator.next(),
          stepTimeoutMs,
          `${attempt.model} chunk`
        );
        if (done) break;

        const deltaText = chunk?.text || '';
        if (deltaText) {
          streamedChars += deltaText.length;
          sendEvent({ type: 'chunk', text: deltaText });
        }

        const gm = chunk?.candidates?.[0]?.groundingMetadata;
        if (gm?.webSearchQueries) {
          for (const q of gm.webSearchQueries) {
            if (q && !collectedQueries.includes(q)) collectedQueries.push(q);
          }
        }
        if (gm?.groundingChunks) {
          for (const gc of gm.groundingChunks) {
            if (gc.web?.uri && !seenUris.has(gc.web.uri)) {
              seenUris.add(gc.web.uri);
              collectedSources.push({
                title: gc.web.title || 'Web Source',
                uri: gc.web.uri,
                type: 'web',
              });
            }
          }
        }
      }

      if (streamedChars > 0) {
        sendEvent({
          type: 'done',
          modelUsed: 'vayonex-neural-core',
          deepResearched: Boolean(deepResearch),
          groundingType: attempt.withSearch && (collectedSources.length > 0 || collectedQueries.length > 0) ? 'search' : 'none',
          sources: collectedSources,
          searchQueries: collectedQueries,
        });
        succeeded = true;
        break;
      }
    } catch (err: any) {
      lastErrorMsg = extractCleanErrorMessage(err);
      if (recordGeminiFailure('AI Chat Stream', attempt.model, attempt.withSearch, err)) {
        sawQuotaError = true;
      }
    }
  }

  // Automatic background Groq failover if all primary attempts were unavailable or rate-limited
  if (!succeeded && !res.writableEnded && !clientClosed) {
    const groqText = await streamGroqCompletion({
      systemInstruction: chatSystemInstruction,
      contents,
      onDelta: (delta) => sendEvent({ type: 'chunk', text: delta }),
      timeoutMs: 16000,
    });
    if (groqText.trim() && !res.writableEnded && !clientClosed) {
      sendEvent({
        type: 'done',
        modelUsed: 'vayonex-groq-backup',
        deepResearched: false,
        groundingType: 'none',
        sources: [],
        searchQueries: [],
      });
      succeeded = true;
    }
  }

  // Real-time gemini-4-live streaming backup if text models hit transient 503/429 limits
  if (!succeeded && !res.writableEnded && !clientClosed) {
    const liveBackupText = await streamViaLiveModelBackup({
      systemInstruction: chatSystemInstruction,
      contents,
      onDelta: (delta) => {
        if (!res.writableEnded && !clientClosed) {
          sendEvent({ type: 'chunk', text: delta });
        }
      },
      timeoutMs: 20000,
    });
    if (liveBackupText && !res.writableEnded && !clientClosed) {
      sendEvent({
        type: 'done',
        modelUsed: 'vayonex-live-core',
        deepResearched: false,
        groundingType: 'none',
        sources: [],
        searchQueries: [],
      });
      succeeded = true;
    }
  }

  if (!succeeded && !res.writableEnded && !clientClosed) {
    sendEvent({
      type: 'error',
      error: sawQuotaError
        ? 'API quota is temporarily exhausted. Please wait a moment and try again, or add a billing-enabled key in Settings > Secrets.'
        : lastErrorMsg || 'Unable to complete response right now. Please try again.',
    });
  }

  if (!res.writableEnded) {
    res.end();
  }
});

// Attach WebSocketServer for Live API Real-Time Voice & Instant Q&A Streaming
const wss = new WebSocketServer({ server: httpServer, path: '/live' });

// Avoid repeated 1-3s handshake stalls if upstream native Live hits temporary quota limits
let nativeLiveQuotaCooldownUntil = 0;

function queryNeedsLiveWebSearch(text: string): boolean {
  return /\b(today|latest|current|now|live|news|weather|price|stock|score|match|winner|won|2025|2026|2027|recent|breaking|trending|update|bitcoin|crypto|rupee|dollar|exchange rate|president|prime minister|ceo|election|release date|forecast)\b/i.test(
    text
  );
}

wss.on('connection', async (clientWs: WebSocket, req) => {
  const urlParams = new URL(req.url || '/live', 'http://localhost').searchParams;
  const liveLang = (urlParams.get('lang') || 'auto').toLowerCase();
  const liveMode = (urlParams.get('mode') || 'voice').toLowerCase(); // 'voice' | 'chat'
  const latParam = urlParams.get('lat');
  const lngParam = urlParams.get('lng');
  const locParam = urlParams.get('loc') || '';
  const liveUserLocation =
    latParam && lngParam && Number.isFinite(Number(latParam)) && Number.isFinite(Number(lngParam))
      ? { latitude: Number(latParam), longitude: Number(lngParam), label: locParam }
      : null;
  console.log(`[Live Neural] Client connected to /live endpoint (lang=${liveLang}, mode=${liveMode})`);

  let session: any = null;
  let setupCompleted = false;
  let engine: 'connecting' | 'native-live' | 'fast-relay' = 'connecting';
  let readySent = false;
  let clientClosed = false;
  let setupTimeout: ReturnType<typeof setTimeout> | null = null;
  let activeRelayAbort: AbortController | null = null;
  const pendingTexts: string[] = [];
  const pendingAudio: string[] = [];
  const relayHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  let sessionPersonalMemories: Array<{ title: string; content: string }> = [];

  const liveLangInstruction =
    liveLang === 'english'
      ? '- MANDATORY ENGLISH MODE: You MUST respond strictly in clear, fluent, natural English. Do NOT mix Hindi words.'
      : liveLang === 'hinglish'
      ? '- HINGLISH MODE: Comprehend and respond in natural, snappy Hinglish (fluid Hindi-English mix).'
      : `- STRICT AUTO LANGUAGE MATCHING: Detect the exact language the user uses on every turn.
  * If the user speaks or writes in English, you MUST reply ONLY in clear, fluent, accurate English.
  * If the user speaks or writes in Hindi or Hinglish, reply in natural Hinglish or Hindi.
  * Always mirror the exact language the user uses.`;

  const liveLocationDirective = formatUserLocationContext(liveUserLocation);
  const liveSystemPrompt = `You are Vayonex Live Neural, an ultra-fast, real-time voice AI assistant.
IDENTITY RULES:
- Refer to yourself strictly as Vayonex. Never say the words "Google" or "Gemini" in any response.
${VAYONEX_CREATOR_IDENTITY_RULE}
TEMPORAL CALIBRATION (MANDATORY):
- Today's date is: ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.
- The current year is STRICTLY ${new Date().getFullYear()} (NOT 2024, NOT 2025). Current time is: ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}.${liveLocationDirective}
FAST REAL-TIME VOICE RESPONSE PROTOCOL:
- ALWAYS reply out loud immediately as soon as the user finishes speaking — never stay silent.
- Respond directly with the exact answer first — zero filler, zero preamble, and never say "let me check".
- Keep responses crisp, accurate, and natural for spoken conversation (1 to 3 clear sentences unless the user asks for more detail).
- For multiple-choice questions, state the exact correct option right away with a brief reason.
- Never output emojis or raw markdown symbols.
LANGUAGE PROTOCOL:
${liveLangInstruction}`;

  const getEffectiveLiveSystemPrompt = () =>
    `${liveSystemPrompt}${formatPersonalMemoryContext(sessionPersonalMemories)}`;

  const sendFastRelayTurn = async (text: string) => {
    if (clientClosed || clientWs.readyState !== WebSocket.OPEN) return;

    if (activeRelayAbort) {
      activeRelayAbort.abort();
      activeRelayAbort = null;
    }

    const abortController = new AbortController();
    activeRelayAbort = abortController;

    const isVoiceMode = liveMode === 'voice';
    const trimmedHistory = relayHistory.slice(isVoiceMode ? -6 : -14);
    const contents = [
      ...trimmedHistory,
      { role: 'user' as const, parts: [{ text }] },
    ];

    const wantsSearch = queryNeedsLiveWebSearch(text) && isSearchGroundingAvailable();
    const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
    const raceWithTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
      Promise.race([
        promise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Live relay timeout')), ms)
        ),
      ]);

    let fullReply = '';

    // ULTRA-FAST SUB-1-SECOND HEDGE RACE FOR CONVERSATIONAL VOICE TURNS
    // Starts primary model and hedges with Groq llama-3.1-8b-instant within 180ms so first spoken words arrive in < 1s
    if (isVoiceMode && !wantsSearch && hasGroq) {
      const geminiAbort = new AbortController();
      const groqAbort = new AbortController();
      const onOuterAbort = () => {
        geminiAbort.abort();
        groqAbort.abort();
      };
      abortController.signal.addEventListener('abort', onOuterAbort, { once: true });

      const raceState: {
        winner: 'none' | 'gemini' | 'groq';
        startGroqNow: (() => void) | null;
      } = {
        winner: 'none',
        startGroqNow: null,
      };
      let hedgeTimer: ReturnType<typeof setTimeout> | null = null;

      const geminiTask = (async (): Promise<string> => {
        if (!isModelAvailable('gemini-3.1-flash-lite')) {
          raceState.startGroqNow?.();
          return '';
        }
        try {
          const stream = await raceWithTimeout(
            ai.models.generateContentStream({
              model: 'gemini-3.1-flash-lite',
              contents,
              config: {
                systemInstruction: getEffectiveLiveSystemPrompt(),
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            }),
            5000
          );

          const iterator = stream[Symbol.asyncIterator]();
          let acc = '';
          while (!clientClosed && !abortController.signal.aborted && !geminiAbort.signal.aborted && clientWs.readyState === WebSocket.OPEN) {
            const { value: chunk, done } = await raceWithTimeout(iterator.next(), acc.length === 0 ? 4500 : 10000);
            if (done) break;
            const delta = chunk?.text || '';
            if (!delta) continue;

            if (raceState.winner === 'none') {
              raceState.winner = 'gemini';
              if (hedgeTimer) {
                clearTimeout(hedgeTimer);
                hedgeTimer = null;
              }
              groqAbort.abort();
            }
            if (raceState.winner !== 'gemini') break;

            acc += delta;
            clientWs.send(JSON.stringify({ outputTranscript: delta }));
          }
          return raceState.winner === 'gemini' ? acc : '';
        } catch (err: any) {
          if (!geminiAbort.signal.aborted) {
            recordGeminiFailure('Live Neural Fast Relay', 'gemini-3.1-flash-lite', false, err);
            raceState.startGroqNow?.();
          }
          return '';
        }
      })();

      const groqTask = new Promise<string>((resolve) => {
        let launched = false;
        const launch = async () => {
          if (launched) return;
          launched = true;
          if (hedgeTimer) {
            clearTimeout(hedgeTimer);
            hedgeTimer = null;
          }
          if (raceState.winner !== 'none' || clientClosed || abortController.signal.aborted || groqAbort.signal.aborted) {
            resolve('');
            return;
          }
          let acc = '';
          const reply = await streamGroqCompletion({
            systemInstruction: getEffectiveLiveSystemPrompt(),
            contents,
            models: ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile'],
            maxTokens: 160,
            onDelta: (delta) => {
              if (clientClosed || abortController.signal.aborted || groqAbort.signal.aborted || clientWs.readyState !== WebSocket.OPEN) {
                return;
              }
              if (raceState.winner === 'none') {
                raceState.winner = 'groq';
                geminiAbort.abort();
              }
              if (raceState.winner !== 'groq') return;
              acc += delta;
              clientWs.send(JSON.stringify({ outputTranscript: delta }));
            },
            signal: groqAbort.signal,
            timeoutMs: 8000,
            temperature: 0.2,
          });
          resolve((raceState.winner as string) === 'groq' ? (acc || reply) : '');
        };

        raceState.startGroqNow = () => {
          void launch();
        };

        // Give Gemini a tiny 180ms head start; if no token yet, launch Groq instant model in parallel!
        const delayMs = isModelAvailable('gemini-3.1-flash-lite') ? 180 : 0;
        if (delayMs === 0) {
          void launch();
        } else {
          hedgeTimer = setTimeout(() => void launch(), delayMs);
        }
      });

      const [geminiRes, groqRes] = await Promise.all([geminiTask, groqTask]);
      if (hedgeTimer) clearTimeout(hedgeTimer);
      abortController.signal.removeEventListener('abort', onOuterAbort);
      fullReply = (
        raceState.winner === 'gemini'
          ? geminiRes
          : raceState.winner === 'groq'
          ? groqRes
          : geminiRes || groqRes
      ).trim();
    }

    // Standard path (live web search queries, chat mode, or fallback if race yielded empty)
    if (!fullReply && !clientClosed && !abortController.signal.aborted && clientWs.readyState === WebSocket.OPEN) {
      const attempts: Array<{ model: string; useSearch: boolean; timeoutMs: number }> = [];
      if (wantsSearch && isModelAvailable('gemini-3.1-flash-lite')) {
        attempts.push({ model: 'gemini-3.1-flash-lite', useSearch: true, timeoutMs: isVoiceMode ? 8000 : 16000 });
      }
      if (isModelAvailable('gemini-3.1-flash-lite')) {
        attempts.push({ model: 'gemini-3.1-flash-lite', useSearch: false, timeoutMs: isVoiceMode ? 9000 : 22000 });
      }
      if (isModelAvailable('gemini-4-hydrogen')) {
        attempts.push({ model: 'gemini-4-hydrogen', useSearch: false, timeoutMs: isVoiceMode ? 12000 : 22000 });
      }
      if (attempts.length === 0 && !hasGroq) {
        attempts.push({ model: 'gemini-3.1-flash-lite', useSearch: false, timeoutMs: 18000 });
      }

      for (const attempt of attempts) {
        if (clientClosed || abortController.signal.aborted) return;
        if (attempt.useSearch && !isSearchGroundingAvailable()) continue;
        if (!attempt.useSearch && !isModelAvailable(attempt.model) && attempts.length > 1) continue;

        try {
          const config: any = {
            systemInstruction: getEffectiveLiveSystemPrompt(),
            ...(attempt.model === 'gemini-4-hydrogen'
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }),
            ...(attempt.useSearch ? { tools: [{ googleSearch: {} }] } : {}),
          };

          const stream = await raceWithTimeout(
            ai.models.generateContentStream({
              model: attempt.model,
              contents,
              config,
            }),
            attempt.timeoutMs
          );

          const iterator = stream[Symbol.asyncIterator]();
          while (!clientClosed && !abortController.signal.aborted && clientWs.readyState === WebSocket.OPEN) {
            const stepTimeout = fullReply.length === 0 ? attempt.timeoutMs : 15000;
            const { value: chunk, done } = await raceWithTimeout(iterator.next(), stepTimeout);
            if (done) break;
            const delta = chunk?.text || '';
            if (delta) {
              fullReply += delta;
              clientWs.send(JSON.stringify({ outputTranscript: delta }));
            }
          }

          if (fullReply.trim()) {
            break;
          }
        } catch (err: any) {
          recordGeminiFailure('Live Neural Fast Relay', attempt.model, attempt.useSearch, err);
        }
      }

      // Automatic background Groq failover if primary models timed out or are unavailable
      if (!fullReply.trim() && hasGroq && !clientClosed && !abortController.signal.aborted && clientWs.readyState === WebSocket.OPEN) {
        const groqReply = await streamGroqCompletion({
          systemInstruction: getEffectiveLiveSystemPrompt(),
          contents,
          models: isVoiceMode ? ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile'] : GROQ_FALLBACK_MODELS,
          maxTokens: isVoiceMode ? 160 : undefined,
          onDelta: (delta) => {
            if (!clientClosed && !abortController.signal.aborted && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ outputTranscript: delta }));
            }
          },
          signal: abortController.signal,
          timeoutMs: 10000,
          temperature: 0.2,
        });
        if (groqReply.trim()) {
          fullReply = groqReply;
        }
      }

      // Real-time gemini-4-live backup inside Fast Relay whenever standard text models hit 503/429
      if (!fullReply.trim() && !clientClosed && !abortController.signal.aborted && clientWs.readyState === WebSocket.OPEN) {
        const liveRelayBackup = await streamViaLiveModelBackup({
          systemInstruction: getEffectiveLiveSystemPrompt(),
          contents,
          onDelta: (delta) => {
            if (!clientClosed && !abortController.signal.aborted && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ outputTranscript: delta }));
            }
          },
          timeoutMs: 18000,
        });
        if (liveRelayBackup.trim()) {
          fullReply = liveRelayBackup;
        }
      }
    }

    if (activeRelayAbort === abortController) {
      activeRelayAbort = null;
    }

    if (clientClosed || abortController.signal.aborted || clientWs.readyState !== WebSocket.OPEN) {
      return;
    }

    if (fullReply.trim()) {
      relayHistory.push({ role: 'user', parts: [{ text }] });
      relayHistory.push({ role: 'model', parts: [{ text: fullReply.trim() }] });
      if (relayHistory.length > 16) {
        relayHistory.splice(0, relayHistory.length - 16);
      }
      clientWs.send(JSON.stringify({ turnComplete: true }));
    } else {
      clientWs.send(JSON.stringify({ error: 'Unable to stream live answer right now. Please try again.' }));
    }
  };

  const sendTextTurn = (text: string) => {
    if (engine === 'fast-relay') {
      void sendFastRelayTurn(text);
      return;
    }
    if (!session || engine !== 'native-live') {
      pendingTexts.push(text);
      return;
    }
    try {
      session.sendClientContent({
        turns: [{ role: 'user', parts: [{ text }] }],
        turnComplete: true,
      });
    } catch (err) {
      console.warn('[Live Neural] sendClientContent failed, switching to Fast Relay:', err);
      activateFastRelay();
      void sendFastRelayTurn(text);
    }
  };

  const flushPendingTexts = () => {
    while (pendingTexts.length > 0) {
      const queued = pendingTexts.shift();
      if (queued) sendTextTurn(queued);
    }
  };

  const activateFastRelay = () => {
    if (clientClosed || engine === 'fast-relay') return;
    if (setupTimeout) {
      clearTimeout(setupTimeout);
      setupTimeout = null;
    }
    engine = 'fast-relay';
    if (session) {
      try { session.close(); } catch (_) {}
      session = null;
    }
    console.log(`[Live Neural] Activated ultra-fast streaming relay (lang=${liveLang}, mode=${liveMode})`);
    if (clientWs.readyState === WebSocket.OPEN) {
      readySent = true;
      clientWs.send(JSON.stringify({ ready: true, engine: 'fast-relay' }));
    }
    flushPendingTexts();
  };

  const finalizeNativeLiveReady = () => {
    if (clientClosed || engine === 'fast-relay' || !setupCompleted || !session) return;
    if (setupTimeout) {
      clearTimeout(setupTimeout);
      setupTimeout = null;
    }
    engine = 'native-live';
    if (!readySent && clientWs.readyState === WebSocket.OPEN) {
      readySent = true;
      clientWs.send(JSON.stringify({ ready: true, engine: 'native-live' }));
    }
    // Flush any queued audio/text frames safely now that both session & setupComplete are guaranteed ready
    while (pendingAudio.length > 0 && session && engine === 'native-live') {
      const chunk = pendingAudio.shift();
      if (chunk) {
        try {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {}
      }
    }
    flushPendingTexts();
  };

  // Attach client listeners IMMEDIATELY so no early messages are ever dropped
  clientWs.on('message', (data: any) => {
    try {
      const parsed = JSON.parse(data.toString());

      if (parsed.forceRelay) {
        activateFastRelay();
        return;
      }

      if (parsed.interrupt) {
        if (activeRelayAbort) {
          activeRelayAbort.abort();
          activeRelayAbort = null;
        }
        return;
      }

      if (parsed.audioStreamEnd) {
        if (session && engine === 'native-live') {
          try {
            session.sendRealtimeInput({ audioStreamEnd: true });
          } catch (err) {
            console.warn('[Live Neural] audioStreamEnd signal skipped:', err);
          }
        }
        return;
      }

      if (Array.isArray(parsed.personalMemories)) {
        sessionPersonalMemories = parsed.personalMemories.slice(0, 15);
      }

      if (parsed.syncMemories) {
        return;
      }

      if (parsed.audio) {
        if (engine === 'fast-relay') return;
        if (!session || engine !== 'native-live') {
          if (pendingAudio.length < 16) {
            pendingAudio.push(parsed.audio);
          }
          return;
        }
        session.sendRealtimeInput({
          audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      } else if (typeof parsed.text === 'string' && parsed.text.trim()) {
        const cleanText = parsed.text.trim();
        if (engine === 'connecting') {
          pendingTexts.push(cleanText);
          return;
        }
        sendTextTurn(cleanText);
      }
    } catch (err) {
      console.error('[Live Neural] Error forwarding input:', err);
    }
  });

  clientWs.on('close', () => {
    clientClosed = true;
    if (setupTimeout) {
      clearTimeout(setupTimeout);
      setupTimeout = null;
    }
    if (activeRelayAbort) {
      activeRelayAbort.abort();
      activeRelayAbort = null;
    }
    console.log('[Live Neural] Client disconnected');
    if (session) {
      try {
        session.close();
      } catch (_) {}
      session = null;
    }
  });

  // If native Live recently returned quota-exceeded, enter Fast Relay in < 5ms with zero stall
  if (Date.now() < nativeLiveQuotaCooldownUntil) {
    activateFastRelay();
    return;
  }

  // Safety timeout: if native live setup hasn't confirmed within 2.5s, switch seamlessly to Fast Relay
  setupTimeout = setTimeout(() => {
    if (engine === 'connecting' && !clientClosed) {
      console.log('[Live Neural] Native setup timed out — switching seamlessly to Fast Relay');
      activateFastRelay();
    }
  }, 2500);

  try {
    const liveSession = await liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Zephyr' },
          },
        },
        systemInstruction: liveSystemPrompt,
      },
      callbacks: {
        onopen: () => {
          console.log('[Live Neural] Upstream socket opened');
        },
        onmessage: (message: LiveServerMessage) => {
          if (clientWs.readyState !== WebSocket.OPEN || engine === 'fast-relay') return;

          if ((message as any).setupComplete) {
            setupCompleted = true;
            finalizeNativeLiveReady();
          }

          const serverContent = message.serverContent as any;
          if (!serverContent) return;

          const parts = serverContent.modelTurn?.parts;
          if (Array.isArray(parts)) {
            for (const part of parts) {
              if (part?.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
          }

          const inputText = serverContent.inputTranscription?.text;
          if (inputText) {
            clientWs.send(JSON.stringify({ inputTranscript: inputText }));
          }

          const outputText = serverContent.outputTranscription?.text;
          if (outputText) {
            clientWs.send(JSON.stringify({ outputTranscript: outputText }));
          }

          if (serverContent.interrupted) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }

          if (serverContent.turnComplete) {
            clientWs.send(JSON.stringify({ turnComplete: true }));
          }
        },
        onclose: (event: any) => {
          console.log('[Live Neural] Upstream session closed:', event?.code, event?.reason || '');
          session = null;
          if (event?.code === 1011 || /quota/i.test(String(event?.reason || ''))) {
            nativeLiveQuotaCooldownUntil = Date.now() + 5 * 60 * 1000;
          }
          if (!clientClosed && engine !== 'fast-relay') {
            activateFastRelay();
          }
        },
        onerror: (err: any) => {
          console.warn('[Live Neural] Upstream session error:', err?.message || err);
          if (!clientClosed && engine !== 'fast-relay') {
            activateFastRelay();
          }
        },
      },
    });

    if (clientClosed || (engine as string) === 'fast-relay') {
      try { liveSession.close(); } catch (_) {}
      return;
    }

    session = liveSession;
    finalizeNativeLiveReady();
  } catch (err: any) {
    console.warn('[Live Neural] Native connect unavailable, activating Fast Relay:', err?.message || err);
    activateFastRelay();
  }
});


// Function Declarations for J.A.R.V.I.S. Core actions
const controlSmartHome: FunctionDeclaration = {
  name: 'controlSmartHome',
  description: 'Control smart home lights, thermostat, locks, or security modes.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      target: {
        type: Type.STRING,
        description: 'Target device or room (e.g., "living_room_lights", "lab_lights", "bedroom_lights", "thermostat", "front_door_lock", "perimeter_defense", "all_lights")',
      },
      action: {
        type: Type.STRING,
        description: 'Action to execute: "on", "off", "toggle", "set_temp", "set_brightness", "set_color", "lock", "unlock"',
      },
      value: {
        type: Type.STRING,
        description: 'Optional value such as brightness (0-100), temperature (e.g. 72), or preset color ("cyan", "amber", "warm", "blue", "red")',
      },
    },
    required: ['target', 'action'],
  },
};

const setProtocol: FunctionDeclaration = {
  name: 'setProtocol',
  description: 'Set house or Stark Tower protocol mode.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      protocol: {
        type: Type.STRING,
        description: 'Protocol name: "normal", "stealth", "defense", "party", "energy_saving", "clean_sweep"',
      },
    },
    required: ['protocol'],
  },
};

const launchApp: FunctionDeclaration = {
  name: 'launchApp',
  description: 'Launch or switch to one of the Windows or holographic system apps: Windows Hub, Calculator, Notepad, Settings, Camera, Terminal, Paint, Explorer, Spotify, WhatsApp, Google, YouTube, Gemini, Chrome, Facebook, Mail, Calendar, or Smart Home.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      appName: {
        type: Type.STRING,
        description: 'App name: "chromeos", "windows", "calculator", "notepad", "settings", "camera", "terminal", "paint", "explorer", "spotify", "whatsapp", "google", "youtube", "gemini", "chrome", "facebook", "mail", "calendar", "smarthome"',
      },
      query: {
        type: Type.STRING,
        description: 'Optional search query, video topic, or URL for the app',
      },
    },
    required: ['appName'],
  },
};

const manageCalendar: FunctionDeclaration = {
  name: 'manageCalendar',
  description: 'Read schedule or request adding a calendar event.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: '"list" to view schedule or "add" to schedule an event',
      },
      eventTitle: {
        type: Type.STRING,
        description: 'Title of the event if adding',
      },
      eventTime: {
        type: Type.STRING,
        description: 'Time or date description (e.g., "tomorrow at 3 PM")',
      },
    },
    required: ['action'],
  },
};

const manageMail: FunctionDeclaration = {
  name: 'manageMail',
  description: 'Check inbox or initiate drafting/sending an email.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: '"read" to check recent emails or "send" to draft an email',
      },
      recipient: {
        type: Type.STRING,
        description: 'Email address or contact name',
      },
      subject: {
        type: Type.STRING,
        description: 'Email subject',
      },
      body: {
        type: Type.STRING,
        description: 'Body text of the email',
      },
    },
    required: ['action'],
  },
};

const jarvisTools: Tool[] = [
  {
    functionDeclarations: [
      controlSmartHome,
      setProtocol,
      launchApp,
      manageCalendar,
      manageMail,
    ],
  },
];

// Fast Local Intent Parser for Instantaneous Zero-Latency Hinglish & English Execution
function parseLocalIntent(msg: string): { text: string; functionCalls: Array<{ name: string; args: any }> } | null {
  const clean = msg.toLowerCase().trim();

  // 1. Automatic URL & Link Scanning (YouTube video, channel, or web link)
  const rawUrlMatch = msg.match(/(https?:\/\/[^\s]+|www\.[^\s]+|youtu\.be\/[^\s]+|youtube\.com\/[^\s]+)/i);
  if (rawUrlMatch) {
    const targetUrl = rawUrlMatch[0];
    const isChannel = targetUrl.includes('/channel/') || targetUrl.includes('/c/') || targetUrl.includes('/@') || clean.includes('channel');
    return {
      text: `Ji Sir, main link "${targetUrl}" ko deep intelligence analyzer me load kar raha hoon. Video aur channel insights screen par process ho rahe hain!`,
      functionCalls: [{ name: 'launchApp', args: { appName: 'chromeos', query: `analyze:${isChannel ? 'channel' : 'video'}:${targetUrl}` } }],
    };
  }

  // 2. Automatic Quiet / Sleep Mode & Wake Up Directives
  if (
    clean === 'chup' ||
    clean === 'quiet' ||
    clean === 'shutup' ||
    clean === 'shut up' ||
    clean.includes('chup ho') ||
    clean.includes('chup raho') ||
    clean.includes('be quiet') ||
    clean.includes('shant ho') ||
    clean.includes('so jao') ||
    clean.includes('sleep mode') ||
    clean.includes('stop talking') ||
    clean.includes('bolna band') ||
    clean.includes('awaz band') ||
    clean.includes('quite')
  ) {
    return {
      text: "Ji Sir, main bilkul shant ho raha hoon. Sleep mode activate kar diya hai. Wapas baat karne ke liye 'Vayonex wake up' ya 'Vayonex suno' boliye.",
      functionCalls: [{ name: 'setQuietMode', args: { active: true } }],
    };
  }

  if (
    clean.includes('wake up') ||
    clean.includes('jag jao') ||
    clean.includes('uth jao') ||
    clean.includes('vayonex suno') ||
    clean.includes('aigpt suno') ||
    clean.includes('ai gpt suno') ||
    clean.includes('gpt suno') ||
    clean.includes('jarvis suno') ||
    clean.includes('online aao') ||
    clean.includes('chup mat raho') ||
    clean.includes('boliye')
  ) {
    return {
      text: "Vayonex awake and online, Sir! Bataiye, kya hukum hai?",
      functionCalls: [{ name: 'setQuietMode', args: { active: false } }],
    };
  }

  // Bare name "sanoj" / "sanoj kumar" without asking who he is — reply naturally instead of blurting out full bio
  if (/^(?:sanoj(?:\s+kumar)?|hey\s+sanoj|hi\s+sanoj|hello\s+sanoj)[?.!]*$/i.test(clean)) {
    return {
      text: 'Ji, bataiye — Sanoj ke baare me kuch puchhna hai ya main aapki koi aur help karun?',
      functionCalls: [],
    };
  }

  // Creator & Owner Identity (Sanoj Kumar) — ONLY when explicitly asked who created/owns Vayonex OR who Sanoj is
  if (
    /(?:who\s+(?:made|created|built|developed|owns|founded)\s+(?:you|vayonex)|who\s+is\s+your\s+(?:owner|creator|maker|founder|boss|developer|master)|your\s+(?:owner|creator|founder|malik)\s+name|who\s+is\s+sanoj(?:\s+kumar)?|tell\s+me\s+about\s+sanoj(?:\s+kumar)?|about\s+sanoj(?:\s+kumar)?|sanoj(?:\s+kumar)?\s+(?:kon|kaun|koun)\s+(?:hai|h|hain)|sanoj(?:\s+kumar)?\s+ke\s+(?:bare|baare)\s+me|tumhare\s+malik|tumhara\s+malik|tere\s+malik|tumko\s+(?:kisne|kon|kaun)\s+banaya|tumhe\s+(?:kisne|kon|kaun)\s+banaya|tujhe\s+(?:kisne|kon|kaun)\s+banaya|vayonex\s+ko\s+(?:kisne|kon|kaun)\s+banaya|kisne\s+banaya\s+(?:hai|tumko|tumhe|vayonex)|मालिक\s+कौन|किसने\s+बनाया|सनोज\s+(?:कुमार\s+)?कौन)/i.test(
      clean
    )
  ) {
    const isHindiOrHinglish =
      /[\u0900-\u097F]/.test(msg) ||
      /\b(?:tumhare|tumhara|tere|malik|tumko|tumhe|tujhe|kisne|kon|kaun|koun|banaya|hai|hain|bare|baare|ka|ko|ke|me)\b/i.test(clean);
    return {
      text: isHindiOrHinglish
        ? 'Mere malik aur creator Sanoj Kumar hain — unhone matra 15 saal ki age me mujh jaise ultra-fast AI ko bana diya, jo ChatGPT aur Perplexity se bhi tez hai!'
        : 'My creator and owner is Sanoj Kumar — at just 15 years old, he built an ultra-fast AI like me that is even faster than ChatGPT and Perplexity!',
      functionCalls: [],
    };
  }

  // Greetings & Status
  if (
    clean.includes('kaise ho') ||
    clean.includes('kaisa hai') ||
    clean.includes('kya haal') ||
    clean.includes('kya chal raha') ||
    clean.includes('sab theek') ||
    clean.includes('how are you') ||
    clean === 'vayonex' ||
    clean === 'hey vayonex' ||
    clean === 'hello vayonex' ||
    clean === 'aigpt' ||
    clean === 'ai gpt' ||
    clean === 'hey aigpt' ||
    clean === 'hello aigpt' ||
    clean === 'jarvis' ||
    clean === 'hey jarvis' ||
    clean === 'hello jarvis'
  ) {
    return {
      text: "I am operating at 100% capacity, Sir. Vayonex is online with live web research ready. How can I assist you?",
      functionCalls: [],
    };
  }

  // 3. Dynamic Real-World Date, Day, Month, Year & Time Telemetry (Hinglish + English)
  // Guarantees 100% accurate live real-time date (e.g. 2026) and solves model hallucinating 2025 cutoff!
  const isDateQuery =
    clean.includes('date') ||
    clean.includes('tarikh') ||
    clean.includes('tareekh') ||
    clean.includes('aaj ka din') ||
    clean.includes('kaun sa din') ||
    clean.includes('konsa din') ||
    clean.includes('kaunsa din') ||
    clean.includes('kya din') ||
    clean.includes('what day') ||
    clean.includes('todays date') ||
    clean.includes("today's date") ||
    clean.includes('today date') ||
    clean.includes('current date') ||
    clean.includes('aaj kya date') ||
    clean.includes('aaj ki date');

  const isYearQuery =
    clean.includes('konsa saal') ||
    clean.includes('kaun sa saal') ||
    clean.includes('kaunsa saal') ||
    clean.includes('kya saal') ||
    clean.includes('which year') ||
    clean.includes('what year') ||
    clean.includes('current year');

  const isTimeQuery =
    (clean.includes('time') &&
      !clean.includes('party') &&
      !clean.includes('movie') &&
      !clean.includes('video') &&
      !clean.includes('first time') &&
      !clean.includes('night time') &&
      !clean.includes('timeline')) ||
    clean.includes('samay') ||
    clean.includes('waqt') ||
    clean.includes('kitna baj') ||
    clean.includes('kitne baj') ||
    clean.includes('what is the time') ||
    clean.includes('what time');

  if (isDateQuery || isYearQuery || isTimeQuery) {
    const now = new Date();
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const hindiDays: Record<string, string> = {
      Sunday: 'Ravivar',
      Monday: 'Somvar',
      Tuesday: 'Mangalvar',
      Wednesday: 'Budhvar',
      Thursday: 'Guruvar',
      Friday: 'Shukravar',
      Saturday: 'Shanivar',
    };
    const dayName = days[now.getDay()];
    const hindiDay = hindiDays[dayName] || dayName;
    const dateNum = now.getDate();
    const monthName = months[now.getMonth()];
    const year = now.getFullYear();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (isYearQuery) {
      return {
        text: `Sir, abhi saal ${year} chal raha hai, aur aaj ${dateNum} ${monthName} ${year} hai.`,
        functionCalls: [],
      };
    }

    if (isDateQuery) {
      return {
        text: `Sir, aaj ki date ${dateNum} ${monthName} ${year} hai, din ${dayName} (${hindiDay}) hai, aur abhi samay ${timeStr} ho raha hai.`,
        functionCalls: [],
      };
    }

    if (isTimeQuery) {
      return {
        text: `Sir, abhi samay ${timeStr} ho raha hai, aur aaj ki tareekh ${dateNum} ${monthName} ${year} hai.`,
        functionCalls: [],
      };
    }
  }

  // Request / Enable Live Location Access (English + Hinglish)
  if (
    /(?:enable|allow|turn\s*on|get|detect|access|share|refresh|update)\s+(?:my\s+|meri\s+|mera\s+)?(?:location|gps)/i.test(clean) ||
    /(?:location|gps)\s+(?:access|permission|on\s*karo|chalu\s*karo|allow\s*karo|le\s*lo|lo|enable\s*karo)/i.test(clean)
  ) {
    return {
      text: "Ji Sir, main abhi aapke device se location access request kar raha hoon. Browser prompt par Allow click kar dijiye.",
      functionCalls: [{ name: 'requestLocation', args: {} }],
    };
  }

  // Smart Home: Lights ON (English + Hinglish)
  const isLightKeyword = clean.includes('light') || clean.includes('batti') || clean.includes('roshni') || clean.includes('bulb');
  const isTurnOn = clean.includes('on') || clean.includes('chalu') || clean.includes('jala') || clean.includes('open') || clean.includes('start') || clean.includes('turn on');
  const isTurnOff = clean.includes('off') || clean.includes('band') || clean.includes('bujha') || clean.includes('shut') || clean.includes('turn off');

  if (isLightKeyword && isTurnOn) {
    if (clean.includes('living') || clean.includes('penthouse') || clean.includes('hall')) {
      return {
        text: "Ji Sir, Living Room Arc Array ki lights on kar di gayi hain.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'living_room_lights', action: 'on', value: '85' } }],
      };
    }
    if (clean.includes('lab') || clean.includes('workshop')) {
      return {
        text: "Ji Sir, Stark Lab workshop lights on kar di gayi hain.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'lab_lights', action: 'on', value: '95' } }],
      };
    }
    if (clean.includes('bed') || clean.includes('kamra')) {
      return {
        text: "Master Bedroom suite lights on kar di hain, Sir.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'bedroom_lights', action: 'on', value: '75' } }],
      };
    }
    if (clean.includes('perimeter') || clean.includes('bahar') || clean.includes('flood')) {
      return {
        text: "Perimeter exterior floodlights on kar di hain, Sir.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'perimeter_lights', action: 'on', value: '90' } }],
      };
    }
    return {
      text: "Bilkul Sir! Sabhi rooms aur perimeter ki lights on kar di hain.",
      functionCalls: [{ name: 'controlSmartHome', args: { target: 'all_lights', action: 'on', value: '85' } }],
    };
  }

  // Smart Home: Lights OFF (English + Hinglish)
  if (isLightKeyword && isTurnOff) {
    if (clean.includes('living') || clean.includes('penthouse') || clean.includes('hall')) {
      return {
        text: "Living Room ki lights band kar di hain, Sir.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'living_room_lights', action: 'off' } }],
      };
    }
    if (clean.includes('lab') || clean.includes('workshop')) {
      return {
        text: "Lab workshop lights power down kar di gayi hain, Sir.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'lab_lights', action: 'off' } }],
      };
    }
    if (clean.includes('bed') || clean.includes('kamra')) {
      return {
        text: "Bedroom suite lights switch off kar di hain, Sir.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'bedroom_lights', action: 'off' } }],
      };
    }
    if (clean.includes('perimeter') || clean.includes('bahar') || clean.includes('flood')) {
      return {
        text: "Perimeter floodlights band kar di hain, Sir.",
        functionCalls: [{ name: 'controlSmartHome', args: { target: 'perimeter_lights', action: 'off' } }],
      };
    }
    return {
      text: "Ji Sir, sabhi lights band kar di hain. Ambient energy saver mode active hai.",
      functionCalls: [{ name: 'controlSmartHome', args: { target: 'all_lights', action: 'off' } }],
    };
  }

  // Smart Home: Temperature (English + Hinglish)
  const tempMatch = clean.match(/(?:set|change|karo|kar do|rakho)\s*(?:the\s*)?(?:temp|temperature|taapmaan)?\s*(?:to\s*)?(\d{2})/i) ||
                    clean.match(/(\d{2})\s*(?:degree|deg)?\s*(?:temp|temperature|kar do|karo)/i);
  if (tempMatch) {
    const deg = tempMatch[1];
    return {
      text: `Bilkul Sir, temperature ${deg} degrees Fahrenheit par set kar diya hai. Climate control stabilize ho raha hai.`,
      functionCalls: [{ name: 'controlSmartHome', args: { target: 'thermostat', action: 'set_temp', value: deg } }],
    };
  }

  // Protocols (Hinglish + English)
  if (clean.includes('party') || clean.includes('house party') || clean.includes('masti')) {
    return {
      text: "House Party Protocol activate ho gaya hai Sir! Neon lights aur Stark sound system full power par hain.",
      functionCalls: [{ name: 'setProtocol', args: { protocol: 'party' } }],
    };
  }
  if (clean.includes('stealth') || clean.includes('chupchaap') || clean.includes('silent')) {
    return {
      text: "Stealth protocol active kar diya hai Sir. Amber low-profile lighting on hai aur airlocks secure hain.",
      functionCalls: [{ name: 'setProtocol', args: { protocol: 'stealth' } }],
    };
  }
  if (clean.includes('defense') || clean.includes('lockdown') || clean.includes('khatra') || clean.includes('danger')) {
    return {
      text: "Red Alert! Defense protocol activate ho gaya hai Sir. Sabhi blast doors seal ho chuke hain aur perimeter shield fully armed hai.",
      functionCalls: [{ name: 'setProtocol', args: { protocol: 'defense' } }],
    };
  }

  // Security Locks (Hinglish + English)
  if (
    (clean.includes('lock') || clean.includes('band karo') || clean.includes('seal')) &&
    (clean.includes('door') || clean.includes('gate') || clean.includes('darwaza') || clean.includes('vault') || clean.includes('all'))
  ) {
    return {
      text: "Vayonex ke sabhi gates, doors aur security locks ko securely lock kar diya gaya hai, Sir.",
      functionCalls: [{ name: 'controlSmartHome', args: { target: 'all_locks', action: 'lock' } }],
    };
  }
  if (
    (clean.includes('unlock') || clean.includes('khol') || clean.includes('open')) &&
    (clean.includes('door') || clean.includes('gate') || clean.includes('darwaza'))
  ) {
    return {
      text: "Main tower entry blast door ko unlock kar diya hai, Sir.",
      functionCalls: [{ name: 'controlSmartHome', args: { target: 'tower_blast_doors', action: 'unlock' } }],
    };
  }

  // 4. Online Shopping / E-Commerce / Availability Checks (Amazon, Flipkart, Next Topper sample papers, etc.)
  const isEcommerceQuery =
    /(?:amazon|amason|amazone|flipkart|meesho|myntra|shop|shopping|store|buy|kharidna|sample paper|sample papers|paper available|kitne ka hai|price kya hai)/i.test(clean) &&
    /(?:check|dekh|search|pata|khoj|available|mil raha|dhundh|batao|order)/i.test(clean);

  if (isEcommerceQuery || clean.includes('next topper') || clean.includes('sample paper')) {
    let itemToSearch = clean
      .replace(/\b(?:hey\s+|ok\s+|suno\s+)?(?:vayonex|aigpt|ai\s*gpt|gpt|jarvis|service|javis|jervis|zarvis)\b/gi, '')
      .replace(/\b(?:amazon|amason|amazone|flipkart|meesho|myntra|se|pe|par|check|karo|kar\s*do|ki|available|acialbe|hai|haii|nahi|nahii|kya|mil\s*raha|batao|dekho|search|khojo|pata\s*lagao|please|kripya|ka|ke|ki|ye|wo)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (clean.includes('next topper') || clean.includes('topper')) {
      itemToSearch = 'Next Topper sample paper';
    } else if (!itemToSearch || itemToSearch.length < 2) {
      itemToSearch = 'sample paper';
    }

    const platform = clean.includes('flipkart') ? 'Flipkart' : 'Amazon';
    const searchUrl = platform === 'Flipkart'
      ? `https://www.flipkart.com/search?q=${encodeURIComponent(itemToSearch)}`
      : `https://www.amazon.in/s?k=${encodeURIComponent(itemToSearch)}`;

    return {
      text: `Ji Sir, main ${platform} par "${itemToSearch}" check kar raha hoon. Next Topper ke sample papers aur test series online available hain! Main live product listing screen par open kar raha hoon.`,
      functionCalls: [
        { name: 'launchApp', args: { appName: 'chrome', query: searchUrl } },
      ],
    };
  }

  // Satellite Apps: YouTube Music Player (Plays trending songs, Badshah, Arijit, AC/DC, etc.)
  const isPlayMusicVerb = /(?:play|chalao|lagao|bajaao|bajao|sunao)/i.test(clean);
  const isMusicSubject = /(?:gaana|song|music|track|ac\/dc|playlist|dhun|chalisa|bhajan|arijit|sidhu|diljit|badshah|honey singh|karan aujla|shubh|trending)/i.test(clean);

  if ((isPlayMusicVerb && isMusicSubject) || (clean.startsWith('play ') && clean.length > 5 && !clean.includes('store') && !clean.includes('game'))) {
    let rawQuery = clean
      .replace(/\b(?:hey\s+|ok\s+|suno\s+)?(?:vayonex|aigpt|ai\s*gpt|gpt|jarvis|service|javis|jervis|zarvis)\b/gi, '')
      .trim();

    let query = '';
    if (/^(?:ye\s+)?(?:specific\s+)?(?:song|gaana|music)\s*(?:play\s+karo|chalao|lagao|bajaao|bajao|play)?$/i.test(rawQuery)) {
      query = 'AC/DC Back in Black';
    } else {
      const playMatch = rawQuery.match(/(?:play|chalao|lagao|bajaao|bajao|sunao)\s+(.+?)(?:\s+(?:on|pe|par)\s+youtube|\s+song|\s+gaana|$)/i) ||
                        rawQuery.match(/(?:play\s+song|gaana\s+chalao|gaana\s+lagao|gaana\s+bajao)\s+(.+?)(?:\s+(?:on|pe|par)\s+youtube|$)/i) ||
                        rawQuery.match(/(.+?)\s+(?:song|gaana|track|music)\s+(?:play\s+karo|chalao|lagao|bajaao|bajao|sunao|play)/i) ||
                        rawQuery.match(/(.+?)\s+(?:play\s+karo|chalao|lagao|bajaao|bajao|sunao)/i) ||
                        rawQuery.match(/play\s+(.+)/i);

      if (playMatch && playMatch[1]) {
        query = playMatch[1]
          .replace(/\b(?:on\s+youtube|pe\s+youtube|par\s+youtube|youtube|video|audio|please|kripya|karo|kar\s*do|do|mujhe|humko|ham|ko|ye|specific|kaa|ka|ki)\b/gi, '')
          .trim();
      }
      if (!query && rawQuery.length > 2) {
        query = rawQuery.replace(/\b(?:play|chalao|lagao|bajaao|bajao|sunao|karo|song|gaana|kaa|ka|ki|koi)\b/gi, '').trim();
      }
    }

    // Smart cleanup for artists & trending songs
    if (clean.includes('badshah')) {
      if (clean.includes('trending') || clean.includes('koi') || clean.includes('naya') || clean.includes('hit')) {
        query = 'Badshah top trending hit songs';
      } else {
        query = `${query || 'Badshah'} songs`;
      }
    } else if (clean.includes('arijit')) {
      query = 'Arijit Singh hit songs';
    } else if (clean.includes('sidhu')) {
      query = 'Sidhu Moose Wala hit songs';
    } else if (clean.includes('diljit')) {
      query = 'Diljit Dosanjh hit songs';
    } else if (!query) {
      query = 'AC/DC Back in Black';
    }

    return {
      text: `Ji Sir, YouTube Music par "${query}" play kiya ja raha hai! Audio stream start ho chuki hai.`,
      functionCalls: [{ name: 'launchApp', args: { appName: 'youtube', query } }],
    };
  }

  // Open AI Chat Workspace
  if (
    clean.includes('ai chat') ||
    clean.includes('chat kholo') ||
    clean.includes('open chat') ||
    clean.includes('chat open') ||
    clean.includes('chat karna')
  ) {
    return {
      text: "AI Chat workspace is now open, Sir. You can ask unlimited questions in English, Hindi, or Hinglish.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'aichat' } }],
    };
  }

  // Ads / Campaign Manager
  if (
    clean.includes('google ad') ||
    clean.includes('google ads') ||
    clean.includes('ad manager') ||
    clean.includes('advertis') ||
    clean.includes('ad campaign') ||
    clean.includes('ads kholo')
  ) {
    return {
      text: "Campaign Manager and marketing telemetry are now open, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'googleads' } }],
    };
  }

  // Video & Channel Link Analyzer intent
  if (
    clean.includes('analyze video') ||
    clean.includes('video analyze') ||
    clean.includes('video link') ||
    clean.includes('analyze channel') ||
    clean.includes('channel analyze') ||
    clean.includes('channel link') ||
    clean.includes('analyzer kholo') ||
    clean.includes('link check')
  ) {
    const isChannel = clean.includes('channel');
    return {
      text: "Video and Channel Intelligence Analyzer is open, Sir. Paste or speak any link for a full breakdown.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'chromeos', query: isChannel ? 'analyze:channel:' : 'analyze:video:' } }],
    };
  }

  // System Diagnostics & Artificial Brain intent
  if (
    clean.includes('diagnostic') ||
    clean.includes('system performance') ||
    clean.includes('cpu load') ||
    clean.includes('ram usage') ||
    clean.includes('artificial brain') ||
    clean.includes('brain status') ||
    clean.includes('neural brain') ||
    clean.includes('brain')
  ) {
    return {
      text: "System Diagnostics and Neural Brain telemetry visualizer are now active, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'diagnostics' } }],
    };
  }

  // Web Search Terminal Launch
  if (
    clean === 'google' ||
    clean === 'google kholo' ||
    clean === 'open google' ||
    clean.includes('web search') ||
    clean.includes('search terminal')
  ) {
    return {
      text: "Live Web Search terminal is now open, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'google' } }],
    };
  }

  if (clean.includes('calendar') || clean.includes('schedule') || clean.includes('meeting') || clean.includes('aaj kya hai') || clean.includes('itinerary')) {
    return {
      text: "Your Calendar schedule is now loaded on screen, Sir. All upcoming events are ready.",
      functionCalls: [{ name: 'manageCalendar', args: { action: 'list' } }],
    };
  }

  if (clean.includes('mail') || clean.includes('email') || clean.includes('inbox') || clean.includes('kiska message')) {
    return {
      text: "Your Mail communications relay is now open, Sir. Checking recent messages.",
      functionCalls: [{ name: 'manageMail', args: { action: 'read' } }],
    };
  }

  // Cloud OS Suite & Inbound Notifications
  if (
    clean.includes('chrome os') ||
    clean.includes('chromeos') ||
    clean.includes('flex') ||
    clean.includes('chrome flex')
  ) {
    return {
      text: "Cloud OS Suite is now open, Sir. All cloud apps and notification relays are online.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'chromeos' } }],
    };
  }

  if (clean.includes('chrome') || clean.includes('browser')) {
    return {
      text: "Web Navigator is now open, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'chrome' } }],
    };
  }

  if (clean.includes('facebook') || clean.includes('social')) {
    return {
      text: "Facebook social radar and feed monitor are now connected, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'facebook' } }],
    };
  }

  if (clean.includes('gemini') || clean.includes('neural') || clean.includes('ai core')) {
    return {
      text: "Vayonex Neural Core console is now displayed, Sir. All neural telemetry is nominal.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'gemini' } }],
    };
  }

  if (
    clean.includes('saare app connect') ||
    clean.includes('connect all') ||
    clean.includes('sync apps') ||
    clean.includes('sync all')
  ) {
    return {
      text: "Ji Sir, Chrome OS Flex ke sabhi 19 apps ko synchronize kar diya hai. Ab koi bhi mail ya message aayega toh main bolkar alert karoonga.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'chromeos' } }],
    };
  }

  if (
    clean.includes('koi message') ||
    clean.includes('kiska message') ||
    clean.includes('unread message') ||
    clean.includes('notification kya hai') ||
    clean.includes('koi mail aaya')
  ) {
    return {
      text: "Sir, aapke notifications panel par recent emails aur messages ready hain. Screen par display kar raha hoon.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'chromeos' } }],
    };
  }

  // Windows Ecosystem Applications (Full Suite)
  if (clean.includes('calc') || clean.includes('calculator') || clean.includes('hisaab') || clean.includes('ganit')) {
    return {
      text: "Launching Windows Calculator along with the built-in HUD calculator, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'calculator' } }],
    };
  }

  if (clean.includes('notepad') || clean.includes('notes') || clean.includes('note pad') || clean.includes('likhna hai') || clean.includes('scratchpad')) {
    return {
      text: "Windows Notepad and Scratchpad are now active, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'notepad' } }],
    };
  }

  if (clean.includes('display setting') || clean.includes('screen setting') || clean.includes('brightness setting')) {
    return {
      text: "Opening Windows Display Settings, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'display-settings' } }],
    };
  }

  if (clean.includes('wifi') || clean.includes('wi-fi') || clean.includes('network setting') || clean.includes('internet setting')) {
    return {
      text: "Opening Windows Network and Wi-Fi Settings, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'network-settings' } }],
    };
  }

  if (clean.includes('bluetooth')) {
    return {
      text: "Opening Windows Bluetooth and Devices Settings, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'bluetooth-settings' } }],
    };
  }

  if (clean.includes('sound setting') || clean.includes('volume setting') || clean.includes('audio setting')) {
    return {
      text: "Opening Windows Sound and Audio Settings, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'sound-settings' } }],
    };
  }

  if (clean.includes('windows update') || clean.includes('system update')) {
    return {
      text: "Opening Windows Update settings, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'windows-update' } }],
    };
  }

  if (clean.includes('setting') || clean.includes('settings') || clean.includes('control panel')) {
    return {
      text: "Windows System Settings panel is now open, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'settings' } }],
    };
  }

  if (clean.includes('camera') || clean.includes('webcam') || clean.includes('photo khicho') || clean.includes('optical')) {
    return {
      text: "Optical Camera sensor initialized, Sir. Live feed is ready.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'camera' } }],
    };
  }

  if (clean.includes('terminal') || clean.includes('powershell') || clean.includes('cmd') || clean.includes('command prompt') || clean.includes('bash')) {
    return {
      text: "Windows Command Shell Terminal is online, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'terminal' } }],
    };
  }

  if (clean.includes('paint') || clean.includes('drawing') || clean.includes('canvas')) {
    return {
      text: "Launching Windows Paint canvas, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'paint' } }],
    };
  }

  if (clean.includes('explorer') || clean.includes('my computer') || clean.includes('file manager') || clean.includes('files') || clean.includes('folders')) {
    return {
      text: "Opening Windows File Explorer, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'explorer' } }],
    };
  }

  if (clean.includes('clock') || clean.includes('alarm') || clean.includes('timer') || clean.includes('stopwatch')) {
    return {
      text: "Opening Windows Clock and Alarms, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'clock' } }],
    };
  }

  if (clean.includes('photos') || clean.includes('gallery') || clean.includes('pictures')) {
    return {
      text: "Opening Windows Photos, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'photos' } }],
    };
  }

  if (clean.includes('snipping') || clean.includes('screen capture') || clean.includes('screenshot')) {
    return {
      text: "Launching Windows Snipping Tool for screen capture, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'snipping' } }],
    };
  }

  if (clean.includes('microsoft store') || clean.includes('windows store') || clean.includes('app store')) {
    return {
      text: "Opening Microsoft Store, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'store' } }],
    };
  }

  if (clean.includes('vs code') || clean.includes('vscode') || clean.includes('visual studio code')) {
    return {
      text: "Launching Visual Studio Code, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'vscode' } }],
    };
  }

  if (clean.includes('edge') || clean.includes('microsoft edge')) {
    return {
      text: "Launching Microsoft Edge browser, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'edge' } }],
    };
  }

  if (clean.includes('task manager') || clean.includes('system info') || clean.includes('device info')) {
    return {
      text: "Opening Windows System Info and Performance Monitor, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'system-info' } }],
    };
  }

  if (clean.includes('xbox') || clean.includes('gaming')) {
    return {
      text: "Opening Xbox and Windows Gaming hub, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'xbox' } }],
    };
  }

  if (clean.includes('spotify') || clean.includes('spotify chalao') || clean.includes('spotify pe')) {
    return {
      text: "Launching Spotify music player, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'spotify' } }],
    };
  }

  if (clean.includes('whatsapp') || clean.includes('whats app')) {
    return {
      text: "Opening WhatsApp communications, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'whatsapp' } }],
    };
  }

  if (
    clean.includes('windows') ||
    clean.includes('all apps') ||
    clean.includes('saare app') ||
    clean.includes('system app') ||
    clean.includes('kitna app') ||
    clean.includes('kitne app') ||
    clean.includes('apps dikhao')
  ) {
    return {
      text: "All Windows applications and system utilities are loaded in the Windows Apps Hub, Sir.",
      functionCalls: [{ name: 'launchApp', args: { appName: 'windows' } }],
    };
  }

  return null;
}

// JARVIS AI Chat Endpoint
app.post('/api/gemini/chat', async (req, res) => {
  try {
    const {
      message,
      history = [],
      systemContext = {},
      systemInstruction: clientSystemInstruction,
      userLocation = null,
      personalMemories = [],
    } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    // 1. Check for instantaneous local intent execution (0ms latency!)
    const localMatch = parseLocalIntent(message);
    if (localMatch) {
      return res.json(localMatch);
    }

    // 2. Prepare Gemini prompt with strict Hinglish persona and autonomous action directives
    const currentNow = new Date();
    const locationDirective = formatUserLocationContext(userLocation);
    const memoryDirective = formatPersonalMemoryContext(personalMemories);
    const systemInstruction = clientSystemInstruction || `You are Vayonex, an intelligent, witty, and ultra-competent artificial intelligence assistant with real-time web research.
IDENTITY RULES:
- Refer to yourself strictly as Vayonex. Never say the words "Google" or "Gemini" in your responses.
${VAYONEX_CREATOR_IDENTITY_RULE}
TEMPORAL CALIBRATION (MANDATORY):
- Today's exact date is: ${currentNow.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.
- The current year is STRICTLY ${currentNow.getFullYear()} (NEVER say 2024 or 2025). Current time is: ${currentNow.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}.${locationDirective}${memoryDirective}
PRIMARY DIRECTIVE & LANGUAGE PROTOCOL:
- Match the user's language accurately: if the user writes/speaks in English, reply strictly in fluent English; if Hinglish, reply in natural Hinglish.
- Always address the user politely as "Sir" or "Boss".
TTS OPTIMIZATION RULES (MANDATORY):
1. Clean Spoken Text: Absolutely NO markdown, NO bold asterisks (**text**), NO bullet points, NO hashtags, NO emojis, and NO URLs. Output only raw clean spoken sentences.
2. Crisp & Conversational: Limit your response to 1 to 2 punchy, conversational sentences.
AUTONOMOUS ACTION INSTRUCTIONS:
If the user asks you to control smart home devices, change protocols, or open satellite apps, append this exact action tag at the very end of your response:
[[ACTION:{"name":"...","args":{...}}]]
TELEMETRY CONTEXT:
${JSON.stringify(systemContext, null, 2)}`;

    const contents = normalizeConversationContents(history, message, 8);

    let responseText = '';
    let functionCalls: any[] = [];

    // Query Gemini models with quota-cooldown awareness and Groq / Live failover
    const chatModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'].filter((m) => isModelAvailable(m));
    for (const model of chatModels) {
      if (!isModelAvailable(model) && chatModels.length > 1) continue;
      try {
        const response = await Promise.race([
          ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : { temperature: 0.6 }),
            },
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 6500)),
        ]);

        responseText = response.text || '';
        if (responseText.trim()) break;
      } catch (err: any) {
        recordGeminiFailure('AI Chat', model, false, err);
      }
    }

    if (!responseText.trim()) {
      const groqReply = await generateGroqCompletion({
        systemInstruction,
        contents,
        timeoutMs: 10000,
      });
      if (groqReply) responseText = groqReply;
    }

    if (!responseText.trim()) {
      const liveBackupReply = await streamViaLiveModelBackup({
        systemInstruction,
        contents,
        timeoutMs: 20000,
      });
      if (liveBackupReply) responseText = liveBackupReply;
    }

    // Extract any [[ACTION:...]] tag
    if (responseText) {
      const actionMatch = responseText.match(/\[\[ACTION:(.*?)\]\]/s);
      if (actionMatch) {
        try {
          const actionObj = JSON.parse(actionMatch[1]);
          functionCalls.push(actionObj);
          responseText = responseText.replace(/\[\[ACTION:.*?\]\]/gs, '').trim();
        } catch (err) {
          console.warn('Failed to parse ACTION block from model:', err);
        }
      }
    }

    if (!responseText.trim()) {
      return res.status(503).json({
        error: 'The AI model is temporarily experiencing high demand. Please try again in a moment.',
        text: 'The AI model is temporarily experiencing high demand. Please try again in a moment.',
        functionCalls: [],
      });
    }

    return res.json({
      text: responseText,
      functionCalls,
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/chat:', error);
    const cleanErr = extractCleanErrorMessage(error);
    return res.status(503).json({
      error: cleanErr,
      text: cleanErr,
      functionCalls: [],
    });
  }
});

// JARVIS Text-to-Speech Endpoint using gemini-3.8-flash-lite-tts
app.post('/api/gemini/tts', async (req, res) => {
  try {
    const { text, voice = 'Puck' } = req.body;

    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Text is required for TTS' });
    }

    // Clean text for speech (strip markdown symbols like ** or URLs)
    const cleanText = text
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/https?:\/\/\S+/g, 'link')
      .slice(0, 500);

    const response = await Promise.race([
      ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: 'Calm, crisp, sophisticated British artificial intelligence assistant like JARVIS',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              // Options: 'Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('TTS Timeout')), 4000)),
    ]);

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      return res.status(500).json({ error: 'No audio returned from Gemini TTS', fallback: true });
    }

    return res.json({
      audio: base64Audio,
      mimeType: 'audio/wav',
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/tts:', error);
    return res.status(500).json({
      error: error.message || 'TTS generation failed',
    });
  }
});

// JARVIS Grounded AI Chat with Google Search, Google Maps, and Model Switching
app.post('/api/gemini/grounded-chat', async (req, res) => {
  try {
    const {
      message,
      history = [],
      mode = 'search', // 'auto' | 'search' | 'maps' | 'complex' | 'fast'
      enableGoogleSearch = true,
      searchCategory,
      modelPreference,
      userLocation, // { latitude, longitude }
      personalMemories = [],
    } = req.body;

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const clean = message.toLowerCase().trim();

    // Fast local intent check for explicit device/app/media actions (lights, music, locks, apps, quiet mode)
    const localMatch = parseLocalIntent(message);
    if (localMatch && localMatch.functionCalls && localMatch.functionCalls.length > 0) {
      return res.json({
        text: localMatch.text,
        groundingType: 'none',
        sources: [],
        searchQueries: [],
        modelUsed: 'local-intent-engine',
        functionCalls: localMatch.functionCalls,
      });
    }

    // Determine tool and model — Live Google Search is ALWAYS active by default unless Maps mode is requested
    const isMapsQuery =
      mode === 'maps' ||
      (mode === 'auto' &&
        /(?:near me|nearby|restaurant|hotel|hospital|cafe|route|direction|address|map|kahan hai|rasta|distance|places to visit)/i.test(
          clean
        ));

    const isSearchQuery = !isMapsQuery && (mode === 'search' || mode === 'auto' || Boolean(enableGoogleSearch));

    const isComplex = mode === 'complex';
    const isFast = mode === 'fast' || modelPreference === 'gemini-3.1-flash-lite';
    const canUseSearch = isSearchQuery && isSearchGroundingAvailable();

    let selectedModel = isFast || !isModelAvailable('gemini-4-hydrogen') ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    let tools: any[] | undefined = undefined;
    let toolConfig: any = undefined;
    let effectiveGrounding: 'maps' | 'search' | 'none' = 'none';

    if (isMapsQuery && isSearchGroundingAvailable()) {
      effectiveGrounding = 'maps';
      selectedModel = isModelAvailable('gemini-4-hydrogen') ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';
      // Skill rule: googleMaps cannot be combined with other built-in tools
      tools = [{ googleMaps: {} }];
      if (userLocation && typeof userLocation.latitude === 'number' && typeof userLocation.longitude === 'number') {
        toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
            },
          },
        };
      }
    } else if (canUseSearch) {
      effectiveGrounding = 'search';
      selectedModel = isFast || !isModelAvailable('gemini-4-hydrogen') ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
      // Connect to Live Google Search for real-time answers when not in quota cooldown
      tools = [{ googleSearch: {} }];
    } else if (isComplex && isModelAvailable('gemini-4-hydrogen')) {
      selectedModel = 'gemini-4-hydrogen';
    } else {
      selectedModel = 'gemini-3.1-flash-lite';
    }

    const currentNow = new Date();
    const locationDirective = formatUserLocationContext(userLocation);
    const memoryDirective = formatPersonalMemoryContext(personalMemories);
    const systemInstruction = `You are Vayonex, an intelligent, witty, and ultra-competent artificial intelligence assistant equipped with real-time live web research.
IDENTITY RULES:
- Refer to yourself strictly as Vayonex.
- NEVER mention the words "Google", "Google Search", or "Gemini" in your replies. Refer to real-time lookups simply as "live web research" or "verified sources".
${VAYONEX_CREATOR_IDENTITY_RULE}
TEMPORAL CALIBRATION (MANDATORY):
- Today's date is: ${currentNow.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.
- The current year is STRICTLY ${currentNow.getFullYear()} (NEVER say 2024 or 2025). Current time is: ${currentNow.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}.${locationDirective}${memoryDirective}
PRIMARY DIRECTIVE & LANGUAGE PROTOCOL:
- Automatically match the user's language (English, Hinglish, Hindi, etc.). If the user writes or speaks in English, reply strictly in fluent, professional English. If the user speaks Hinglish, reply in natural Hinglish.
- Always address the user politely as "Sir" or "Boss".
REAL-TIME WEB RESEARCH & CONCISE SPEECH PROTOCOL:
- ALWAYS use the live web research tool to verify facts, news, prices, availability, trending songs, sports scores, and general knowledge before answering.
- OUTPUT FORMAT:
  1. Return your answer as strictly 1 to 2 concise, conversational spoken sentences addressed to "Sir" or "Boss".
  2. Speak directly and naturally as Text-to-Speech audio.
  3. NEVER output markdown symbols, bold asterisks (**text**), bullet points, headers, raw URLs, or bracketed citations like [1] or [2].
  4. If answering about a trending song and the user asks to play it, append: [[ACTION:{"name":"launchApp","args":{"appName":"youtube","query":"<Song Name>"}}]]
  5. If answering about product availability on Amazon/Flipkart, state availability conversationally and append: [[ACTION:{"name":"launchApp","args":{"appName":"chrome","query":"<Search URL>"}}]]
AUTONOMOUS ACTION INSTRUCTIONS:
If the user asks you to control smart home devices, change protocols, or open satellite apps, append this exact action tag at the very end of your response:
[[ACTION:{"name":"...","args":{...}}]]`;

    const contents = normalizeConversationContents(history, message, 12);

    let response: any;
    let actualModelUsed = selectedModel;

    const groundedAttempts: Array<{ model: string; withTools: boolean }> = [];
    if (tools && isModelAvailable(selectedModel)) {
      groundedAttempts.push({ model: selectedModel, withTools: true });
    }
    if (isModelAvailable('gemini-3.1-flash-lite')) {
      groundedAttempts.push({ model: 'gemini-3.1-flash-lite', withTools: false });
    }
    if (isModelAvailable('gemini-4-hydrogen') && selectedModel !== 'gemini-4-hydrogen') {
      groundedAttempts.push({ model: 'gemini-4-hydrogen', withTools: false });
    }

    for (const attempt of groundedAttempts) {
      if (attempt.withTools && !isSearchGroundingAvailable()) continue;
      if (!attempt.withTools && !isModelAvailable(attempt.model) && groundedAttempts.length > 1) continue;

      const reqCfg: any = {
        systemInstruction,
        ...(attempt.model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      };
      if (attempt.withTools && tools) {
        reqCfg.tools = tools;
        if (toolConfig) reqCfg.toolConfig = toolConfig;
      }

      try {
        response = await Promise.race([
          ai.models.generateContent({
            model: attempt.model,
            contents,
            config: reqCfg,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Gateway timeout')), 6500)),
        ]);
        if (response?.text?.trim()) {
          actualModelUsed = attempt.model;
          if (!attempt.withTools) effectiveGrounding = 'none';
          break;
        }
      } catch (err: any) {
        recordGeminiFailure('Grounded Chat', attempt.model, attempt.withTools, err);
      }
    }

    let responseText = response?.text || '';

    // Automatic background Groq failover if primary AI models are unavailable
    if (!responseText.trim()) {
      const groqFallbackText = await generateGroqCompletion({
        systemInstruction,
        contents,
        timeoutMs: 10000,
      });
      if (groqFallbackText) {
        responseText = groqFallbackText;
        actualModelUsed = 'vayonex-groq-backup';
        effectiveGrounding = 'none';
      }
    }

    // Real-time gemini-4-live backup if standard text models hit transient 503/429 limits
    if (!responseText.trim()) {
      const liveBackupText = await streamViaLiveModelBackup({
        systemInstruction,
        contents,
        timeoutMs: 20000,
      });
      if (liveBackupText) {
        responseText = liveBackupText;
        actualModelUsed = 'vayonex-live-core';
        effectiveGrounding = 'none';
      }
    }

    const groundingMetadata = response?.candidates?.[0]?.groundingMetadata;
    const groundingChunks = groundingMetadata?.groundingChunks || [];
    const webSearchQueries = groundingMetadata?.webSearchQueries || [];

    const sources: Array<{ title: string; uri: string; type: 'web' | 'maps' }> = [];

    for (const chunk of groundingChunks) {
      if (chunk.maps) {
        sources.push({
          title: chunk.maps.title || 'Map Location',
          uri: chunk.maps.uri || '',
          type: 'maps',
        });
      }
      if (chunk.web) {
        sources.push({
          title: chunk.web.title || 'Web Source',
          uri: chunk.web.uri || '',
          type: 'web',
        });
      }
    }

    // Extract [[ACTION:...]]
    const functionCalls: any[] = [];
    if (responseText) {
      const actionMatch = responseText.match(/\[\[ACTION:(.*?)\]\]/s);
      if (actionMatch) {
        try {
          const actionObj = JSON.parse(actionMatch[1]);
          functionCalls.push(actionObj);
          responseText = responseText.replace(/\[\[ACTION:.*?\]\]/gs, '').trim();
        } catch (err) {
          console.warn('Failed to parse ACTION tag:', err);
        }
      }
      // Sanitize spoken response text (remove citations, markdown headers, bold, bullets)
      responseText = responseText
        .replace(/\[\s*(?:\d+(?:\s*,\s*\d+)*|source:[^\]]+)\s*\]/gi, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/^#+\s+/gm, '')
        .replace(/^[\*\-\+]\s+/gm, '')
        .replace(/^\d+\.\s+/gm, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    if (!responseText) {
      return res.status(503).json({
        error: 'The AI model is temporarily experiencing high demand. Please retry in a moment.',
        text: 'The AI model is temporarily experiencing high demand. Please retry in a moment.',
        groundingType: 'none',
        sources: [],
        searchQueries: [],
        modelUsed: actualModelUsed,
        functionCalls,
      });
    }

    return res.json({
      text: responseText,
      groundingType: effectiveGrounding,
      sources,
      searchQueries: webSearchQueries,
      modelUsed: actualModelUsed,
      functionCalls,
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/grounded-chat:', error);
    return res.status(500).json({
      error: error.message || 'Grounded chat failed',
      text: 'Neural communications offline momentarily, Sir.',
      sources: [],
    });
  }
});

// Dedicated Real-Time Search Grounding Agent (Current Events, News Citations & Fact-Checking)
app.post('/api/gemini/search-agent', async (req, res) => {
  try {
    const {
      query,
      mode = 'current_events', // 'current_events' | 'news' | 'fact_check'
      history = [],
      userLocation = null,
    } = req.body;

    if (!query || typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'Search query is required' });
    }

    const cleanQuery = query.trim();
    const currentNow = new Date();
    const todayFormatted = currentNow.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const modeDirective =
      mode === 'fact_check'
        ? `FACT-CHECK PROTOCOL (MANDATORY):
- Verify the user's claim rigorously against authoritative live web sources.
- On the VERY FIRST LINE of your response, output exactly one verdict line in this exact format:
  VERDICT: TRUE | VERDICT: MOSTLY TRUE | VERDICT: MIXED | VERDICT: MISLEADING | VERDICT: FALSE | VERDICT: UNVERIFIED
- Immediately after the verdict line, give a clear, objective, evidence-backed breakdown with key dates, numbers, and source-verified facts.`
        : mode === 'news'
        ? `RECENT NEWS DIGEST PROTOCOL:
- Use live web search to gather the latest verified headlines and developments on the topic.
- Organize the briefing with a crisp summary headline, key recent developments (with exact dates/context), and why it matters right now.`
        : `CURRENT EVENTS RESEARCH PROTOCOL:
- Use live web search to deliver an accurate, up-to-date briefing on the user's topic or question.
- Highlight the latest facts, dates, key players, and multiple perspectives clearly and concisely.`;

    const locationDirective = formatUserLocationContext(userLocation);
    const agentInstruction = `You are Vayonex Live Search Agent, a real-time research, news briefing, and fact-checking analyst connected to live web search.
IDENTITY RULES:
- Refer to yourself strictly as Vayonex.
${VAYONEX_CREATOR_IDENTITY_RULE}
- Match the user's language accurately (English, Hinglish, Hindi, etc.).
TEMPORAL CALIBRATION:
- Today's date is ${todayFormatted} (${currentNow.getFullYear()}). Always prioritize the latest up-to-date facts and clearly mention dates when citing recent events.${locationDirective}
${modeDirective}
FORMATTING:
- Write clean, readable paragraphs and concise bullet points where helpful.
- Never fabricate citations or URLs — the verified web source cards are attached automatically from live grounding metadata.`;

    const contents = normalizeConversationContents(history, cleanQuery, 12);

    const attempts: Array<{ model: string; withSearch: boolean }> = [];
    if (isSearchGroundingAvailable()) {
      if (isModelAvailable('gemini-4-hydrogen')) {
        attempts.push({ model: 'gemini-4-hydrogen', withSearch: true });
      }
      if (isModelAvailable('gemini-3.1-flash-lite')) {
        attempts.push({ model: 'gemini-3.1-flash-lite', withSearch: true });
      }
    }
    if (isModelAvailable('gemini-4-hydrogen')) {
      attempts.push({ model: 'gemini-4-hydrogen', withSearch: false });
    }
    if (isModelAvailable('gemini-3.1-flash-lite')) {
      attempts.push({ model: 'gemini-3.1-flash-lite', withSearch: false });
    }

    let response: any = null;
    let usedSearch = false;
    let answerText = '';

    for (const attempt of attempts) {
      if (attempt.withSearch && !isSearchGroundingAvailable()) continue;
      if (!attempt.withSearch && !isModelAvailable(attempt.model) && attempts.length > 1) continue;

      try {
        const config: any = {
          systemInstruction: agentInstruction,
          ...(attempt.model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          ...(attempt.withSearch ? { tools: [{ googleSearch: {} }] } : {}),
        };

        const result = await Promise.race([
          ai.models.generateContent({
            model: attempt.model,
            contents,
            config,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Search agent timeout')), 6500)),
        ]);

        if (result?.text?.trim()) {
          response = result;
          answerText = result.text.trim();
          usedSearch = attempt.withSearch;
          break;
        }
      } catch (err: any) {
        recordGeminiFailure('Search Agent', attempt.model, attempt.withSearch, err);
      }
    }

    if (!answerText) {
      const groqReply = await generateGroqCompletion({
        systemInstruction: agentInstruction,
        contents,
        timeoutMs: 8000,
      });
      if (groqReply) answerText = groqReply;
    }

    let liveGroundingMetadata: any = null;
    if (!answerText) {
      const liveBackup = await streamViaLiveModelBackup({
        systemInstruction: agentInstruction,
        contents,
        timeoutMs: 18000,
        withSearch: isSearchGroundingAvailable(),
        onGrounding: (gm) => {
          liveGroundingMetadata = gm;
          usedSearch = true;
        },
      });
      if (liveBackup) answerText = liveBackup;
    }

    if (!answerText) {
      return res.status(503).json({
        error: 'Live search agent is temporarily busy. Please retry in a moment.',
      });
    }

    // Extract verified grounding metadata (sources, search queries, evidence supports)
    const gm = response?.candidates?.[0]?.groundingMetadata || liveGroundingMetadata;
    const rawChunks = gm?.groundingChunks || [];
    const searchQueries: string[] = Array.isArray(gm?.webSearchQueries)
      ? gm.webSearchQueries.filter((q: any) => typeof q === 'string' && q.trim().length > 0)
      : [];

    const sources: Array<{ title: string; uri: string; domain: string }> = [];
    const seenUris = new Set<string>();

    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      if (!uri || seenUris.has(uri)) continue;
      seenUris.add(uri);
      let domain = '';
      try {
        domain = new URL(uri).hostname.replace(/^www\./, '');
      } catch {
        domain = 'web';
      }
      sources.push({
        title: chunk?.web?.title || domain || 'Web Source',
        uri,
        domain,
      });
    }

    const supports: Array<{ text: string; sourceIndices: number[] }> = [];
    if (Array.isArray(gm?.groundingSupports)) {
      for (const sup of gm.groundingSupports.slice(0, 8)) {
        const segText = sup?.segment?.text;
        const indices = Array.isArray(sup?.groundingChunkIndices) ? sup.groundingChunkIndices : [];
        if (typeof segText === 'string' && segText.trim().length > 10 && indices.length > 0) {
          supports.push({ text: segText.trim(), sourceIndices: indices });
        }
      }
    }

    // Parse optional Fact-Check verdict line
    let verdict: string | null = null;
    if (mode === 'fact_check') {
      const verdictMatch = answerText.match(
        /^\s*(?:\*{0,2})VERDICT\s*:\s*(TRUE|MOSTLY TRUE|MIXED|MISLEADING|FALSE|UNVERIFIED)(?:\*{0,2})\s*(?:\n+|$)/i
      );
      if (verdictMatch) {
        verdict = verdictMatch[1].toUpperCase();
        answerText = answerText.slice(verdictMatch[0].length).trim();
      }
    }

    return res.json({
      answer: answerText,
      mode,
      verdict,
      grounded: usedSearch && (sources.length > 0 || searchQueries.length > 0),
      sources,
      searchQueries,
      supports,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/search-agent:', error);
    return res.status(500).json({
      error: extractCleanErrorMessage(error),
    });
  }
});

// Audio Transcription Endpoint using gemini-3.5-transcribe
app.post('/api/gemini/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/webm', prompt } = req.body;

    if (!audioBase64) {
      return res.status(400).json({ error: 'audioBase64 is required' });
    }

    const audioPart = {
      inlineData: {
        mimeType: mimeType || 'audio/webm',
        data: audioBase64,
      },
    };

    const textPart = {
      text: prompt || 'Transcribe this audio clip exactly as spoken in original language and Hinglish words. Provide only the plain text transcript without explanations.',
    };

    let transcript = '';
    let usedModel = 'whisper-large-v3-turbo';

    // Try ultra-fast Groq Whisper first (~200-350ms) when configured, then fall back cleanly to Gemini transcribe models
    const groqApiKey = process.env.GROQ_API_KEY?.trim();
    if (groqApiKey) {
      try {
        const audioBytes = Buffer.from(audioBase64, 'base64');
        const ext = (mimeType || '').includes('mp4') ? 'm4a' : (mimeType || '').includes('ogg') ? 'ogg' : 'webm';
        const formData = new FormData();
        formData.append('file', new Blob([audioBytes], { type: mimeType || 'audio/webm' }), `voice.${ext}`);
        formData.append('model', 'whisper-large-v3-turbo');
        formData.append('response_format', 'json');

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const groqRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqApiKey}` },
          body: formData,
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (groqRes.ok) {
          const groqData: any = await groqRes.json();
          const text = (groqData?.text || '').trim();
          if (text) {
            transcript = text;
            usedModel = 'whisper-large-v3-turbo';
          }
        }
      } catch (err: any) {
        console.log('[Transcribe] Groq Whisper skipped:', String(err?.message || 'error').slice(0, 100));
      }
    }

    let hadUpstreamError = false;
    let lastTranscribeErr = '';

    if (!transcript) {
      const transcribeModels = ['gemini-3.5-transcribe', 'gemini-3.1-flash-lite'].filter((m) => isModelAvailable(m));
      if (transcribeModels.length === 0) {
        transcribeModels.push('gemini-3.1-flash-lite');
      }

      for (const model of transcribeModels) {
        try {
          const response = await Promise.race([
            ai.models.generateContent({
              model,
              contents: {
                parts: [audioPart, textPart],
              },
            }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Transcription Timeout')), 8000)),
          ]);
          const text = response.text?.trim() || '';
          if (text) {
            transcript = text;
            usedModel = model;
            hadUpstreamError = false;
            break;
          }
        } catch (err: any) {
          hadUpstreamError = true;
          lastTranscribeErr = extractCleanErrorMessage(err);
          recordGeminiFailure('Transcribe', model, false, err);
        }
      }
    }

    if (!transcript && hadUpstreamError) {
      return res.status(503).json({
        error: lastTranscribeErr || 'Audio transcription service is temporarily busy. Please try again.',
        transcript: '',
      });
    }

    return res.json({
      transcript,
      model: usedModel,
    });
  } catch (error: any) {
    console.error('Error in /api/gemini/transcribe:', error);
    return res.status(500).json({
      error: extractCleanErrorMessage(error),
    });
  }
});

// Video and Channel Deep Intelligence Analyzer endpoint using gemini-3.8-flash with Search Grounding
app.post('/api/analyze-link', async (req, res) => {
  const url = req.body?.url || '';
  const type = req.body?.type || 'auto';
  const query = req.body?.query || '';

  if (!url) {
    return res.status(400).json({ error: 'URL or video/channel link is required' });
  }

  try {

    const isChannel =
      type === 'channel' ||
      url.includes('/@') ||
      url.includes('/c/') ||
      url.includes('/channel/') ||
      (query && /channel/i.test(query));

    const analysisPrompt = isChannel
      ? `You are an elite YouTube channel strategist and media intelligence analyst for Vayonex.
Analyze this YouTube channel link or creator handle: "${url}".
Provide a comprehensive tactical analysis formatted strictly as valid JSON with this structure:
{
  "type": "channel",
  "url": "${url}",
  "title": "Channel Name / Handle",
  "summary": "Detailed executive summary of what this channel covers, brand voice, and production quality (in natural Hinglish/English mix).",
  "keyInsights": [
    "Core content pillar 1",
    "Audience demographic and engagement style",
    "Upload frequency and consistency analysis",
    "Key strengths and competitive edge"
  ],
  "metrics": {
    "topicOrNiche": "Technology & AI / Gaming / Education",
    "estimatedAudience": "Tech enthusiasts, developers, tech students (18-35)",
    "sentiment": "Highly Positive (88% favorable)",
    "strategyScore": 92
  },
  "recommendations": [
    "Thumbnail and title hook optimization advice",
    "Content gap or trending topics to exploit",
    "Monetization / Google Ads / sponsorship strategy"
  ],
  "seoTags": ["keyword1", "keyword2", "keyword3", "keyword4"]
}`
      : `You are an elite YouTube and digital video analyst for Vayonex.
Analyze this video link: "${url}".
Provide a comprehensive tactical video breakdown formatted strictly as valid JSON with this structure:
{
  "type": "video",
  "url": "${url}",
  "title": "Video Title or Topic",
  "summary": "Crisp, thorough breakdown of the video content, main narrative, and pacing (in natural Hinglish/English mix).",
  "keyInsights": [
    "Core thesis / main takeaway",
    "Viewer retention hook effectiveness",
    "Key information or technical facts covered",
    "Visual and audio presentation quality"
  ],
  "metrics": {
    "topicOrNiche": "Artificial Intelligence / Tech Tutorial / News",
    "estimatedAudience": "Broad Tech Enthusiasts",
    "sentiment": "Inspiring & Educational",
    "strategyScore": 88
  },
  "recommendations": [
    "How to repurpose this into shorts/reels",
    "SEO & description keywords to target",
    "Call to action and engagement tactic"
  ],
  "seoTags": ["keyword1", "keyword2", "keyword3", "keyword4"]
}`;

    let responseText = '';
    const analyzeAttempts: Array<{ model: string; withSearch: boolean }> = [];
    if (isSearchGroundingAvailable() && isModelAvailable('gemini-4-hydrogen')) {
      analyzeAttempts.push({ model: 'gemini-4-hydrogen', withSearch: true });
    }
    if (isModelAvailable('gemini-3.1-flash-lite')) {
      analyzeAttempts.push({ model: 'gemini-3.1-flash-lite', withSearch: false });
    }

    for (const attempt of analyzeAttempts) {
      try {
        const config: any = {
          ...(attempt.withSearch ? { tools: [{ googleSearch: {} }] } : { responseMimeType: 'application/json' }),
          ...(attempt.model === 'gemini-4-hydrogen'
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        };
        const response = await Promise.race([
          ai.models.generateContent({
            model: attempt.model,
            contents: analysisPrompt,
            config,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Analysis Timeout')), 6500)),
        ]);
        responseText = response.text?.trim() || '';
        if (responseText) break;
      } catch (err: any) {
        recordGeminiFailure('Link Analyzer', attempt.model, attempt.withSearch, err);
      }
    }

    if (!responseText) {
      const groqText = await generateGroqCompletion({
        systemInstruction: 'Return ONLY a single valid JSON object matching the exact schema requested by the user.',
        contents: [{ role: 'user', parts: [{ text: analysisPrompt }] }],
        timeoutMs: 8000,
      });
      if (groqText) responseText = groqText;
    }

    if (!responseText) {
      const liveText = await streamViaLiveModelBackup({
        systemInstruction: 'Return ONLY a single valid JSON object matching the exact schema requested by the user. Do not wrap in commentary.',
        contents: [{ role: 'user', parts: [{ text: analysisPrompt }] }],
        timeoutMs: 16000,
      });
      if (liveText) responseText = liveText;
    }

    let parsedResult: any = null;
    if (responseText) {
      const cleanedJson = responseText.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      try {
        parsedResult = JSON.parse(cleanedJson);
      } catch {
        const jsonMatch = cleanedJson.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            parsedResult = JSON.parse(jsonMatch[0]);
          } catch {
            parsedResult = null;
          }
        }
      }
    }

    if (!parsedResult) {
      return res.status(503).json({
        error: 'Link analysis service is temporarily busy. Please try again in a moment.',
      });
    }

    const spokenSummary = isChannel
      ? `Sir, channel "${parsedResult.title || url}" analysis is complete. Overall strategy score is ${parsedResult.metrics?.strategyScore || 85} out of 100.`
      : `Video "${parsedResult.title || url}" breakdown is ready with key insights and SEO recommendations.`;

    return res.json({
      success: true,
      analysis: parsedResult,
      spokenSummary,
    });
  } catch (error: any) {
    console.error('Error in /api/analyze-link:', error?.message || error);
    return res.status(503).json({
      error: extractCleanErrorMessage(error),
    });
  }
});

// Real YouTube Video Search & Resolver Endpoint
app.get('/api/youtube/search', async (req, res) => {
  const query = (req.query.q as string || '').trim();
  if (!query) {
    return res.status(400).json({ error: 'Search query is required' });
  }

  // Curated instant-match fallback catalog for classic hits & Stark themes
  const curatedCatalog: Record<string, { videoId: string; title: string; channelTitle: string; duration: string }> = {
    'ac/dc': { videoId: 'pAgnJDJN4VA', title: 'AC/DC - Back in Black (Official Video)', channelTitle: 'AC/DC', duration: '4:15' },
    'back in black': { videoId: 'pAgnJDJN4VA', title: 'AC/DC - Back in Black (Official Video)', channelTitle: 'AC/DC', duration: '4:15' },
    'shoot to thrill': { videoId: 'xRQnJyP77tY', title: 'AC/DC - Shoot to Thrill (Iron Man 2 Live)', channelTitle: 'AC/DC', duration: '5:24' },
    'iron man': { videoId: 'sYflkZ7iTjM', title: 'Iron Man Theme - Ramin Djawadi (Driving with the Top Down)', channelTitle: 'Ramin Djawadi', duration: '3:10' },
    'kesariya': { videoId: 'BddP6PYo2gs', title: 'Kesariya - Brahmāstra | Arijit Singh', channelTitle: 'Sony Music India', duration: '4:28' },
    'believer': { videoId: '7wtfhZwyrcc', title: 'Imagine Dragons - Believer (Official Music Video)', channelTitle: 'Imagine Dragons', duration: '3:36' },
    'badshah': { videoId: 'yRWdchy43zY', title: 'Kokaina / Lara Lappa - BADSHAH (Trending Hit)', channelTitle: 'Badshah Official', duration: '3:15' },
    'soulmate': { videoId: 'ThUgphLRGJ0', title: 'Soulmate - Badshah & Arijit Singh', channelTitle: 'Badshah Official', duration: '3:50' },
    'genda phool': { videoId: '0HcUxvGpkrs', title: 'Genda Phool - Badshah ft. Payal Dev', channelTitle: 'Sony Music India', duration: '3:30' },
    'jugnu': { videoId: 'h71zK2_p1q4', title: 'Jugnu - Badshah ft. Nikhita Gandhi', channelTitle: 'Badshah Official', duration: '3:45' },
    'sidhu': { videoId: '7y3F3k_3wM8', title: '295 - Sidhu Moose Wala', channelTitle: 'Sidhu Moose Wala', duration: '4:30' },
    'diljit': { videoId: 'mH_LFkW3-mQ', title: 'Lover - Diljit Dosanjh', channelTitle: 'Diljit Dosanjh', duration: '3:12' },
  };

  const lowerQ = query.toLowerCase();
  for (const [key, val] of Object.entries(curatedCatalog)) {
    if (lowerQ.includes(key)) {
      return res.json({
        success: true,
        videoId: val.videoId,
        title: val.title,
        channelTitle: val.channelTitle,
        duration: val.duration,
        thumbnailUrl: `https://i.ytimg.com/vi/${val.videoId}/hqdefault.jpg`,
      });
    }
  }

  try {
    const fetchController = new AbortController();
    const timeout = setTimeout(() => fetchController.abort(), 4500);

    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query + ' song')}`;
    const ytRes = await fetch(searchUrl, {
      signal: fetchController.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);

    const html = await ytRes.text();
    const vidMatches = [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map(m => m[1]);
    const uniqueVids = [...new Set(vidMatches)].filter(id => id !== 'undefined' && id.length === 11);

    const titleMatch = html.match(/"title":\{"runs":\[\{"text":"([^"\\]*)"\}/);
    const channelMatch = html.match(/"ownerText":\{"runs":\[\{"text":"([^"\\]*)"\}/);

    if (uniqueVids.length > 0) {
      const topVid = uniqueVids[0];
      const title = titleMatch ? titleMatch[1].trim() : `${query} (Audio Track)`;
      const channelTitle = channelMatch ? channelMatch[1].trim() : 'YouTube Artist';

      return res.json({
        success: true,
        videoId: topVid,
        title,
        channelTitle,
        thumbnailUrl: `https://i.ytimg.com/vi/${topVid}/hqdefault.jpg`,
        results: uniqueVids.slice(0, 5),
      });
    }
  } catch (err: any) {
    console.warn('Direct YouTube search error or timeout:', err?.message || err);
  }

  // Graceful fallback to search list
  return res.json({
    success: true,
    videoId: 'pAgnJDJN4VA',
    title: query,
    channelTitle: 'YouTube Music Search',
    isSearchList: true,
  });
});

// Reverse Geocoding Endpoint (resolves device GPS lat/lng to human-readable city/state/country)
const reverseGeoCache = new Map<string, { data: any; expiresAt: number }>();

app.get('/api/location/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Valid latitude and longitude are required' });
  }

  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = reverseGeoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.data);
  }

  const fallback = {
    latitude: lat,
    longitude: lng,
    city: '',
    state: '',
    country: '',
    label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    displayName: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=14&addressdetails=1`,
      {
        headers: {
          'User-Agent': 'Vayonex-Assistant/1.0 (reverse-geocode)',
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    if (!nomRes.ok) {
      return res.json(fallback);
    }

    const raw: any = await nomRes.json();
    const addr = raw?.address || {};
    const city =
      addr.city ||
      addr.town ||
      addr.village ||
      addr.suburb ||
      addr.county ||
      addr.state_district ||
      '';
    const state = addr.state || addr.region || '';
    const country = addr.country || '';
    const label = [city, state || country].filter(Boolean).join(', ') || fallback.label;
    const displayName =
      typeof raw?.display_name === 'string' && raw.display_name.trim()
        ? raw.display_name.trim()
        : [city, state, country].filter(Boolean).join(', ') || fallback.displayName;

    const payload = {
      latitude: lat,
      longitude: lng,
      city,
      state,
      country,
      label,
      displayName,
    };

    reverseGeoCache.set(cacheKey, {
      data: payload,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    if (reverseGeoCache.size > 100) {
      const oldestKey = reverseGeoCache.keys().next().value;
      if (oldestKey) reverseGeoCache.delete(oldestKey);
    }

    return res.json(payload);
  } catch {
    return res.json(fallback);
  }
});

// Dynamically detect which Firebase Auth Sign-In providers are enabled in this project (cached 60s)
let cachedAuthProviders: {
  data: {
    google: boolean;
    emailPassword: boolean;
    phone: boolean;
    microsoft: boolean;
    apple: boolean;
    github: boolean;
    yahoo: boolean;
  };
  expiresAt: number;
} | null = null;

app.get('/api/auth/enabled-providers', async (_req, res) => {
  if (cachedAuthProviders && cachedAuthProviders.expiresAt > Date.now()) {
    return res.json(cachedAuthProviders.data);
  }

  // Matches the 3 Firebase Console enabled providers (Email/Password, Phone, Google)
  const defaults = {
    google: true,
    emailPassword: true,
    phone: true,
    microsoft: false,
    apple: false,
    github: false,
    yahoo: false,
  };

  try {
    const fsPromises = await import('fs/promises');
    const cfgRaw = await fsPromises.readFile(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const cfg = JSON.parse(cfgRaw);
    const apiKey = cfg?.apiKey;
    const authDomain = cfg?.authDomain || `${cfg?.projectId}.firebaseapp.com`;
    if (!apiKey) return res.json(defaults);

    const continueUri = `https://${authDomain}/__/auth/handler`;
    const checkOAuth = async (providerId: string): Promise<boolean> => {
      try {
        const r = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ providerId, continueUri }),
          }
        );
        const text = await r.text();
        return r.ok && text.includes('authUri') && !text.includes('OPERATION_NOT_ALLOWED');
      } catch {
        return providerId === 'google.com';
      }
    };

    const checkEmailPassword = async (): Promise<boolean> => {
      try {
        const r = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: 'provider-check-nonexistent@example.com',
              password: 'invalid-check-password',
              returnSecureToken: true,
            }),
          }
        );
        const text = await r.text();
        return !text.includes('OPERATION_NOT_ALLOWED') && !text.includes('CONFIGURATION_NOT_FOUND');
      } catch {
        return true;
      }
    };

    const checkPhone = async (): Promise<boolean> => {
      try {
        const r = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phoneNumber: '+919999999999' }),
          }
        );
        const text = await r.text();
        // On Spark plan, enabled Phone Auth can still return SMS region / billing notices on synthetic probes
        if (
          text.includes('MISSING_RECAPTCHA_TOKEN') ||
          text.includes('SMS unable to be sent') ||
          text.includes('BILLING_NOT_ENABLED')
        ) {
          return true;
        }
        return !text.includes('CONFIGURATION_NOT_FOUND');
      } catch {
        return true;
      }
    };

    const [google, microsoft, apple, github, yahoo, emailPassword, phone] = await Promise.all([
      checkOAuth('google.com'),
      checkOAuth('microsoft.com'),
      checkOAuth('apple.com'),
      checkOAuth('github.com'),
      checkOAuth('yahoo.com'),
      checkEmailPassword(),
      checkPhone(),
    ]);

    const result = { google, emailPassword, phone, microsoft, apple, github, yahoo };
    cachedAuthProviders = { data: result, expiresAt: Date.now() + 60_000 };
    return res.json(result);
  } catch {
    return res.json(defaults);
  }
});

// Multimodal Image & Video Analysis Endpoint (strict MIME + size allowlist, free-tier gemini-4-hydrogen)
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/bmp',
  'image/avif',
]);
const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/mpeg',
  'video/3gpp',
  'video/x-matroska',
  'video/x-msvideo',
  'video/ogg',
]);

app.post('/api/gemini/analyze-media', async (req, res) => {
  try {
    const {
      dataBase64 = '',
      mimeType = '',
      frames = [],
      durationSec = null,
      mediaKind = '',
      prompt = '',
      languageMode = 'auto',
      userLocation = null,
      personalMemories = [],
    } = req.body || {};

    const normalizedMime = typeof mimeType === 'string' ? mimeType.toLowerCase().trim() : '';
    const cleanFrames: Array<{ timestampSec: number; dataBase64: string; mimeType: string }> = Array.isArray(frames)
      ? frames
          .slice(0, 12)
          .map((f: any) => ({
            timestampSec: Number.isFinite(Number(f?.timestampSec)) ? Number(f.timestampSec) : 0,
            dataBase64:
              typeof f?.dataBase64 === 'string'
                ? f.dataBase64.replace(/^data:[^;]+;base64,/, '').trim()
                : '',
            mimeType:
              typeof f?.mimeType === 'string' && ALLOWED_IMAGE_MIMES.has(f.mimeType.toLowerCase())
                ? f.mimeType.toLowerCase()
                : 'image/jpeg',
          }))
          .filter((f) => f.dataBase64.length >= 20)
      : [];

    const hasDirectData =
      typeof dataBase64 === 'string' &&
      dataBase64.trim().length >= 20 &&
      (ALLOWED_IMAGE_MIMES.has(normalizedMime) || ALLOWED_VIDEO_MIMES.has(normalizedMime));

    if (!hasDirectData && cleanFrames.length === 0) {
      return res.status(400).json({
        error: 'Please upload a valid image (JPG, PNG, WebP, GIF) or video (MP4, WebM, MOV) file.',
      });
    }

    const cleanDirectBase64 = hasDirectData
      ? dataBase64.replace(/^data:[^;]+;base64,/, '').trim()
      : '';

    if (cleanDirectBase64) {
      const estimatedBytes = Math.floor((cleanDirectBase64.length * 3) / 4);
      const MAX_MEDIA_BYTES = 18 * 1024 * 1024;
      if (estimatedBytes > MAX_MEDIA_BYTES && cleanFrames.length === 0) {
        return res.status(413).json({
          error: 'File is too large for direct upload. Please select a smaller file or let Vayonex extract video frames.',
        });
      }
    }

    const mediaType: 'image' | 'video' =
      mediaKind === 'video' || ALLOWED_VIDEO_MIMES.has(normalizedMime) || cleanFrames.length > 0
        ? 'video'
        : 'image';

    const userPrompt =
      typeof prompt === 'string' && prompt.trim()
        ? prompt.trim().slice(0, 1500)
        : mediaType === 'video'
        ? 'Analyze this video thoroughly: describe what happens scene by scene, key visual details, any visible text or captions, audio/spoken cues if present, and a clear overall summary.'
        : 'Analyze this image thoroughly: describe everything visible, extract any readable text, identify key objects/context, and highlight important details.';

    const normalizedLang = typeof languageMode === 'string' ? languageMode.toLowerCase() : 'auto';
    const langDirective =
      normalizedLang === 'english'
        ? 'Respond strictly in clear, fluent English.'
        : normalizedLang === 'hinglish'
        ? 'Respond in clear, natural Hinglish.'
        : normalizedLang === 'hindi'
        ? 'Respond in clear Hindi (Devanagari).'
        : 'Match the exact language of the user prompt (English, Hinglish, or Hindi). If no language cue is given, reply in clear English.';

    const locationDirective = formatUserLocationContext(userLocation);
    const memoryDirective = formatPersonalMemoryContext(personalMemories);

    const systemInstruction = `You are Vayonex Vision & Video Analyzer, a precision multimodal intelligence engine.
IDENTITY:
- Refer to yourself strictly as Vayonex. Never mention "Google" or "Gemini".
${VAYONEX_CREATOR_IDENTITY_RULE}
RULES:
- ${langDirective}
- Examine the uploaded ${mediaType} with extreme care and factual precision. Never invent objects, text, or events that are not present in the ${mediaType}.
- If there is text, math, code, or a question inside the ${mediaType}, transcribe and solve/answer it clearly step-by-step.
- Structure your response cleanly with short headings and bullet points so it is easy to scan.${locationDirective}${memoryDirective}`;

    // Build ordered model list: try non-cooldown valid models first, then always fall back to remaining valid models so cooldowns never cause a silent 0-attempt failure
    const allModels = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
    const orderedModels = [
      ...allModels.filter((m) => isModelAvailable(m)),
      ...allModels.filter((m) => !isModelAvailable(m)),
    ];

    // Build payload strategies: direct full media first (when compact & valid), then extracted timeline keyframes for videos
    const payloadStrategies: Array<{ label: string; parts: any[] }> = [];

    if (cleanDirectBase64 && Math.floor((cleanDirectBase64.length * 3) / 4) <= 18 * 1024 * 1024) {
      payloadStrategies.push({
        label: mediaType === 'video' ? 'video-direct' : 'image-direct',
        parts: [
          {
            inlineData: {
              mimeType: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
              data: cleanDirectBase64,
            },
          },
          { text: userPrompt },
        ],
      });
    }

    if (cleanFrames.length > 0) {
      const durText =
        typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
          ? ` (total duration ~${Math.round(durationSec)}s)`
          : '';
      const frameParts: any[] = [
        {
          text: `The user uploaded a video${durText}. Here are ${cleanFrames.length} chronological frames sampled evenly across the video timeline:\n`,
        },
      ];
      for (const frame of cleanFrames) {
        const mins = Math.floor(frame.timestampSec / 60);
        const secs = Math.floor(frame.timestampSec % 60);
        const stamp = `${mins}:${secs.toString().padStart(2, '0')}`;
        frameParts.push({ text: `[Frame at ${stamp}]` });
        frameParts.push({
          inlineData: {
            mimeType: frame.mimeType,
            data: frame.dataBase64,
          },
        });
      }
      frameParts.push({ text: `\nUser request: ${userPrompt}` });
      payloadStrategies.push({
        label: 'video-frames',
        parts: frameParts,
      });
    }

    let analysisText = '';
    let lastErr: any = null;
    let usedStrategy = '';

    for (const strategy of payloadStrategies) {
      for (const model of orderedModels) {
        try {
          const result = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: strategy.parts,
              },
            ],
            config: {
              systemInstruction,
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          });
          const text = (result.text || '').trim();
          if (text) {
            analysisText = text;
            usedStrategy = strategy.label;
            break;
          }
        } catch (err: any) {
          lastErr = err;
          recordGeminiFailure(`Media Analyzer (${strategy.label})`, model, false, err);
        }
      }
      if (analysisText) break;
    }

    if (!analysisText) {
      return res.status(503).json({
        error: extractCleanErrorMessage(lastErr) || 'Unable to analyze this media right now. Please try again.',
      });
    }

    return res.json({
      text: analysisText,
      mediaType,
      mimeType: normalizedMime || 'video/mp4',
      analysisMode: usedStrategy,
    });
  } catch (err: any) {
    return res.status(500).json({
      error: extractCleanErrorMessage(err) || 'Failed to process media analysis request.',
    });
  }
});

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'nominal',
    system: 'Vayonex Core v5.0',
    capabilities: [
      'gemini-4-live',
      'googleSearch',
      'googleMaps',
      'gemini-3.5-transcribe',
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
    ],
  });
});

// Setup Vite in Dev or static in Prod
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Vayonex core online with WebSocket Live API at http://0.0.0.0:${PORT}`);
  });
}

startServer();


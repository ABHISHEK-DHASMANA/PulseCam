import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { EmotionResult } from '../lib/emotion/types';

type ChatMessage = { role: 'user' | 'assistant'; content: string };
type EngineBundle = {
  stt: import('@superactive/inbrowser-ai').WhisperEngine;
  llm: import('@superactive/inbrowser-ai').LocalLlmEngine;
  tts: import('@superactive/inbrowser-ai').LocalTtsEngine;
};
type Progress = { label: string; pct: number | null; loadedMb?: number; totalMb?: number };
type AssistantStatus = 'idle' | 'loading' | 'ready' | 'recording' | 'transcribing' | 'thinking' | 'speaking' | 'error';

const WHISPER_MODEL = 'onnx-community/whisper-base';
const KOKORO_MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const MOBILE_LLM = 'onnx-community/Qwen2.5-0.5B-Instruct';
const DESKTOP_LLM = 'onnx-community/Qwen2.5-1.5B-Instruct';
const HISTORY_LIMIT = 8;

function supportsWebGpu(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

function defaultModel(): string {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof memory === 'number' && memory >= 8 ? DESKTOP_LLM : MOBILE_LLM;
}

function formatProgress(progress: Progress | null): string {
  if (!progress) return '';
  if (progress.pct === null) return progress.label;
  const size = progress.loadedMb !== undefined && progress.totalMb !== undefined
    ? ` · ${progress.loadedMb}/${progress.totalMb} MB`
    : '';
  return `${progress.label} · ${Math.max(0, Math.min(100, progress.pct))}%${size}`;
}

function pulseContext(input: {
  bpm: number | null;
  rmssd: number | null;
  breathingRPM: number | null;
  emotion: EmotionResult | null;
  isRunning: boolean;
}): string {
  const lines = [
    `Measurement running: ${input.isRunning ? 'yes' : 'no'}`,
    `Estimated heart rate: ${input.bpm === null ? 'not currently available' : `${input.bpm} BPM`}`,
    `Estimated RMSSD: ${input.rmssd === null ? 'not currently available' : `${Math.round(input.rmssd)} ms`}`,
    `Estimated breathing rate: ${input.breathingRPM === null ? 'not currently available' : `${input.breathingRPM} breaths/min`}`,
    `Facial expression estimate: ${input.emotion?.label ?? 'not currently available'}`,
  ];
  return lines.join('\n');
}

function makeSystemPrompt(context: string, language: 'en' | 'hi'): string {
  const languageRule = language === 'hi'
    ? 'Reply in natural, simple Hindi. Keep technical terms in English when that is clearer.'
    : 'Reply in natural, clear English.';
  return [
    'You are PulseCam Companion, a friendly and practical conversation partner built into the PulseCam app.',
    'Talk like a normal, thoughtful person: warm, calm, direct, and conversational. Do not sound corporate, robotic, overly excited, or like a scripted therapist. Avoid filler and excessive emojis.',
    'Listen carefully to what the user actually said. Answer their question first. Ask at most one short follow-up question, and only when it is genuinely needed.',
    languageRule,
    'Use the PulseCam measurements below only when relevant. They are rough camera-based estimates, not medical measurements or diagnoses. Facial expressions do not reliably reveal a person’s true feelings. Never tell the user what they must be feeling based on their face.',
    'Do not diagnose health conditions or recommend changing medication. For health concerns, encourage the user to talk with a trusted adult and a qualified healthcare professional.',
    'Keep replies age-appropriate and safe. If asked about self-harm or an immediate safety concern, respond supportively without graphic detail and encourage the user to contact a trusted adult or local emergency support.',
    'If you do not know something, say so plainly. Do not invent PulseCam readings or claim you can hear/see anything that was not provided.',
    '',
    'Current PulseCam context:',
    context,
  ].join('\n');
}

async function audioBlobTo16k(blob: Blob): Promise<Float32Array> {
  const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) throw new Error('This browser does not support audio decoding.');
  const audioContext = new AudioContextCtor();
  try {
    const decoded = await audioContext.decodeAudioData(await blob.arrayBuffer());
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index));
    const mono = new Float32Array(decoded.length);
    for (let i = 0; i < decoded.length; i += 1) {
      let total = 0;
      for (const channel of channels) total += channel[i] ?? 0;
      mono[i] = total / Math.max(1, channels.length);
    }

    const targetRate = 16000;
    if (decoded.sampleRate === targetRate) return mono;
    const targetLength = Math.max(1, Math.floor(mono.length * targetRate / decoded.sampleRate));
    const resampled = new Float32Array(targetLength);
    const ratio = decoded.sampleRate / targetRate;
    for (let i = 0; i < targetLength; i += 1) {
      const sourcePosition = i * ratio;
      const left = Math.floor(sourcePosition);
      const right = Math.min(left + 1, mono.length - 1);
      const fraction = sourcePosition - left;
      resampled[i] = (mono[left] ?? 0) * (1 - fraction) + (mono[right] ?? 0) * fraction;
    }
    return resampled;
  } finally {
    await audioContext.close().catch(() => undefined);
  }
}

export interface OfflineAssistantPanelProps {
  bpm: number | null;
  rmssd: number | null;
  breathingRPM: number | null;
  emotion: EmotionResult | null;
  isRunning: boolean;
}

export default function OfflineAssistantPanel({
  bpm,
  rmssd,
  breathingRPM,
  emotion,
  isRunning,
}: OfflineAssistantPanelProps): React.ReactElement {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<AssistantStatus>('idle');
  const [statusText, setStatusText] = useState('Not downloaded on this device yet');
  const [model, setModel] = useState(defaultModel);
  const [language, setLanguage] = useState<'en' | 'hi'>('en');
  const [speakReplies, setSpeakReplies] = useState(true);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'Hey! I’m PulseCam Companion. You can type to me or use the microphone. Once the offline voice pack is installed on this device, I can listen and reply without sending your conversation to a server.' },
  ]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [storageNote, setStorageNote] = useState('');
  const enginesRef = useRef<EngineBundle | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  const loadingRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    if (language === 'hi') setSpeakReplies(false);
  }, [language]);

  const disposeEngines = useCallback(() => {
    enginesRef.current?.stt.dispose();
    enginesRef.current?.llm.dispose();
    enginesRef.current?.tts.dispose();
    enginesRef.current = null;
  }, []);

  const releaseMicrophone = useCallback(() => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    recorderRef.current = null;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    releaseMicrophone();
    disposeEngines();
  }, [disposeEngines, releaseMicrophone]);

  const prepareAssistant = useCallback(async () => {
    if (loadingRef.current || enginesRef.current) return;
    setError(null);
    setStatus('loading');
    setProgress(null);
    loadingRef.current = true;

    let stt: EngineBundle['stt'] | null = null;
    let llm: EngineBundle['llm'] | null = null;
    let tts: EngineBundle['tts'] | null = null;
    const onProgress = (item: Progress) => setProgress(item);

    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access needs a secure site (HTTPS) and a browser that supports getUserMedia.');
      }
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
      if (!gpu) {
        throw new Error('This browser does not provide WebGPU. PulseCam will not switch to a cloud AI service. Try an up-to-date WebGPU browser on a supported device.');
      }
      const adapter = await gpu.requestAdapter() as { features?: { has?: (feature: string) => boolean } } | null;
      if (!adapter) throw new Error('No compatible WebGPU graphics adapter was found on this device.');
      // q4f16 is smaller when the adapter exposes shader-f16; use q4 otherwise.
      const llmDtype = adapter.features?.has?.('shader-f16') ? 'q4f16' : 'q4';

      const localAi = await import('@superactive/inbrowser-ai');
      stt = localAi.createWhisperStt({ model: WHISPER_MODEL, language });
      llm = localAi.createTransformersLlm({ model, dtype: llmDtype });
      tts = localAi.createKokoroTts({ model: KOKORO_MODEL, voice: 'af_heart', speed: 1 });

      setStatusText('Loading on-device speech recognition');
      await stt.init(onProgress);
      setStatusText('Loading the local conversation model');
      await llm.init(onProgress);
      setStatusText('Loading the local speaking voice');
      await tts.init(onProgress);

      enginesRef.current = { stt, llm, tts };
      stt = null;
      llm = null;
      tts = null;

      let persisted = false;
      try {
        persisted = await navigator.storage?.persist?.() ?? false;
      } catch {
        persisted = false;
      }
      setStorageNote(persisted
        ? 'This browser granted persistent storage for the downloaded models.'
        : 'The browser may clear downloaded models later when device storage is low.');
      setStatusText('Ready — the voice models are loaded on this device');
      setStatus('ready');
    } catch (caught) {
      stt?.dispose();
      llm?.dispose();
      tts?.dispose();
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);
      setStatusText('Could not prepare the local assistant');
      setStatus('error');
    } finally {
      loadingRef.current = false;
    }
  }, [language, model]);

  const sendMessage = useCallback(async (value: string) => {
    const clean = value.trim();
    const engines = enginesRef.current;
    if (!clean || !engines || status === 'thinking') return;

    const nextMessages = [...messagesRef.current, { role: 'user' as const, content: clean }];
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    setInput('');
    setError(null);
    setStatus('thinking');
    setStatusText('Thinking on this device…');

    try {
      const context = pulseContext({ bpm, rmssd, breathingRPM, emotion, isRunning });
      const reply = await engines.llm.generate(makeSystemPrompt(context, language), nextMessages.slice(-HISTORY_LIMIT));
      const answer = reply.trim() || 'I’m not sure I understood that. Could you say it another way?';
      const completed = [...nextMessages, { role: 'assistant' as const, content: answer }];
      messagesRef.current = completed;
      setMessages(completed);
      setStatus('ready');
      setStatusText('Ready — your messages stay on this device');

      if (speakReplies) {
        setStatus('speaking');
        setStatusText('Speaking…');
        try {
          await engines.tts.speak(answer);
        } catch (speechError) {
          console.warn('[PulseCam Companion] Speech playback failed:', speechError);
          setStatusText('Reply ready — speech playback was unavailable');
        }
        setStatus('ready');
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      setError(message);
      setStatus('error');
      setStatusText('The local model could not generate a reply');
    }
  }, [bpm, breathingRPM, emotion, isRunning, language, rmssd, speakReplies, status]);

  const startRecording = useCallback(async () => {
    if (!enginesRef.current) {
      setError('Prepare the offline assistant before recording.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('This browser does not support local microphone recording. You can still type a message.');
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']
        .find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        releaseMicrophone();
        setStatus('error');
        setError('Microphone recording failed. Check the browser microphone permission and try again.');
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        releaseMicrophone();
        if (blob.size > 0) {
          void (async () => {
            try {
              setStatus('transcribing');
              setStatusText('Transcribing locally…');
              const pcm = await audioBlobTo16k(blob);
              const transcript = await enginesRef.current?.stt.transcribe(pcm);
              if (transcript?.trim()) await sendMessage(transcript);
              else {
                setStatus('ready');
                setStatusText('Ready');
                setError('I did not catch any words. Try speaking a little closer to the microphone.');
              }
            } catch (caught) {
              setStatus('error');
              setError(caught instanceof Error ? caught.message : String(caught));
            }
          })();
        } else {
          setStatus('ready');
          setStatusText('Ready');
        }
      };
      recorder.start(250);
      setRecordingSeconds(0);
      setStatus('recording');
      setStatusText('Listening on this device — tap Stop & send when finished');
      timerRef.current = window.setInterval(() => setRecordingSeconds((seconds) => seconds + 1), 1000);
    } catch (caught) {
      releaseMicrophone();
      setStatus('error');
      setError(caught instanceof Error ? caught.message : 'Could not access the microphone.');
    }
  }, [releaseMicrophone, sendMessage]);

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      setStatus('transcribing');
      setStatusText('Finishing your recording…');
      recorder.stop();
    }
  }, []);

  const resetAssistant = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    releaseMicrophone();
    disposeEngines();
    setMessages([{ role: 'assistant', content: 'All set. The models stay downloaded in this browser cache, but the assistant has been unloaded from memory. You can prepare it again whenever you are ready.' }]);
    setError(null);
    setProgress(null);
    setStatus('idle');
    setStatusText('Models remain cached on this device');
    loadingRef.current = false;
  }, [disposeEngines, releaseMicrophone]);

  const isReady = Boolean(enginesRef.current) || status === 'recording' || status === 'transcribing' || status === 'thinking' || status === 'speaking';
  const busy = status === 'loading' || status === 'transcribing' || status === 'thinking' || status === 'speaking';
  const isWebGpuAvailable = supportsWebGpu();

  return (
    <section className="bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-800/60 transition-colors"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-rose-500/20 border border-cyan-400/20 flex items-center justify-center text-xl">✦</div>
          <div className="min-w-0">
            <div className="font-semibold text-slate-100">Talk to PulseCam</div>
            <div className="text-xs text-slate-400">On-device voice companion · no cloud chat</div>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className={`hidden sm:inline-flex items-center gap-1.5 text-xs ${isReady ? 'text-emerald-300' : 'text-slate-400'}`}>
            <span className={`w-2 h-2 rounded-full ${isReady ? 'bg-emerald-400' : 'bg-slate-500'}`} />
            {isReady ? 'Ready' : status === 'loading' ? 'Preparing' : 'Not loaded'}
          </span>
          <span className="text-slate-400 text-lg">{expanded ? '−' : '+'}</span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-sm text-slate-300">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-300 px-2.5 py-1 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Private · runs on this device
              </span>
              <span className="text-xs text-slate-500">First setup needs internet to download the models once.</span>
            </div>
            <p className="leading-relaxed">After setup, transcription, replies and voice playback run locally in this browser. Your microphone audio and chat are not sent to PulseCam servers. Model files stay in this browser's storage.</p>
          </div>

          {!isReady && (
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
              <label className="block">
                <span className="block text-xs text-slate-400 mb-1.5">Local language model</span>
                <select
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  disabled={status === 'loading'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-slate-200 disabled:opacity-60"
                >
                  <option value={MOBILE_LLM}>Phone / lighter · Qwen2.5 0.5B (~0.5–0.8 GB)</option>
                  <option value={DESKTOP_LLM}>Laptop / better chat · Qwen2.5 1.5B (~1.2–1.6 GB)</option>
                </select>
              </label>
              <label className="block">
                <span className="block text-xs text-slate-400 mb-1.5">Speech recognition</span>
                <select
                  value={language}
                  onChange={(event) => setLanguage(event.target.value as 'en' | 'hi')}
                  disabled={status === 'loading'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2.5 text-sm text-slate-200 disabled:opacity-60"
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => void prepareAssistant()}
                disabled={status === 'loading' || !isWebGpuAvailable}
                className="bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-semibold px-4 py-2.5 rounded-lg text-sm transition-colors"
              >
                {status === 'loading' ? 'Preparing…' : 'Prepare offline AI'}
              </button>
            </div>
          )}

          {!isWebGpuAvailable && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">
              WebGPU is not available in this browser. The local AI is disabled rather than silently sending messages to a cloud service. Try an up-to-date browser/device with WebGPU support.
            </div>
          )}

          {status === 'loading' && (
            <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3 space-y-2">
              <div className="flex items-center justify-between gap-3 text-sm text-cyan-200">
                <span>{statusText}</span>
                {progress?.pct !== null && progress?.pct !== undefined && <span>{progress.pct}%</span>}
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-cyan-400 transition-all" style={{ width: `${Math.max(2, Math.min(100, progress?.pct ?? 4))}%` }} />
              </div>
              <p className="text-xs text-slate-500">{formatProgress(progress)}</p>
            </div>
          )}

          {statusText && status !== 'loading' && <p className="text-xs text-slate-500">{statusText}</p>}
          {storageNote && isReady && <p className="text-xs text-slate-500">{storageNote}</p>}
          {error && <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm p-3">{error}</div>}

          {isReady && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
                  <input type="checkbox" checked={speakReplies} onChange={(event) => setSpeakReplies(event.target.checked)} disabled={language === 'hi'} className="accent-cyan-500 disabled:opacity-40" />
                  Speak replies aloud (English voice)
                </label>
                <button type="button" onClick={resetAssistant} className="text-xs text-slate-400 hover:text-rose-300 transition-colors">Unload assistant</button>
              </div>

              {language === 'hi' && <p className="text-xs text-amber-300/80">Hindi speech recognition is enabled. The bundled Kokoro speaking voice currently speaks English; switch off voice replies for Hindi text conversations.</p>}

              <div className="h-64 sm:h-72 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3" aria-live="polite">
                {messages.map((message, index) => (
                  <div key={`${index}-${message.role}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${message.role === 'user' ? 'bg-cyan-700/80 text-white rounded-br-md' : 'bg-slate-800 text-slate-200 rounded-bl-md'}`}>
                      {message.content}
                    </div>
                  </div>
                ))}
                {busy && <div className="text-xs text-cyan-300 animate-pulse">{status === 'speaking' ? 'Speaking…' : statusText}</div>}
              </div>

              <form onSubmit={(event) => { event.preventDefault(); void sendMessage(input); }} className="flex gap-2">
                <input
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Ask me something…"
                  disabled={busy || status === 'recording'}
                  className="min-w-0 flex-1 bg-slate-950 border border-slate-700 focus:border-cyan-500 outline-none rounded-xl px-3.5 py-3 text-sm text-slate-100 placeholder:text-slate-600 disabled:opacity-50"
                />
                <button type="submit" disabled={!input.trim() || busy || status === 'recording'} className="bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl px-4 font-semibold text-sm">Send</button>
              </form>

              <div className="flex flex-wrap items-center gap-2">
                {status === 'recording' ? (
                  <button type="button" onClick={stopRecording} className="flex-1 sm:flex-none bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-xl px-4 py-2.5 text-sm">Stop &amp; send · {recordingSeconds}s</button>
                ) : (
                  <button type="button" onClick={() => void startRecording()} disabled={busy} className="flex-1 sm:flex-none bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 text-slate-200 rounded-xl px-4 py-2.5 text-sm font-medium">🎙 Talk to me</button>
                )}
                <button type="button" onClick={() => enginesRef.current?.tts.stop()} disabled={!isReady} className="text-xs text-slate-400 hover:text-slate-200 px-2 py-2 disabled:opacity-40">Stop voice</button>
                <button type="button" onClick={() => { const initial = [{ role: 'assistant' as const, content: 'Conversation cleared. What would you like to talk about?' }]; messagesRef.current = initial; setMessages(initial); }} className="ml-auto text-xs text-slate-500 hover:text-slate-300 px-2 py-2">Clear chat</button>
              </div>
            </>
          )}

          {!isReady && status !== 'loading' && (
            <p className="text-xs text-slate-500 leading-relaxed">The first setup is a large download: roughly 1.0–1.3 GB for the lighter voice pack or about 1.7–2.1 GB for the larger laptop model. You only need to download it once per browser profile. Hindi recognition is available; the included generated voice is English-only.</p>
          )}

          <p className="text-[11px] text-slate-600 leading-relaxed">Live PulseCam context is shared with the local model only when you send a message. Heart-rate and HRV values are estimates, not medical advice. Expressions are not proof of how someone feels.</p>
        </div>
      )}
    </section>
  );
}

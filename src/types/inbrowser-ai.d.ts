declare module '@superactive/inbrowser-ai' {
  export interface EngineProgress {
    label: string;
    pct: number | null;
    loadedMb?: number;
    totalMb?: number;
  }

  export type ProgressFn = (progress: EngineProgress) => void;

  export interface WhisperEngine {
    init(onProgress?: ProgressFn): Promise<void>;
    transcribe(audio: Float32Array): Promise<string>;
    dispose(): void;
  }

  export interface LocalLlmEngine {
    init(onProgress?: ProgressFn): Promise<void>;
    generate(
      systemPrompt: string,
      messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    ): Promise<string>;
    dispose(): void;
  }

  export interface LocalTtsEngine {
    init(onProgress?: ProgressFn): Promise<void>;
    speak(text: string, options?: { signal?: AbortSignal }): Promise<void>;
    stop(): void;
    dispose(): void;
  }

  export function createWhisperStt(config: {
    model: string;
    language: 'en' | 'hi';
  }): WhisperEngine;

  export function createTransformersLlm(config: {
    model: string;
    dtype?: string;
  }): LocalLlmEngine;

  export function createKokoroTts(config: {
    model: string;
    voice: string;
    speed: number;
  }): LocalTtsEngine;
}

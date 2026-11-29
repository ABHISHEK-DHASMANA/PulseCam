/**
 * Session history stored in localStorage.
 *
 * All reads and writes are wrapped in try/catch to safely handle:
 *   - localStorage quota exceeded
 *   - Corrupted/invalid JSON
 *   - localStorage disabled (private browsing in some browsers)
 */

import type { EmotionLabel } from './emotion';
import { EMOTION_LABELS } from './emotion';

export interface TimelinePoint {
  sec: number;
  bpm: number;
  emotion: EmotionLabel;
  rmssd: number | null;
  stressIndex: number | null;
}

export interface EmotionStat {
  percent: number;
  avgBPM: number | null;
  avgRMSSD: number | null;
}

export type EmotionSummaryMap = Record<EmotionLabel, EmotionStat>;

export interface SessionRecord {
  id: string;
  date: string;          // ISO 8601
  durationSec: number;
  avgBPM: number;
  minBPM: number;
  maxBPM: number;
  breathingRPM: number | null;
  rmssd: number | null;
  sdnn: number | null;
  avgConfidence: number;
  method: 'pos' | 'green';
  referenceBPM: number | null;  // from smartwatch comparison
  bpmHistory: number[];          // BPM readings throughout session
  dominantEmotion?: EmotionLabel;
  emotionSummary?: EmotionSummaryMap;
  avgStressIndex?: number | null;
  timeline?: TimelinePoint[];
}

const STORAGE_KEY = 'pulsecam_sessions';
const MAX_SESSIONS = 50;

/** Load all sessions from localStorage. Returns [] on any error. */
export function loadSessions(): SessionRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SessionRecord[];
  } catch {
    return [];
  }
}

/** Save a new session (or update existing if id matches). Caps total saved sessions. */
export function saveSession(session: SessionRecord): void {
  try {
    const sessions = loadSessions().filter((s) => s.id !== session.id);
    sessions.unshift(session); // newest first
    const trimmed = sessions.slice(0, MAX_SESSIONS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // localStorage full or disabled; silently ignore
  }
}

/** Delete a session by ID. */
export function deleteSession(id: string): void {
  try {
    const sessions = loadSessions().filter((s) => s.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // ignore
  }
}

/** Clear all sessions. */
export function clearAllSessions(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Compute per-emotion percentage, average BPM, and average RMSSD from a timeline.
 */
export function computeEmotionSummary(timeline: TimelinePoint[]): {
  summary: EmotionSummaryMap;
  dominantEmotion: EmotionLabel;
} {
  const buckets: Record<
    EmotionLabel,
    { count: number; bpmSum: number; rmssdSum: number; rmssdCount: number }
  > = {
    Happy: { count: 0, bpmSum: 0, rmssdSum: 0, rmssdCount: 0 },
    Sad: { count: 0, bpmSum: 0, rmssdSum: 0, rmssdCount: 0 },
    Angry: { count: 0, bpmSum: 0, rmssdSum: 0, rmssdCount: 0 },
    Surprised: { count: 0, bpmSum: 0, rmssdSum: 0, rmssdCount: 0 },
    Neutral: { count: 0, bpmSum: 0, rmssdSum: 0, rmssdCount: 0 },
  };

  for (const pt of timeline) {
    const b = buckets[pt.emotion] ?? buckets.Neutral;
    b.count++;
    b.bpmSum += pt.bpm;
    if (pt.rmssd !== null) {
      b.rmssdSum += pt.rmssd;
      b.rmssdCount++;
    }
  }

  const total = Math.max(1, timeline.length);
  const summary = {} as EmotionSummaryMap;
  let dominantEmotion: EmotionLabel = 'Neutral';
  let bestCount = -1;

  for (const label of EMOTION_LABELS) {
    const b = buckets[label];
    if (b.count > bestCount) {
      bestCount = b.count;
      dominantEmotion = label;
    }
    summary[label] = {
      percent: timeline.length > 0 ? Math.round((b.count / total) * 100) : 0,
      avgBPM: b.count > 0 ? Math.round(b.bpmSum / b.count) : null,
      avgRMSSD: b.rmssdCount > 0 ? Math.round(b.rmssdSum / b.rmssdCount) : null,
    };
  }

  return { summary, dominantEmotion };
}

/**
 * Generate an auto-insight sentence comparing BPM across emotions.
 */
export function generateMoodPulseInsight(
  summary: EmotionSummaryMap | undefined,
  overallAvgBPM: number
): string {
  if (!summary) {
    return 'No emotion timeline was recorded during this session.';
  }

  const active = EMOTION_LABELS.filter(
    (l) => summary[l].percent > 0 && summary[l].avgBPM !== null
  );

  if (active.length <= 1) {
    const only = active[0] ?? 'Neutral';
    return `You stayed mostly ${only} (${summary[only]?.percent ?? 100}% of the session) with an average heart rate of ${overallAvgBPM} BPM.`;
  }

  // Find the non-Neutral emotion with the largest BPM difference from Neutral (or overall avg)
  const baseline = summary.Neutral.avgBPM ?? overallAvgBPM;
  let bestEmotion: EmotionLabel | null = null;
  let bestDiff = 0;

  for (const label of active) {
    if (label === 'Neutral') continue;
    const avg = summary[label].avgBPM!;
    const diff = avg - baseline;
    if (Math.abs(diff) > Math.abs(bestDiff)) {
      bestDiff = diff;
      bestEmotion = label;
    }
  }

  if (bestEmotion && Math.abs(bestDiff) >= 2) {
    const dir = bestDiff > 0 ? 'higher' : 'lower';
    return `Your heart rate was ${Math.abs(bestDiff)} BPM ${dir} while ${bestEmotion}.`;
  }

  return `Your heart rate stayed steady (~${overallAvgBPM} BPM) across different facial expressions.`;
}

/** Export sessions as CSV string. */
export function exportCSV(sessions: SessionRecord[]): string {
  const header =
    'Date,Duration(s),AvgBPM,MinBPM,MaxBPM,BreathingRPM,RMSSD,SDNN,Confidence(%),Method,ReferenceBPM,DominantEmotion,AvgStressIndex,Happy(%),Sad(%),Angry(%),Surprised(%),Neutral(%)';
  const rows = sessions.map((s) =>
    [
      s.date,
      s.durationSec,
      s.avgBPM.toFixed(1),
      s.minBPM.toFixed(1),
      s.maxBPM.toFixed(1),
      s.breathingRPM ?? '',
      s.rmssd ?? '',
      s.sdnn ?? '',
      s.avgConfidence.toFixed(0),
      s.method,
      s.referenceBPM ?? '',
      s.dominantEmotion ?? '',
      s.avgStressIndex ?? '',
      s.emotionSummary?.Happy.percent ?? '',
      s.emotionSummary?.Sad.percent ?? '',
      s.emotionSummary?.Angry.percent ?? '',
      s.emotionSummary?.Surprised.percent ?? '',
      s.emotionSummary?.Neutral.percent ?? '',
    ].join(',')
  );
  return [header, ...rows].join('\n');
}

/** Generate a unique session ID. */
export function generateSessionId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

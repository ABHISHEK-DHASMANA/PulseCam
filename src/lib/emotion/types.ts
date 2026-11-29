/**
 * Shared types and metadata for 8-state facial emotion recognition:
 * Happy, Sad, Angry, Surprised, Fear, Disgust, Contempt, Neutral.
 */

export type EmotionLabel =
  | 'Happy'
  | 'Sad'
  | 'Angry'
  | 'Surprised'
  | 'Fear'
  | 'Disgust'
  | 'Contempt'
  | 'Neutral';

export const EMOTION_LABELS: EmotionLabel[] = [
  'Happy',
  'Sad',
  'Angry',
  'Surprised',
  'Fear',
  'Disgust',
  'Contempt',
  'Neutral',
];

export const CALIBRATION_EMOTIONS: EmotionLabel[] = [
  'Neutral',
  'Happy',
  'Sad',
  'Angry',
  'Surprised',
  'Fear',
  'Disgust',
  'Contempt',
];

export type EmotionScores = Record<EmotionLabel, number>;

export type EmotionGains = Record<EmotionLabel, number>;

export const DEFAULT_EMOTION_GAINS: EmotionGains = {
  Happy: 1.0,
  Sad: 1.6,
  Angry: 1.5,
  Surprised: 1.0,
  Fear: 1.5,
  Disgust: 1.5,
  Contempt: 1.4,
  Neutral: 1.0,
};

export type ClassifierMode = 'rule' | 'learned' | 'hybrid';

export interface EmotionResult {
  label: EmotionLabel;
  /** Top-2 emotions sorted descending by probability/score. */
  top2: { label: EmotionLabel; score: number }[];
  /** Smoothed probabilities/scores (0..1) for each emotion. */
  scores: EmotionScores;
  /** Display-scaled bars (0..100) relative to the winning emotion. */
  displayBars: Record<EmotionLabel, number>;
  /** Raw unsmoothed rule/model scores (0..1) for debug view. */
  rawScores: EmotionScores;
  /** Confidence of the winning label (0..100). */
  confidence: number;
}

export interface EmotionDebugInfo {
  faceFound: boolean;
  blendshapeCount: number;
  mode: ClassifierMode;
  calibrationProfileLoaded: boolean;
  beforeSmoothing: EmotionScores | null;
  afterSmoothing: EmotionScores | null;
}

export interface EmotionMeta {
  emoji: string;
  color: string;
  barClass: string;
  bandColor: string;
  ringColor: string;
}

export const EMOTION_META: Record<EmotionLabel, EmotionMeta> = {
  Happy: {
    emoji: '😊',
    color: '#eab308', // yellow
    barClass: 'bg-yellow-500',
    bandColor: 'rgba(234, 179, 8, 0.14)',
    ringColor: '#eab308',
  },
  Sad: {
    emoji: '😢',
    color: '#3b82f6', // blue
    barClass: 'bg-blue-500',
    bandColor: 'rgba(59, 130, 246, 0.14)',
    ringColor: '#3b82f6',
  },
  Angry: {
    emoji: '😠',
    color: '#ef4444', // red
    barClass: 'bg-red-500',
    bandColor: 'rgba(239, 68, 68, 0.14)',
    ringColor: '#ef4444',
  },
  Surprised: {
    emoji: '😮',
    color: '#a855f7', // purple
    barClass: 'bg-purple-500',
    bandColor: 'rgba(168, 85, 247, 0.14)',
    ringColor: '#a855f7',
  },
  Fear: {
    emoji: '😨',
    color: '#f97316', // orange
    barClass: 'bg-orange-500',
    bandColor: 'rgba(249, 115, 22, 0.14)',
    ringColor: '#f97316',
  },
  Disgust: {
    emoji: '🤢',
    color: '#22c55e', // green
    barClass: 'bg-green-500',
    bandColor: 'rgba(34, 197, 94, 0.14)',
    ringColor: '#22c55e',
  },
  Contempt: {
    emoji: '😏',
    color: '#14b8a6', // teal
    barClass: 'bg-teal-500',
    bandColor: 'rgba(20, 184, 166, 0.14)',
    ringColor: '#14b8a6',
  },
  Neutral: {
    emoji: '😐',
    color: '#64748b', // gray
    barClass: 'bg-slate-400',
    bandColor: 'rgba(100, 116, 139, 0.10)',
    ringColor: '#64748b',
  },
};

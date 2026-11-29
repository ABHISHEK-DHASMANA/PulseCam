/**
 * Eight-state facial-expression classifier. Scores describe visible expression cues,
 * not a person's internal emotional state.
 */
import type { Blendshapes } from '../faceTracker';
import { extractFeatures, type EngineeredFeatures } from './features';
import {
  EMOTION_LABELS, DEFAULT_EMOTION_GAINS,
  type EmotionLabel, type EmotionScores, type EmotionGains, type EmotionResult,
} from './types';
export * from './types';
export { extractFeatures, featuresToVector, TemporalFeatureTracker } from './features';
export type { EngineeredFeatures, TemporalFeatures } from './features';

const clamp = (n: number): number => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
const avg = (a: number, b: number): number => (a + b) / 2;

export type FeatureBaseline = Partial<Record<keyof EngineeredFeatures, number>>;

export function averageBlendshapes(samples: Blendshapes[]): Blendshapes {
  if (!samples.length) return {};
  const keys = new Set(samples.flatMap((s) => Object.keys(s)));
  const out: Blendshapes = {};
  for (const key of keys) out[key] = samples.reduce((sum, s) => sum + (s[key] ?? 0), 0) / samples.length;
  return out;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function normalizeFeatures(
  features: EngineeredFeatures,
  baseline: FeatureBaseline,
  peaks: Partial<Record<keyof EngineeredFeatures, number>>
): EngineeredFeatures {
  const normalized = { ...features };
  for (const key of Object.keys(features) as (keyof EngineeredFeatures)[]) {
    const value = Number.isFinite(features[key]) ? features[key] : 0;
    const baseValue = baseline?.[key];
    const peakValue = peaks?.[key];
    const validRange = Number.isFinite(baseValue)
      && Number.isFinite(peakValue)
      && (peakValue as number) > (baseValue as number) + 1e-6;
    if (!validRange) {
      // Degenerate / corrupt ranges must not flatten the whole signal to zero.
      // Use the same uncalibrated scaling as the live rule-based fallback.
      const factor = key === 'smile' || key === 'smileMax' || key === 'mouthSmileLeft' || key === 'mouthSmileRight'
        ? 1.5
        : 2;
      normalized[key] = clamp(value * factor);
      continue;
    }
    const base = baseValue as number;
    const peak = peakValue as number;
    const denominator = peak - base + 0.02;
    if (value <= base) normalized[key] = 0;
    else if (value >= peak) normalized[key] = 1;
    else normalized[key] = clamp((value - base) / denominator);
  }
  return normalized;
}

/**
 * Fallback scaling used only when no complete personal profile is available.
 * Smile gets a 1.5x boost; other engineered action features get 2x.
 */
export function scaleDefaultFeatures(features: EngineeredFeatures): EngineeredFeatures {
  const scaled = { ...features };
  for (const key of Object.keys(scaled) as (keyof EngineeredFeatures)[]) {
    const factor = key === 'smile' || key === 'smileMax' || key === 'mouthSmileLeft' || key === 'mouthSmileRight'
      ? 1.5
      : 2;
    scaled[key] = clamp(scaled[key] * factor);
  }
  return scaled;
}

export function scoreEmotions(f: EngineeredFeatures, gains: EmotionGains = DEFAULT_EMOTION_GAINS): EmotionScores {
  const mouthSmileLeft = f.mouthSmileLeft;
  const mouthSmileRight = f.mouthSmileRight;
  const anger = 0.35*f.browDown + 0.20*f.eyeSquint + 0.20*f.mouthPress +
    0.15*f.noseSneer + 0.10*avg(f.mouthRollUpper, f.mouthRollLower) -
    0.5*f.smile + 0.15*f.mouthLowerDown;
  const raw: EmotionScores = {
    Happy: 0.60*f.smile + 0.25*f.cheekSquint + 0.15*f.eyeSquint,
    Sad: 0.30*f.frown + 0.25*f.browInnerUp + 0.20*f.mouthShrugLower +
      0.10*f.mouthPressLower + 0.10*f.mouthRollLower + 0.05*f.eyeLookDown,
    Angry: anger,
    Surprised: 0.35*f.browOuterUp + 0.25*f.browInnerUp + 0.20*f.eyeWide + 0.20*f.jawOpen,
    // Fear needs the sideways-stretched mouth / upward gaze cue; an open jaw
    // with wide eyes alone is classified as Surprise, not Fear.
    Fear: (0.30*f.browInnerUp + 0.30*f.eyeWide + 0.20*f.mouthStretch +
      0.10*f.jawOpen + 0.10*f.eyeLookUp - 0.4*f.browDown) *
      (0.5 + 0.5*Math.max(f.mouthStretch, f.eyeLookUp)),
    Disgust: 0.35*f.noseSneer + 0.30*f.mouthUpperUp + 0.15*f.browDown +
      0.10*f.mouthShrugUpper + 0.10*f.mouthLowerDown,
    Contempt: 0.50*f.asymSmile + 0.30*f.asymDimple +
      0.20*Math.max(mouthSmileLeft, mouthSmileRight) -
      0.5*Math.min(mouthSmileLeft, mouthSmileRight),
    Neutral: 0,
  };
  for (const label of EMOTION_LABELS.filter((x) => x !== 'Neutral')) raw[label] = clamp(raw[label] * gains[label]);
  const strongest = Math.max(...EMOTION_LABELS.filter((x) => x !== 'Neutral').map((x) => raw[x]));
  // Neutral is eligible only while every non-neutral score is below 0.25.
  raw.Neutral = strongest < 0.25 ? clamp(1 - strongest) : 0;
  return raw;
}

export function classifyEmotion(
  blendshapes: Blendshapes,
  baseline?: Blendshapes | null,
  gains: EmotionGains = DEFAULT_EMOTION_GAINS,
  normalization?: { baseline: FeatureBaseline; peaks: Partial<Record<keyof EngineeredFeatures, number>> }
): EmotionResult {
  const rawFeatures = extractFeatures(blendshapes);
  const baselineFeatures = baseline ? extractFeatures(baseline) : null;
  const features = normalization
    ? normalizeFeatures(rawFeatures, normalization.baseline, normalization.peaks)
    : baselineFeatures
      ? scaleDefaultFeatures(Object.fromEntries(Object.keys(rawFeatures).map((key) => {
          const k = key as keyof EngineeredFeatures;
          return [k, clamp(rawFeatures[k] - (baselineFeatures[k] ?? 0))];
        })) as unknown as EngineeredFeatures)
      : scaleDefaultFeatures(rawFeatures);
  const rawScores = scoreEmotions(features, gains);
  const nonNeutralMax = Math.max(...EMOTION_LABELS.filter((x) => x !== 'Neutral').map((x) => rawScores[x]));
  const candidates = nonNeutralMax < 0.25 ? EMOTION_LABELS : EMOTION_LABELS.filter((x) => x !== 'Neutral');
  const label = candidates.reduce((best, candidate) =>
    rawScores[candidate] > rawScores[best] ? candidate : best, candidates[0]);
  const ranked = [...EMOTION_LABELS].sort((a, b) => rawScores[b] - rawScores[a]);
  const max = Math.max(0.0001, rawScores[label]);
  const displayBars = Object.fromEntries(EMOTION_LABELS.map((x) => [x, Math.round(rawScores[x] / max * 100)])) as EmotionResult['displayBars'];
  return {
    label,
    top2: ranked.slice(0, 2).map((x) => ({ label: x, score: rawScores[x] })),
    scores: { ...rawScores },
    displayBars,
    rawScores,
    confidence: Math.round(clamp(rawScores[label]) * 100),
  };
}

export function computeFacialTension(bs: Blendshapes, baseline?: Blendshapes | null): number {
  const f = extractFeatures(bs);
  const b = baseline ? extractFeatures(baseline) : null;
  const delta = (k: keyof EngineeredFeatures): number => Math.max(0, f[k] - (b?.[k] ?? 0));
  return clamp(0.45*delta('browDown') + 0.35*delta('mouthPress') + 0.20*delta('jawForward'));
}

export class EmotionSmoother {
  private values: EmotionScores | null = null;
  private current: EmotionLabel = 'Neutral';
  private candidate: EmotionLabel | null = null;
  private candidateSince = 0;

  constructor(
    private readonly alpha = 0.3,
    private readonly hysteresisMs = 400,
    private readonly lead = 0.1
  ) {}

  update(input: EmotionResult, now: number): EmotionResult {
    const currentTime = Number.isFinite(now) ? now : 0;
    const hasInvalidScore = EMOTION_LABELS.some((label) => !Number.isFinite(input.scores?.[label]));
    const cleanScores = Object.fromEntries(
      EMOTION_LABELS.map((label) => [label, clamp(input.scores?.[label] ?? 0)])
    ) as EmotionScores;

    // Never allow NaN/Infinity to poison the EMA indefinitely.
    if (hasInvalidScore || !Number.isFinite(now)) this.reset();

    if (!this.values) this.values = { ...cleanScores };
    else {
      for (const label of EMOTION_LABELS) {
        const next = this.alpha * cleanScores[label] + (1 - this.alpha) * this.values[label];
        this.values[label] = Number.isFinite(next) ? clamp(next) : 0;
      }
    }

    const nonNeutral = EMOTION_LABELS.filter((label) => label !== 'Neutral');
    const strongestNonNeutral = Math.max(...nonNeutral.map((label) => this.values![label]));
    // Re-apply the eligibility rule after smoothing. Neutral's complement score
    // must not outrank a real expression and pin the label to Neutral.
    this.values.Neutral = strongestNonNeutral < 0.25
      ? clamp(1 - strongestNonNeutral)
      : 0;

    const target = strongestNonNeutral < 0.25
      ? 'Neutral'
      : nonNeutral.reduce((best, label) =>
          this.values![label] > this.values![best] ? label : best, nonNeutral[0]);

    if (target !== this.current) {
      const canSwitch = this.current === 'Neutral'
        ? target !== 'Neutral' && this.values[target] >= 0.25
        : target === 'Neutral'
          ? strongestNonNeutral < 0.25
          : this.values[target] >= this.values[this.current] + this.lead;

      if (canSwitch) {
        if (this.candidate !== target) {
          this.candidate = target;
          this.candidateSince = currentTime;
        } else if (currentTime - this.candidateSince >= this.hysteresisMs) {
          this.current = target;
          this.candidate = null;
        }
      } else {
        this.candidate = null;
      }
    } else {
      this.candidate = null;
    }

    const sorted = [...EMOTION_LABELS].sort((a, b) => this.values![b] - this.values![a]);
    const winnerScore = Math.max(0.0001, this.values[this.current]);
    return {
      ...input,
      label: this.current,
      scores: { ...this.values },
      top2: sorted.slice(0, 2).map((label) => ({ label, score: this.values![label] })),
      displayBars: Object.fromEntries(
        EMOTION_LABELS.map((label) => [label, Math.round(this.values![label] / winnerScore * 100)])
      ) as EmotionResult['displayBars'],
      confidence: Math.round(clamp(this.values[this.current]) * 100),
    };
  }

  reset(): void {
    this.values = null;
    this.current = 'Neutral';
    this.candidate = null;
    this.candidateSince = 0;
  }
}

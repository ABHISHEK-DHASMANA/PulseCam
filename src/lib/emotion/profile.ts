import { BASE_FEATURE_KEYS, type EngineeredFeatures } from './features';
import { EMOTION_LABELS, type EmotionGains } from './types';
import type { LogisticModel } from './model';

export const EMOTION_PROFILE_KEY = 'pulsecam_emotion_profile_v2';
export const EMOTION_PROFILE_DRAFT_KEY = 'pulsecam_emotion_profile_draft_v2';
export const EMOTION_GAIN_KEY = 'pulsecam_emotion_gains_v2';
export const EMOTION_MODE_KEY = 'pulsecam_emotion_mode';
export const MIN_PROFILE_SAMPLES_PER_EMOTION = 8;

export interface CalibrationSamples {
  [label: string]: number[][];
}

export interface StoredEmotionProfile {
  version: 2;
  samples: CalibrationSamples;
  gains: EmotionGains;
  baseline: Partial<Record<keyof EngineeredFeatures, number>>;
  noise?: Partial<Record<keyof EngineeredFeatures, number>>;
  peaks: Partial<Record<keyof EngineeredFeatures, number>>;
  model?: LogisticModel;
}

export function hasEnoughCalibrationSamples(samples: CalibrationSamples | null | undefined): boolean {
  if (!samples || typeof samples !== 'object') return false;
  return EMOTION_LABELS.every((label) => {
    const rows = samples[label];
    return Array.isArray(rows)
      && rows.length >= MIN_PROFILE_SAMPLES_PER_EMOTION
      && rows.every((row) => Array.isArray(row) && row.length >= 52
        && row.slice(0, 52).every((value) => Number.isFinite(value) && value >= 0 && value <= 1));
  });
}

function validNumericFeatureMap(
  values: Partial<Record<keyof EngineeredFeatures, number>> | undefined
): values is Record<keyof EngineeredFeatures, number> {
  return !!values && BASE_FEATURE_KEYS.every((key) =>
    Number.isFinite(values[key]) && (values[key] as number) >= 0 && (values[key] as number) <= 1
  );
}

function validModel(model: LogisticModel | undefined): boolean {
  if (model === undefined) return true;
  if (!model || !Array.isArray(model.means) || !Array.isArray(model.scales)
    || !Array.isArray(model.weights) || !Array.isArray(model.biases)
    || !Array.isArray(model.labels) || model.labels.length !== EMOTION_LABELS.length
    || model.labels.some((label, index) => label !== EMOTION_LABELS[index])) return false;
  const count = model.featureCount;
  return Number.isInteger(count) && count > 0
    && model.means.length === count && model.scales.length === count
    && model.means.every(Number.isFinite) && model.scales.every((value) => Number.isFinite(value) && value > 0)
    && model.weights.length === EMOTION_LABELS.length
    && model.weights.every((row) => Array.isArray(row) && row.length === count && row.every(Number.isFinite))
    && model.biases.length === EMOTION_LABELS.length && model.biases.every(Number.isFinite);
}

export function isValidEmotionProfile(value: unknown): value is StoredEmotionProfile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<StoredEmotionProfile>;
  if (profile.version !== 2 || !profile.gains || !profile.samples) return false;
  if (!EMOTION_LABELS.every((label) => Number.isFinite(profile.gains?.[label]))) return false;
  if (!hasEnoughCalibrationSamples(profile.samples)) return false;
  if (!validNumericFeatureMap(profile.baseline) || !validNumericFeatureMap(profile.peaks)) return false;
  if (!BASE_FEATURE_KEYS.every((key) => (profile.peaks![key] as number) > (profile.baseline![key] as number) + 1e-6)) return false;
  return validModel(profile.model);
}

/** Drafts retain partial calibration progress but are never used by the live classifier. */
export function isValidCalibrationDraft(value: unknown): value is StoredEmotionProfile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<StoredEmotionProfile>;
  if (profile.version !== 2 || !profile.samples || !profile.gains) return false;
  return EMOTION_LABELS.every((label) => Array.isArray(profile.samples?.[label])
    && profile.samples![label].every((row) => Array.isArray(row) && row.length >= 52
      && row.slice(0, 52).every((value) => Number.isFinite(value) && value >= 0 && value <= 1)))
    && EMOTION_LABELS.every((label) => Number.isFinite(profile.gains?.[label]));
}

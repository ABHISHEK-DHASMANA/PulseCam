/**
 * Facial blendshape feature engineering.
 *
 * Converts the 52 MediaPipe FaceLandmarker blendshape scores (0..1) into
 * engineered facial action features:
 *   - Paired left/right shapes: BOTH average and max
 *   - Asymmetry features: asymSmile, asymDimple, asymBrow
 *   - Temporal features over the last 5 frames: mean and velocity (change)
 *     of the 8 most informative features
 */

import type { Blendshapes } from '../faceTracker';

export const BLENDSHAPE_NAMES: readonly string[] = [
  '_neutral',
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'cheekPuff', 'cheekSquintLeft', 'cheekSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'eyeLookDownLeft', 'eyeLookDownRight',
  'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight',
  'eyeLookUpLeft', 'eyeLookUpRight', 'eyeSquintLeft', 'eyeSquintRight',
  'eyeWideLeft', 'eyeWideRight',
  'jawForward', 'jawLeft', 'jawOpen', 'jawRight',
  'mouthClose', 'mouthDimpleLeft', 'mouthDimpleRight',
  'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel',
  'mouthLeft', 'mouthLowerDownLeft', 'mouthLowerDownRight',
  'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight',
  'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper',
  'mouthSmileLeft', 'mouthSmileRight', 'mouthStretchLeft', 'mouthStretchRight',
  'mouthUpperUpLeft', 'mouthUpperUpRight', 'noseSneerLeft', 'noseSneerRight',
];

/** Raw category names required by the expression feature extractor. */
export const REQUIRED_EMOTION_BLENDSHAPES = [
  'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight',
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'eyeWideLeft', 'eyeWideRight', 'eyeSquintLeft', 'eyeSquintRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'noseSneerLeft', 'noseSneerRight',
  'jawOpen', 'jawForward', 'mouthPressLeft', 'mouthPressRight',
  'mouthStretchLeft', 'mouthStretchRight', 'mouthShrugLower', 'mouthShrugUpper',
  'mouthRollLower', 'mouthRollUpper', 'mouthPucker', 'mouthFunnel',
  'mouthUpperUpLeft', 'mouthUpperUpRight', 'mouthLowerDownLeft', 'mouthLowerDownRight',
  'mouthDimpleLeft', 'mouthDimpleRight', 'cheekSquintLeft', 'cheekSquintRight',
  'eyeLookDownLeft', 'eyeLookDownRight', 'eyeLookUpLeft', 'eyeLookUpRight', 'mouthClose',
] as const;

const warnedMissingFeatureNames = new Set<string>();

function readBlendshape(bs: Blendshapes, name: string): number {
  if (!Object.prototype.hasOwnProperty.call(bs, name) && !warnedMissingFeatureNames.has(name)) {
    warnedMissingFeatureNames.add(name);
    console.warn(`[PulseCam] Required blendshape "${name}" is missing from feature input; defaulting it to 0.`);
  }
  const value = bs?.[name] ?? 0;
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

export interface EngineeredFeatures {
  // Paired averages (0..1)
  smile: number;
  frown: number;
  browDown: number;
  browInnerUp: number;
  browOuterUp: number;
  eyeWide: number;
  eyeSquint: number;
  eyeBlink: number;
  noseSneer: number;
  mouthPress: number;
  mouthPressLower: number;
  mouthStretch: number;
  mouthUpperUp: number;
  mouthLowerDown: number;
  mouthShrugLower: number;
  mouthShrugUpper: number;
  mouthRollLower: number;
  mouthRollUpper: number;
  mouthPucker: number;
  mouthFunnel: number;
  mouthDimple: number;
  cheekSquint: number;
  jawOpen: number;
  jawForward: number;
  eyeLookDown: number;
  eyeLookUp: number;

  // Paired maxes (0..1)
  smileMax: number;
  frownMax: number;
  browDownMax: number;
  browOuterUpMax: number;
  eyeWideMax: number;
  eyeSquintMax: number;
  eyeBlinkMax: number;
  noseSneerMax: number;
  mouthPressMax: number;
  mouthStretchMax: number;
  mouthUpperUpMax: number;
  mouthLowerDownMax: number;
  mouthDimpleMax: number;
  cheekSquintMax: number;
  eyeLookDownMax: number;
  eyeLookUpMax: number;

  // Raw left/right smile & mouthClose for Contempt & jaw clench
  mouthSmileLeft: number;
  mouthSmileRight: number;
  mouthClose: number;

  // Asymmetry features (0..1)
  asymSmile: number;
  asymDimple: number;
  asymBrow: number;
}

/** Names of the base engineered features stored in personal normalization. */
export const BASE_FEATURE_KEYS: (keyof EngineeredFeatures)[] = [
  'smile',
  'frown',
  'browDown',
  'browInnerUp',
  'browOuterUp',
  'eyeWide',
  'eyeSquint',
  'eyeBlink',
  'noseSneer',
  'mouthPress',
  'mouthPressLower',
  'mouthStretch',
  'mouthUpperUp',
  'mouthLowerDown',
  'mouthShrugLower',
  'mouthShrugUpper',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthPucker',
  'mouthFunnel',
  'mouthDimple',
  'cheekSquint',
  'jawOpen',
  'jawForward',
  'eyeLookDown',
  'eyeLookUp',
  'smileMax',
  'frownMax',
  'browDownMax',
  'browOuterUpMax',
  'eyeWideMax',
  'eyeSquintMax',
  'eyeBlinkMax',
  'noseSneerMax',
  'mouthPressMax',
  'mouthStretchMax',
  'mouthUpperUpMax',
  'mouthLowerDownMax',
  'mouthDimpleMax',
  'cheekSquintMax',
  'eyeLookDownMax',
  'eyeLookUpMax',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthClose',
  'asymSmile',
  'asymDimple',
  'asymBrow',
];

/** 8 most informative features for temporal mean & velocity tracking. */
export const TEMPORAL_KEYS = [
  'smile',
  'frown',
  'browDown',
  'browInnerUp',
  'browOuterUp',
  'eyeWide',
  'noseSneer',
  'jawOpen',
] as const;

export type TemporalKey = (typeof TEMPORAL_KEYS)[number];

export interface TemporalFeatures {
  mean: Record<TemporalKey, number>;
  velocity: Record<TemporalKey, number>;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function pair(bs: Blendshapes, leftKey: string, rightKey: string): { avg: number; max: number; diff: number } {
  const l = readBlendshape(bs, leftKey);
  const r = readBlendshape(bs, rightKey);
  return {
    avg: (l + r) / 2,
    max: Math.max(l, r),
    diff: Math.abs(l - r),
  };
}

/**
 * Convert 52 raw MediaPipe blendshapes into engineered features (all 0..1).
 */
export function extractFeatures(bs: Blendshapes): EngineeredFeatures {
  const smileP = pair(bs, 'mouthSmileLeft', 'mouthSmileRight');
  const frownP = pair(bs, 'mouthFrownLeft', 'mouthFrownRight');
  const browDownP = pair(bs, 'browDownLeft', 'browDownRight');
  const browOuterUpP = pair(bs, 'browOuterUpLeft', 'browOuterUpRight');
  const eyeWideP = pair(bs, 'eyeWideLeft', 'eyeWideRight');
  const eyeSquintP = pair(bs, 'eyeSquintLeft', 'eyeSquintRight');
  const eyeBlinkP = pair(bs, 'eyeBlinkLeft', 'eyeBlinkRight');
  const noseSneerP = pair(bs, 'noseSneerLeft', 'noseSneerRight');
  const mouthPressP = pair(bs, 'mouthPressLeft', 'mouthPressRight');
  const mouthStretchP = pair(bs, 'mouthStretchLeft', 'mouthStretchRight');
  const mouthUpperUpP = pair(bs, 'mouthUpperUpLeft', 'mouthUpperUpRight');
  const mouthLowerDownP = pair(bs, 'mouthLowerDownLeft', 'mouthLowerDownRight');
  const mouthDimpleP = pair(bs, 'mouthDimpleLeft', 'mouthDimpleRight');
  const cheekSquintP = pair(bs, 'cheekSquintLeft', 'cheekSquintRight');
  const eyeLookDownP = pair(bs, 'eyeLookDownLeft', 'eyeLookDownRight');
  const eyeLookUpP = pair(bs, 'eyeLookUpLeft', 'eyeLookUpRight');

  return {
    smile: smileP.avg,
    frown: frownP.avg,
    browDown: browDownP.avg,
    browInnerUp: readBlendshape(bs, 'browInnerUp'),
    browOuterUp: browOuterUpP.avg,
    eyeWide: eyeWideP.avg,
    eyeSquint: eyeSquintP.avg,
    eyeBlink: eyeBlinkP.avg,
    noseSneer: noseSneerP.avg,
    mouthPress: mouthPressP.avg,
    mouthPressLower: clamp01(mouthPressP.avg * mouthLowerDownP.avg),
    mouthStretch: mouthStretchP.avg,
    mouthUpperUp: mouthUpperUpP.avg,
    mouthLowerDown: mouthLowerDownP.avg,
    mouthShrugLower: readBlendshape(bs, 'mouthShrugLower'),
    mouthShrugUpper: readBlendshape(bs, 'mouthShrugUpper'),
    mouthRollLower: readBlendshape(bs, 'mouthRollLower'),
    mouthRollUpper: readBlendshape(bs, 'mouthRollUpper'),
    mouthPucker: readBlendshape(bs, 'mouthPucker'),
    mouthFunnel: readBlendshape(bs, 'mouthFunnel'),
    mouthDimple: mouthDimpleP.avg,
    cheekSquint: cheekSquintP.avg,
    jawOpen: readBlendshape(bs, 'jawOpen'),
    jawForward: readBlendshape(bs, 'jawForward'),
    eyeLookDown: eyeLookDownP.avg,
    eyeLookUp: eyeLookUpP.avg,

    smileMax: smileP.max,
    frownMax: frownP.max,
    browDownMax: browDownP.max,
    browOuterUpMax: browOuterUpP.max,
    eyeWideMax: eyeWideP.max,
    eyeSquintMax: eyeSquintP.max,
    eyeBlinkMax: eyeBlinkP.max,
    noseSneerMax: noseSneerP.max,
    mouthPressMax: mouthPressP.max,
    mouthStretchMax: mouthStretchP.max,
    mouthUpperUpMax: mouthUpperUpP.max,
    mouthLowerDownMax: mouthLowerDownP.max,
    mouthDimpleMax: mouthDimpleP.max,
    cheekSquintMax: cheekSquintP.max,
    eyeLookDownMax: eyeLookDownP.max,
    eyeLookUpMax: eyeLookUpP.max,

    mouthSmileLeft: readBlendshape(bs, 'mouthSmileLeft'),
    mouthSmileRight: readBlendshape(bs, 'mouthSmileRight'),
    mouthClose: readBlendshape(bs, 'mouthClose'),

    asymSmile: smileP.diff,
    asymDimple: mouthDimpleP.diff,
    asymBrow: browDownP.diff,
  };
}

/**
 * Convert an EngineeredFeatures object into a flat numeric array (for ML model).
 */
export function featuresToVector(
  f: EngineeredFeatures,
  temporal?: TemporalFeatures | null
): number[] {
  const base = BASE_FEATURE_KEYS.map((k) => f[k]);
  if (!temporal) {
    // Pad temporal slots with current values & 0 velocity when single-frame
    const tMeans = TEMPORAL_KEYS.map((k) => f[k]);
    const tVels = TEMPORAL_KEYS.map(() => 0);
    return [...base, ...tMeans, ...tVels];
  }
  const tMeans = TEMPORAL_KEYS.map((k) => temporal.mean[k]);
  const tVels = TEMPORAL_KEYS.map((k) => temporal.velocity[k]);
  return [...base, ...tMeans, ...tVels];
}

/**
 * Compute temporal mean and velocity over the last 5 frames.
 */
export class TemporalFeatureTracker {
  private readonly windowSize: number;
  private history: EngineeredFeatures[] = [];

  constructor(windowSize = 5) {
    this.windowSize = windowSize;
  }

  update(f: EngineeredFeatures): TemporalFeatures {
    this.history.push(f);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const mean = {} as Record<TemporalKey, number>;
    const velocity = {} as Record<TemporalKey, number>;
    const n = this.history.length;
    const first = this.history[0];
    const last = this.history[n - 1];

    for (const k of TEMPORAL_KEYS) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += this.history[i][k];
      mean[k] = sum / n;
      velocity[k] = last[k] - first[k];
    }

    return { mean, velocity };
  }

  reset(): void {
    this.history = [];
  }
}

/**
 * Mirror left/right paired blendshapes for data augmentation.
 */
export function mirrorBlendshapes(bs: Blendshapes): Blendshapes {
  const mirrored: Blendshapes = {};
  for (const [key, val] of Object.entries(bs)) {
    if (key.endsWith('Left')) {
      const rightKey = key.slice(0, -4) + 'Right';
      mirrored[rightKey] = val;
    } else if (key.endsWith('Right')) {
      const leftKey = key.slice(0, -5) + 'Left';
      mirrored[leftKey] = val;
    } else {
      mirrored[key] = val;
    }
  }
  return mirrored;
}

/**
 * Mirror an EngineeredFeatures object (swaps mouthSmileLeft <-> mouthSmileRight).
 */
export function mirrorFeatures(f: EngineeredFeatures): EngineeredFeatures {
  return {
    ...f,
    mouthSmileLeft: f.mouthSmileRight,
    mouthSmileRight: f.mouthSmileLeft,
  };
}

/**
 * MediaPipe FaceLandmarker wrapper.
 *
 * Loads the MediaPipe Tasks Vision WASM and face landmark model, then
 * provides a detectForVideo helper used in the rAF loop.
 *
 * Key considerations:
 * - FaceLandmarker must be initialised once and reused (expensive to create).
 * - detectForVideo is called only when video.readyState >= 2, using a strictly
 *   increasing performance.now() timestamp for every animation-frame detection.
 * - GPU delegate is tried first; CPU is used as fallback.
 * - outputFaceBlendshapes is enabled so facial expression scores (0 to 1)
 *   are available alongside landmarks on every detected frame.
 */

import {
  FaceLandmarker,
  FilesetResolver,
  type FaceLandmarkerResult,
} from '@mediapipe/tasks-vision';

export type { FaceLandmarkerResult };

/** The 52 canonical MediaPipe FaceLandmarker blendshape category names. */
export const BLENDSHAPE_NAMES = [
  '_neutral','browDownLeft','browDownRight','browInnerUp','browOuterUpLeft','browOuterUpRight',
  'cheekPuff','cheekSquintLeft','cheekSquintRight','eyeBlinkLeft','eyeBlinkRight',
  'eyeLookDownLeft','eyeLookDownRight','eyeLookInLeft','eyeLookInRight','eyeLookOutLeft','eyeLookOutRight',
  'eyeLookUpLeft','eyeLookUpRight','eyeSquintLeft','eyeSquintRight','eyeWideLeft','eyeWideRight',
  'jawForward','jawLeft','jawOpen','jawRight','mouthClose','mouthDimpleLeft','mouthDimpleRight',
  'mouthFrownLeft','mouthFrownRight','mouthFunnel','mouthLeft','mouthLowerDownLeft','mouthLowerDownRight',
  'mouthPressLeft','mouthPressRight','mouthPucker','mouthRight','mouthRollLower','mouthRollUpper',
  'mouthShrugLower','mouthShrugUpper','mouthSmileLeft','mouthSmileRight','mouthStretchLeft','mouthStretchRight',
  'mouthUpperUpLeft','mouthUpperUpRight','noseSneerLeft','noseSneerRight',
] as const;
export type BlendshapeName = (typeof BLENDSHAPE_NAMES)[number];
/** Typed map; absent detector categories are represented as zero. */
export type Blendshapes = Partial<Record<BlendshapeName, number>> & Record<string, number>;

const WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let _landmarker: FaceLandmarker | null = null;
let _loading = false;
let _loadPromise: Promise<FaceLandmarker> | null = null;

/**
 * Initialise (or return the cached) FaceLandmarker.
 * GPU is attempted first; on failure, falls back to CPU.
 */
export async function initFaceLandmarker(): Promise<FaceLandmarker> {
  if (_landmarker) return _landmarker;
  if (_loadPromise) return _loadPromise;

  _loading = true;
  _loadPromise = (async () => {
    const vision = await FilesetResolver.forVisionTasks(WASM_URL);

    const tryCreate = async (delegate: 'GPU' | 'CPU'): Promise<FaceLandmarker> => {
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate,
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
      });
    };

    try {
      _landmarker = await tryCreate('GPU');
    } catch {
      console.warn('[PulseCam] GPU delegate failed, falling back to CPU.');
      _landmarker = await tryCreate('CPU');
    }

    _loading = false;
    return _landmarker;
  })();

  return _loadPromise;
}

/** Check whether the landmarker has been initialised. */
export function isLandmarkerReady(): boolean {
  return _landmarker !== null && !_loading;
}

/** Destroy the landmarker and reset the cache. Call on unmount. */
export function closeFaceLandmarker(): void {
  if (_landmarker) {
    _landmarker.close();
    _landmarker = null;
    _loadPromise = null;
    _loading = false;
  }
}

let _lastDetectionTimestamp = -Infinity;
const _warnedMissingCategories = new Set<string>();

/**
 * Run face landmark and blendshape detection on the current video frame.
 * The supplied timestamp is forced to be strictly increasing as required by
 * MediaPipe VIDEO mode. The caller schedules this once per animation frame.
 */
export function detectFace(
  video: HTMLVideoElement,
  timestamp = performance.now()
): FaceLandmarkerResult | null {
  if (!_landmarker) return null;
  if (video.readyState < 2) return null;

  const safeTimestamp = Math.max(
    Number.isFinite(timestamp) ? timestamp : performance.now(),
    _lastDetectionTimestamp + 0.001
  );
  _lastDetectionTimestamp = safeTimestamp;

  try {
    return _landmarker.detectForVideo(video, safeTimestamp);
  } catch (err) {
    console.error('[PulseCam] detectForVideo error:', err);
    return null;
  }
}

/**
 * Extract all 52 canonical blendshape scores into a typed map.
 * Missing categories are explicitly zero-filled and warned about once so a
 * changed/incorrect MediaPipe category name cannot silently disable features.
 */
export function extractBlendshapes(result: FaceLandmarkerResult): Blendshapes | null {
  const categories = result?.faceBlendshapes?.[0]?.categories ?? [];
  if (categories.length === 0) return null;

  const scores = Object.fromEntries(
    BLENDSHAPE_NAMES.map((name) => [name, 0])
  ) as Blendshapes;
  const received = new Set<string>();

  for (const category of categories) {
    const name = category?.categoryName;
    if (!name) continue;
    if ((BLENDSHAPE_NAMES as readonly string[]).includes(name)) {
      const score = Number(category.score);
      scores[name as BlendshapeName] = Number.isFinite(score)
        ? Math.max(0, Math.min(1, score))
        : 0;
      received.add(name);
    }
  }

  for (const name of BLENDSHAPE_NAMES) {
    if (!received.has(name) && !_warnedMissingCategories.has(name)) {
      _warnedMissingCategories.add(name);
      console.warn(`[PulseCam] FaceLandmarker did not return blendshape "${name}"; defaulting it to 0.`);
    }
  }

  return scores;
}

/** Reset the frame tracker (call when stopping the camera). */
export function resetFrameTracker(): void {
  _lastDetectionTimestamp = -Infinity;
}

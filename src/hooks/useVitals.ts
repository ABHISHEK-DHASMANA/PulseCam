/**
 * useVitals — the main rPPG & facial emotion pipeline hook.
 *
 * Manages:
 *   - Camera stream
 *   - MediaPipe FaceLandmarker initialisation (landmarks + blendshapes)
 *   - Per-frame rAF loop (face detection, ROI sampling, emotion classification)
 *   - 3-second resting neutral face calibration
 *   - Per-second DSP (POS/GREEN → detrend → filter → FFT → vitals + stress index)
 *   - BPM smoothing and jump rejection
 *   - Quality gate (stops updating vitals when quality is bad)
 *   - Demo mode (synthetic signal + synthetic blendshapes, no camera)
 *   - 60-second test session management with Mood & Pulse timeline
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { RingBuffer } from '../lib/signal/buffer';
import type { Sample } from '../lib/signal/buffer';
import { estimateVitals } from '../lib/signal/vitals';
import type { VitalsResult, Method } from '../lib/signal/vitals';
import { startCamera, stopCamera } from '../lib/camera';
import type { CameraError, CameraFacing } from '../lib/camera';
import {
  initFaceLandmarker,
  detectFace,
  extractBlendshapes,
  closeFaceLandmarker,
  resetFrameTracker,
  type Blendshapes,
} from '../lib/faceTracker';
import { extractROI, assessQuality } from '../lib/roi';
import type { NoseTipHistory } from '../lib/roi';
import {
  classifyEmotion,
  computeFacialTension,
  averageBlendshapes,
  EmotionSmoother,
  type EmotionResult,
  EMOTION_LABELS,
  type EmotionDebugInfo,
} from '../lib/emotion';
import { extractFeatures, TemporalFeatureTracker } from '../lib/emotion/features';
import { normalizeFeatures } from '../lib/emotion';
import { predictEmotion } from '../lib/emotion/model';
import { DEFAULT_EMOTION_GAINS } from '../lib/emotion/types';
import { EMOTION_PROFILE_KEY, EMOTION_PROFILE_DRAFT_KEY, EMOTION_MODE_KEY, isValidEmotionProfile, type StoredEmotionProfile } from '../lib/emotion/profile';
import { getDemoSample, getDemoBlendshapes } from '../lib/demoSignal';
import {
  saveSession,
  generateSessionId,
  computeEmotionSummary,
  type SessionRecord,
  type TimelinePoint,
} from '../lib/storage';

const BUFFER_CAPACITY = 30 * 30; // 30 s at 30 Hz
const DSP_INTERVAL_MS = 1000;    // run heavy DSP once per second
const CALIBRATION_MS = 3000;     // 3-second neutral face calibration

/** EMA alpha for BPM smoothing. */
const BPM_EMA_ALPHA = 0.3;
/** Max jump (BPM) in one second before we start a 3-second counter. */
const MAX_JUMP_BPM = 15;

type EmotionProfileRuntime = StoredEmotionProfile;


export interface FaceAnchor {
  /** Normalized [0, 1] x coordinate of top-center of face. */
  x: number;
  /** Normalized [0, 1] y coordinate above top of face. */
  y: number;
}

export interface UseVitalsState {
  isRunning: boolean;
  isLoading: boolean;
  cameraError: CameraError | null;
  vitals: VitalsResult | null;
  smoothedBPM: number | null;
  qualityWarning: string | null;
  method: Method;
  demoMode: boolean;
  facing: CameraFacing;
  /** Seconds elapsed in the current 60-s test, or null if no test running. */
  testProgress: number | null;
  lastSession: SessionRecord | null;
  /** Real-time smoothed facial emotion. */
  emotion: EmotionResult | null;
  /** Live ROI polygons in video pixel coordinates. */
  overlayPolygons: { x: number; y: number }[][];
  /** Normalized face anchor for drawing emotion label on overlay. */
  faceAnchor: FaceAnchor | null;
  /** Live Mood & Pulse timeline points. */
  timeline: TimelinePoint[];
  /** Neutral calibration state. */
  isCalibrating: boolean;
  calibrationProgress: number;
  hasBaseline: boolean;
  liveBlendshapes: Blendshapes | null;
  emotionDebug: EmotionDebugInfo;
}

export interface UseVitalsActions {
  start: () => Promise<void>;
  stop: () => void;
  setMethod: (m: Method) => void;
  setDemoMode: (v: boolean) => void;
  switchCamera: () => void;
  startTest: () => void;
  stopTest: () => void;
  calibrateNeutral: () => void;
  resetCalibration: () => void;
  resetEmotionProfile: () => void;
}

export interface UseVitalsReturn extends UseVitalsState, UseVitalsActions {
  videoRef: React.RefObject<HTMLVideoElement>;
}

export function useVitals(): UseVitalsReturn {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const bufferRef = useRef(new RingBuffer(BUFFER_CAPACITY));
  const dspTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const noseTipRef = useRef<NoseTipHistory>({ times: [], xs: [] });

  // BPM smoothing state
  const smoothedBPMRef = useRef<number | null>(null);
  const jumpCountRef = useRef(0);
  const pendingBPMRef = useRef<number | null>(null);
  const sessionStartRef = useRef<number>(0);
  const baselineBpmSamplesRef = useRef<number[]>([]);
  const baselineBpmRef = useRef<number | null>(null);

  // Emotion & calibration state
  const emotionSmootherRef = useRef(new EmotionSmoother(0.3, 400, 0.1));
  const temporalTrackerRef = useRef(new TemporalFeatureTracker(5));
  const emotionProfileRawRef = useRef('');
  const emotionProfileRef = useRef<EmotionProfileRuntime | null>(null);
  const latestEmotionRef = useRef<EmotionResult | null>(null);
  const facialTensionRef = useRef<number>(0);
  const baselineBlendshapesRef = useRef<Blendshapes | null>(null);
  const calibratingStartRef = useRef<number | null>(null);
  const calibrationFramesRef = useRef<Blendshapes[]>([]);
  const latestBlendshapesRef = useRef<Blendshapes | null>(null);
  const emotionDebugRef = useRef<EmotionDebugInfo>({
    faceFound: false,
    blendshapeCount: 0,
    mode: 'rule',
    calibrationProfileLoaded: false,
    beforeSmoothing: null,
    afterSmoothing: null,
  });
  const lastUiUpdateRef = useRef(0);
  const lastDebugLogRef = useRef(0);
  const rafActiveRef = useRef(false);
  const calibrationProgressRef = useRef(0);

  // Live timeline
  const timelineRef = useRef<TimelinePoint[]>([]);

  // 60-second test state
  const testStartRef = useRef<number | null>(null);
  const testBPMsRef = useRef<number[]>([]);
  const testConfidencesRef = useRef<number[]>([]);
  const testTimelineRef = useRef<TimelinePoint[]>([]);

  const [state, setState] = useState<UseVitalsState>({
    isRunning: false,
    isLoading: false,
    cameraError: null,
    vitals: null,
    smoothedBPM: null,
    qualityWarning: null,
    method: 'pos',
    demoMode: false,
    facing: 'user',
    testProgress: null,
    lastSession: null,
    emotion: null,
    overlayPolygons: [],
    faceAnchor: null,
    timeline: [],
    isCalibrating: false,
    calibrationProgress: 0,
    hasBaseline: false,
    liveBlendshapes: null,
    emotionDebug: {
      faceFound: false,
      blendshapeCount: 0,
      mode: 'rule',
      calibrationProfileLoaded: false,
      beforeSmoothing: null,
      afterSmoothing: null,
    },
  });

  const methodRef = useRef<Method>('pos');
  const demoModeRef = useRef(false);
  const facingRef = useRef<CameraFacing>('user');

  // ── DSP tick (runs every second) ─────────────────────────────────────────
  const runDSP = useCallback(() => {
    const samples: Sample[] = bufferRef.current.toArray();
    if (samples.length < 10) return;

    const result = estimateVitals(
      samples,
      methodRef.current,
      baselineBpmRef.current,
      facialTensionRef.current
    );

    // BPM smoothing + jump rejection
    let smoothedBPM: number | null = smoothedBPMRef.current;
    if (result.bpm !== null) {
      if (smoothedBPM === null) {
        smoothedBPM = result.bpm;
      } else {
        const jump = Math.abs(result.bpm - smoothedBPM);
        if (jump > MAX_JUMP_BPM) {
          if (
            pendingBPMRef.current !== null &&
            Math.abs(result.bpm - pendingBPMRef.current) < MAX_JUMP_BPM
          ) {
            jumpCountRef.current++;
          } else {
            jumpCountRef.current = 1;
            pendingBPMRef.current = result.bpm;
          }
          if (jumpCountRef.current >= 3) {
            smoothedBPM = result.bpm;
            jumpCountRef.current = 0;
            pendingBPMRef.current = null;
          }
        } else {
          smoothedBPM =
            BPM_EMA_ALPHA * result.bpm + (1 - BPM_EMA_ALPHA) * smoothedBPM;
          jumpCountRef.current = 0;
          pendingBPMRef.current = null;
        }
      }
    }
    smoothedBPMRef.current = smoothedBPM;

    // Establish session baseline BPM from first 5 valid readings
    if (smoothedBPM !== null && baselineBpmSamplesRef.current.length < 5) {
      baselineBpmSamplesRef.current.push(smoothedBPM);
      const sum = baselineBpmSamplesRef.current.reduce((a, b) => a + b, 0);
      baselineBpmRef.current = sum / baselineBpmSamplesRef.current.length;
    }

    const activeEmotion = latestEmotionRef.current?.label ?? 'Neutral';
    const sec = Math.max(
      0,
      Math.round((performance.now() - sessionStartRef.current) / 1000)
    );

    if (smoothedBPM !== null) {
      const point: TimelinePoint = {
        sec,
        bpm: Math.round(smoothedBPM),
        emotion: activeEmotion,
        rmssd: result.rmssd,
        stressIndex: result.stressIndex,
      };
      timelineRef.current = [...timelineRef.current.slice(-119), point];

      if (testStartRef.current !== null) {
        const testSec = Math.round(
          (performance.now() - testStartRef.current) / 1000
        );
        testTimelineRef.current.push({ ...point, sec: testSec });
      }
    }

    // 60-second test: accumulate readings
    if (
      testStartRef.current !== null &&
      result.bpm !== null &&
      result.confidence > 30
    ) {
      testBPMsRef.current.push(result.bpm);
      testConfidencesRef.current.push(result.confidence);
    }

    setState((prev) => ({
      ...prev,
      vitals: result,
      smoothedBPM: smoothedBPM !== null ? Math.round(smoothedBPM) : null,
      emotion: latestEmotionRef.current,
      timeline: timelineRef.current,
    }));
  }, []);

  // ── Finish test ───────────────────────────────────────────────────────────
  const finishTest = useCallback(() => {
    const bpms = testBPMsRef.current;
    const timeline = testTimelineRef.current;

    if (bpms.length === 0) {
      testStartRef.current = null;
      testBPMsRef.current = [];
      testConfidencesRef.current = [];
      testTimelineRef.current = [];
      setState((prev) => ({ ...prev, testProgress: null }));
      return;
    }

    const avgBPM = bpms.reduce((a, b) => a + b, 0) / bpms.length;
    const minBPM = Math.min(...bpms);
    const maxBPM = Math.max(...bpms);
    const confidences = testConfidencesRef.current;
    const avgConf =
      confidences.length > 0
        ? confidences.reduce((a, b) => a + b, 0) / confidences.length
        : 0;

    const latestVitals = (() => {
      const samples = bufferRef.current.toArray();
      if (samples.length < 10) return null;
      return estimateVitals(
        samples,
        methodRef.current,
        baselineBpmRef.current,
        facialTensionRef.current
      );
    })();

    const { summary: emotionSummary, dominantEmotion } =
      computeEmotionSummary(timeline);
    const stressVals = timeline
      .map((t) => t.stressIndex)
      .filter((v): v is number => v !== null);
    const avgStressIndex =
      stressVals.length > 0
        ? Math.round(stressVals.reduce((a, b) => a + b, 0) / stressVals.length)
        : null;

    const session: SessionRecord = {
      id: generateSessionId(),
      date: new Date().toISOString(),
      durationSec: 60,
      avgBPM: Math.round(avgBPM),
      minBPM: Math.round(minBPM),
      maxBPM: Math.round(maxBPM),
      breathingRPM: latestVitals?.breathingRPM ?? null,
      rmssd: latestVitals?.rmssd ?? null,
      sdnn: latestVitals?.sdnn ?? null,
      avgConfidence: Math.round(avgConf),
      method: methodRef.current,
      referenceBPM: null,
      bpmHistory: bpms,
      dominantEmotion,
      emotionSummary,
      avgStressIndex,
      timeline,
    };

    saveSession(session);

    testStartRef.current = null;
    testBPMsRef.current = [];
    testConfidencesRef.current = [];
    testTimelineRef.current = [];

    setState((prev) => ({ ...prev, testProgress: null, lastSession: session }));
  }, []);

  // ── Frame-to-UI bridge (throttled to at most 10 React updates/second) ────
  const publishFrameState = useCallback((now: number, patch: Partial<UseVitalsState> = {}) => {
    if (now - lastUiUpdateRef.current < 100) return;
    lastUiUpdateRef.current = now;
    const elapsed = testStartRef.current === null ? null : (now - testStartRef.current) / 1000;
    setState((prev) => ({
      ...prev,
      ...patch,
      emotion: latestEmotionRef.current,
      liveBlendshapes: latestBlendshapesRef.current,
      emotionDebug: { ...emotionDebugRef.current },
      isCalibrating: calibratingStartRef.current !== null,
      calibrationProgress: calibrationProgressRef.current,
      testProgress: elapsed === null ? null : Math.min(60, elapsed),
    }));
  }, []);

  const processBlendshapes = useCallback((bs: Blendshapes, now: number, receivedCount = Object.keys(bs).length) => {
    latestBlendshapesRef.current = bs;

    // Retain the existing quick neutral baseline calibration, but do not use
    // it to normalize expression scores when a full personal profile is absent.
    if (calibratingStartRef.current !== null) {
      const elapsed = now - calibratingStartRef.current;
      calibrationFramesRef.current.push(bs);
      if (elapsed >= CALIBRATION_MS) {
        baselineBlendshapesRef.current = averageBlendshapes(calibrationFramesRef.current);
        calibratingStartRef.current = null;
        calibrationFramesRef.current = [];
        calibrationProgressRef.current = 100;
        emotionSmootherRef.current.reset();
        setState((prev) => ({ ...prev, isCalibrating: false, calibrationProgress: 100, hasBaseline: true }));
      } else {
        calibrationProgressRef.current = Math.min(100, (elapsed / CALIBRATION_MS) * 100);
      }
    }

    let profile: EmotionProfileRuntime | null = emotionProfileRef.current;
    let mode: 'rule' | 'learned' | 'hybrid' = 'rule';
    try {
      const storedProfile = localStorage.getItem(EMOTION_PROFILE_KEY) || '';
      if (storedProfile !== emotionProfileRawRef.current) {
        emotionProfileRawRef.current = storedProfile;
        if (storedProfile) {
          const parsed: unknown = JSON.parse(storedProfile);
          if (isValidEmotionProfile(parsed)) {
            emotionProfileRef.current = parsed;
          } else {
            console.warn('[PulseCam] Invalid/incomplete emotion profile found; clearing it and using default rule-based recognition.');
            localStorage.removeItem(EMOTION_PROFILE_KEY);
            localStorage.removeItem(EMOTION_MODE_KEY);
            emotionProfileRef.current = null;
            emotionProfileRawRef.current = '';
          }
        } else {
          emotionProfileRef.current = null;
        }
      }
      profile = emotionProfileRef.current;
      const storedMode = localStorage.getItem(EMOTION_MODE_KEY);
      if (storedMode === 'rule' || storedMode === 'learned' || storedMode === 'hybrid') mode = storedMode;
      else mode = profile?.model ? 'hybrid' : 'rule';
      if (!profile?.model && mode !== 'rule') mode = 'rule';
    } catch (error) {
      console.error('[PulseCam] Failed to read emotion profile; clearing it and falling back to rule mode.', error);
      try {
        localStorage.removeItem(EMOTION_PROFILE_KEY);
        localStorage.removeItem(EMOTION_MODE_KEY);
      } catch (storageError) {
        console.warn('[PulseCam] Browser storage is unavailable; using in-memory rule mode.', storageError);
      }
      emotionProfileRawRef.current = '';
      emotionProfileRef.current = null;
      profile = null;
      mode = 'rule';
    }

    const engineered = extractFeatures(bs);
    const hasPersonalNormalization = !!profile?.baseline && !!profile?.peaks;
    const modelFeatures = hasPersonalNormalization
      ? normalizeFeatures(engineered, profile!.baseline, profile!.peaks)
      : engineered;
    const temporal = temporalTrackerRef.current.update(modelFeatures);
    const raw = classifyEmotion(
      bs,
      null,
      profile?.gains ?? DEFAULT_EMOTION_GAINS,
      hasPersonalNormalization ? { baseline: profile!.baseline, peaks: profile!.peaks } : undefined
    );

    let selected = raw;
    if (profile?.model && mode !== 'rule') {
      const learned = predictEmotion(profile.model, modelFeatures, temporal);
      const scores = Object.fromEntries(EMOTION_LABELS.map((label) => [
        label,
        mode === 'learned' ? learned[label] : (raw.scores[label] + learned[label]) / 2,
      ])) as typeof raw.scores;
      const strongestNonNeutral = Math.max(...EMOTION_LABELS.filter((label) => label !== 'Neutral').map((label) => scores[label]));
      scores.Neutral = strongestNonNeutral < 0.25 ? Math.max(0, 1 - strongestNonNeutral) : 0;
      const rankedNonNeutral = EMOTION_LABELS.filter((label) => label !== 'Neutral').sort((a, b) => scores[b] - scores[a]);
      const winner = strongestNonNeutral < 0.25 ? 'Neutral' : rankedNonNeutral[0];
      const max = Math.max(0.0001, scores[winner]);
      selected = {
        ...raw,
        label: winner,
        scores,
        rawScores: { ...scores },
        top2: [...EMOTION_LABELS].sort((a, b) => scores[b] - scores[a]).slice(0, 2).map((label) => ({ label, score: scores[label] })),
        displayBars: Object.fromEntries(EMOTION_LABELS.map((label) => [label, Math.round(scores[label] / max * 100)])) as typeof raw.displayBars,
        confidence: Math.round(scores[winner] * 100),
      };
    }

    const beforeSmoothing = { ...selected.scores };
    const smoothed = emotionSmootherRef.current.update(selected, now);
    latestEmotionRef.current = smoothed;
    facialTensionRef.current = computeFacialTension(bs, baselineBlendshapesRef.current);
    emotionDebugRef.current = {
      faceFound: true,
      blendshapeCount: receivedCount,
      mode,
      calibrationProfileLoaded: !!profile,
      beforeSmoothing,
      afterSmoothing: { ...smoothed.scores },
    };

    if (now - lastDebugLogRef.current >= 1000) {
      lastDebugLogRef.current = now;
      console.log('[PulseCam] emotion debug', {
        faceFound: true,
        blendshapeCount: receivedCount,
        topBlendshapes: Object.entries(bs).sort((a, b) => b[1] - a[1]).slice(0, 10),
        beforeSmoothing,
        afterSmoothing: smoothed.scores,
        mode,
        calibrationProfileLoaded: !!profile,
      });
    }
  }, []);

  // ── rAF loop ──────────────────────────────────────────────────────────────
  const rafLoop = useCallback(() => {
    const now = performance.now();
    try {
      const video = videoRef.current;

      if (demoModeRef.current) {
        const sample = getDemoSample(now);
        bufferRef.current.push(sample);
        const demoBs = getDemoBlendshapes(now);
        processBlendshapes(demoBs, now);
        emotionDebugRef.current = { ...emotionDebugRef.current, faceFound: true, blendshapeCount: Object.keys(demoBs).length };
        publishFrameState(now, { qualityWarning: null, faceAnchor: null, overlayPolygons: [] });
      } else if (!video || video.readyState < 2) {
        latestBlendshapesRef.current = null;
        emotionDebugRef.current = { ...emotionDebugRef.current, faceFound: false, blendshapeCount: 0 };
        publishFrameState(now, { faceAnchor: null, overlayPolygons: [] });
      } else {
        // detectFace independently verifies readyState and applies a strictly
        // increasing performance.now() timestamp for VIDEO mode.
        const landmarkResult = detectFace(video, now);
        if (!landmarkResult) {
          latestBlendshapesRef.current = null;
          emotionDebugRef.current = { ...emotionDebugRef.current, faceFound: false, blendshapeCount: 0 };
          publishFrameState(now, { faceAnchor: null, overlayPolygons: [] });
        } else {
          const bs = extractBlendshapes(landmarkResult);
          if (bs) processBlendshapes(bs, now, landmarkResult.faceBlendshapes?.[0]?.categories?.length ?? 0);
          else {
            latestBlendshapesRef.current = null;
            emotionDebugRef.current = { ...emotionDebugRef.current, faceFound: true, blendshapeCount: 0 };
          }

          const roiResult = extractROI(landmarkResult, video);
          let faceAnchor: FaceAnchor | null = null;
          if (landmarkResult.faceLandmarks?.[0]?.length) {
            const landmarks = landmarkResult.faceLandmarks[0];
            let minX = 1, maxX = 0, minY = 1;
            for (const point of landmarks) {
              if (point.x < minX) minX = point.x;
              if (point.x > maxX) maxX = point.x;
              if (point.y < minY) minY = point.y;
            }
            faceAnchor = { x: (minX + maxX) / 2, y: Math.max(0.06, minY - 0.03) };
          }

          const quality = assessQuality(landmarkResult, video, roiResult.combined, noseTipRef.current);
          if (quality.ok && roiResult.combined) {
            bufferRef.current.push({ t: now, r: roiResult.combined.r, g: roiResult.combined.g, b: roiResult.combined.b });
          }
          publishFrameState(now, {
            qualityWarning: quality.ok ? null : quality.warning,
            overlayPolygons: roiResult.overlayPolygons,
            faceAnchor,
          });
        }
      }

      if (testStartRef.current !== null) {
        const elapsed = (now - testStartRef.current) / 1000;
        if (elapsed >= 60) finishTest();
      }

      if (now - lastDebugLogRef.current >= 1000) {
        lastDebugLogRef.current = now;
        console.log('[PulseCam] emotion debug', {
          faceFound: emotionDebugRef.current.faceFound,
          blendshapeCount: emotionDebugRef.current.blendshapeCount,
          topBlendshapes: latestBlendshapesRef.current ? Object.entries(latestBlendshapesRef.current).sort((a, b) => b[1] - a[1]).slice(0, 10) : [],
          beforeSmoothing: emotionDebugRef.current.beforeSmoothing,
          afterSmoothing: emotionDebugRef.current.afterSmoothing,
          mode: emotionDebugRef.current.mode,
          calibrationProfileLoaded: emotionDebugRef.current.calibrationProfileLoaded,
        });
      }
    } catch (error) {
      console.error('[PulseCam] Animation-frame processing failed; the loop will continue.', error);
      emotionDebugRef.current = { ...emotionDebugRef.current, faceFound: false };
      publishFrameState(now, { qualityWarning: 'Emotion tracking encountered an error. Check the console.' });
    } finally {
      if (rafActiveRef.current) rafRef.current = requestAnimationFrame(rafLoop);
    }
  }, [finishTest, processBlendshapes, publishFrameState]);

  // ── Start ─────────────────────────────────────────────────────────────────
  const start = useCallback(async () => {
    setState((prev) => ({ ...prev, isLoading: true, cameraError: null }));
    bufferRef.current.clear();
    smoothedBPMRef.current = null;
    baselineBpmSamplesRef.current = [];
    baselineBpmRef.current = null;
    noseTipRef.current = { times: [], xs: [] };
    emotionSmootherRef.current.reset();
    temporalTrackerRef.current.reset();
    rafActiveRef.current = true;
    lastUiUpdateRef.current = 0;
    latestEmotionRef.current = null;
    timelineRef.current = [];
    sessionStartRef.current = performance.now();

    if (!demoModeRef.current) {
      try {
        await initFaceLandmarker();
      } catch (err) {
        setState((prev) => ({
          ...prev,
          isLoading: false,
          cameraError: {
            type: 'unknown',
            message: `Failed to load face detection model: ${err}`,
          },
        }));
        return;
      }

      const result = await startCamera(
        facingRef.current,
        videoRef.current ?? undefined
      );
      if (result.error) {
        setState((prev) => ({
          ...prev,
          isLoading: false,
          cameraError: result.error,
        }));
        return;
      }
      streamRef.current = result.stream;
    }

    setState((prev) => ({
      ...prev,
      isLoading: false,
      isRunning: true,
      timeline: [],
    }));

    dspTimerRef.current = setInterval(runDSP, DSP_INTERVAL_MS);
    rafActiveRef.current = true;
    rafRef.current = requestAnimationFrame(rafLoop);
  }, [rafLoop, runDSP]);

  // ── Stop ──────────────────────────────────────────────────────────────────
  const stop = useCallback(() => {
    rafActiveRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (dspTimerRef.current !== null) {
      clearInterval(dspTimerRef.current);
      dspTimerRef.current = null;
    }
    stopCamera(streamRef.current);
    streamRef.current = null;
    resetFrameTracker();
    bufferRef.current.clear();
    smoothedBPMRef.current = null;
    calibratingStartRef.current = null;
    calibrationFramesRef.current = [];

    setState((prev) => ({
      ...prev,
      isRunning: false,
      vitals: null,
      smoothedBPM: null,
      qualityWarning: null,
      testProgress: null,
      emotion: null,
      overlayPolygons: [],
      faceAnchor: null,
      isCalibrating: false,
      calibrationProgress: 0,
    }));
  }, []);

  // ── Test controls ─────────────────────────────────────────────────────────
  const startTest = useCallback(() => {
    testStartRef.current = performance.now();
    testBPMsRef.current = [];
    testConfidencesRef.current = [];
    testTimelineRef.current = [];
    setState((prev) => ({ ...prev, testProgress: 0, lastSession: null }));
  }, []);

  const stopTest = useCallback(() => {
    finishTest();
  }, [finishTest]);

  // ── Calibration controls ──────────────────────────────────────────────────
  const calibrateNeutral = useCallback(() => {
    calibratingStartRef.current = performance.now();
    calibrationProgressRef.current = 0;
    calibrationFramesRef.current = [];
    setState((prev) => ({
      ...prev,
      isCalibrating: true,
      calibrationProgress: 0,
    }));
  }, []);

  const resetCalibration = useCallback(() => {
    baselineBlendshapesRef.current = null;
    emotionSmootherRef.current.reset();
    setState((prev) => ({
      ...prev,
      hasBaseline: false,
      liveBlendshapes: null,
    }));
  }, []);

  const resetEmotionProfile = useCallback(() => {
    try {
      localStorage.removeItem(EMOTION_PROFILE_KEY);
      localStorage.removeItem(EMOTION_PROFILE_DRAFT_KEY);
      localStorage.removeItem('pulsecam_emotion_gains_v2');
      localStorage.setItem(EMOTION_MODE_KEY, 'rule');
    } catch (error) {
      console.warn('[PulseCam] Could not persist profile reset; resetting in-memory classifier state.', error);
    }
    emotionProfileRawRef.current = '';
    emotionProfileRef.current = null;
    baselineBlendshapesRef.current = null;
    latestBlendshapesRef.current = null;
    latestEmotionRef.current = null;
    emotionSmootherRef.current.reset();
    temporalTrackerRef.current.reset();
    facialTensionRef.current = 0;
    emotionDebugRef.current = {
      faceFound: false,
      blendshapeCount: 0,
      mode: 'rule',
      calibrationProfileLoaded: false,
      beforeSmoothing: null,
      afterSmoothing: null,
    };
    setState((prev) => ({
      ...prev,
      emotion: null,
      liveBlendshapes: null,
      hasBaseline: false,
      emotionDebug: { ...emotionDebugRef.current },
    }));
    window.dispatchEvent(new Event('pulsecam:emotion-profile-reset'));
  }, []);

  // ── Settings setters ──────────────────────────────────────────────────────
  const setMethod = useCallback((m: Method) => {
    methodRef.current = m;
    setState((prev) => ({ ...prev, method: m }));
  }, []);

  const setDemoMode = useCallback((v: boolean) => {
    demoModeRef.current = v;
    setState((prev) => ({ ...prev, demoMode: v }));
  }, []);

  const switchCamera = useCallback(() => {
    const newFacing: CameraFacing =
      facingRef.current === 'user' ? 'environment' : 'user';
    facingRef.current = newFacing;
    setState((prev) => ({ ...prev, facing: newFacing }));
    if (state.isRunning && !demoModeRef.current) {
      stop();
      setTimeout(() => void start(), 100);
    }
  }, [state.isRunning, stop, start]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (dspTimerRef.current !== null) clearInterval(dspTimerRef.current);
      stopCamera(streamRef.current);
      closeFaceLandmarker();
    };
  }, []);

  return {
    ...state,
    videoRef: videoRef as React.RefObject<HTMLVideoElement>,
    start,
    stop,
    setMethod,
    setDemoMode,
    switchCamera,
    startTest,
    stopTest,
    calibrateNeutral,
    resetCalibration,
    resetEmotionProfile,
  };
}

/**
 * Vitals estimation: BPM, breathing rate, HRV, Signal Quality Index (SQI),
 * and estimated Stress Index.
 *
 * This module combines all DSP steps to produce the final vitals estimates
 * from the raw RGB ring buffer.
 *
 * Pipeline:
 *   resample → POS or GREEN → detrend → bandpass → FFT → peak → BPM
 *                                                              → HRV (peaks → IBI)
 *   resample → POS or GREEN → detrend → breathpass → FFT → peak → BR
 */

import type { Sample } from './buffer';
import { resample, FS } from './resample';
import { detrend } from './detrend';
import { bandpassFilter } from './butterworth';
import { computeFFT, findPeakFrequency } from './fft';
import { pos } from './pos';
import { greenChannel } from './green';
import { detectPeaks, computeIBI } from './peaks';

export type Method = 'pos' | 'green';
export type StressLabel = 'Calm' | 'Moderate' | 'High';

export interface StressInput {
  rmssd: number | null;
  bpm: number | null;
  baselineBpm: number | null;
  /** Facial tension score in [0, 1] from browDown, mouthPress, jawClench. */
  facialTension: number;
}

export interface StressResult {
  stressIndex: number;
  stressLabel: StressLabel;
}

export interface VitalsResult {
  bpm: number | null;
  breathingRPM: number | null;
  rmssd: number | null;
  sdnn: number | null;
  confidence: number; // 0-100
  /** Whether there is enough data for HRV (need 30s, 20 valid IBIs). */
  hrvReady: boolean;
  /** Whether there is enough data for breathing (need 20s). */
  breathReady: boolean;
  /** The filtered pulse signal for display. */
  pulseSignal: Float64Array;
  /** The power spectrum for display. */
  spectrum: { power: Float64Array; freqs: Float64Array } | null;
  /** Peak frequency in Hz. */
  peakFreq: number | null;
  /** Estimated stress index (0-100), not a medical measure. */
  stressIndex: number | null;
  stressLabel: StressLabel | null;
}

/** HR band constants. */
const HR_LO = 0.7;
const HR_HI = 4.0;
const HR_DISPLAY_LO = 0.7;
const HR_DISPLAY_HI = 3.0; // only search 42-180 BPM for display
const BR_LO = 0.1;
const BR_HI = 0.5;
const WINDOW_S = 10;        // seconds for HR window
const BR_WINDOW_S = 30;     // seconds for breathing window

/** Compute RMSSD from inter-beat intervals (ms). */
function rmssd(ibi: number[]): number {
  if (ibi.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < ibi.length; i++) sum += (ibi[i] - ibi[i - 1]) ** 2;
  return Math.sqrt(sum / (ibi.length - 1));
}

/** Compute SDNN from inter-beat intervals (ms). */
function sdnn(ibi: number[]): number {
  if (ibi.length < 2) return 0;
  const m = ibi.reduce((a, b) => a + b, 0) / ibi.length;
  const v = ibi.reduce((a, b) => a + (b - m) ** 2, 0) / (ibi.length - 1);
  return Math.sqrt(v);
}

/**
 * Compute signal quality index (SNR → confidence 0-100%).
 *
 * SNR = power within ±0.1 Hz of peak (and its 2nd harmonic)
 *       divided by remaining power in [0.7, 4] Hz.
 * Map 0 dB → 0%, 10 dB → 100%.
 */
function computeSQI(
  power: Float64Array,
  freqs: Float64Array,
  peakFreqHz: number
): number {
  const bandWidth = 0.1; // ±0.1 Hz around each harmonic

  let signalPower = 0;
  let totalPower = 0;

  for (let k = 0; k < freqs.length; k++) {
    const f = freqs[k];
    if (f < HR_LO || f > HR_HI) continue;

    const inSignal =
      Math.abs(f - peakFreqHz) <= bandWidth ||
      Math.abs(f - 2 * peakFreqHz) <= bandWidth;

    totalPower += power[k];
    if (inSignal) signalPower += power[k];
  }

  const noisePower = Math.max(totalPower - signalPower, 1e-20);
  const snrLinear = signalPower / noisePower;
  const snrDb = 10 * Math.log10(Math.max(snrLinear, 1e-10));

  // Map [0, 10] dB → [0, 100]%
  const confidence = Math.max(0, Math.min(100, snrDb * 10));
  return confidence;
}

/**
 * Compute estimated Stress Index (0 to 100) from:
 *   1. Low RMSSD (higher stress; 15 ms -> 100, 70 ms -> 0)
 *   2. Elevated BPM relative to user's session baseline (+20 BPM -> 100)
 *   3. Facial tension (browDown + mouthPress + jawClench, normalised 0-1 -> 0-100)
 *
 * Note: Estimated, not a medical measure.
 */
export function computeStressIndex({
  rmssd: rmssdVal,
  bpm,
  baselineBpm,
  facialTension,
}: StressInput): StressResult {
  const clamp = (v: number, lo: number, hi: number): number =>
    Math.max(lo, Math.min(hi, v));

  // Component 1: HRV (low RMSSD => high stress)
  let hrvScore = 35; // neutral fallback before 30s HRV is ready
  let hrvWeight = 0.2;
  if (rmssdVal !== null) {
    // Map RMSSD [15, 70] ms -> [100, 0]
    hrvScore = clamp(((70 - rmssdVal) / (70 - 15)) * 100, 0, 100);
    hrvWeight = 0.4;
  }

  // Component 2: Elevated BPM above session baseline
  let bpmScore = 20;
  let bpmWeight = 0.3;
  if (bpm !== null && baselineBpm !== null) {
    const delta = Math.max(0, bpm - baselineBpm);
    // +20 BPM above baseline => 100
    bpmScore = clamp((delta / 20) * 100, 0, 100);
  } else if (bpm !== null) {
    // No baseline yet: mild contribution from absolute resting elevation above 75
    bpmScore = clamp(((bpm - 65) / 40) * 100, 0, 100);
    bpmWeight = 0.2;
  }

  // Component 3: Facial tension (0..1 -> 0..100)
  const tensionScore = clamp(facialTension * 100, 0, 100);
  const tensionWeight = 1 - hrvWeight - bpmWeight;

  const stressIndex = Math.round(
    clamp(
      hrvWeight * hrvScore + bpmWeight * bpmScore + tensionWeight * tensionScore,
      0,
      100
    )
  );

  const stressLabel: StressLabel =
    stressIndex < 35 ? 'Calm' : stressIndex <= 65 ? 'Moderate' : 'High';

  return { stressIndex, stressLabel };
}

/**
 * Run the full vitals estimation pipeline on a ring buffer of raw RGB samples.
 *
 * @param samples       - raw samples from ring buffer (chronological order)
 * @param method        - 'pos' (default) or 'green'
 * @param baselineBpm   - optional session baseline BPM for stress calculation
 * @param facialTension - optional facial tension in [0, 1] for stress calculation
 */
export function estimateVitals(
  samples: Sample[],
  method: Method = 'pos',
  baselineBpm: number | null = null,
  facialTension: number = 0
): VitalsResult {
  const empty: VitalsResult = {
    bpm: null,
    breathingRPM: null,
    rmssd: null,
    sdnn: null,
    confidence: 0,
    hrvReady: false,
    breathReady: false,
    pulseSignal: new Float64Array(0),
    spectrum: null,
    peakFreq: null,
    stressIndex: null,
    stressLabel: null,
  };

  if (samples.length < 10) return empty;

  // ── Step 1: Resample ──────────────────────────────────────────────────────
  const { r, g, b, times } = resample(samples);
  const totalSec = r.length / FS;

  if (r.length < FS * 3) return empty; // need at least 3 s

  // ── Step 2: Extract pulse signal ─────────────────────────────────────────
  const rawPulse = method === 'pos' ? pos(r, g, b) : greenChannel(g);

  // ── Step 3: Detrend ───────────────────────────────────────────────────────
  const detrended = detrend(rawPulse, 45);

  // ── Step 4: Band-pass filter (heart band) ────────────────────────────────
  const heartFiltered = bandpassFilter(detrended, HR_LO, HR_HI, FS);

  // Use last WINDOW_S of data for HR
  const hrLen = Math.min(heartFiltered.length, Math.round(WINDOW_S * FS));
  const hrSignal = heartFiltered.slice(heartFiltered.length - hrLen);

  // ── Step 5: FFT and BPM ───────────────────────────────────────────────────
  const fftResult = computeFFT(hrSignal, FS, 2048, true);
  const peakInfo = findPeakFrequency(fftResult, HR_DISPLAY_LO, HR_DISPLAY_HI);

  let bpm: number | null = null;
  let confidence = 0;
  let peakFreq: number | null = null;

  if (peakInfo) {
    bpm = peakInfo.bpm;
    peakFreq = peakInfo.freq;
    confidence = computeSQI(fftResult.power, fftResult.freqs, peakInfo.freq);
  }

  // ── Step 6: HRV ───────────────────────────────────────────────────────────
  let rmssdVal: number | null = null;
  let sdnnVal: number | null = null;
  let hrvReady = false;

  if (totalSec >= 30) {
    const peaks = detectPeaks(heartFiltered, FS, 0.33, 0.3, times);
    const ibi = computeIBI(peaks, FS);
    if (ibi.length >= 20) {
      rmssdVal = Math.round(rmssd(ibi));
      sdnnVal = Math.round(sdnn(ibi));
      hrvReady = true;
    }
  }

  // ── Step 7: Breathing rate ────────────────────────────────────────────────
  let breathingRPM: number | null = null;
  let breathReady = false;

  if (totalSec >= 20) {
    // Use last 30s (or all available) for breathing
    const brLen = Math.min(rawPulse.length, Math.round(BR_WINDOW_S * FS));
    const brSignal = rawPulse.slice(rawPulse.length - brLen);
    const brDetrended = detrend(brSignal, 90); // slower detrend for breathing
    const brFiltered = bandpassFilter(brDetrended, BR_LO, BR_HI, FS);
    const brFFT = computeFFT(brFiltered, FS, 2048, true);
    const brPeak = findPeakFrequency(brFFT, BR_LO, BR_HI);
    if (brPeak) {
      breathingRPM = Math.round(brPeak.bpm);
      breathReady = true;
    }
  }

  // ── Step 8: Stress Index ──────────────────────────────────────────────────
  const stress =
    bpm !== null
      ? computeStressIndex({
          rmssd: rmssdVal,
          bpm,
          baselineBpm,
          facialTension,
        })
      : null;

  return {
    bpm,
    breathingRPM,
    rmssd: rmssdVal,
    sdnn: sdnnVal,
    confidence,
    hrvReady,
    breathReady,
    pulseSignal: hrSignal,
    spectrum: { power: fftResult.power, freqs: fftResult.freqs },
    peakFreq,
    stressIndex: stress?.stressIndex ?? null,
    stressLabel: stress?.stressLabel ?? null,
  };
}

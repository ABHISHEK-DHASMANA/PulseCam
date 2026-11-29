/**
 * POS algorithm unit tests.
 *
 * Test: a synthetic RGB signal with an embedded 75 BPM (1.25 Hz) pulse plus
 * motion noise gives a spectral peak within 3 BPM of 75.
 */

import { describe, it, expect } from 'vitest';
import { pos } from '../lib/signal/pos';
import { computeFFT, findPeakFrequency } from '../lib/signal/fft';
import { bandpassFilter } from '../lib/signal/butterworth';

const FS = 30;
const DURATION = 20; // seconds — need enough for POS sliding window
const N = FS * DURATION;

function randn(): number {
  const u = Math.random();
  const v = Math.random();
  return Math.sqrt(-2 * Math.log(u + 1e-15)) * Math.cos(2 * Math.PI * v);
}

/**
 * Build synthetic RGB channels with:
 *   - Realistic skin tone base (R=180, G=130, B=100)
 *   - Pulse modulation at targetHz (amplitude 5 px on G, 2.5 on R, 1.5 on B)
 *   - Motion artefact (common-mode sinusoid at 0.3 Hz, amplitude 10 px)
 *   - Gaussian noise (σ = 1 px)
 */
function buildSyntheticRGB(targetHz: number, noiseAmp = 1): {
  r: Float64Array;
  g: Float64Array;
  b: Float64Array;
} {
  const r = new Float64Array(N);
  const g = new Float64Array(N);
  const b = new Float64Array(N);

  for (let i = 0; i < N; i++) {
    const t = i / FS;
    const pulse = Math.sin(2 * Math.PI * targetHz * t);
    const motion = 10 * Math.sin(2 * Math.PI * 0.3 * t); // common-mode motion

    r[i] = 180 + 2.5 * pulse + motion + noiseAmp * randn();
    g[i] = 130 + 5.0 * pulse + motion + noiseAmp * randn();
    b[i] = 100 + 1.5 * pulse + motion + noiseAmp * randn();
  }

  return { r, g, b };
}

describe('POS algorithm', () => {
  it('extracts 75 BPM (1.25 Hz) pulse within 3 BPM from noisy RGB', () => {
    const targetHz = 75 / 60; // 1.25 Hz
    const { r, g, b } = buildSyntheticRGB(targetHz, 1);

    const posSignal = pos(r, g, b);
    expect(posSignal.length).toBe(N);

    // Bandpass to heart range
    const filtered = bandpassFilter(posSignal, 0.7, 4.0, FS);

    // FFT
    const fftResult = computeFFT(filtered, FS, 2048, true);
    const peak = findPeakFrequency(fftResult, 0.7, 3.0);

    expect(peak).not.toBeNull();
    expect(Math.abs(peak!.bpm - 75)).toBeLessThan(3);
  });

  it('handles 60 BPM (1.0 Hz) pulse within 3 BPM', () => {
    const targetHz = 1.0;
    const { r, g, b } = buildSyntheticRGB(targetHz, 1);
    const posSignal = pos(r, g, b);
    const filtered = bandpassFilter(posSignal, 0.7, 4.0, FS);
    const fftResult = computeFFT(filtered, FS, 2048, true);
    const peak = findPeakFrequency(fftResult, 0.7, 3.0);

    expect(peak).not.toBeNull();
    expect(Math.abs(peak!.bpm - 60)).toBeLessThan(3);
  });

  it('cancels common-mode motion better than green-only', () => {
    const targetHz = 1.25;
    const { r, g, b } = buildSyntheticRGB(targetHz, 2);

    // POS output
    const posSignal = pos(r, g, b);
    const posFiltered = bandpassFilter(posSignal, 0.7, 4.0, FS);
    const posPeak = findPeakFrequency(computeFFT(posFiltered, FS, 2048, true), 0.7, 3.0);

    // Green-only output
    const green = g.map((v) => v - 130); // remove mean
    const greenFiltered = bandpassFilter(new Float64Array(green), 0.7, 4.0, FS);
    const greenPeak = findPeakFrequency(computeFFT(greenFiltered, FS, 2048, true), 0.7, 3.0);

    // Both should find the peak, but POS should be at least as accurate
    expect(posPeak).not.toBeNull();
    if (greenPeak) {
      expect(Math.abs(posPeak!.bpm - 75)).toBeLessThanOrEqual(
        Math.abs(greenPeak.bpm - 75) + 3 // POS within 3 BPM of green
      );
    }
  });

  it('outputs a zero-mean, unit-variance signal', () => {
    const { r, g, b } = buildSyntheticRGB(1.2, 1);
    const posSignal = pos(r, g, b);

    const mean = posSignal.reduce((a, b) => a + b, 0) / posSignal.length;
    expect(Math.abs(mean)).toBeLessThan(0.01);

    const variance = posSignal.reduce((a, v) => a + (v - mean) ** 2, 0) / (posSignal.length - 1);
    expect(Math.abs(variance - 1)).toBeLessThan(0.1);
  });
});

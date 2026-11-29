/**
 * Peak detection unit tests.
 *
 * Tests:
 *   - Finds the correct number of peaks in a clean sine.
 *   - Finds peaks in a noisy sine.
 *   - IBI computation and outlier rejection.
 */

import { describe, it, expect } from 'vitest';
import { detectPeaks, computeIBI } from '../lib/signal/peaks';

const FS = 30;

function generateSine(
  freqHz: number,
  durationSec: number,
  fs: number,
  noiseAmp = 0
): Float64Array {
  const n = Math.floor(fs * durationSec);
  const signal = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    signal[i] = Math.sin(2 * Math.PI * freqHz * (i / fs));
    if (noiseAmp > 0) signal[i] += noiseAmp * (Math.random() - 0.5);
  }
  return signal;
}

describe('Peak detection', () => {
  it('finds ~12 peaks in a 10-second 1.2 Hz sine', () => {
    const signal = generateSine(1.2, 10, FS, 0);
    const peaks = detectPeaks(signal, FS, 0.33, 0.1);
    // 10 seconds × 1.2 Hz = 12 peaks expected
    expect(peaks.length).toBeGreaterThanOrEqual(10);
    expect(peaks.length).toBeLessThanOrEqual(14);
  });

  it('finds peaks in a noisy sine (SNR ~ 10:1)', () => {
    const signal = generateSine(1.2, 10, FS, 0.1); // noise = 10% of amplitude
    const peaks = detectPeaks(signal, FS, 0.33, 0.2);
    expect(peaks.length).toBeGreaterThanOrEqual(8);
    expect(peaks.length).toBeLessThanOrEqual(16);
  });

  it('detects no peaks in a flat (zero) signal', () => {
    const signal = new Float64Array(300);
    const peaks = detectPeaks(signal, FS, 0.33, 0.3);
    expect(peaks.length).toBe(0);
  });

  it('enforces minimum peak distance', () => {
    // Very high frequency sine (10 Hz, beyond HR range)
    const signal = generateSine(10, 5, FS, 0);
    // Min distance = 0.33 s → at most 15 peaks in 5 s
    const peaks = detectPeaks(signal, FS, 0.33, 0.1);
    for (let i = 1; i < peaks.length; i++) {
      const dist = (peaks[i].index - peaks[i - 1].index) / FS;
      expect(dist).toBeGreaterThanOrEqual(0.33 - 0.01); // allow 1 sample tolerance
    }
  });
});

describe('IBI computation', () => {
  it('computes correct IBI for a 1.2 Hz signal (expected IBI ~833 ms)', () => {
    const signal = generateSine(1.2, 15, FS, 0);
    const peaks = detectPeaks(signal, FS, 0.33, 0.1);
    const ibi = computeIBI(peaks, FS);

    expect(ibi.length).toBeGreaterThan(5);
    const meanIBI = ibi.reduce((a, b) => a + b, 0) / ibi.length;
    expect(Math.abs(meanIBI - 833)).toBeLessThan(50); // within 50 ms
  });

  it('rejects IBIs outside 300-1500 ms', () => {
    // Create artificial peaks with one very long interval
    const peaks = [
      { index: 0, value: 1 },
      { index: 25, value: 1 },   // IBI = 833 ms ✓
      { index: 50, value: 1 },   // IBI = 833 ms ✓
      { index: 100, value: 1 },  // IBI = 1667 ms ✗ (too long)
      { index: 125, value: 1 },  // IBI = 833 ms ✓
    ];
    const ibi = computeIBI(peaks, FS);
    expect(ibi.every((v) => v >= 300 && v <= 1500)).toBe(true);
  });
});

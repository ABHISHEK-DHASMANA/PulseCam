/**
 * FFT unit tests.
 *
 * Test: a 1.2 Hz sine at 30 Hz sampling gives a peak at 72 BPM (within 1 BPM).
 */

import { describe, it, expect } from 'vitest';
import { computeFFT, findPeakFrequency } from '../lib/signal/fft';

function generateSine(freqHz: number, fs: number, durationSec: number, ampNoise = 0): Float64Array {
  const n = Math.floor(fs * durationSec);
  const signal = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    signal[i] = Math.sin(2 * Math.PI * freqHz * (i / fs));
    if (ampNoise > 0) {
      signal[i] += ampNoise * (Math.random() * 2 - 1);
    }
  }
  return signal;
}

describe('FFT', () => {
  it('detects 1.2 Hz sine (72 BPM) within 1 BPM', () => {
    const FS = 30;
    const signal = generateSine(1.2, FS, 10);
    const result = computeFFT(signal, FS, 2048, true);
    const peak = findPeakFrequency(result, 0.7, 3.0);

    expect(peak).not.toBeNull();
    expect(Math.abs(peak!.bpm - 72)).toBeLessThan(1);
  });

  it('detects 2.0 Hz sine (120 BPM) within 1 BPM', () => {
    const FS = 30;
    const signal = generateSine(2.0, FS, 10);
    const result = computeFFT(signal, FS, 2048, true);
    const peak = findPeakFrequency(result, 0.7, 3.0);

    expect(peak).not.toBeNull();
    expect(Math.abs(peak!.bpm - 120)).toBeLessThan(1);
  });

  it('power spectrum has more power at the signal frequency than elsewhere', () => {
    const FS = 30;
    const signal = generateSine(1.5, FS, 10);
    const result = computeFFT(signal, FS, 2048, true);
    const peak = findPeakFrequency(result, 0.7, 3.0);

    expect(peak).not.toBeNull();
    expect(Math.abs(peak!.freq - 1.5)).toBeLessThan(0.05);

    // Power at peak should be much higher than at a random off-peak bin
    const offPeakBin = Math.round((0.3 / (FS / 2048)));
    expect(result.power[peak!.binIndex]).toBeGreaterThan(result.power[offPeakBin] * 10);
  });

  it('handles zero signal without crashing', () => {
    const signal = new Float64Array(300);
    const result = computeFFT(signal, 30, 2048, true);
    expect(result.power.length).toBeGreaterThan(0);
    expect(result.power[0]).toBeCloseTo(0, 10);
  });
});

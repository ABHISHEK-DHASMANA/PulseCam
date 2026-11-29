/**
 * Butterworth filter unit tests.
 *
 * Tests:
 *   - Frequencies inside the band pass through (< 3 dB attenuation).
 *   - Frequencies outside the band are attenuated by > 20 dB.
 */

import { describe, it, expect } from 'vitest';
import { bandpassFilter } from '../lib/signal/butterworth';

const FS = 30;
const DURATION = 10; // seconds
const N = FS * DURATION;

function generateSine(freqHz: number, n: number, fs: number): Float64Array {
  const signal = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    signal[i] = Math.sin(2 * Math.PI * freqHz * (i / fs));
  }
  return signal;
}

function rms(arr: Float64Array): number {
  let s = 0;
  for (const v of arr) s += v * v;
  return Math.sqrt(s / arr.length);
}

function attenuationDb(inputRMS: number, outputRMS: number): number {
  if (outputRMS < 1e-15) return 100;
  return 20 * Math.log10(inputRMS / outputRMS);
}

describe('Butterworth bandpass (0.7–4.0 Hz)', () => {
  it('passes 1.2 Hz (inside band) with less than 3 dB attenuation', () => {
    const input = generateSine(1.2, N, FS);
    const output = bandpassFilter(input, 0.7, 4.0, FS);
    const atten = attenuationDb(rms(input), rms(output));
    expect(atten).toBeLessThan(3);
  });

  it('passes 2.0 Hz (inside band) with less than 3 dB attenuation', () => {
    const input = generateSine(2.0, N, FS);
    const output = bandpassFilter(input, 0.7, 4.0, FS);
    const atten = attenuationDb(rms(input), rms(output));
    expect(atten).toBeLessThan(3);
  });

  it('attenuates 0.1 Hz (below band) by more than 20 dB', () => {
    const input = generateSine(0.1, N, FS);
    const output = bandpassFilter(input, 0.7, 4.0, FS);
    const atten = attenuationDb(rms(input), rms(output));
    expect(atten).toBeGreaterThan(20);
  });

  it('attenuates 0.05 Hz (well below band) by more than 20 dB', () => {
    const input = generateSine(0.05, N, FS);
    const output = bandpassFilter(input, 0.7, 4.0, FS);
    const atten = attenuationDb(rms(input), rms(output));
    expect(atten).toBeGreaterThan(20);
  });

  it('attenuates 6 Hz (above band) by more than 20 dB', () => {
    const input = generateSine(6.0, N, FS);
    const output = bandpassFilter(input, 0.7, 4.0, FS);
    const atten = attenuationDb(rms(input), rms(output));
    expect(atten).toBeGreaterThan(20);
  });

  it('handles very short signal without crashing', () => {
    const input = new Float64Array([0.1, 0.2, 0.15, 0.1]);
    const output = bandpassFilter(input, 0.7, 4.0, FS);
    expect(output.length).toBe(input.length);
  });
});

describe('Butterworth bandpass (0.1–0.5 Hz, breathing band)', () => {
  it('passes 0.25 Hz (inside band) with less than 3 dB attenuation', () => {
    const input = generateSine(0.25, N, FS);
    const output = bandpassFilter(input, 0.1, 0.5, FS);
    const atten = attenuationDb(rms(input), rms(output));
    expect(atten).toBeLessThan(3);
  });

  it('attenuates 1.2 Hz (above breath band) by more than 20 dB', () => {
    const input = generateSine(1.2, N, FS);
    const output = bandpassFilter(input, 0.1, 0.5, FS);
    const atten = attenuationDb(rms(input), rms(output));
    expect(atten).toBeGreaterThan(20);
  });
});

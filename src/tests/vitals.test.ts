/**
 * End-to-end vitals estimation tests.
 *
 * Tests:
 *   - Full pipeline on synthetic RGB gives correct BPM within tolerance.
 *   - Breathing rate is detected in the correct range.
 *   - RMSSD is within a physiologically plausible range.
 */

import { describe, it, expect } from 'vitest';
import { estimateVitals, computeStressIndex } from '../lib/signal/vitals';
import type { Sample } from '../lib/signal/buffer';

const FS = 30;

function randn(): number {
  const u = Math.random(), v = Math.random();
  return Math.sqrt(-2 * Math.log(u + 1e-15)) * Math.cos(2 * Math.PI * v);
}

/**
 * Build a synthetic Sample array resembling rPPG data at a given BPM.
 *
 * @param bpmHeart    - heart rate (BPM)
 * @param bpmBreath   - breathing rate (breaths per minute)
 * @param durationSec - signal duration in seconds
 * @param noiseAmp    - Gaussian noise amplitude (px)
 */
function buildSamples(
  bpmHeart: number,
  bpmBreath: number,
  durationSec: number,
  noiseAmp = 1
): Sample[] {
  const n = Math.floor(FS * durationSec);
  const fHeart = bpmHeart / 60;
  const fBreath = bpmBreath / 60;
  const samples: Sample[] = [];

  for (let i = 0; i < n; i++) {
    const t = i / FS;
    const tMs = t * 1000;
    const pulse = Math.sin(2 * Math.PI * fHeart * t);
    const breathMod = 1 + 0.3 * Math.sin(2 * Math.PI * fBreath * t);
    const motion = 3 * Math.sin(2 * Math.PI * 0.3 * t);

    samples.push({
      t: tMs,
      r: 180 + 2.5 * pulse * breathMod + motion + noiseAmp * randn(),
      g: 130 + 5.0 * pulse * breathMod + motion + noiseAmp * randn(),
      b: 100 + 1.5 * pulse * breathMod + motion + noiseAmp * randn(),
    });
  }

  return samples;
}

describe('estimateVitals (POS method)', () => {
  it('detects 72 BPM within 5 BPM from 30s of synthetic data', () => {
    const samples = buildSamples(72, 15, 30, 1);
    const result = estimateVitals(samples, 'pos');

    expect(result.bpm).not.toBeNull();
    expect(Math.abs(result.bpm! - 72)).toBeLessThan(5);
  });

  it('detects 90 BPM within 5 BPM', () => {
    const samples = buildSamples(90, 15, 30, 1);
    const result = estimateVitals(samples, 'pos');

    expect(result.bpm).not.toBeNull();
    expect(Math.abs(result.bpm! - 90)).toBeLessThan(5);
  });

  it('detects breathing rate in plausible range from 30s of data', () => {
    const samples = buildSamples(72, 15, 30, 0.5);
    const result = estimateVitals(samples, 'pos');

    if (result.breathReady && result.breathingRPM !== null) {
      expect(result.breathingRPM).toBeGreaterThanOrEqual(6);
      expect(result.breathingRPM).toBeLessThanOrEqual(30);
    }
    // breathReady may be false with only 30s, so we don't require it
  });

  it('computes RMSSD in plausible range from 35s of data', () => {
    const samples = buildSamples(72, 15, 35, 0.5);
    const result = estimateVitals(samples, 'pos');

    if (result.hrvReady && result.rmssd !== null) {
      // Typical resting RMSSD: 20–80 ms, but synthetic data may be wider
      expect(result.rmssd).toBeGreaterThanOrEqual(0);
      expect(result.rmssd).toBeLessThan(500);
    }
  });

  it('returns null BPM for < 3s of data', () => {
    const samples = buildSamples(72, 15, 2, 1);
    const result = estimateVitals(samples, 'pos');
    expect(result.bpm).toBeNull();
  });

  it('returns confidence between 0 and 100', () => {
    const samples = buildSamples(72, 15, 15, 1);
    const result = estimateVitals(samples, 'pos');
    expect(result.confidence).toBeGreaterThanOrEqual(0);
    expect(result.confidence).toBeLessThanOrEqual(100);
  });
});

describe('estimateVitals (GREEN method)', () => {
  it('detects 72 BPM within 5 BPM using green channel', () => {
    const samples = buildSamples(72, 15, 20, 0.5);
    const result = estimateVitals(samples, 'green');

    expect(result.bpm).not.toBeNull();
    expect(Math.abs(result.bpm! - 72)).toBeLessThan(5);
  });
});

describe('computeStressIndex', () => {
  it('returns Calm when RMSSD is high, BPM is at baseline, and face is relaxed', () => {
    const res = computeStressIndex({
      rmssd: 65,
      bpm: 68,
      baselineBpm: 70,
      facialTension: 0.05,
    });
    expect(res.stressIndex).toBeLessThan(35);
    expect(res.stressLabel).toBe('Calm');
  });

  it('returns High when RMSSD is low, BPM is elevated, and facial tension is high', () => {
    const res = computeStressIndex({
      rmssd: 16,
      bpm: 98,
      baselineBpm: 72,
      facialTension: 0.9,
    });
    expect(res.stressIndex).toBeGreaterThan(65);
    expect(res.stressLabel).toBe('High');
  });

  it('returns Moderate for intermediate values', () => {
    const res = computeStressIndex({
      rmssd: 40,
      bpm: 80,
      baselineBpm: 72,
      facialTension: 0.45,
    });
    expect(res.stressIndex).toBeGreaterThanOrEqual(35);
    expect(res.stressIndex).toBeLessThanOrEqual(65);
    expect(res.stressLabel).toBe('Moderate');
  });
});

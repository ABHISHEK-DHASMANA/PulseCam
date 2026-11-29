/**
 * Linear resampling to a uniform time grid.
 *
 * Webcam frames arrive at irregular intervals. This module uses linear
 * interpolation to produce samples at a fixed rate (FS = 30 Hz), so that
 * downstream FFT and filter operations see a uniform time axis.
 */

import type { Sample } from './buffer';

export const FS = 30; // Target sample rate in Hz

export interface ResampledSignal {
  r: Float64Array;
  g: Float64Array;
  b: Float64Array;
  /** Timestamps corresponding to each sample (ms, uniform spacing). */
  times: Float64Array;
}

/**
 * Resample an array of irregularly-spaced RGB samples to FS Hz.
 * Requires at least 2 input samples.
 */
export function resample(samples: Sample[]): ResampledSignal {
  if (samples.length < 2) {
    return { r: new Float64Array(0), g: new Float64Array(0), b: new Float64Array(0), times: new Float64Array(0) };
  }

  const t0 = samples[0].t;
  const t1 = samples[samples.length - 1].t;
  const dtMs = 1000 / FS;

  // Build uniform time grid
  const n = Math.floor((t1 - t0) / dtMs) + 1;
  if (n < 1) return { r: new Float64Array(0), g: new Float64Array(0), b: new Float64Array(0), times: new Float64Array(0) };

  const r = new Float64Array(n);
  const g = new Float64Array(n);
  const b = new Float64Array(n);
  const times = new Float64Array(n);

  let j = 0; // index into samples

  for (let i = 0; i < n; i++) {
    const t = t0 + i * dtMs;
    times[i] = t;

    // Advance j so that samples[j] <= t < samples[j+1]
    while (j < samples.length - 2 && samples[j + 1].t <= t) j++;

    const s0 = samples[j];
    const s1 = samples[Math.min(j + 1, samples.length - 1)];
    const dt = s1.t - s0.t;

    if (dt <= 0) {
      // Duplicate timestamp: just copy
      r[i] = s0.r;
      g[i] = s0.g;
      b[i] = s0.b;
    } else {
      const alpha = (t - s0.t) / dt;
      r[i] = s0.r + alpha * (s1.r - s0.r);
      g[i] = s0.g + alpha * (s1.g - s0.g);
      b[i] = s0.b + alpha * (s1.b - s0.b);
    }
  }

  return { r, g, b, times };
}

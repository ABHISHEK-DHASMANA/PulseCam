/**
 * Signal detrending via moving-average subtraction.
 *
 * A slow-drifting baseline (caused by motion, lighting changes, etc.) can
 * corrupt the rPPG signal. We remove it by subtracting a symmetric moving
 * average of windowLen samples. This is equivalent to a high-pass filter
 * with a cut-off near FS/windowLen.
 *
 * windowLen ≈ 45 samples ≈ 1.5 s at 30 Hz removes baseline below ~0.67 Hz.
 */

/**
 * Subtract a causal moving average of `windowLen` samples from `signal`.
 * Returns a new Float64Array of the same length.
 */
export function detrend(signal: Float64Array, windowLen: number = 45): Float64Array {
  const n = signal.length;
  const out = new Float64Array(n);
  const half = Math.floor(windowLen / 2);

  // Running sum for the centred window
  let sum = 0;
  let count = 0;

  // Precompute prefix sums for fast window evaluation
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + signal[i];

  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - half);
    const hi = Math.min(n - 1, i + half);
    const len = hi - lo + 1;
    sum = prefix[hi + 1] - prefix[lo];
    count = len;
    out[i] = signal[i] - sum / count;
  }

  return out;
}

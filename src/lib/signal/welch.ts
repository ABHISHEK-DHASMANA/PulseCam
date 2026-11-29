/**
 * Welch's method for power spectral density estimation.
 *
 * Welch's method reduces variance in the PSD estimate by averaging multiple
 * overlapping periodograms. This gives a smoother, more reliable spectrum
 * than a single FFT — especially for short, noisy rPPG signals.
 *
 * Parameters used: 50% overlap, Hann window, same FFT size as single FFT.
 */

import { computeFFT } from './fft';

export interface WelchResult {
  power: Float64Array;
  freqs: Float64Array;
  N: number;
}

/**
 * Compute Welch PSD estimate.
 *
 * @param signal  - input signal
 * @param fs      - sample rate (Hz)
 * @param segLen  - segment length (samples); default = floor(signal.length/2)
 * @param overlap - fractional overlap [0,1); default 0.5
 * @param fftSize - FFT size (power of 2); default next power of 2 ≥ segLen
 */
export function welch(
  signal: Float64Array,
  fs: number,
  segLen?: number,
  overlap = 0.5,
  fftSize?: number
): WelchResult {
  const n = signal.length;
  const L = segLen ?? Math.max(Math.floor(n / 2), 64);
  const step = Math.max(1, Math.floor(L * (1 - overlap)));

  let N = fftSize ?? 2048;
  while (N < L) N <<= 1;

  // Accumulate power
  let accPower: Float64Array | null = null;
  let count = 0;

  for (let start = 0; start + L <= n; start += step) {
    const seg = signal.slice(start, start + L);
    const { power } = computeFFT(seg, fs, N, true);

    if (!accPower) {
      accPower = new Float64Array(power.length);
    }
    for (let k = 0; k < power.length; k++) accPower[k] += power[k];
    count++;
  }

  if (!accPower || count === 0) {
    // Fallback: single FFT
    return computeFFT(signal, fs, N, true) as WelchResult;
  }

  // Average
  for (let k = 0; k < accPower.length; k++) accPower[k] /= count;

  const { freqs } = computeFFT(signal.slice(0, L), fs, N, false);
  return { power: accPower, freqs, N };
}

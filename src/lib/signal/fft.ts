/**
 * Radix-2 Cooley-Tukey FFT with Hann windowing.
 *
 * The FFT converts the time-domain rPPG signal into the frequency domain,
 * where the dominant frequency corresponds to the heart rate.
 *
 * Power spectrum = |FFT(x)|^2 / N^2
 *
 * A Hann window is applied before the FFT to reduce spectral leakage (the
 * smearing of energy into neighbouring frequency bins).
 *
 * Zero-padding to the next power of 2 ≥ 2048 gives finer frequency resolution.
 */

/** Compute in-place radix-2 FFT. Length must be a power of 2. */
function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }

  // Cooley-Tukey butterfly
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1, curIm = 0;
      for (let k = 0; k < len / 2; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + len / 2] * curRe - im[i + k + len / 2] * curIm;
        const vIm = re[i + k + len / 2] * curIm + im[i + k + len / 2] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + len / 2] = uRe - vRe;
        im[i + k + len / 2] = uIm - vIm;
        const newCurRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = newCurRe;
      }
    }
  }
}

/** Apply a Hann window to signal (in-place). */
export function applyHannWindow(signal: Float64Array): Float64Array {
  const n = signal.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = signal[i] * 0.5 * (1 - Math.cos(2 * Math.PI * i / (n - 1)));
  }
  return out;
}

export interface FFTResult {
  /** Power spectrum (one-sided, normalised). Length = N/2+1. */
  power: Float64Array;
  /** Frequency axis in Hz. Length = N/2+1. */
  freqs: Float64Array;
  /** FFT size (N). */
  N: number;
}

/**
 * Compute the one-sided power spectrum of `signal`.
 *
 * @param signal  - input time-domain signal (already windowed or raw)
 * @param fs      - sample rate in Hz
 * @param fftSize - desired FFT length (zero-padded). Must be power of 2.
 *                  Defaults to next power of 2 ≥ max(2048, signal.length).
 * @param applyWindow - if true, apply Hann window before FFT (default true)
 */
export function computeFFT(
  signal: Float64Array,
  fs: number,
  fftSize?: number,
  applyWindow = true
): FFTResult {
  // Choose FFT size
  let N = fftSize ?? 2048;
  while (N < signal.length) N <<= 1;

  const re = new Float64Array(N);
  const im = new Float64Array(N);

  // Copy signal (optionally windowed) into re
  const windowed = applyWindow ? applyHannWindow(signal) : signal;
  for (let i = 0; i < Math.min(signal.length, N); i++) re[i] = windowed[i];

  fftInPlace(re, im);

  // One-sided power spectrum (N/2+1 bins)
  const half = N / 2 + 1;
  const power = new Float64Array(half);
  const freqs = new Float64Array(half);

  for (let k = 0; k < half; k++) {
    // Normalise by N
    const pRe = re[k] / N;
    const pIm = im[k] / N;
    // Double the power for one-sided (except DC and Nyquist)
    const scale = (k === 0 || k === N / 2) ? 1 : 2;
    power[k] = scale * (pRe * pRe + pIm * pIm);
    freqs[k] = k * fs / N;
  }

  return { power, freqs, N };
}

/**
 * Find the index of the maximum value in `arr` between indices [lo, hi].
 */
export function argmax(arr: Float64Array, lo: number, hi: number): number {
  let best = lo;
  for (let i = lo + 1; i <= hi; i++) {
    if (arr[i] > arr[best]) best = i;
  }
  return best;
}

/**
 * Parabolic interpolation around the peak bin for sub-bin accuracy.
 * Returns the refined peak index (fractional).
 *
 * Uses the formula: peak = k - (y[k+1] - y[k-1]) / (2*(y[k-1] - 2*y[k] + y[k+1]))
 */
export function parabolicPeak(arr: Float64Array, k: number): number {
  if (k <= 0 || k >= arr.length - 1) return k;
  const ym = arr[k - 1];
  const y0 = arr[k];
  const yp = arr[k + 1];
  const denom = ym - 2 * y0 + yp;
  if (Math.abs(denom) < 1e-15) return k;
  return k - (yp - ym) / (2 * denom);
}

/**
 * Find the dominant frequency in a given Hz band.
 * Returns { freq (Hz), bpm, binIndex, power } or null if band is empty.
 */
export function findPeakFrequency(
  result: FFTResult,
  loHz: number,
  hiHz: number
): { freq: number; bpm: number; binIndex: number; power: number } | null {
  const { power, freqs } = result;

  // Find bin range
  let loBin = 0;
  while (loBin < freqs.length && freqs[loBin] < loHz) loBin++;
  let hiBin = freqs.length - 1;
  while (hiBin > loBin && freqs[hiBin] > hiHz) hiBin--;

  if (loBin >= hiBin) return null;

  const peakBin = argmax(power, loBin, hiBin);
  const refinedBin = parabolicPeak(power, peakBin);
  const freq = refinedBin * result.freqs[1]; // freqs[1] = fs/N = bin width
  return {
    freq,
    bpm: freq * 60,
    binIndex: peakBin,
    power: power[peakBin],
  };
}

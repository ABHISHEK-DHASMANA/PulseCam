/**
 * Plane-Orthogonal-to-Skin (POS) rPPG algorithm.
 *
 * Reference: Wang, W., den Brinker, A.C., Stuijk, S., & de Haan, G. (2017).
 * "Algorithmic principles of remote-PPG." IEEE Transactions on Biomedical
 * Engineering, 64(7), 1479-1491.
 *
 * The POS algorithm projects the normalised RGB signals onto a plane that is
 * orthogonal to the skin tone (which lies along the direction [1,1,1] in RGB
 * space after white balancing). This cancels common-mode illumination changes
 * and motion artefacts that move all channels similarly, leaving primarily the
 * blood-volume pulse.
 *
 * Steps per sliding window of length L:
 *   1. Normalise each channel by its window mean: Cn = C / mean(C)
 *   2. Project onto POS plane: S1 = Cn_G - Cn_B
 *                               S2 = Cn_G + Cn_B - 2*Cn_R
 *   3. alpha = std(S1) / std(S2)   (scales S2 to have same power as S1)
 *   4. h = S1 + alpha * S2         (pulse signal for this window)
 *   5. Overlap-add h into the output signal.
 */

import { FS } from './resample';

/** Standard deviation of an array. */
function std(arr: Float64Array | number[]): number {
  const n = arr.length;
  if (n < 2) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += arr[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) sq += (arr[i] - mean) ** 2;
  return Math.sqrt(sq / (n - 1));
}

/** Mean of an array. */
function mean(arr: Float64Array | number[]): number {
  if (arr.length === 0) return 0;
  let s = 0;
  for (const v of arr) s += v;
  return s / arr.length;
}

/**
 * Run the POS algorithm on uniformly-sampled R, G, B signals.
 *
 * @param r  - red channel (N samples at FS)
 * @param g  - green channel
 * @param b  - blue channel
 * @param L  - window length in samples (default 48 ≈ 1.6 s at 30 Hz)
 * @returns  - pulse signal of length N (zero-mean, unit-variance)
 */
export function pos(
  r: Float64Array,
  g: Float64Array,
  b: Float64Array,
  L: number = Math.round(1.6 * FS)
): Float64Array {
  const N = r.length;
  if (N < L) {
    // Not enough data: fall back to green-only
    const out = new Float64Array(N);
    const mg = mean(g);
    for (let i = 0; i < N; i++) out[i] = mg > 0 ? g[i] / mg - 1 : 0;
    return out;
  }

  const H = new Float64Array(N); // accumulator

  for (let start = 0; start + L <= N; start++) {
    const rw = r.slice(start, start + L);
    const gw = g.slice(start, start + L);
    const bw = b.slice(start, start + L);

    const mr = mean(rw);
    const mg = mean(gw);
    const mb = mean(bw);

    if (mr < 1e-6 || mg < 1e-6 || mb < 1e-6) continue;

    // Normalise: Cn = C / mean(C)
    const S1 = new Float64Array(L);
    const S2 = new Float64Array(L);
    for (let i = 0; i < L; i++) {
      const cnR = rw[i] / mr;
      const cnG = gw[i] / mg;
      const cnB = bw[i] / mb;
      S1[i] = cnG - cnB;
      S2[i] = cnG + cnB - 2 * cnR;
    }

    const stdS1 = std(S1);
    const stdS2 = std(S2);
    const alpha = stdS2 > 1e-10 ? stdS1 / stdS2 : 1;

    // Windowed pulse estimate
    const hMean = { v: 0 };
    const h = new Float64Array(L);
    for (let i = 0; i < L; i++) h[i] = S1[i] + alpha * S2[i];
    hMean.v = mean(h);
    for (let i = 0; i < L; i++) h[i] -= hMean.v;

    // Overlap-add into H
    for (let i = 0; i < L; i++) H[start + i] += h[i];
  }

  // Normalise to zero mean, unit variance
  const hMean = mean(H);
  const hStd = std(H);
  if (hStd < 1e-10) return H;
  for (let i = 0; i < N; i++) H[i] = (H[i] - hMean) / hStd;

  return H;
}

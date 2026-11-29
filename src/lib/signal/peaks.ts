/**
 * Peak detection for the filtered pulse signal.
 *
 * We detect R-peaks (local maxima) in the band-passed rPPG signal to compute
 * inter-beat intervals (IBI) for HRV analysis.
 *
 * Requirements:
 *   - Minimum inter-peak distance: 0.33 s (200 BPM max)
 *   - Prominence threshold: 0.3 × std(signal) above local baseline
 */

import { FS } from './resample';

export interface Peak {
  /** Sample index of the peak. */
  index: number;
  /** Signal value at the peak. */
  value: number;
  /** Timestamp in ms (if times array provided). */
  time?: number;
}

/**
 * Detect peaks in `signal`.
 *
 * @param signal      - 1-D signal array
 * @param fs          - sample rate in Hz (used for min-distance calculation)
 * @param minDistSec  - minimum inter-peak distance in seconds (default 0.33)
 * @param promFactor  - prominence threshold = promFactor × std(signal) (default 0.3)
 * @param times       - optional timestamp array (ms) to annotate peaks
 */
export function detectPeaks(
  signal: Float64Array,
  fs: number = FS,
  minDistSec = 0.33,
  promFactor = 0.3,
  times?: Float64Array
): Peak[] {
  const n = signal.length;
  if (n < 3) return [];

  // Compute std for prominence threshold
  let sum = 0;
  for (let i = 0; i < n; i++) sum += signal[i];
  const meanVal = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) sq += (signal[i] - meanVal) ** 2;
  const stdVal = Math.sqrt(sq / (n - 1));
  const threshold = promFactor * stdVal;

  const minDist = Math.max(1, Math.round(minDistSec * fs));

  // Find local maxima
  const candidates: Peak[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (signal[i] > signal[i - 1] && signal[i] > signal[i + 1]) {
      if (signal[i] > meanVal + threshold) {
        candidates.push({
          index: i,
          value: signal[i],
          time: times ? times[i] : undefined,
        });
      }
    }
  }

  // Enforce minimum distance: keep the highest peak when two are too close
  const peaks: Peak[] = [];
  for (const c of candidates) {
    if (peaks.length === 0) {
      peaks.push(c);
      continue;
    }
    const last = peaks[peaks.length - 1];
    if (c.index - last.index < minDist) {
      // Keep the taller one
      if (c.value > last.value) peaks[peaks.length - 1] = c;
    } else {
      peaks.push(c);
    }
  }

  return peaks;
}

/**
 * Compute inter-beat intervals (IBI) in milliseconds from an array of peaks.
 * Rejects IBIs outside [300, 1500] ms and those deviating >20% from median.
 */
export function computeIBI(peaks: Peak[], fs: number = FS): number[] {
  if (peaks.length < 2) return [];

  const rawIBI: number[] = [];
  for (let i = 1; i < peaks.length; i++) {
    let ibi: number;
    if (peaks[i].time !== undefined && peaks[i - 1].time !== undefined) {
      ibi = peaks[i].time! - peaks[i - 1].time!;
    } else {
      ibi = ((peaks[i].index - peaks[i - 1].index) / fs) * 1000;
    }
    rawIBI.push(ibi);
  }

  // Filter physiologically impossible IBIs
  const valid1 = rawIBI.filter((ibi) => ibi >= 300 && ibi <= 1500);
  if (valid1.length === 0) return [];

  // Filter IBIs deviating >20% from median
  const sorted = [...valid1].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return valid1.filter((ibi) => Math.abs(ibi - median) / median <= 0.20);
}

/**
 * Green-channel baseline rPPG extraction.
 *
 * Reference: Verkruysse, W., Svaasand, L.O., & Nelson, J.S. (2008).
 * "Remote plethysmographic imaging using ambient light."
 * Optics Express, 16(26), 21434-21445.
 *
 * The simplest rPPG approach: green light is most strongly absorbed by
 * haemoglobin and shows the largest blood-volume pulse signal.
 * We normalise by the window mean and subtract 1 to remove DC.
 */

/** Mean of a typed array. */
function mean(arr: Float64Array): number {
  if (arr.length === 0) return 0;
  let s = 0;
  for (const v of arr) s += v;
  return s / arr.length;
}

/**
 * Extract the pulse signal from the green channel.
 *
 * @param g - green channel signal (uniformly sampled at FS Hz)
 * @returns  - pulse signal: g/mean(g) - 1  (zero-mean, dimensionless)
 */
export function greenChannel(g: Float64Array): Float64Array {
  const n = g.length;
  const out = new Float64Array(n);
  const mg = mean(g);
  if (mg < 1e-6) return out; // avoid division by zero
  for (let i = 0; i < n; i++) {
    out[i] = g[i] / mg - 1;
  }
  return out;
}

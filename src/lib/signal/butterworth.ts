/**
 * 4th-order Butterworth band-pass filter implemented as cascaded biquad
 * (second-order section) filters.
 *
 * Design method:
 *   1. Pre-warp the analogue corner frequencies using the bilinear transform
 *      formula: Ω = 2*FS*tan(π*f/FS).
 *   2. Design a 2nd-order analogue Butterworth LP prototype.
 *   3. Apply a LP→BP frequency transformation to get the analogue BP filter.
 *   4. Convert to digital via bilinear transform.
 *   5. Split into two biquad (second-order) sections for numerical stability.
 *
 * Zero-phase filtering is achieved by applying the filter forward then
 * backward (filtfilt). Edge transients are reduced by reflecting the signal
 * at both ends before filtering (padding).
 *
 * References:
 *   - Proakis & Manolakis, "Digital Signal Processing", 4th ed.
 *   - scipy.signal.butter / sosfiltfilt (this code mirrors that design).
 */

export interface Biquad {
  b0: number; b1: number; b2: number;  // numerator coefficients
  a1: number; a2: number;              // denominator (a0 = 1 always)
}

/**
 * Design a 4th-order Butterworth band-pass filter.
 * Returns 2 biquad sections.
 *
 * @param lowHz  - lower -3 dB frequency (Hz)
 * @param highHz - upper -3 dB frequency (Hz)
 * @param fs     - sample rate (Hz)
 */
export function designButterworthBP(lowHz: number, highHz: number, fs: number): Biquad[] {
  // Pre-warp corner frequencies for bilinear transform (T/2 = 1): W = tan(π * f / fs)
  const Wl = Math.tan((Math.PI * lowHz) / fs);
  const Wh = Math.tan((Math.PI * highHz) / fs);

  const Bw = Wh - Wl;           // bandwidth in pre-warped domain
  const W0 = Math.sqrt(Wl * Wh); // centre frequency

  // 4th-order LP prototype poles in upper half-plane (angles 5π/8 and 7π/8).
  // Their complex conjugates yield the conjugate BP poles, forming 4 biquads.
  const lpPoles: [number, number][] = [
    [Math.cos((5 * Math.PI) / 8), Math.sin((5 * Math.PI) / 8)],
    [Math.cos((7 * Math.PI) / 8), Math.sin((7 * Math.PI) / 8)],
  ];

  const biquads: Biquad[] = [];

  for (const [pr, pi] of lpPoles) {
    // Scale LP pole by bandwidth
    const sr = Bw * pr;
    const si = Bw * pi;

    // Discriminant of quadratic: (Bw*s_lp)^2 - 4*W0^2
    // = (sr+j*si)^2 - 4*W0^2
    // = (sr^2 - si^2 - 4*W0^2) + j*(2*sr*si)
    const discR = sr * sr - si * si - 4 * W0 * W0;
    const discI = 2 * sr * si;

    // sqrt of complex number
    const discMag = Math.sqrt(Math.sqrt(discR * discR + discI * discI));
    const discAngle = Math.atan2(discI, discR) / 2;
    const sqrtR = discMag * Math.cos(discAngle);
    const sqrtI = discMag * Math.sin(discAngle);

    // Two BP poles: (Bw*s_lp ± sqrt(disc)) / 2
    const p1r = (sr + sqrtR) / 2;
    const p1i = (si + sqrtI) / 2;
    const p2r = (sr - sqrtR) / 2;
    const p2i = (si - sqrtI) / 2;

    // Bilinear transform: z = (1 + s*T/2) / (1 - s*T/2), T=1 (normalised)
    // For each analogue pole p, digital pole zd = (1 + p) / (1 - p) in complex
    const toDigitalPole = (pr2: number, pi2: number): [number, number] => {
      // (1 + pr2 + j*pi2) / (1 - pr2 - j*pi2)
      const numR = 1 + pr2; const numI = pi2;
      const denR = 1 - pr2; const denI = -pi2;
      const denMag2 = denR * denR + denI * denI;
      return [(numR * denR + numI * denI) / denMag2, (numI * denR - numR * denI) / denMag2];
    };

    const [z1r, z1i] = toDigitalPole(p1r, p1i);
    const [z2r, z2i] = toDigitalPole(p2r, p2i);

    // Build biquad from pair of complex conjugate poles and zeros at ±1 (BP)
    // The biquad for poles p1, conj(p1) with zeros at z=1, z=-1:
    // H(z) = (1 - z^-1)(1 + z^-1) / (1 - 2*Re(z1)*z^-1 + |z1|^2 * z^-2)
    //       = (1 - z^-2) / denominator
    // But we have 4 real digital poles in 2 biquads. Build them from each pair.

    const buildBiquad = (zr: number, zi: number): Biquad => {
      // Poles: zr ± j*zi
      const a1 = -2 * zr;
      const a2 = zr * zr + zi * zi;
      // BP zeros at +1 and -1 (z=±1) → (1 - z^-2), scaled by gain factor
      // Gain = 1/(1 + a1 + a2) normalised at DC  — but BP should have unity
      // gain at centre. We'll normalise separately.
      return { b0: 1, b1: 0, b2: -1, a1, a2 };
    };

    biquads.push(buildBiquad(z1r, z1i));
    biquads.push(buildBiquad(z2r, z2i));
  }

  // Normalise gain at centre frequency W0 (digital: w0d = 2*atan(W0))
  const w0d = 2 * Math.atan(W0);
  let gainR = 1; let gainI = 0;
  for (const bq of biquads) {
    // Evaluate H(e^jw) = (b0 + b1*z^-1 + b2*z^-2) / (1 + a1*z^-1 + a2*z^-2)
    const evalPoly = (c: number[]): [number, number] => {
      let re = 0, im = 0;
      for (let k = 0; k < c.length; k++) {
        // z^-k = cos(-kw) + j*sin(-kw)
        re += c[k] * Math.cos(-k * w0d);
        im += c[k] * Math.sin(-k * w0d);
      }
      return [re, im];
    };
    const [nr, ni] = evalPoly([bq.b0, bq.b1, bq.b2]);
    const [dr, di] = evalPoly([1, bq.a1, bq.a2]);
    const dm2 = dr * dr + di * di;
    // H = (nr+j*ni)/(dr+j*di)
    const hr = (nr * dr + ni * di) / dm2;
    const hi = (ni * dr - nr * di) / dm2;
    // gainR + j*gainI *= hr + j*hi
    const newR = gainR * hr - gainI * hi;
    const newI = gainR * hi + gainI * hr;
    gainR = newR; gainI = newI;
  }
  const totalGain = Math.sqrt(gainR * gainR + gainI * gainI);

  if (totalGain > 1e-10) {
    // Apply gain correction to the first biquad's numerator
    const scale = 1 / totalGain;
    biquads[0] = { ...biquads[0], b0: biquads[0].b0 * scale, b1: biquads[0].b1 * scale, b2: biquads[0].b2 * scale };
  }

  return biquads;
}

/** Apply a single biquad filter to signal (causal, single-pass). */
function applyBiquad(signal: Float64Array, bq: Biquad): Float64Array {
  const n = signal.length;
  const out = new Float64Array(n);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const x0 = signal[i];
    const y0 = bq.b0 * x0 + bq.b1 * x1 + bq.b2 * x2 - bq.a1 * y1 - bq.a2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
  }
  return out;
}

/** Apply cascaded biquad sections in order. */
function applySOS(signal: Float64Array, sections: Biquad[]): Float64Array {
  let s = signal;
  for (const bq of sections) s = applyBiquad(s, bq);
  return s;
}

/**
 * Zero-phase (forward + backward) bandpass filtering.
 * Signal is reflected at both ends to reduce edge transients.
 *
 * @param signal  - input signal
 * @param lowHz   - lower cut-off frequency (Hz)
 * @param highHz  - upper cut-off frequency (Hz)
 * @param fs      - sample rate (Hz)
 */
export function bandpassFilter(
  signal: Float64Array,
  lowHz: number,
  highHz: number,
  fs: number
): Float64Array {
  if (signal.length < 4) return signal.slice();

  const sections = designButterworthBP(lowHz, highHz, fs);

  // Reflect-pad to reduce transients. Pad length = 3× filter order = 12 × 2 = 24
  const padLen = Math.min(Math.floor(signal.length / 2), 60);

  const padded = new Float64Array(signal.length + 2 * padLen);
  // Left pad: reflect signal[0..padLen-1] reversed
  for (let i = 0; i < padLen; i++) {
    padded[i] = signal[Math.min(padLen - i, signal.length - 1)];
  }
  // Centre
  padded.set(signal, padLen);
  // Right pad: reflect end of signal
  for (let i = 0; i < padLen; i++) {
    padded[padLen + signal.length + i] = signal[Math.max(signal.length - 2 - i, 0)];
  }

  // Forward pass
  let filtered = applySOS(padded, sections);

  // Backward pass (reverse → filter → reverse)
  const reversed = filtered.slice().reverse();
  filtered = applySOS(reversed, sections);
  filtered.reverse();

  // Trim padding
  return filtered.slice(padLen, padLen + signal.length);
}

/** Pre-designed heart-band coefficients cache. */
const _cache: Map<string, Biquad[]> = new Map();

export function getHeartBandFilter(fs: number): Biquad[] {
  const key = `heart-${fs}`;
  if (!_cache.has(key)) _cache.set(key, designButterworthBP(0.7, 4.0, fs));
  return _cache.get(key)!;
}

export function getBreathBandFilter(fs: number): Biquad[] {
  const key = `breath-${fs}`;
  if (!_cache.has(key)) _cache.set(key, designButterworthBP(0.1, 0.5, fs));
  return _cache.get(key)!;
}

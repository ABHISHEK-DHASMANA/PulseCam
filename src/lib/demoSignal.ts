/**
 * Synthetic demo signal generator.
 *
 * Generates a fake RGB signal that mimics rPPG data with:
 *   - 72 BPM pulse (1.2 Hz)
 *   - Breathing modulation at 15 breaths/min (0.25 Hz) on amplitude
 *   - Additive Gaussian noise
 *   - Slow drift (< 0.1 Hz)
 *
 * Used in demo mode so the whole pipeline can be tested without a camera.
 */

import type { Sample } from './signal/buffer';
import type { Blendshapes } from './faceTracker';

const PULSE_HZ = 1.2;        // 72 BPM
const BREATH_HZ = 0.25;      // 15 breaths/min
const NOISE_AMP = 0.015;
const DRIFT_AMP = 0.1;
const DRIFT_HZ = 0.03;

function randn(): number {
  // Box-Muller transform
  const u = Math.random(), v = Math.random();
  return Math.sqrt(-2 * Math.log(u + 1e-15)) * Math.cos(2 * Math.PI * v);
}

/**
 * Generate one demo sample at a given time (ms).
 * Returns synthetic RGB values in [0, 255].
 */
export function getDemoSample(tMs: number): Sample {
  const t = tMs / 1000; // seconds

  // Pulse signal (green channel most affected by haemoglobin)
  const breathMod = 1 + 0.3 * Math.sin(2 * Math.PI * BREATH_HZ * t);
  const pulse = breathMod * Math.sin(2 * Math.PI * PULSE_HZ * t);
  const drift = DRIFT_AMP * Math.sin(2 * Math.PI * DRIFT_HZ * t);
  const noise = () => NOISE_AMP * randn();

  // Realistic skin-tone base values:
  //   R ≈ 180, G ≈ 130, B ≈ 100  (for typical skin tone under warm light)
  const ampScale = 5; // pixel amplitude of pulse modulation
  const r = Math.max(0, Math.min(255, 180 + drift * 3 + pulse * ampScale * 0.5 + noise() * 255));
  const g = Math.max(0, Math.min(255, 130 + drift * 2 + pulse * ampScale * 1.0 + noise() * 255));
  const b = Math.max(0, Math.min(255, 100 + drift * 1 + pulse * ampScale * 0.3 + noise() * 255));

  return { t: tMs, r, g, b };
}

/**
 * Generate synthetic blendshapes for demo mode so emotion and stress UI
 * can be demonstrated without a camera. Cycles gently through Neutral,
 * Happy, and Surprised every ~12 seconds.
 */
export function getDemoBlendshapes(tMs: number): Blendshapes {
  const phase = (tMs / 1000) % 18;
  if (phase < 6) {
    // Neutral
    return {
      mouthSmileLeft: 0.05,
      mouthSmileRight: 0.05,
      eyeSquintLeft: 0.05,
      eyeSquintRight: 0.05,
      browInnerUp: 0.02,
      jawOpen: 0.02,
    };
  }
  if (phase < 12) {
    // Happy
    return {
      mouthSmileLeft: 0.78,
      mouthSmileRight: 0.76,
      eyeSquintLeft: 0.45,
      eyeSquintRight: 0.44,
    };
  }
  // Surprised
  return {
    browInnerUp: 0.72,
    browOuterUpLeft: 0.68,
    browOuterUpRight: 0.7,
    eyeWideLeft: 0.65,
    eyeWideRight: 0.64,
    jawOpen: 0.58,
  };
}

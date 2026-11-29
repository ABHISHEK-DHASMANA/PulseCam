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
 * Generate demo blendshapes that cycle through all eight expression classes.
 * This is illustrative synthetic input, not a representation of a real face.
 */
export function getDemoBlendshapes(tMs: number): Blendshapes {
  const stage = Math.floor((tMs / 1000) % 32 / 4);
  const b: Blendshapes = {};
  const pair = (left: string, right: string, value: number): void => { b[left]=value; b[right]=value; };
  switch (stage) {
    case 0: break; // Neutral
    case 1: pair('mouthSmileLeft','mouthSmileRight',0.95);pair('cheekSquintLeft','cheekSquintRight',0.8);break;
    case 2: pair('mouthFrownLeft','mouthFrownRight',0.9);b.browInnerUp=0.85;b.mouthShrugLower=0.7;pair('eyeLookDownLeft','eyeLookDownRight',0.6);break;
    case 3: pair('browDownLeft','browDownRight',0.9);pair('eyeSquintLeft','eyeSquintRight',0.85);pair('mouthPressLeft','mouthPressRight',0.8);pair('noseSneerLeft','noseSneerRight',0.65);break;
    case 4: pair('browOuterUpLeft','browOuterUpRight',0.95);b.browInnerUp=0.35;pair('eyeWideLeft','eyeWideRight',0.9);b.jawOpen=0.8;break;
    case 5: b.browInnerUp=0.9;pair('eyeWideLeft','eyeWideRight',0.95);pair('mouthStretchLeft','mouthStretchRight',0.85);b.jawOpen=0.25;pair('eyeLookUpLeft','eyeLookUpRight',0.5);break;
    case 6: pair('noseSneerLeft','noseSneerRight',0.95);pair('mouthUpperUpLeft','mouthUpperUpRight',0.9);pair('browDownLeft','browDownRight',0.35);b.mouthShrugUpper=0.7;break;
    case 7: b.mouthSmileLeft=0.9;b.mouthSmileRight=0.05;b.mouthDimpleLeft=0.8;b.mouthDimpleRight=0.05;break;
  }
  return b;
}

/**
 * Facial emotion classifier unit tests.
 *
 * Tests:
 *   - A big smile gives Happy.
 *   - Raised brows plus an open jaw gives Surprised.
 *   - All zeros gives Neutral.
 *   - Angry and Sad feature combinations classify accurately.
 *   - Baseline subtraction removes resting expression bias.
 *   - EmotionSmoother applies EMA and 1-second majority vote.
 */

import { describe, it, expect } from 'vitest';
import {
  classifyEmotion,
  averageBlendshapes,
  computeFacialTension,
  EmotionSmoother,
} from '../lib/emotion';

describe('classifyEmotion', () => {
  it('classifies a big smile as Happy', () => {
    const res = classifyEmotion({
      mouthSmileLeft: 0.9,
      mouthSmileRight: 0.88,
      eyeSquintLeft: 0.5,
      eyeSquintRight: 0.52,
    });
    expect(res.label).toBe('Happy');
    expect(res.scores.Happy).toBeGreaterThan(0.7);
    expect(res.confidence).toBeGreaterThan(70);
  });

  it('classifies raised brows plus open jaw as Surprised', () => {
    const res = classifyEmotion({
      browInnerUp: 0.85,
      browOuterUpLeft: 0.8,
      browOuterUpRight: 0.82,
      eyeWideLeft: 0.75,
      eyeWideRight: 0.75,
      jawOpen: 0.8,
    });
    expect(res.label).toBe('Surprised');
    expect(res.scores.Surprised).toBeGreaterThan(0.7);
  });

  it('classifies all zeros as Neutral', () => {
    const res = classifyEmotion({});
    expect(res.label).toBe('Neutral');
    expect(res.scores.Neutral).toBeCloseTo(0.8, 5);
  });

  it('classifies furrowed brows, nose sneer, and mouth press as Angry', () => {
    const res = classifyEmotion({
      browDownLeft: 0.85,
      browDownRight: 0.85,
      noseSneerLeft: 0.7,
      noseSneerRight: 0.7,
      mouthPressLeft: 0.75,
      mouthPressRight: 0.75,
    });
    expect(res.label).toBe('Angry');
    expect(res.scores.Angry).toBeGreaterThan(0.7);
  });

  it('classifies frown + inner brow up as Sad', () => {
    const res = classifyEmotion({
      mouthFrownLeft: 0.9,
      mouthFrownRight: 0.9,
      browInnerUp: 0.8,
    });
    expect(res.label).toBe('Sad');
    expect(res.scores.Sad).toBeGreaterThan(0.7);
  });

  it('subtracts per-user neutral baseline from features', () => {
    const restingSmile = {
      mouthSmileLeft: 0.5,
      mouthSmileRight: 0.5,
      eyeSquintLeft: 0.3,
      eyeSquintRight: 0.3,
    };
    const baseline = averageBlendshapes([restingSmile, restingSmile]);
    // Without baseline, restingSmile would lean Happy; with baseline it is Neutral
    const res = classifyEmotion(restingSmile, baseline);
    expect(res.label).toBe('Neutral');
  });
});

describe('computeFacialTension', () => {
  it('returns low tension for relaxed face and high tension for tense face', () => {
    const relaxed = computeFacialTension({});
    const tense = computeFacialTension({
      browDownLeft: 0.9,
      browDownRight: 0.9,
      mouthPressLeft: 0.8,
      mouthPressRight: 0.8,
      jawClench: 0.85,
    });
    expect(relaxed).toBe(0);
    expect(tense).toBeGreaterThan(0.8);
  });
});

describe('EmotionSmoother', () => {
  it('smooths scores via EMA and prevents single-frame flicker', () => {
    const smoother = new EmotionSmoother(0.25, 1000);
    // Feed 10 frames of Neutral
    for (let i = 0; i < 10; i++) {
      smoother.update(classifyEmotion({}), i * 80);
    }
    // Single Surprised frame should not flip the majority vote immediately
    const res = smoother.update(
      classifyEmotion({
        browInnerUp: 0.9,
        eyeWideLeft: 0.9,
        eyeWideRight: 0.9,
        jawOpen: 0.9,
      }),
      850
    );
    expect(res.label).toBe('Neutral');
  });
});

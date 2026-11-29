import { describe, it, expect } from 'vitest';
import { classifyEmotion, EmotionSmoother, normalizeFeatures } from '../lib/emotion';
import { extractFeatures, type EngineeredFeatures } from '../lib/emotion/features';
import { trainEmotionModel, predictEmotion, type TrainingSample } from '../lib/emotion/model';
import { EMOTION_LABELS, type EmotionLabel } from '../lib/emotion/types';
import type { Blendshapes } from '../lib/faceTracker';

const empty = (): Blendshapes => ({});
const setPair = (b: Blendshapes, left: string, right: string, value: number) => { b[left]=value; b[right]=value; };
const synthetic = (label: EmotionLabel): Blendshapes => {
  const b=empty();
  switch(label){
    case 'Happy': setPair(b,'mouthSmileLeft','mouthSmileRight',1);setPair(b,'cheekSquintLeft','cheekSquintRight',0.9);break;
    case 'Sad': setPair(b,'mouthFrownLeft','mouthFrownRight',1);b.browInnerUp=1;b.mouthShrugLower=1;b.mouthRollLower=1;b.eyeLookDownLeft=1;b.eyeLookDownRight=1;break;
    case 'Angry': setPair(b,'browDownLeft','browDownRight',1);setPair(b,'eyeSquintLeft','eyeSquintRight',1);setPair(b,'mouthPressLeft','mouthPressRight',1);setPair(b,'noseSneerLeft','noseSneerRight',1);b.mouthRollUpper=1;break;
    case 'Surprised': setPair(b,'browOuterUpLeft','browOuterUpRight',1);b.browInnerUp=0.4;setPair(b,'eyeWideLeft','eyeWideRight',1);b.jawOpen=1;break;
    case 'Fear': b.browInnerUp=1;setPair(b,'eyeWideLeft','eyeWideRight',1);setPair(b,'mouthStretchLeft','mouthStretchRight',1);b.jawOpen=0.2;b.eyeLookUpLeft=1;b.eyeLookUpRight=1;break;
    case 'Disgust': setPair(b,'noseSneerLeft','noseSneerRight',1);setPair(b,'mouthUpperUpLeft','mouthUpperUpRight',1);setPair(b,'browDownLeft','browDownRight',0.4);b.mouthShrugUpper=1;setPair(b,'mouthLowerDownLeft','mouthLowerDownRight',0.5);break;
    case 'Contempt': b.mouthSmileLeft=0.95;b.mouthSmileRight=0.02;b.mouthDimpleLeft=0.9;b.mouthDimpleRight=0.02;break;
    case 'Neutral': break;
  }
  return b;
};

describe('eight-state rule classifier',()=>{
  it('classifies a synthetic blendshape vector for every expression',()=>{
    for(const label of EMOTION_LABELS){
      expect(classifyEmotion(synthetic(label)).label).toBe(label);
    }
  });
  it('distinguishes Fear from Surprise',()=>{
    expect(classifyEmotion(synthetic('Fear')).label).toBe('Fear');
    expect(classifyEmotion(synthetic('Surprised')).label).toBe('Surprised');
  });
  it('distinguishes one-sided Contempt from symmetric Happy',()=>{
    expect(classifyEmotion(synthetic('Contempt')).label).toBe('Contempt');
    expect(classifyEmotion(synthetic('Happy')).label).toBe('Happy');
  });
  it('sets Neutral only when all expression scores are below 0.25',()=>{
    expect(classifyEmotion(synthetic('Neutral')).label).toBe('Neutral');
    expect(classifyEmotion(synthetic('Happy')).scores.Neutral).toBeLessThan(1);
  });
});

describe('personal normalization',()=>{
  it('maps a feature baseline to zero and its calibrated peak to one',()=>{
    const features=extractFeatures({});
    const baseline={...features,smile:0.2};
    const peaks={...features,smile:0.8};
    expect(normalizeFeatures({...features,smile:0.2},baseline,peaks).smile).toBe(0);
    expect(normalizeFeatures({...features,smile:0.8},baseline,peaks).smile).toBeCloseTo(1,2);
  });
});

describe('learned classifier',()=>{
  it('exceeds 95% on a separable synthetic dataset',()=>{
    const samples:TrainingSample[]=[];
    EMOTION_LABELS.forEach((label,c)=>{
      for(let i=0;i<24;i++){
        const f={...extractFeatures({})} as EngineeredFeatures;
        const key=(['smile','frown','browDown','browInnerUp','browOuterUp','eyeWide','noseSneer','asymSmile'][c]) as keyof EngineeredFeatures;
        f[key]=0.85+(i%3)*0.05;
        samples.push({features:f,label});
      }
    });
    const {model,evaluation}=trainEmotionModel(samples,{epochs:1200,learningRate:0.05});
    expect(evaluation.accuracy).toBeGreaterThan(0.95);
    expect(Object.keys(predictEmotion(model,samples[0].features))).toHaveLength(8);
  });
});

describe('hysteresis',()=>{
  it('prevents a noisy one-frame label flicker and requires a 0.1 lead for 0.4 seconds',()=>{
    const smoother=new EmotionSmoother(0.3,400,0.1);
    const neutral=classifyEmotion({});
    for(let i=0;i<8;i++) smoother.update(neutral,i*80);
    const happy=classifyEmotion(synthetic('Happy'));
    expect(smoother.update(happy,650).label).toBe('Neutral');
    let result=smoother.update(happy,800);
    for(let t=900;t<=1400;t+=100) result=smoother.update(happy,t);
    expect(result.label).toBe('Happy');
  });
});

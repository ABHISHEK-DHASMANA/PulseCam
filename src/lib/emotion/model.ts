/** Browser-only multinomial logistic regression; no ML runtime dependencies. */
import { EMOTION_LABELS, type EmotionLabel } from './types';
import { BASE_FEATURE_KEYS, type EngineeredFeatures, type TemporalFeatures, featuresToVector, mirrorFeatures } from './features';

export interface TrainingSample { features: EngineeredFeatures; label: EmotionLabel; temporal?: TemporalFeatures }
export interface LogisticModel {
  means: number[]; scales: number[]; weights: number[][]; biases: number[];
  labels: EmotionLabel[]; featureCount: number; trainedAt: number;
}
export interface Evaluation {
  accuracy: number;
  perClass: Record<EmotionLabel, { precision: number; recall: number; support: number }>;
  confusion: number[][];
}
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const randn = (): number => {
  const u = Math.max(1e-9, Math.random()), v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const softmax = (z: number[]): number[] => {
  const m = Math.max(...z), e = z.map((x) => Math.exp(clamp(x-m, -40, 40)));
  const s = e.reduce((a,b)=>a+b,0) || 1;
  return e.map((x)=>x/s);
};
function vectorize(s: TrainingSample): number[] { return featuresToVector(s.features, s.temporal); }
function augment(samples: TrainingSample[]): TrainingSample[] {
  const result: TrainingSample[] = [];
  const left = BASE_FEATURE_KEYS.indexOf('mouthSmileLeft');
  const right = BASE_FEATURE_KEYS.indexOf('mouthSmileRight');
  for (const sample of samples) {
    result.push(sample);
    for (let c=0;c<5;c++) {
      const copy = { ...sample.features } as EngineeredFeatures;
      for (const key of BASE_FEATURE_KEYS) {
        const scaled = copy[key] * (0.9 + Math.random()*0.2) + randn()*0.02;
        copy[key] = clamp(scaled, 0, 1);
      }
      if (Math.random() < 0.5) {
        const mirrored = mirrorFeatures(copy);
        result.push({ features: mirrored, label: sample.label });
      } else result.push({ features: copy, label: sample.label });
    }
  }
  void left; void right;
  return result;
}
export function trainEmotionModel(samples: TrainingSample[], options: { epochs?: number; learningRate?: number; l2?: number } = {}): { model: LogisticModel; evaluation: Evaluation } {
  if (samples.length < 16) throw new Error('Collect more calibration frames before training.');
  const byClass = EMOTION_LABELS.map(label => samples.filter(s=>s.label===label));
  if (byClass.some(group=>group.length < 2)) throw new Error('Record at least two accepted samples for every emotion.');
  const balanced = byClass.flatMap(group => group.length <= 30 ? group : group.filter((_,i)=>i%Math.ceil(group.length/30)===0).slice(0,30));
  const data = augment(balanced);
  const vectors = data.map(vectorize);
  const n = vectors.length, d = vectors[0].length, k = EMOTION_LABELS.length;
  const indices = Array.from({length:n},(_,i)=>i).sort((a,b)=>((a*9301+49297)%233280)-((b*9301+49297)%233280));
  const split = Math.max(1, Math.floor(n*0.8));
  const trainIds = indices.slice(0,split), valIds = indices.slice(split);
  const means = Array.from({length:d},(_,j)=>trainIds.reduce((s,i)=>s+vectors[i][j],0)/trainIds.length);
  const scales = Array.from({length:d},(_,j)=>{
    const v=trainIds.reduce((s,i)=>s+(vectors[i][j]-means[j])**2,0)/trainIds.length;
    return Math.sqrt(v) || 1;
  });
  const x = vectors.map(v=>v.map((a,j)=>clamp((a-means[j])/scales[j],-5,5)));
  const y = data.map(s=>EMOTION_LABELS.indexOf(s.label));
  const counts = Array(k).fill(0); trainIds.forEach(i=>counts[y[i]]++);
  const classWeights = counts.map(c=>c ? trainIds.length/(k*c) : 1);
  let W = Array.from({length:k},()=>Array(d).fill(0));
  let B = Array(k).fill(0), vW = W.map(row=>row.map(()=>0)), vB = B.map(()=>0);
  const epochs = options.epochs ?? 220, lr = options.learningRate ?? 0.045, l2 = options.l2 ?? 0.0008;
  let bestLoss = Infinity, bestW = W.map(r=>[...r]), bestB=[...B], stale=0;
  for(let epoch=0;epoch<epochs;epoch++){
    const gW=W.map(r=>r.map(()=>0)), gB=B.map(()=>0);
    let loss=0;
    for(const i of trainIds){
      const probs=softmax(W.map((row,c)=>row.reduce((s,w,j)=>s+w*x[i][j],B[c])));
      const weight=classWeights[y[i]];
      loss -= weight*Math.log(Math.max(1e-9,probs[y[i]]));
      for(let c=0;c<k;c++){
        const delta=(probs[c]-(c===y[i]?1:0))*weight;
        gB[c]+=delta;
        for(let j=0;j<d;j++) gW[c][j]+=delta*x[i][j];
      }
    }
    for(let c=0;c<k;c++){
      gB[c]/=trainIds.length;
      for(let j=0;j<d;j++) gW[c][j]=gW[c][j]/trainIds.length+l2*W[c][j];
    }
    for(let c=0;c<k;c++){
      vB[c]=0.85*vB[c]+gB[c]; B[c]-=lr*vB[c];
      for(let j=0;j<d;j++){vW[c][j]=0.85*vW[c][j]+gW[c][j]; W[c][j]-=lr*vW[c][j];}
    }
    loss/=trainIds.length;
    if(epoch%10===0){
      const validationIds=valIds.length?valIds:trainIds;
      let validationLoss=0;
      for(const i of validationIds){
        const probs=softmax(W.map((row,c)=>row.reduce((sum,w,j)=>sum+w*x[i][j],B[c])));
        validationLoss-=Math.log(Math.max(1e-9,probs[y[i]]));
      }
      validationLoss/=validationIds.length;
      if(validationLoss<bestLoss-1e-5){bestLoss=validationLoss;bestW=W.map(r=>[...r]);bestB=[...B];stale=0;}
      else stale++;
      if(stale>12) break;
    }
  }
  W=bestW; B=bestB;
  const model: LogisticModel={means,scales,weights:W,biases:B,labels:[...EMOTION_LABELS],featureCount:d,trainedAt:Date.now()};
  const evalIds=valIds.length?valIds:trainIds;
  const confusion=Array.from({length:k},()=>Array(k).fill(0));
  for(const i of evalIds){const p=softmax(W.map((row,c)=>row.reduce((s,w,j)=>s+w*x[i][j],B[c])));const pred=p.indexOf(Math.max(...p));confusion[y[i]][pred]++;}
  const perClass={} as Evaluation['perClass'];
  let correct=0,total=0;
  EMOTION_LABELS.forEach((label,c)=>{
    const tp=confusion[c][c], support=confusion[c].reduce((a,b)=>a+b,0);
    const predicted=confusion.reduce((s,row)=>s+row[c],0);
    correct+=tp;total+=support;
    perClass[label]={precision:predicted?tp/predicted:0,recall:support?tp/support:0,support};
  });
  return {model,evaluation:{accuracy:total?correct/total:0,perClass,confusion}};
}
export function predictEmotion(model: LogisticModel, features: EngineeredFeatures, temporal?: TemporalFeatures | null): Record<EmotionLabel,number> {
  const vector=featuresToVector(features, temporal);
  const x=vector.map((v,j)=>clamp((v-(model.means[j]??0))/(model.scales[j]||1),-5,5));
  const p=softmax(model.weights.map((row,c)=>row.reduce((s,w,j)=>s+w*x[j],model.biases[c])));
  return Object.fromEntries(model.labels.map((label,i)=>[label,p[i]??0])) as Record<EmotionLabel,number>;
}

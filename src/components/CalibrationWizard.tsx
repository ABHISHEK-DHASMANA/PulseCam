import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BLENDSHAPE_NAMES, type Blendshapes } from '../lib/faceTracker';
import { classifyEmotion } from '../lib/emotion';
import { extractFeatures, BASE_FEATURE_KEYS, TemporalFeatureTracker, type EngineeredFeatures } from '../lib/emotion/features';
import { normalizeFeatures } from '../lib/emotion';
import { trainEmotionModel, type Evaluation, type LogisticModel, type TrainingSample } from '../lib/emotion/model';
import { CALIBRATION_EMOTIONS, DEFAULT_EMOTION_GAINS, EMOTION_LABELS, EMOTION_META, type EmotionGains, type EmotionLabel } from '../lib/emotion/types';
import { EMOTION_PROFILE_KEY, EMOTION_PROFILE_DRAFT_KEY, EMOTION_GAIN_KEY, EMOTION_MODE_KEY, hasEnoughCalibrationSamples, isValidCalibrationDraft, isValidEmotionProfile } from '../lib/emotion/profile';

const PROFILE_KEY = EMOTION_PROFILE_KEY;
const GAIN_KEY = EMOTION_GAIN_KEY;
const CUES: Record<EmotionLabel, string> = {
  Neutral: 'Relax your face, keep your lips resting naturally, and look straight ahead.',
  Happy: 'Make a big smile and raise your cheeks.',
  Sad: 'Raise and bring together your inner eyebrows, turn mouth corners down, lift your chin, and look slightly down.',
  Angry: 'Pull eyebrows down and together, narrow and tense your eyes, press lips tight, clench jaw, and flare nostrils.',
  Surprised: 'Raise eyebrows high, open your eyes wide, and open your mouth.',
  Fear: 'Raise and pull eyebrows together, open eyes very wide, and stretch your mouth sideways slightly open.',
  Disgust: 'Wrinkle your nose, raise your upper lip, and lower your brows slightly.',
  Contempt: 'Make a one-sided smirk using only one corner of your mouth.',
};
const toMap = (values: number[]): Blendshapes => Object.fromEntries(BLENDSHAPE_NAMES.map((name,i)=>[name,values[i] ?? 0])) as Blendshapes;
const clamp = (v:number):number => Math.max(0,Math.min(1,v));

interface CalibrationProfile {
  version: 2;
  samples: Record<EmotionLabel, number[][]>;
  gains: EmotionGains;
  baseline?: Partial<Record<keyof EngineeredFeatures,number>>;
  noise?: Partial<Record<keyof EngineeredFeatures,number>>;
  peaks?: Partial<Record<keyof EngineeredFeatures,number>>;
  model?: LogisticModel;
  evaluation?: Evaluation | null;
}
interface Props {
  liveBlendshapes: Blendshapes | null;
  onProfileChange?: (profile: CalibrationProfile | null) => void;
}
const emptySamples = (): Record<EmotionLabel, number[][]> => Object.fromEntries(EMOTION_LABELS.map(e=>[e,[]])) as unknown as Record<EmotionLabel,number[][]>;
const loadProfile = (): CalibrationProfile | null => {
  try {
    const saved = localStorage.getItem(PROFILE_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (isValidEmotionProfile(parsed)) return parsed as CalibrationProfile;
      localStorage.removeItem(PROFILE_KEY);
    }
    const draft = localStorage.getItem(EMOTION_PROFILE_DRAFT_KEY);
    if (!draft) return null;
    const parsedDraft: unknown = JSON.parse(draft);
    if (isValidCalibrationDraft(parsedDraft)) return parsedDraft as CalibrationProfile;
    localStorage.removeItem(EMOTION_PROFILE_DRAFT_KEY);
    return null;
  } catch {
    try {
      localStorage.removeItem(PROFILE_KEY);
      localStorage.removeItem(EMOTION_PROFILE_DRAFT_KEY);
    } catch { /* Storage can be disabled; the wizard still starts with defaults. */ }
    return null;
  }
};

export default function CalibrationWizard({ liveBlendshapes, onProfileChange }: Props): React.ReactElement {
  const [step,setStep]=useState(0);
  const [phase,setPhase]=useState<'idle'|'countdown'|'recording'|'done'>('idle');
  const [seconds,setSeconds]=useState(0);
  const [rep,setRep]=useState(1);
  const [samples,setSamples]=useState<Record<EmotionLabel,number[][]>>(()=>loadProfile()?.samples ?? emptySamples());
  const [gains,setGains]=useState<EmotionGains>(()=>loadProfile()?.gains ?? DEFAULT_EMOTION_GAINS);
  const [evaluation,setEvaluation]=useState<Evaluation|null>(()=>loadProfile()?.evaluation ?? null);
  const [model,setModel]=useState<LogisticModel|undefined>(()=>loadProfile()?.model);
  const [notice,setNotice]=useState('');
  const [mode,setMode]=useState<'rule'|'learned'|'hybrid'>(()=>{try{return (localStorage.getItem(EMOTION_MODE_KEY) as 'rule'|'learned'|'hybrid') || (loadProfile()?.model?'hybrid':'rule');}catch{return 'rule';}});
  const captureRef=useRef<number[][]>([]);
  const phaseStart=useRef(0);

  useEffect(() => {
    const handleProfileReset = () => {
      setSamples(emptySamples());
      setGains(DEFAULT_EMOTION_GAINS);
      setEvaluation(null);
      setModel(undefined);
      setMode('rule');
      setPhase('idle');
      setStep(0);
    };
    window.addEventListener('pulsecam:emotion-profile-reset', handleProfileReset);
    return () => window.removeEventListener('pulsecam:emotion-profile-reset', handleProfileReset);
  }, []);
  const target=CALIBRATION_EMOTIONS[step];
  const liveScore=useMemo(()=>{
    if(!liveBlendshapes) return 0;
    const result=classifyEmotion(liveBlendshapes,null,gains);
    return target==='Neutral'
      ? clamp(1-Math.max(...EMOTION_LABELS.filter(e=>e!=='Neutral').map(e=>result.rawScores[e])))
      : result.rawScores[target];
  },[liveBlendshapes,target,gains]);
  const liveRef=useRef<Blendshapes|null>(liveBlendshapes);
  const scoreRef=useRef(liveScore);
  liveRef.current=liveBlendshapes;
  scoreRef.current=liveScore;
  const allTrainingSamples=useMemo(()=>{
    const rawByClass=Object.fromEntries(EMOTION_LABELS.map(label=>[label,samples[label].map(row=>extractFeatures(toMap(row)))])) as Record<EmotionLabel,EngineeredFeatures[]>;
    const baseline:Partial<Record<keyof EngineeredFeatures,number>>={};
    const peaks:Partial<Record<keyof EngineeredFeatures,number>>={};
    for(const key of BASE_FEATURE_KEYS){
      const neutral=rawByClass.Neutral.map(f=>f[key]).sort((a,b)=>a-b);
      if(neutral.length){const mid=Math.floor(neutral.length/2);baseline[key]=neutral.length%2?neutral[mid]:(neutral[mid-1]+neutral[mid])/2;}
      const values=EMOTION_LABELS.filter(e=>e!=='Neutral').flatMap(e=>rawByClass[e].map(f=>f[key])).sort((a,b)=>a-b);
      if(values.length)peaks[key]=Math.max(baseline[key] ?? 0, values[Math.min(values.length-1,Math.floor(values.length*0.9))]);
    }
    return EMOTION_LABELS.flatMap(label=>{
      const tracker=new TemporalFeatureTracker(5);
      return rawByClass[label].map(raw=>{
        const features=normalizeFeatures(raw,baseline,peaks);
        return {features,label,temporal:tracker.update(features)} as TrainingSample;
      });
    });
  },[samples]);

  const save = (nextSamples=samples,nextGains=gains,nextModel=model,nextEval: Evaluation | null = evaluation) => {
    const toFeatures=(rows:number[][])=>rows.map(row=>extractFeatures(toMap(row)));
    const neutralFeatures=toFeatures(nextSamples.Neutral);
    const baseline: Partial<Record<keyof EngineeredFeatures,number>>={};
    const peaks: Partial<Record<keyof EngineeredFeatures,number>>={};
    const noise: Partial<Record<keyof EngineeredFeatures,number>>={};
    for(const key of BASE_FEATURE_KEYS){
      const neutralValues=neutralFeatures.map(f=>f[key]).sort((a,b)=>a-b);
      if(neutralValues.length){const mid=Math.floor(neutralValues.length/2);const med=neutralValues.length%2?neutralValues[mid]:(neutralValues[mid-1]+neutralValues[mid])/2;baseline[key]=med;const deviations=neutralValues.map(v=>Math.abs(v-med)).sort((a,b)=>a-b);const dm=Math.floor(deviations.length/2);noise[key]=deviations.length%2?deviations[dm]:(deviations[dm-1]+deviations[dm])/2;}
      const emotionValues=EMOTION_LABELS.filter(e=>e!=='Neutral').flatMap(e=>toFeatures(nextSamples[e]).map(f=>f[key])).sort((a,b)=>a-b);
      if(emotionValues.length)peaks[key]=Math.min(1,Math.max((baseline[key] ?? 0) + 0.02, emotionValues[Math.min(emotionValues.length-1,Math.floor(emotionValues.length*0.9))]));
    }
    const profile: CalibrationProfile={version:2,samples:nextSamples,gains:nextGains,baseline,noise,peaks,model:nextModel,evaluation:nextEval};
    try {
      localStorage.setItem(GAIN_KEY,JSON.stringify(nextGains));
      localStorage.setItem(EMOTION_PROFILE_DRAFT_KEY,JSON.stringify(profile));
      if (hasEnoughCalibrationSamples(nextSamples) && isValidEmotionProfile(profile)) {
        localStorage.setItem(PROFILE_KEY,JSON.stringify(profile));
        localStorage.removeItem(EMOTION_PROFILE_DRAFT_KEY);
        onProfileChange?.(profile);
      } else {
        // Partial calibration is retained as a draft, but never loaded by the
        // live classifier as if it were a complete personal profile.
        localStorage.removeItem(PROFILE_KEY);
        onProfileChange?.(null);
      }
    } catch { setNotice('Could not save profile: browser storage is full or disabled.'); }
  };
  useEffect(()=>{
    if(phase!=='countdown' && phase!=='recording') return;
    const timer=window.setInterval(()=>{
      const elapsed=(performance.now()-phaseStart.current)/1000;
      if(phase==='countdown'){
        const remain=Math.max(0,3-Math.floor(elapsed));
        setSeconds(remain);
        if(elapsed>=3){phaseStart.current=performance.now();captureRef.current=[];setPhase('recording');setSeconds(3);}
      } else {
        const remain=Math.max(0,3-Math.floor(elapsed));
        setSeconds(remain);
        if(liveRef.current && scoreRef.current>0.35) captureRef.current.push(BLENDSHAPE_NAMES.map(name=>liveRef.current?.[name] ?? 0));
        if(elapsed>=3){
          const accepted=captureRef.current;
          if(accepted.length){
            setMode('rule');
            localStorage.setItem(EMOTION_MODE_KEY,'rule');
            setSamples(prev=>{
              const next={...prev,[target]:[...prev[target],...accepted]};
              setModel(undefined);setEvaluation(null);save(next,gains,undefined,null);
              const targetScores = next[target].map(row => {
                const result = classifyEmotion(toMap(row), null, gains);
                return target === 'Neutral'
                  ? result.rawScores.Neutral
                  : result.rawScores[target];
              });
              const averageTargetScore = targetScores.length
                ? targetScores.reduce((sum, value) => sum + value, 0) / targetScores.length
                : 0;
              console.info('[PulseCam calibration]', target, {
                frames: next[target].length,
                averageTargetScore: Number(averageTargetScore.toFixed(3)),
              });
              return next;
            });
          }
          if(rep<3){setRep(rep+1);phaseStart.current=performance.now();setPhase('countdown');setSeconds(3);}
          else {setPhase('done');setSeconds(0);setNotice(accepted.length?'Repetition saved.':'No qualifying frames captured. Try again with a stronger expression.');}
        }
      }
    },100);
    return ()=>window.clearInterval(timer);
  },[phase,rep,target]);

  const startEmotion=()=>{setRep(1);captureRef.current=[];phaseStart.current=performance.now();setPhase('countdown');setSeconds(3);setNotice('');};
  const retake=()=>{setMode('rule');localStorage.setItem(EMOTION_MODE_KEY,'rule');setSamples(prev=>{const next={...prev,[target]:[]};setModel(undefined);setEvaluation(null);save(next,gains,undefined,null);return next;});setModel(undefined);setEvaluation(null);setPhase('idle');setRep(1);setNotice('This emotion has been cleared. Record all three repetitions again.');};
  const reset=()=>{const fresh=emptySamples();setSamples(fresh);setGains(DEFAULT_EMOTION_GAINS);setEvaluation(null);setModel(undefined);setMode('rule');setPhase('idle');localStorage.removeItem(PROFILE_KEY);localStorage.removeItem(EMOTION_PROFILE_DRAFT_KEY);localStorage.removeItem(GAIN_KEY);localStorage.setItem(EMOTION_MODE_KEY,'rule');onProfileChange?.(null);setNotice('Calibration profile reset.');};
  const exportProfile=()=>{
    const blob=new Blob([JSON.stringify({version:2,samples,gains,model,evaluation},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='pulsecam-emotion-profile.json';a.click();URL.revokeObjectURL(url);
  };
  const importProfile=(file:File)=>{
    const reader=new FileReader();reader.onload=()=>{
      try{
        const parsed=JSON.parse(String(reader.result)) as CalibrationProfile;
        if(!isValidCalibrationDraft(parsed)) throw new Error('Unsupported profile');
        setSamples(parsed.samples);setGains(parsed.gains);setModel(parsed.model);setEvaluation(parsed.evaluation ?? null);save(parsed.samples,parsed.gains,parsed.model,parsed.evaluation ?? null);setNotice('Profile imported.');
      }catch{setNotice('That file is not a valid PulseCam emotion profile.');}
    };reader.readAsText(file);
  };
  const train=()=>{
    try{const trained=trainEmotionModel(allTrainingSamples);setModel(trained.model);setEvaluation(trained.evaluation);save(samples,gains,trained.model,trained.evaluation);setNotice('Learned classifier trained.');}
    catch(e){setNotice(e instanceof Error?e.message:'Training failed.');}
  };
  const weakest=evaluation ? EMOTION_LABELS.reduce((a,b)=>evaluation.perClass[a].recall<=evaluation.perClass[b].recall?a:b) : null;
  const instruction=CUES[target];
  return <section className="bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-4">
    <div className="flex flex-wrap justify-between items-center gap-2"><div><h3 className="text-base font-semibold text-slate-100">Guided emotion calibration</h3><p className="text-xs text-slate-400">8 expressions · 3 repetitions each · captured frames stay in this browser</p></div><div className="flex gap-2"><button onClick={()=>{setStep(0);setPhase('idle');}} className="text-xs px-3 py-2 rounded-lg bg-slate-800 text-slate-200">Recalibrate</button><button onClick={reset} className="text-xs px-3 py-2 rounded-lg bg-rose-950 text-rose-300">Reset</button></div></div>
    <div className="flex flex-wrap gap-1">{CALIBRATION_EMOTIONS.map((e,i)=><button key={e} onClick={()=>{setStep(i);setPhase('idle');}} className={`px-2 py-1 rounded-md text-xs ${i===step?'bg-cyan-600 text-white':'bg-slate-800 text-slate-400'}`}>{i+1}. {e} {samples[e].length>0?'✓':''}</button>)}</div>
    <div className="grid sm:grid-cols-2 gap-3">
      <div className="rounded-xl bg-slate-800 p-4"><div className="text-5xl text-center py-3">{EMOTION_META[target].emoji}</div><h4 className="text-center text-lg font-semibold" style={{color:EMOTION_META[target].color}}>{target}</h4><p className="text-sm text-slate-300 text-center mt-2">{instruction}</p><div className="mt-4 rounded-lg bg-slate-900 p-3"><div className="flex justify-between text-xs text-slate-400"><span>Live pose strength</span><span>{Math.round(liveScore*100)}%</span></div><div className="h-2 bg-slate-700 rounded-full mt-2 overflow-hidden"><div className="h-full rounded-full bg-cyan-400 transition-all" style={{width:`${liveScore*100}%`}}/></div>{phase==='recording' && liveScore<=0.35 && <p className="text-xs text-amber-300 mt-2">Exaggerate more</p>}</div></div>
      <div className="rounded-xl bg-slate-800 p-4 flex flex-col justify-between"><div><p className="text-xs uppercase tracking-wide text-slate-500">Recording status</p><p className="text-3xl font-bold text-slate-100 mt-2">{phase==='countdown'?`Starting in ${seconds}`:phase==='recording'?`Recording ${seconds}s`:phase==='done'?'Complete':'Ready'}</p><p className="text-sm text-slate-400 mt-2">Repetition {rep} of 3 · {samples[target].length} accepted frames saved</p></div><div className="flex gap-2 mt-6"><button onClick={startEmotion} disabled={!liveBlendshapes || phase==='countdown'||phase==='recording'} className="flex-1 rounded-lg bg-cyan-600 disabled:opacity-40 text-white text-sm font-semibold px-3 py-2">{phase==='done'?'Repeat':'Start 3-second capture'}</button><button onClick={retake} className="rounded-lg bg-slate-700 text-slate-200 text-sm px-3 py-2">Retake this emotion</button></div></div>
    </div>
    {notice && <p className="text-xs text-cyan-300">{notice}</p>}
    <div className="flex flex-wrap items-center gap-3"><label className="text-xs text-slate-300">Classifier mode <select value={mode} onChange={e=>{const v=e.target.value as 'rule'|'learned'|'hybrid';setMode(v);localStorage.setItem(EMOTION_MODE_KEY,v);}} className="ml-2 rounded-md bg-slate-800 border border-slate-600 px-2 py-1"><option value="rule">Rule-based</option><option value="learned" disabled={!model}>Learned</option><option value="hybrid" disabled={!model}>Hybrid</option></select></label><span className="text-[11px] text-slate-500">{model?'Calibration model available':'Train a model to enable Learned and Hybrid'}</span></div>
    <div><h4 className="text-sm font-semibold text-slate-200 mb-2">Classifier gains</h4><div className="grid sm:grid-cols-2 gap-x-4 gap-y-2">{EMOTION_LABELS.filter(e=>e!=='Neutral').map(e=><label key={e} className="text-xs text-slate-300 flex items-center gap-2"><span className="w-20">{e}</span><input type="range" min="0.5" max="2.5" step="0.05" value={gains[e]} onChange={ev=>setGains(prev=>{const next={...prev,[e]:Number(ev.target.value)};save(samples,next);return next;})} className="flex-1"/><span className="w-8 text-right">{gains[e].toFixed(2)}</span></label>)}</div></div>
    <div className="flex flex-wrap gap-2"><button onClick={train} disabled={!hasEnoughCalibrationSamples(samples) || allTrainingSamples.length<16} className="rounded-lg bg-emerald-700 disabled:opacity-40 text-white text-sm px-3 py-2">Train learned classifier ({allTrainingSamples.length} samples)</button><button onClick={exportProfile} className="rounded-lg bg-slate-700 text-slate-200 text-sm px-3 py-2">Export profile</button><label className="rounded-lg bg-slate-700 text-slate-200 text-sm px-3 py-2 cursor-pointer">Import profile<input type="file" accept="application/json" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)importProfile(f);e.currentTarget.value='';}}/></label></div>
    {evaluation && <div className="rounded-xl bg-slate-800 p-3 space-y-3"><div className="flex justify-between"><h4 className="text-sm font-semibold text-slate-100">Validation evaluation</h4><span className="text-sm font-bold text-cyan-300">{(evaluation.accuracy*100).toFixed(1)}% accuracy</span></div><div className="overflow-x-auto"><table className="w-full text-xs text-left"><thead><tr className="text-slate-500"><th className="p-2">Emotion</th><th className="p-2">Precision</th><th className="p-2">Recall</th><th className="p-2">Samples</th></tr></thead><tbody>{EMOTION_LABELS.map(e=><tr key={e} className={e===weakest?'bg-rose-950/50 text-rose-300':'text-slate-300'}><td className="p-2">{e}{e===weakest?' · weakest':''}</td><td className="p-2">{(evaluation.perClass[e].precision*100).toFixed(0)}%</td><td className="p-2">{(evaluation.perClass[e].recall*100).toFixed(0)}%</td><td className="p-2">{evaluation.perClass[e].support}</td></tr>)}</tbody></table></div><div className="grid grid-cols-8 gap-1">{evaluation.confusion.flatMap((row,i)=>row.map((v,j)=><div key={`${i}-${j}`} title={`${EMOTION_LABELS[i]} → ${EMOTION_LABELS[j]}: ${v}`} className="aspect-square rounded-sm flex items-center justify-center text-[9px] text-white" style={{backgroundColor:i===j?`rgba(16,185,129,${0.12+Math.min(.75,v/Math.max(1,evaluation.perClass[EMOTION_LABELS[i]].support))})`:`rgba(244,63,94,${v?0.65:0.08})`}}>{v||''}</div>))}</div>{weakest&&<p className="text-xs text-rose-300">Re-record this emotion with a stronger expression: {weakest}.</p>}</div>}
  </section>;
}

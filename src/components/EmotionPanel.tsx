/**
 * EmotionPanel — displays real-time facial emotion classification,
 * per-emotion confidence bars, 3-second neutral calibration, and Stress Index gauge.
 */

import React from 'react';
import {
  EMOTION_LABELS,
  EMOTION_META,
  type EmotionResult,
  type EmotionDebugInfo,
} from '../lib/emotion';
import type { StressLabel } from '../lib/signal/vitals';
import type { Blendshapes } from '../lib/faceTracker';
import { extractFeatures } from '../lib/emotion/features';

interface EmotionPanelProps {
  emotion: EmotionResult | null;
  isRunning: boolean;
  isCalibrating: boolean;
  calibrationProgress: number; // 0 to 100
  hasBaseline: boolean;
  onCalibrate: () => void;
  onResetCalibration: () => void;
  stressIndex: number | null;
  stressLabel: StressLabel | null;
  debugBlendshapes?: Blendshapes | null;
  debugInfo?: EmotionDebugInfo;
  onResetEmotionProfile: () => void;
}

export default function EmotionPanel({
  emotion,
  isRunning,
  isCalibrating,
  calibrationProgress,
  hasBaseline,
  onCalibrate,
  onResetCalibration,
  stressIndex,
  stressLabel,
  debugBlendshapes = null,
  debugInfo,
  onResetEmotionProfile,
}: EmotionPanelProps): React.ReactElement {
  const activeLabel = emotion?.label ?? 'Neutral';
  const meta = EMOTION_META[activeLabel];

  const [debugOpen, setDebugOpen] = React.useState(false);
  const features = debugBlendshapes ? extractFeatures(debugBlendshapes) : null;
  const topBlendshapes = debugBlendshapes ? Object.entries(debugBlendshapes).sort((a,b)=>b[1]-a[1]).slice(0,10) : [];
  const stressColor =
    stressLabel === 'Calm'
      ? 'text-emerald-400'
      : stressLabel === 'Moderate'
      ? 'text-amber-400'
      : 'text-rose-400';

  const stressBarColor =
    stressLabel === 'Calm'
      ? 'bg-emerald-500'
      : stressLabel === 'Moderate'
      ? 'bg-amber-500'
      : 'bg-rose-500';

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-4">
      {/* Header + Calibration Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">🎭</span>
          <span className="text-sm font-medium text-slate-300">
            Facial Expression &amp; Mood
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasBaseline && !isCalibrating && (
            <button
              onClick={onResetCalibration}
              className="text-xs text-slate-400 hover:text-slate-200 underline"
              title="Clear resting face baseline"
            >
              Reset
            </button>
          )}
          <button
            onClick={onCalibrate}
            disabled={!isRunning || isCalibrating}
            className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors ${
              isCalibrating
                ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                : hasBaseline
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700 disabled:opacity-50'
            }`}
          >
            {isCalibrating
              ? `Calibrating… ${Math.round(calibrationProgress)}%`
              : hasBaseline
              ? '✓ Neutral Calibrated'
              : 'Calibrate neutral face'}
          </button>
        </div>
      </div>

      {/* Big active emotion + Stress Index */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-slate-800/70 rounded-xl p-3 flex items-center gap-3">
          <div className="text-5xl transition-all duration-300" aria-hidden="true" style={{transform:`scale(${1+(emotion?.confidence ?? 0)/500})`,filter:`drop-shadow(0 0 ${Math.round((emotion?.confidence ?? 0)/12)}px ${meta.color})`}}>
            {isRunning && emotion ? meta.emoji : '😐'}
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider">
              Expression
            </p>
            <p className="text-xl font-bold text-slate-100">
              {isRunning && emotion ? emotion.label : '––'}
            </p>
            {isRunning && emotion && (
              <p className="text-xs text-slate-400">
                Confidence: {emotion.confidence}%
              </p>
            )}
          </div>
        </div>

        {/* Stress Index Gauge */}
        <div className="bg-slate-800/70 rounded-xl p-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-400 uppercase tracking-wider">
              Stress Index
            </span>
            {isRunning && stressLabel && (
              <span className={`text-xs font-bold ${stressColor}`}>
                {stressLabel}
              </span>
            )}
          </div>
          {isRunning && stressIndex !== null ? (
            <>
              <div className="flex items-baseline gap-1.5 mb-1.5">
                <span className={`text-2xl font-bold vitals-number ${stressColor}`}>
                  {stressIndex}
                </span>
                <span className="text-xs text-slate-500">/ 100</span>
              </div>
              <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${stressBarColor}`}
                  style={{ width: `${stressIndex}%` }}
                />
              </div>
            </>
          ) : (
            <div className="text-xl font-bold text-slate-600 mt-1">––</div>
          )}
          <p className="text-[11px] text-slate-500 mt-1.5">
            Estimated, not a medical measure
          </p>
        </div>
      </div>

      {emotion?.top2?.length ? <p className="text-xs text-cyan-300">{emotion.top2.map(x=>`${x.label} ${Math.round(x.score*100)}%`).join(' · ')}</p> : null}
      {/* Eight horizontal confidence bars, scaled against the winner */}

      <div className="space-y-2">
        {EMOTION_LABELS.map((label) => {
          const pct = isRunning && emotion ? emotion.displayBars[label] : 0;
          const m = EMOTION_META[label];
          return (
            <div key={label} className="flex items-center gap-2 text-xs">
              <span className="w-20 text-slate-300 flex items-center gap-1">
                <span>{m.emoji}</span>
                <span>{label}</span>
              </span>
              <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${m.barClass}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="w-9 text-right text-slate-400 vitals-number">
                {pct}%
              </span>
            </div>
          );
        })}
      </div>

      <div className="border-t border-slate-800 pt-2">
        <button onClick={()=>setDebugOpen(v=>!v)} className="text-xs text-slate-400 hover:text-slate-200">{debugOpen?'▾ Hide':'▸ Show'} Debug</button>
        {debugOpen && <div className="mt-3 space-y-3 text-[10px]">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-slate-300">
            <div className="rounded-lg bg-slate-800 p-2"><span className="text-slate-500">Face found</span><p className={debugInfo?.faceFound ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold'}>{debugInfo?.faceFound ? 'Yes' : 'No'}</p></div>
            <div className="rounded-lg bg-slate-800 p-2"><span className="text-slate-500">Blendshapes received</span><p className="font-semibold">{debugInfo?.blendshapeCount ?? Object.keys(debugBlendshapes ?? {}).length} / 52</p></div>
            <div className="rounded-lg bg-slate-800 p-2"><span className="text-slate-500">Active mode</span><p className="font-semibold">{debugInfo?.mode ?? 'rule'}</p></div>
            <div className="rounded-lg bg-slate-800 p-2"><span className="text-slate-500">Calibration profile</span><p className={debugInfo?.calibrationProfileLoaded ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>{debugInfo?.calibrationProfileLoaded ? 'Loaded' : 'Default rules'}</p></div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><p className="text-slate-400 font-semibold mb-1">Top 10 live blendshapes</p>{topBlendshapes.length ? topBlendshapes.map(([k,v])=><div key={k} className="flex justify-between text-slate-300"><span>{k}</span><span>{v.toFixed(3)}</span></div>) : <p className="text-slate-500">No blendshape categories received.</p>}</div>
            <div><p className="text-slate-400 font-semibold mb-1">Engineered features</p>{features && Object.entries(features).slice(0,32).map(([k,v])=><div key={k} className="flex justify-between text-slate-300"><span>{k}</span><span>{v.toFixed(3)}</span></div>)}</div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><p className="text-slate-400 font-semibold mb-1">8 scores before smoothing</p>{debugInfo?.beforeSmoothing && EMOTION_LABELS.map(k=><div key={k} className="flex justify-between text-slate-300"><span>{k}</span><span>{debugInfo.beforeSmoothing![k].toFixed(3)}</span></div>)}</div>
            <div><p className="text-slate-400 font-semibold mb-1">8 scores after smoothing</p>{debugInfo?.afterSmoothing && EMOTION_LABELS.map(k=><div key={k} className="flex justify-between text-slate-300"><span>{k}</span><span>{debugInfo.afterSmoothing![k].toFixed(3)}</span></div>)}</div>
          </div>
          <button onClick={onResetEmotionProfile} className="rounded-lg bg-rose-950 border border-rose-800 px-3 py-2 text-xs text-rose-300 hover:bg-rose-900">Reset emotion profile</button>
        </div>}
      </div>

      {/* Privacy & honesty note */}

      <p className="text-[11px] text-slate-500 leading-relaxed border-t border-slate-800 pt-2.5">
        Emotion detection reads facial expressions, which do not always match
        how you actually feel. All processing stays on-device; only numeric
        scores are computed. For education and research only.
      </p>
    </div>
  );
}

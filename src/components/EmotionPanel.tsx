/**
 * EmotionPanel — displays real-time facial emotion classification,
 * per-emotion confidence bars, 3-second neutral calibration, and Stress Index gauge.
 */

import React from 'react';
import {
  EMOTION_LABELS,
  EMOTION_META,
  type EmotionResult,
} from '../lib/emotion';
import type { StressLabel } from '../lib/signal/vitals';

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
}: EmotionPanelProps): React.ReactElement {
  const activeLabel = emotion?.label ?? 'Neutral';
  const meta = EMOTION_META[activeLabel];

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
          <div className="text-4xl" aria-hidden="true">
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

      {/* 5 horizontal confidence bars */}
      <div className="space-y-2">
        {EMOTION_LABELS.map((label) => {
          const score = isRunning && emotion ? emotion.scores[label] : 0;
          const pct = Math.round(score * 100);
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

      {/* Privacy & honesty note */}
      <p className="text-[11px] text-slate-500 leading-relaxed border-t border-slate-800 pt-2.5">
        Emotion detection reads facial expressions, which do not always match
        how you actually feel. All processing stays on-device; only numeric
        scores are computed. For education and research only.
      </p>
    </div>
  );
}

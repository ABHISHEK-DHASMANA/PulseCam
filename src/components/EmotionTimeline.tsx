/**
 * EmotionTimeline — Recharts chart displaying emotion over time as colored
 * background bands aligned on the same time axis as the live BPM line.
 */

import React, { useMemo } from 'react';
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ResponsiveContainer,
} from 'recharts';
import { EMOTION_META, type EmotionLabel } from '../lib/emotion';
import type { TimelinePoint } from '../lib/storage';

interface EmotionTimelineProps {
  timeline: TimelinePoint[];
}

interface EmotionBand {
  x1: number;
  x2: number;
  emotion: EmotionLabel;
}

export default function EmotionTimeline({
  timeline,
}: EmotionTimelineProps): React.ReactElement {
  // Merge consecutive points with the same emotion into colored ReferenceArea bands
  const bands = useMemo<EmotionBand[]>(() => {
    if (timeline.length === 0) return [];
    const result: EmotionBand[] = [];
    let currentStart = timeline[0].sec;
    let currentEmotion = timeline[0].emotion;

    for (let i = 1; i < timeline.length; i++) {
      if (timeline[i].emotion !== currentEmotion) {
        result.push({
          x1: currentStart,
          x2: timeline[i].sec,
          emotion: currentEmotion,
        });
        currentStart = timeline[i].sec;
        currentEmotion = timeline[i].emotion;
      }
    }
    result.push({
      x1: currentStart,
      x2: timeline[timeline.length - 1].sec,
      emotion: currentEmotion,
    });
    return result;
  }, [timeline]);

  const CustomTooltip = ({
    active,
    payload,
  }: {
    active?: boolean;
    payload?: { payload: TimelinePoint }[];
  }): React.ReactElement | null => {
    if (!active || !payload?.length) return null;
    const pt = payload[0].payload;
    const meta = EMOTION_META[pt.emotion];
    return (
      <div className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-xs space-y-0.5">
        <p className="text-slate-400">{pt.sec}s</p>
        <p className="text-rose-400 font-semibold">{Math.round(pt.bpm)} BPM</p>
        <p className="font-medium" style={{ color: meta.color }}>
          {meta.emoji} {pt.emotion}
        </p>
        {pt.stressIndex !== null && (
          <p className="text-slate-300">Stress: {pt.stressIndex}/100</p>
        )}
      </div>
    );
  };

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-sm font-medium text-slate-400">
          Mood &amp; Pulse Timeline
        </span>
        <div className="flex flex-wrap gap-2 text-[11px] text-slate-400">
          {(['Happy', 'Surprised', 'Sad', 'Angry', 'Neutral'] as EmotionLabel[]).map(
            (e) => (
              <span key={e} className="flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: EMOTION_META[e].color }}
                />
                {e}
              </span>
            )
          )}
        </div>
      </div>

      {timeline.length >= 2 ? (
        <ResponsiveContainer width="100%" height={140}>
          <ComposedChart
            data={timeline}
            margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="sec"
              type="number"
              domain={['dataMin', 'dataMax']}
              tick={{ fill: '#64748b', fontSize: 10 }}
              unit="s"
            />
            <YAxis
              tick={{ fill: '#64748b', fontSize: 10 }}
              domain={['auto', 'auto']}
            />
            <Tooltip content={<CustomTooltip />} />
            {bands.map((b, idx) => (
              <ReferenceArea
                key={`${b.x1}-${b.x2}-${idx}`}
                x1={b.x1}
                x2={b.x2}
                fill={EMOTION_META[b.emotion].bandColor}
                strokeOpacity={0}
              />
            ))}
            <Line
              type="monotone"
              dataKey="bpm"
              stroke="#f43f5e"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      ) : (
        <div className="h-32 flex items-center justify-center">
          <p className="text-slate-600 text-sm">
            Start measuring to record Mood &amp; Pulse timeline…
          </p>
        </div>
      )}
    </div>
  );
}

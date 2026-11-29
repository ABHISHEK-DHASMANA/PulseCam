/**
 * SpectrumChart — frequency spectrum with peak marker.
 * Uses Recharts for rendering.
 */

import React, { useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts';

interface SpectrumChartProps {
  power: Float64Array | null;
  freqs: Float64Array | null;
  peakFreq: number | null;
}

export default function SpectrumChart({
  power,
  freqs,
  peakFreq,
}: SpectrumChartProps): React.ReactElement {
  const data = useMemo(() => {
    if (!power || !freqs) return [];
    const pts: { freq: number; power: number; bpm: number }[] = [];
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      if (f < 0.5 || f > 3.5) continue; // show 0.5-3.5 Hz
      pts.push({ freq: parseFloat(f.toFixed(2)), power: power[i], bpm: Math.round(f * 60) });
    }
    return pts;
  }, [power, freqs]);

  const peakBPM = peakFreq ? Math.round(peakFreq * 60) : null;

  const CustomTooltip = ({ active, payload }: {
    active?: boolean;
    payload?: { payload: { freq: number; power: number; bpm: number } }[];
  }): React.ReactElement | null => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
      <div className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-xs">
        <p className="text-cyan-400 font-medium">{d.bpm} BPM</p>
        <p className="text-slate-400">{d.freq} Hz</p>
      </div>
    );
  };

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-400">Frequency Spectrum</span>
        </div>
        {peakBPM && (
          <div className="bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 text-xs font-semibold px-2 py-1 rounded-full">
            Peak: {peakBPM} BPM
          </div>
        )}
      </div>

      {data.length > 0 ? (
        <ResponsiveContainer width="100%" height={120}>
          <AreaChart data={data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="spectrumGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.4} />
                <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="freq"
              tick={{ fill: '#64748b', fontSize: 10 }}
              tickFormatter={(v: number) => `${(v * 60).toFixed(0)}`}
              label={{ value: 'BPM', position: 'insideRight', fill: '#64748b', fontSize: 10, offset: 10 }}
            />
            <YAxis hide />
            <Tooltip content={<CustomTooltip />} />
            {peakFreq && (
              <ReferenceLine
                x={parseFloat(peakFreq.toFixed(2))}
                stroke="#f43f5e"
                strokeWidth={2}
                strokeDasharray="4 2"
                label={{ value: `${peakBPM}`, position: 'top', fill: '#f43f5e', fontSize: 11, fontWeight: 'bold' }}
              />
            )}
            <Area
              type="monotone"
              dataKey="power"
              stroke="#06b6d4"
              strokeWidth={1.5}
              fill="url(#spectrumGrad)"
              isAnimationActive={false}
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div className="h-28 flex items-center justify-center">
          <p className="text-slate-600 text-sm">Collecting data…</p>
        </div>
      )}
    </div>
  );
}

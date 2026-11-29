/**
 * SessionSummary — results overlay shown after a 60-second test,
 * including the combined "Mood and Pulse" analysis.
 */

import React, { useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  saveSession,
  generateMoodPulseInsight,
  type SessionRecord,
} from '../lib/storage';
import { EMOTION_LABELS, EMOTION_META } from '../lib/emotion';

interface SessionSummaryProps {
  session: SessionRecord;
  onClose: () => void;
  onCompareSubmit?: (refBPM: number) => void;
}

export default function SessionSummary({
  session,
  onClose,
}: SessionSummaryProps): React.ReactElement {
  const [refBPM, setRefBPM] = useState('');
  const [saved, setSaved] = useState(false);

  const bpmHistory = session.bpmHistory.map((bpm, i) => ({
    sec: i,
    bpm: Math.round(bpm),
  }));

  const handleSaveRef = (): void => {
    const ref = parseFloat(refBPM);
    if (isNaN(ref) || ref < 30 || ref > 220) return;
    const updated = { ...session, referenceBPM: ref };
    saveSession(updated);
    setSaved(true);
  };

  const absError = session.referenceBPM
    ? Math.abs(session.avgBPM - session.referenceBPM)
    : null;
  const pctError = session.referenceBPM
    ? ((absError! / session.referenceBPM) * 100).toFixed(1)
    : null;

  const insight = generateMoodPulseInsight(
    session.emotionSummary,
    session.avgBPM
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-xl font-bold text-slate-100">
              60-Second Session Results
            </h2>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-200 transition-colors p-1"
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
            {[
              { label: 'Avg BPM', value: session.avgBPM, color: 'text-rose-400', unit: '' },
              { label: 'Min BPM', value: session.minBPM, color: 'text-cyan-400', unit: '' },
              { label: 'Max BPM', value: session.maxBPM, color: 'text-cyan-400', unit: '' },
              { label: 'Confidence', value: session.avgConfidence, color: 'text-emerald-400', unit: '%' },
            ].map(({ label, value, color, unit }) => (
              <div key={label} className="bg-slate-800 rounded-xl p-3 text-center">
                <div className={`text-2xl font-bold ${color} vitals-number`}>
                  {value}
                  {unit}
                </div>
                <div className="text-xs text-slate-400 mt-1">{label}</div>
              </div>
            ))}
          </div>

          {/* HRV & Breathing */}
          {(session.rmssd !== null || session.breathingRPM !== null || session.avgStressIndex !== null) && (
            <div className="bg-slate-800 rounded-xl p-3 mb-4 flex flex-wrap gap-6">
              {session.rmssd !== null && (
                <div>
                  <span className="text-xs text-slate-400">RMSSD</span>
                  <div className="text-xl font-bold text-purple-400">
                    {session.rmssd} ms
                  </div>
                </div>
              )}
              {session.sdnn !== null && (
                <div>
                  <span className="text-xs text-slate-400">SDNN</span>
                  <div className="text-xl font-bold text-purple-300">
                    {session.sdnn} ms
                  </div>
                </div>
              )}
              {session.breathingRPM !== null && (
                <div>
                  <span className="text-xs text-slate-400">Breathing</span>
                  <div className="text-xl font-bold text-blue-400">
                    {session.breathingRPM} br/min
                  </div>
                </div>
              )}
              {session.avgStressIndex !== undefined && session.avgStressIndex !== null && (
                <div>
                  <span className="text-xs text-slate-400">Avg Stress (est.)</span>
                  <div className="text-xl font-bold text-amber-400">
                    {session.avgStressIndex}/100
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mood and Pulse Section */}
          {session.emotionSummary && (
            <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 mb-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-cyan-300 flex items-center gap-2">
                  <span>🎭</span> Mood and Pulse
                </h3>
                {session.dominantEmotion && (
                  <span className="text-xs text-slate-300 bg-slate-700 px-2.5 py-1 rounded-full">
                    Dominant: {EMOTION_META[session.dominantEmotion].emoji}{' '}
                    {session.dominantEmotion}
                  </span>
                )}
              </div>

              {/* Insight sentence */}
              <p className="text-sm text-slate-200 bg-slate-900/70 border border-slate-700/70 rounded-lg px-3 py-2">
                💡 {insight}
              </p>

              {/* Breakdown table */}
              <div className="space-y-2">
                {EMOTION_LABELS.map((label) => {
                  const stat = session.emotionSummary![label];
                  const meta = EMOTION_META[label];
                  return (
                    <div
                      key={label}
                      className="grid grid-cols-12 items-center gap-2 text-xs"
                    >
                      <div className="col-span-4 flex items-center gap-1.5 text-slate-200">
                        <span>{meta.emoji}</span>
                        <span>{label}</span>
                      </div>
                      <div className="col-span-4 flex items-center gap-2">
                        <div className="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${meta.barClass}`}
                            style={{ width: `${stat.percent}%` }}
                          />
                        </div>
                        <span className="w-8 text-right text-slate-400 vitals-number">
                          {stat.percent}%
                        </span>
                      </div>
                      <div className="col-span-2 text-right text-rose-300 vitals-number">
                        {stat.avgBPM !== null ? `${stat.avgBPM} BPM` : '–'}
                      </div>
                      <div className="col-span-2 text-right text-purple-300 vitals-number">
                        {stat.avgRMSSD !== null ? `${stat.avgRMSSD} ms` : '–'}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                Emotion detection reads facial expressions, which do not always
                match how you actually feel. For education and research only.
              </p>
            </div>
          )}

          {/* BPM chart */}
          {bpmHistory.length > 2 && (
            <div className="mb-5">
              <p className="text-sm text-slate-400 mb-2">BPM over time</p>
              <ResponsiveContainer width="100%" height={120}>
                <LineChart
                  data={bpmHistory}
                  margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="sec"
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    unit="s"
                  />
                  <YAxis
                    tick={{ fill: '#64748b', fontSize: 10 }}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    contentStyle={{
                      background: '#1e293b',
                      border: '1px solid #334155',
                      borderRadius: 8,
                    }}
                    labelStyle={{ color: '#94a3b8' }}
                    itemStyle={{ color: '#f43f5e' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="bpm"
                    stroke="#f43f5e"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Compare mode */}
          <div className="bg-slate-800 rounded-xl p-4 mb-5">
            <p className="text-sm font-medium text-slate-300 mb-2">
              📱 Compare with Smartwatch
            </p>
            <div className="flex gap-2">
              <input
                type="number"
                min="30"
                max="220"
                value={refBPM}
                onChange={(e) => setRefBPM(e.target.value)}
                placeholder="Enter reference BPM"
                className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-slate-200 text-sm placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                onClick={handleSaveRef}
                disabled={saved}
                className="bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                {saved ? '✓ Saved' : 'Compare'}
              </button>
            </div>
            {session.referenceBPM && absError !== null && (
              <div className="mt-3 text-sm">
                <span className="text-slate-400">Reference: </span>
                <span className="text-slate-200 font-medium">
                  {session.referenceBPM} BPM
                </span>
                <span className="mx-2 text-slate-600">|</span>
                <span className="text-slate-400">Error: </span>
                <span
                  className={`font-bold ${
                    absError <= 5
                      ? 'text-emerald-400'
                      : absError <= 10
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  ±{absError.toFixed(1)} BPM ({pctError}%)
                </span>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-3">
            <button
              onClick={onClose}
              className="bg-cyan-600 hover:bg-cyan-500 text-white font-medium px-6 py-2 rounded-xl transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

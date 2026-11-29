/**
 * HistoryChart — past sessions list and BPM trend chart.
 */

import React, { useEffect, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { loadSessions, deleteSession, exportCSV } from '../lib/storage';
import type { SessionRecord } from '../lib/storage';

export default function HistoryChart(): React.ReactElement {
  const [sessions, setSessions] = useState<SessionRecord[]>([]);

  useEffect(() => {
    setSessions(loadSessions());
  }, []);

  const handleDelete = (id: string): void => {
    deleteSession(id);
    setSessions(loadSessions());
  };

  const handleExport = (): void => {
    const csv = exportCSV(sessions);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pulsecam-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chartData = [...sessions]
    .reverse()
    .map((s) => ({
      date: new Date(s.date).toLocaleDateString('en', { month: 'short', day: 'numeric' }),
      bpm: s.avgBPM,
    }));

  if (sessions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="text-6xl mb-4">📋</div>
        <h2 className="text-xl font-bold text-slate-300 mb-2">No sessions yet</h2>
        <p className="text-slate-500">Complete a 60-second test to save your first session.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-200">Session History</h2>
        <button
          onClick={handleExport}
          className="bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm font-medium px-4 py-2 rounded-xl transition-colors"
        >
          ⬇️ Export CSV
        </button>
      </div>

      {/* Trend chart */}
      {chartData.length > 1 && (
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5">
          <p className="text-sm font-medium text-slate-400 mb-3">Average BPM Trend</p>
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64748b', fontSize: 11 }} domain={['auto', 'auto']} />
              <Tooltip
                contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                labelStyle={{ color: '#94a3b8' }}
                itemStyle={{ color: '#f43f5e' }}
              />
              <Line
                type="monotone"
                dataKey="bpm"
                stroke="#f43f5e"
                strokeWidth={2.5}
                dot={{ fill: '#f43f5e', r: 4 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Sessions list */}
      <div className="space-y-3">
        {sessions.map((s) => (
          <div
            key={s.id}
            className="bg-slate-900 border border-slate-700 rounded-2xl p-4 flex items-center gap-4"
          >
            <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <p className="text-xs text-slate-500">Date</p>
                <p className="text-sm font-medium text-slate-200">
                  {new Date(s.date).toLocaleString('en', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Avg BPM</p>
                <p className="text-xl font-bold text-rose-400 vitals-number">{s.avgBPM}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Range</p>
                <p className="text-sm text-slate-300">{s.minBPM}–{s.maxBPM} BPM</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Confidence / Method</p>
                <p className="text-sm text-slate-300">{s.avgConfidence}% / {s.method.toUpperCase()}</p>
              </div>
            </div>
            {s.referenceBPM && (
              <div className="hidden sm:block text-xs text-slate-400">
                Ref: <span className="font-medium text-slate-200">{s.referenceBPM}</span> BPM
              </div>
            )}
            <button
              onClick={() => handleDelete(s.id)}
              className="text-slate-600 hover:text-rose-400 transition-colors p-1"
              aria-label="Delete session"
            >
              🗑️
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

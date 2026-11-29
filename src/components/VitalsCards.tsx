/**
 * VitalsCards — displays breathing rate, HRV, and confidence.
 */

import React from 'react';

interface VitalsCardsProps {
  breathingRPM: number | null;
  breathReady: boolean;
  rmssd: number | null;
  sdnn: number | null;
  hrvReady: boolean;
  confidence: number;
}

function ConfidenceBar({ value }: { value: number }): React.ReactElement {
  const color =
    value >= 60 ? 'bg-emerald-500' : value >= 30 ? 'bg-amber-500' : 'bg-rose-500';
  const label =
    value >= 60 ? 'Good' : value >= 30 ? 'Fair' : 'Low';
  const textColor =
    value >= 60 ? 'text-emerald-400' : value >= 30 ? 'text-amber-400' : 'text-rose-400';

  return (
    <div>
      <div className="flex justify-between items-center mb-1">
        <span className="text-xs text-slate-400">Signal Confidence</span>
        <span className={`text-xs font-semibold ${textColor}`}>{label} ({Math.round(value)}%)</span>
      </div>
      <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${Math.min(100, value)}%` }}
        />
      </div>
    </div>
  );
}

export default function VitalsCards({
  breathingRPM,
  breathReady,
  rmssd,
  sdnn,
  hrvReady,
  confidence,
}: VitalsCardsProps): React.ReactElement {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {/* Breathing Rate */}
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-blue-400 text-lg">🌬️</span>
          <span className="text-sm font-medium text-slate-400">Breathing</span>
        </div>
        {breathReady && breathingRPM !== null ? (
          <div>
            <span className="text-3xl font-bold text-blue-400 vitals-number">{breathingRPM}</span>
            <span className="text-slate-500 ml-1 text-sm">br/min</span>
            <p className="text-xs text-slate-500 mt-1">Normal: 12–20 br/min</p>
          </div>
        ) : (
          <div>
            <div className="text-2xl font-bold text-slate-600">––</div>
            <p className="text-xs text-slate-500 mt-1">Need 20s of data</p>
          </div>
        )}
      </div>

      {/* HRV */}
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-purple-400 text-lg">📊</span>
          <span className="text-sm font-medium text-slate-400">HRV <span className="text-xs">(estimated)</span></span>
        </div>
        {hrvReady && rmssd !== null ? (
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-purple-400 vitals-number">{rmssd}</span>
              <span className="text-slate-500 text-xs">ms RMSSD</span>
            </div>
            {sdnn !== null && (
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-lg font-semibold text-purple-300 vitals-number">{sdnn}</span>
                <span className="text-slate-500 text-xs">ms SDNN</span>
              </div>
            )}
            <p className="text-xs text-slate-500 mt-1">Webcam HRV is approximate</p>
          </div>
        ) : (
          <div>
            <div className="text-2xl font-bold text-slate-600">––</div>
            <p className="text-xs text-slate-500 mt-1">Need 30s & 20 peaks</p>
          </div>
        )}
      </div>

      {/* Confidence */}
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-cyan-400 text-lg">📡</span>
          <span className="text-sm font-medium text-slate-400">Signal Quality</span>
        </div>
        <ConfidenceBar value={confidence} />
        {confidence < 30 && (
          <p className="text-xs text-amber-400 mt-2 font-medium">Hold still, low signal</p>
        )}
        <p className="text-xs text-slate-500 mt-2">
          Based on spectral SNR
        </p>
      </div>
    </div>
  );
}

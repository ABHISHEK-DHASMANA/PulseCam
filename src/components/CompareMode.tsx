/**
 * CompareMode — panel to enter reference BPM from smartwatch.
 */

import React, { useState } from 'react';

interface CompareModeProps {
  measuredBPM: number | null;
  onReference?: (refBPM: number) => void;
}

export default function CompareMode({ measuredBPM, onReference }: CompareModeProps): React.ReactElement {
  const [refBPM, setRefBPM] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const refNum = parseFloat(refBPM);
  const isValid = !isNaN(refNum) && refNum >= 30 && refNum <= 220;
  const absError = isValid && measuredBPM !== null ? Math.abs(measuredBPM - refNum) : null;
  const pctError = absError !== null && refNum > 0 ? ((absError / refNum) * 100).toFixed(1) : null;

  const handleSubmit = (): void => {
    if (!isValid) return;
    setSubmitted(true);
    onReference?.(refNum);
  };

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-lg">⌚</span>
        <span className="text-sm font-medium text-slate-300">Compare with Reference Device</span>
      </div>
      <div className="flex gap-2">
        <input
          type="number"
          min="30"
          max="220"
          value={refBPM}
          onChange={(e) => { setRefBPM(e.target.value); setSubmitted(false); }}
          placeholder="Enter smartwatch BPM"
          className="flex-1 bg-slate-800 border border-slate-600 rounded-xl px-3 py-2 text-slate-200 text-sm placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition-colors"
        />
        <button
          onClick={handleSubmit}
          disabled={!isValid}
          className="bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 disabled:text-slate-500 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
        >
          Compare
        </button>
      </div>

      {submitted && measuredBPM !== null && absError !== null && (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="bg-slate-800 rounded-lg p-2">
            <p className="text-xs text-slate-400">PulseCam</p>
            <p className="text-lg font-bold text-rose-400">{measuredBPM}</p>
          </div>
          <div className="bg-slate-800 rounded-lg p-2">
            <p className="text-xs text-slate-400">Reference</p>
            <p className="text-lg font-bold text-cyan-400">{refNum}</p>
          </div>
          <div className="bg-slate-800 rounded-lg p-2">
            <p className="text-xs text-slate-400">Error</p>
            <p className={`text-lg font-bold ${absError <= 5 ? 'text-emerald-400' : absError <= 10 ? 'text-amber-400' : 'text-rose-400'}`}>
              ±{absError.toFixed(1)}
            </p>
            <p className="text-xs text-slate-500">{pctError}%</p>
          </div>
        </div>
      )}

      {submitted && measuredBPM === null && (
        <p className="text-xs text-slate-500 mt-2">No PulseCam measurement yet. Start measuring first.</p>
      )}
    </div>
  );
}

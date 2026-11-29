/**
 * MeasurePage — the main measurement page.
 * Wires together the useVitals hook and all measurement + emotion components.
 */

import React, { useState } from 'react';
import CameraView from './CameraView';
import HeartAnimation from './HeartAnimation';
import VitalsCards from './VitalsCards';
import PulseWaveform from './PulseWaveform';
import SpectrumChart from './SpectrumChart';
import EmotionPanel from './EmotionPanel';
import EmotionTimeline from './EmotionTimeline';
import CalibrationWizard from './CalibrationWizard';
import OfflineAssistantPanel from './OfflineAssistantPanel';
import SessionSummary from './SessionSummary';
import CompareMode from './CompareMode';
import { useVitals } from '../hooks/useVitals';
import type { Method } from '../lib/signal/vitals';

export default function MeasurePage(): React.ReactElement {
  const vitalsState = useVitals();
  const {
    isRunning,
    isLoading,
    cameraError,
    vitals,
    smoothedBPM,
    qualityWarning,
    method,
    demoMode,
    facing,
    testProgress,
    lastSession,
    emotion,
    overlayPolygons,
    faceAnchor,
    timeline,
    isCalibrating,
    calibrationProgress,
    hasBaseline,
    liveBlendshapes,
    emotionDebug,
    videoRef,
    start,
    stop,
    setMethod,
    setDemoMode,
    switchCamera,
    startTest,
    stopTest,
    calibrateNeutral,
    resetCalibration,
    resetEmotionProfile,
  } = vitalsState;

  const [showSummary, setShowSummary] = useState(false);

  // Show summary when session completes
  React.useEffect(() => {
    if (lastSession) setShowSummary(true);
  }, [lastSession]);

  const testPercent = testProgress !== null ? (testProgress / 60) * 100 : 0;
  const circumference = 2 * Math.PI * 20; // r=20

  return (
    <div className="space-y-4">
      {/* Camera permission error */}
      {cameraError && (
        <div className="bg-rose-900/30 border border-rose-500/40 rounded-2xl p-5 flex gap-4 items-start">
          <span className="text-2xl">⚠️</span>
          <div>
            <p className="font-semibold text-rose-300">
              {cameraError.type === 'permission'
                ? 'Camera Permission Denied'
                : cameraError.type === 'not-found'
                ? 'No Camera Found'
                : cameraError.type === 'unsupported'
                ? 'Browser Not Supported'
                : 'Camera Error'}
            </p>
            <p className="text-sm text-rose-400/80 mt-1">{cameraError.message}</p>
          </div>
        </div>
      )}

      {/* Top row: controls */}
      <div className="flex flex-wrap gap-2 items-center">
        {/* Start / Stop */}
        {!isRunning ? (
          <button
            onClick={() => void start()}
            disabled={isLoading}
            className="bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 disabled:opacity-50 text-white font-semibold px-5 py-2.5 rounded-xl transition-all shadow-lg shadow-cyan-500/20 flex items-center gap-2"
          >
            {isLoading ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Loading…
              </>
            ) : (
              <>▶ Start</>
            )}
          </button>
        ) : (
          <button
            onClick={stop}
            className="bg-rose-700 hover:bg-rose-600 text-white font-semibold px-5 py-2.5 rounded-xl transition-colors"
          >
            ⏹ Stop
          </button>
        )}

        {/* Method toggle */}
        <div className="flex bg-slate-800 border border-slate-700 rounded-xl p-0.5 gap-0.5">
          {(['pos', 'green'] as Method[]).map((m) => (
            <button
              key={m}
              onClick={() => setMethod(m)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                method === m
                  ? 'bg-cyan-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {m === 'pos' ? 'POS' : 'GREEN'}
            </button>
          ))}
        </div>

        {/* Camera switch (mobile) */}
        <button
          onClick={switchCamera}
          className="bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-sm px-3 py-2 rounded-xl transition-colors"
          title={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
        >
          🔄 {facing === 'user' ? 'Front' : 'Back'}
        </button>

        {/* Demo mode */}
        <label className="flex items-center gap-2 cursor-pointer ml-auto">
          <span className="text-sm text-slate-400">Demo</span>
          <button
            role="switch"
            aria-checked={demoMode}
            onClick={() => setDemoMode(!demoMode)}
            className={`relative w-10 h-6 rounded-full transition-colors ${
              demoMode ? 'bg-cyan-600' : 'bg-slate-700'
            }`}
          >
            <span
              className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                demoMode ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </label>
      </div>

      {/* Main layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: Camera + BPM + 60s test + EmotionPanel */}
        <div className="space-y-4">
          <CameraView
            videoRef={videoRef}
            isRunning={isRunning}
            demoMode={demoMode}
            qualityWarning={qualityWarning}
            overlayPolygons={overlayPolygons}
            emotion={emotion}
            faceAnchor={faceAnchor}
            mirrored={facing === 'user'}
          />

          {/* BPM hero */}
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 flex items-center gap-6">
            <HeartAnimation bpm={isRunning ? smoothedBPM : null} size={100} />
            <div className="flex-1">
              <p className="text-xs text-slate-500 uppercase tracking-wider mb-1">
                Heart Rate
              </p>
              <div className="flex items-baseline gap-2">
                <span
                  className="text-6xl font-bold vitals-number text-glow-rose"
                  style={{
                    color: smoothedBPM && isRunning ? '#f43f5e' : '#334155',
                  }}
                >
                  {isRunning && smoothedBPM !== null ? smoothedBPM : '––'}
                </span>
                <span className="text-slate-400 text-lg">BPM</span>
              </div>
              {vitals?.confidence !== undefined &&
                vitals.confidence < 30 &&
                isRunning && (
                  <p className="text-xs text-amber-400 mt-1">
                    Hold still, low signal
                  </p>
                )}
            </div>
          </div>

          {/* 60-second test */}
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-300">
                  60-Second Test
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saves a Mood &amp; Pulse session when complete
                </p>
              </div>
              <div className="flex items-center gap-3">
                {testProgress !== null && (
                  <div className="relative w-12 h-12">
                    <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
                      <circle
                        cx="24"
                        cy="24"
                        r="20"
                        fill="none"
                        stroke="#1e293b"
                        strokeWidth="4"
                      />
                      <circle
                        cx="24"
                        cy="24"
                        r="20"
                        fill="none"
                        stroke="#06b6d4"
                        strokeWidth="4"
                        strokeDasharray={circumference}
                        strokeDashoffset={
                          circumference * (1 - testPercent / 100)
                        }
                        strokeLinecap="round"
                        style={{ transition: 'stroke-dashoffset 0.5s linear' }}
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-cyan-400">
                      {Math.floor(60 - (testProgress ?? 0))}s
                    </span>
                  </div>
                )}
                {testProgress === null ? (
                  <button
                    onClick={startTest}
                    disabled={!isRunning}
                    className="bg-cyan-700 hover:bg-cyan-600 disabled:bg-slate-700 disabled:text-slate-500 text-white text-sm font-medium px-4 py-2 rounded-xl transition-colors"
                  >
                    Start Test
                  </button>
                ) : (
                  <button
                    onClick={stopTest}
                    className="bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm font-medium px-4 py-2 rounded-xl transition-colors"
                  >
                    End Early
                  </button>
                )}
              </div>
            </div>
          </div>

          <EmotionPanel
            emotion={emotion}
            isRunning={isRunning}
            isCalibrating={isCalibrating}
            calibrationProgress={calibrationProgress}
            hasBaseline={hasBaseline}
            onCalibrate={calibrateNeutral}
            onResetCalibration={resetCalibration}
            stressIndex={vitals?.stressIndex ?? null}
            stressLabel={vitals?.stressLabel ?? null}
            debugBlendshapes={liveBlendshapes}
            debugInfo={emotionDebug}
            onResetEmotionProfile={resetEmotionProfile}
          />
          <CalibrationWizard liveBlendshapes={liveBlendshapes} />
        </div>

        {/* Right: Vitals, waveform, spectrum, Mood & Pulse timeline, Compare */}
        <div className="space-y-4">
          <VitalsCards
            breathingRPM={vitals?.breathingRPM ?? null}
            breathReady={vitals?.breathReady ?? false}
            rmssd={vitals?.rmssd ?? null}
            sdnn={vitals?.sdnn ?? null}
            hrvReady={vitals?.hrvReady ?? false}
            confidence={vitals?.confidence ?? 0}
          />

          <PulseWaveform
            signal={vitals?.pulseSignal ?? new Float64Array(0)}
            height={100}
          />

          <SpectrumChart
            power={vitals?.spectrum?.power ?? null}
            freqs={vitals?.spectrum?.freqs ?? null}
            peakFreq={vitals?.peakFreq ?? null}
          />

          <EmotionTimeline timeline={timeline} />

          <CompareMode measuredBPM={smoothedBPM} />
        </div>
      </div>

      <OfflineAssistantPanel
        bpm={smoothedBPM}
        rmssd={vitals?.rmssd ?? null}
        breathingRPM={vitals?.breathingRPM ?? null}
        emotion={emotion}
        isRunning={isRunning}
      />

      {/* Session summary modal */}
      {showSummary && lastSession && (
        <SessionSummary
          session={lastSession}
          onClose={() => setShowSummary(false)}
        />
      )}
    </div>
  );
}

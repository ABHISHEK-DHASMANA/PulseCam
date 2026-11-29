/**
 * HowItWorks — visual explanation of rPPG with inline SVG diagrams.
 */

import React from 'react';

interface StepProps {
  number: number;
  icon: string;
  title: string;
  description: string;
  diagram?: React.ReactNode;
}

function Step({ number, icon, title, description, diagram }: StepProps): React.ReactElement {
  return (
    <div className="flex gap-5">
      <div className="flex flex-col items-center">
        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-500 to-cyan-700 flex items-center justify-center text-white font-bold text-sm flex-shrink-0 shadow-lg shadow-cyan-500/30">
          {number}
        </div>
        <div className="w-px flex-1 bg-slate-700 mt-2" />
      </div>
      <div className="pb-8 flex-1">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-2xl">{icon}</span>
          <h3 className="text-base font-semibold text-slate-200">{title}</h3>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed">{description}</p>
        {diagram && <div className="mt-4">{diagram}</div>}
      </div>
    </div>
  );
}

function BloodFlowDiagram(): React.ReactElement {
  return (
    <svg viewBox="0 0 320 80" className="w-full max-w-sm rounded-xl bg-slate-800 p-2" aria-label="Blood flow diagram">
      <text x="10" y="20" fill="#94a3b8" fontSize="11">Systole (beat)</text>
      <text x="170" y="20" fill="#94a3b8" fontSize="11">Diastole (rest)</text>
      {/* Vessel */}
      <rect x="10" y="30" width="140" height="30" rx="15" fill="#be123c" opacity="0.7" />
      <ellipse cx="80" cy="45" rx="50" ry="10" fill="#f43f5e" opacity="0.5" />
      <text x="55" y="49" fill="white" fontSize="10">MORE blood</text>
      <rect x="168" y="35" width="140" height="20" rx="10" fill="#7f1d1d" opacity="0.7" />
      <text x="195" y="49" fill="#fca5a5" fontSize="10">less blood</text>
      {/* Arrow */}
      <text x="140" y="49" fill="#64748b" fontSize="18">→</text>
      {/* Skin absorbs green */}
      <text x="10" y="75" fill="#22d3ee" fontSize="10">↑ Green absorbed → darker pixel</text>
    </svg>
  );
}

function CameraCaptureDiagram(): React.ReactElement {
  return (
    <svg viewBox="0 0 320 90" className="w-full max-w-sm rounded-xl bg-slate-800 p-2" aria-label="Camera capture">
      {/* Face */}
      <circle cx="80" cy="45" r="30" fill="#c2a07a" stroke="#94a3b8" strokeWidth="1" />
      <text x="52" y="50" fill="#1e293b" fontSize="11" fontWeight="bold">Face</text>
      {/* Signal waves */}
      <polyline points="130,45 145,25 155,65 165,35 175,55 185,40 195,50" stroke="#06b6d4" strokeWidth="2" fill="none" />
      <text x="130" y="80" fill="#94a3b8" fontSize="10">rPPG signal (G channel)</text>
      {/* Camera icon */}
      <rect x="30" y="10" width="20" height="14" rx="2" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
      <circle cx="40" cy="17" r="4" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
      <text x="22" y="35" fill="#94a3b8" fontSize="8">webcam</text>
      {/* Arrow */}
      <line x1="115" y1="45" x2="128" y2="45" stroke="#64748b" strokeWidth="1.5" markerEnd="url(#arr)" />
      <defs>
        <marker id="arr" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6Z" fill="#64748b" />
        </marker>
      </defs>
    </svg>
  );
}

function FFTDiagram(): React.ReactElement {
  return (
    <svg viewBox="0 0 320 90" className="w-full max-w-sm rounded-xl bg-slate-800 p-2" aria-label="FFT diagram">
      {/* Time domain */}
      <text x="10" y="14" fill="#94a3b8" fontSize="10">Time domain</text>
      <polyline points="10,55 25,35 35,70 45,40 55,60 65,42 75,58 85,45" stroke="#06b6d4" strokeWidth="2" fill="none" />
      {/* Arrow */}
      <text x="92" y="52" fill="#a78bfa" fontSize="10" fontWeight="bold">FFT</text>
      <text x="88" y="62" fill="#64748b" fontSize="8">→</text>
      {/* Frequency domain */}
      <text x="120" y="14" fill="#94a3b8" fontSize="10">Frequency domain</text>
      <line x1="120" y1="68" x2="310" y2="68" stroke="#334155" strokeWidth="1" />
      {/* Bars */}
      {[0, 5, 2, 8, 35, 20, 7, 3, 2, 1, 1, 1, 2, 1, 1].map((h, i) => (
        <rect key={i} x={120 + i * 12} y={68 - h} width="9" height={h} fill={h === 35 ? '#f43f5e' : '#06b6d4'} opacity={h === 35 ? 1 : 0.5} />
      ))}
      <text x="168" y="85" fill="#f43f5e" fontSize="9" fontWeight="bold">↑ 72 BPM</text>
    </svg>
  );
}

export default function HowItWorks(): React.ReactElement {
  return (
    <div className="max-w-2xl mx-auto space-y-2">
      <div className="text-center mb-8">
        <h1 className="text-2xl font-bold text-slate-100 mb-2">How PulseCam Works</h1>
        <p className="text-slate-400 text-sm">
          Remote Photoplethysmography (rPPG) measures your pulse from subtle skin colour changes captured by a regular camera.
        </p>
      </div>

      <Step
        number={1}
        icon="🩸"
        title="Blood Changes Skin Colour"
        description="With every heartbeat, oxygenated blood is pumped through capillaries near the skin surface. This increases the density of haemoglobin — which strongly absorbs green light — making the skin very slightly darker for a fraction of a second. This change is invisible to the eye but detectable by a camera."
        diagram={<BloodFlowDiagram />}
      />
      <Step
        number={2}
        icon="📷"
        title="Camera Captures the Signal"
        description="PulseCam extracts the average pixel colour from three skin regions — forehead and both cheeks — tracked in real time by MediaPipe face landmarks. These regions are averaged together to increase the signal-to-noise ratio. One RGB sample is captured per video frame (~30 fps)."
        diagram={<CameraCaptureDiagram />}
      />
      <Step
        number={3}
        icon="🧮"
        title="POS Algorithm Isolates the Pulse"
        description='The Plane-Orthogonal-to-Skin (POS) algorithm (Wang et al. 2017) projects the RGB signal onto a plane perpendicular to the skin tone direction. Because common illumination changes move all three channels in the same direction, this cancels them out, leaving primarily the blood-volume pulse. The simpler "GREEN" method just uses the green channel normalised by its mean.'
      />
      <Step
        number={4}
        icon="🔬"
        title="Signal Processing Cleans the Signal"
        description="The raw pulse signal is resampled to a uniform 30 Hz grid (webcam frame times are irregular). A moving-average detrend removes slow drift. A 4th-order Butterworth band-pass filter (0.7–4 Hz, applied forward-backward for zero phase) isolates the heart frequency band and suppresses motion noise."
      />
      <Step
        number={5}
        icon="📊"
        title="FFT Finds the Heart Frequency"
        description="A Hann window is applied to the last 10 seconds of signal, zero-padded to 2048 points, and transformed by FFT. The highest spectral peak in 42–180 BPM is found with parabolic sub-bin interpolation. BPM = peak frequency × 60. Breathing rate uses the same process over 30 seconds at 0.1–0.5 Hz."
        diagram={<FFTDiagram />}
      />
      <Step
        number={6}
        icon="💓"
        title="HRV from Peak-to-Peak Intervals"
        description="R-peaks are detected in the filtered waveform. The time between consecutive peaks gives inter-beat intervals (IBI in ms). RMSSD = √(mean of squared successive IBI differences) and SDNN = standard deviation of IBIs — both standard HRV metrics. Webcam HRV is approximate due to lower SNR than a medical ECG."
      />

      {/* References */}
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 mt-6">
        <h3 className="text-sm font-semibold text-slate-300 mb-3">📚 Key References</h3>
        <ul className="space-y-2 text-xs text-slate-400">
          <li>
            <span className="text-cyan-400 font-medium">Wang et al. (2017)</span> — Algorithmic Principles of Remote-PPG.
            <em> IEEE TBME, 64(7), 1479–1491.</em> (POS algorithm)
          </li>
          <li>
            <span className="text-cyan-400 font-medium">Verkruysse et al. (2008)</span> — Remote plethysmographic imaging using ambient light.
            <em> Optics Express, 16(26), 21434–21445.</em> (Green channel baseline)
          </li>
          <li>
            <span className="text-cyan-400 font-medium">de Haan & Jeanne (2013)</span> — Robust pulse rate from chrominance-based rPPG.
            <em> IEEE TBME, 60(10), 2878–2886.</em>
          </li>
        </ul>
      </div>

      {/* Tips */}
      <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-amber-400 mb-3">💡 Tips for Accurate Readings</h3>
        <ul className="space-y-1.5 text-xs text-slate-400">
          <li>✅ Use bright, even lighting on your face (desk lamp works well)</li>
          <li>✅ Face the light source — avoid strong backlighting</li>
          <li>✅ Stay as still as possible during the measurement</li>
          <li>✅ Position your face so it fills ≥ 25% of the frame vertically</li>
          <li>✅ Allow ~10 seconds of warmup before reading the BPM</li>
          <li>❌ Avoid chewing, talking, or moving during measurement</li>
          <li>❌ Avoid very bright direct sunlight (saturates the sensor)</li>
        </ul>
      </div>
    </div>
  );
}

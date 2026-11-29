/**
 * HeartAnimation — SVG heart that pulses at the detected BPM.
 */

import React, { useMemo } from 'react';

interface HeartAnimationProps {
  bpm: number | null;
  size?: number;
}

export default function HeartAnimation({ bpm, size = 80 }: HeartAnimationProps): React.ReactElement {
  const beatDuration = useMemo(() => {
    if (!bpm || bpm <= 0) return '1s';
    return `${(60 / bpm).toFixed(2)}s`;
  }, [bpm]);

  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      {/* Glow ring */}
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background: 'radial-gradient(circle, rgba(244,63,94,0.3) 0%, transparent 70%)',
          animation: bpm ? `pulse-heart ${beatDuration} ease-in-out infinite` : 'none',
        }}
      />

      {/* Heart SVG */}
      <svg
        viewBox="0 0 100 90"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{
          width: size * 0.7,
          height: size * 0.7,
          '--beat-duration': beatDuration,
          animation: bpm ? `pulse-heart ${beatDuration} ease-in-out infinite` : 'none',
          filter: bpm ? 'drop-shadow(0 0 8px rgba(244,63,94,0.7))' : 'none',
        } as React.CSSProperties}
      >
        <defs>
          <linearGradient id="heartGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#be123c" />
          </linearGradient>
        </defs>
        <path
          d="M50 85 C50 85 5 55 5 28 C5 14 16 5 29 5 C38 5 46 10 50 18 C54 10 62 5 71 5 C84 5 95 14 95 28 C95 55 50 85 50 85Z"
          fill={bpm ? 'url(#heartGrad)' : '#334155'}
        />
        {/* ECG-like line inside heart */}
        {bpm && (
          <polyline
            points="20,45 28,45 32,32 36,58 40,38 44,52 50,45 80,45"
            stroke="white"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            opacity="0.6"
          />
        )}
      </svg>

      {/* BPM number below */}
      {bpm && (
        <div className="absolute -bottom-8 w-full text-center">
          <span className="text-2xl font-bold text-rose-400 vitals-number text-glow-rose">
            {bpm}
          </span>
          <span className="text-xs text-slate-400 ml-1">BPM</span>
        </div>
      )}
    </div>
  );
}

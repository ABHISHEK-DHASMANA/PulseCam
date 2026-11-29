/**
 * PulseWaveform — live scrolling filtered pulse signal on a canvas.
 * Uses requestAnimationFrame for smooth rendering at ~30 fps.
 */

import React, { useEffect, useRef } from 'react';

interface PulseWaveformProps {
  signal: Float64Array;
  width?: number;
  height?: number;
}

export default function PulseWaveform({
  signal,
  height = 100,
}: PulseWaveformProps): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.offsetWidth * dpr;
    canvas.height = canvas.offsetHeight * dpr;
    ctx.scale(dpr, dpr);

    const W = canvas.offsetWidth;
    const H = canvas.offsetHeight;

    ctx.clearRect(0, 0, W, H);

    if (signal.length < 2) {
      // Draw flatline
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      return;
    }

    // Compute min/max for normalisation
    let mn = Infinity, mx = -Infinity;
    for (const v of signal) {
      if (v < mn) mn = v;
      if (v > mx) mx = v;
    }
    const range = mx - mn || 1;

    // Create gradient for the waveform line
    const grad = ctx.createLinearGradient(0, 0, W, 0);
    grad.addColorStop(0, 'rgba(6, 182, 212, 0.1)');
    grad.addColorStop(0.7, 'rgba(6, 182, 212, 0.8)');
    grad.addColorStop(1, 'rgba(6, 182, 212, 1)');

    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Draw fill below the line
    const fillGrad = ctx.createLinearGradient(0, 0, 0, H);
    fillGrad.addColorStop(0, 'rgba(6, 182, 212, 0.15)');
    fillGrad.addColorStop(1, 'rgba(6, 182, 212, 0)');

    const n = signal.length;
    const margin = H * 0.1;

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * W;
      const y = margin + (1 - (signal[i] - mn) / range) * (H - 2 * margin);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    // Fill
    const fillPath = new Path2D();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * W;
      const y = margin + (1 - (signal[i] - mn) / range) * (H - 2 * margin);
      if (i === 0) fillPath.moveTo(x, y);
      else fillPath.lineTo(x, y);
    }
    fillPath.lineTo(W, H);
    fillPath.lineTo(0, H);
    fillPath.closePath();
    ctx.fillStyle = fillGrad;
    ctx.fill(fillPath);

    ctx.stroke();

    // Centre line
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }, [signal]);

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-cyan-400 text-sm">〰️</span>
        <span className="text-sm font-medium text-slate-400">Live Pulse Waveform</span>
        <span className="ml-auto text-xs text-slate-500">Heart band filtered</span>
      </div>
      <canvas
        ref={canvasRef}
        className="w-full"
        style={{ height: `${height}px` }}
        aria-label="Live pulse waveform"
      />
    </div>
  );
}

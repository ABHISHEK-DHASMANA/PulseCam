/**
 * CameraView — video element + overlay canvas for ROI and emotion label drawing.
 */

import React, { useEffect, useRef } from 'react';
import type { FaceLandmarkerResult } from '../lib/faceTracker';
import { EMOTION_META, type EmotionResult } from '../lib/emotion';
import type { FaceAnchor } from '../hooks/useVitals';

interface CameraViewProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  isRunning: boolean;
  demoMode: boolean;
  qualityWarning: string | null;
  /** Latest landmark result for overlay drawing (passed from parent). */
  landmarkResult?: FaceLandmarkerResult | null;
  /** ROI polygons in video-space coordinates. */
  overlayPolygons?: { x: number; y: number }[][];
  /** Current smoothed emotion. */
  emotion?: EmotionResult | null;
  /** Normalized face anchor for drawing emotion badge near face. */
  faceAnchor?: FaceAnchor | null;
  /** Whether video is mirrored (front camera). */
  mirrored?: boolean;
}

export default function CameraView({
  videoRef,
  isRunning,
  demoMode,
  qualityWarning,
  overlayPolygons = [],
  emotion = null,
  faceAnchor = null,
  mirrored = true,
}: CameraViewProps): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Draw ROI overlays and emotion badge on canvas whenever polygons or emotion change
  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = video.videoWidth || 640;
    const H = video.videoHeight || 480;
    canvas.width = W;
    canvas.height = H;

    ctx.clearRect(0, 0, W, H);

    if (!isRunning) return;

    const mirrorX = (x: number): number => (mirrored ? W - x : x);

    // Draw ROI polygons
    const colors = [
      'rgba(6, 182, 212, 0.35)',   // cyan — forehead
      'rgba(168, 85, 247, 0.35)',  // purple — left cheek
      'rgba(244, 63, 94, 0.35)',   // rose — right cheek
    ];
    const strokes = ['#06b6d4', '#a855f7', '#f43f5e'];

    for (let i = 0; i < overlayPolygons.length; i++) {
      const poly = overlayPolygons[i];
      if (poly.length < 3) continue;
      ctx.beginPath();
      ctx.moveTo(mirrorX(poly[0].x), poly[0].y);
      for (let j = 1; j < poly.length; j++) {
        ctx.lineTo(mirrorX(poly[j].x), poly[j].y);
      }
      ctx.closePath();
      ctx.fillStyle = colors[i] ?? 'rgba(6,182,212,0.3)';
      ctx.fill();
      ctx.strokeStyle = strokes[i] ?? '#06b6d4';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Draw a confidence-coloured ring around the face anchor.
    if (emotion && faceAnchor) {
      const ringX = mirrored ? W - faceAnchor.x * W : faceAnchor.x * W;
      const ringY = Math.max(42, faceAnchor.y * H + 95);
      const radius = Math.min(W, H) * 0.28;
      ctx.beginPath();
      ctx.ellipse(ringX, ringY, radius * 0.72, radius, 0, 0, Math.PI * 2);
      ctx.strokeStyle = EMOTION_META[emotion.label].ringColor;
      ctx.globalAlpha = 0.25 + emotion.confidence / 140;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Draw emotion label & emoji near the face
    if (emotion && faceAnchor) {
      const meta = EMOTION_META[emotion.label];
      const text = `${meta.emoji} ${emotion.label}`;
      ctx.font = 'bold 16px Inter, system-ui, sans-serif';
      const metrics = ctx.measureText(text);
      const padX = 12;
      const boxW = metrics.width + padX * 2;
      const boxH = 30;

      const rawX = faceAnchor.x * W;
      const cx = mirrored ? W - rawX : rawX;
      const cy = Math.max(boxH / 2 + 8, faceAnchor.y * H);
      const bx = Math.max(8, Math.min(W - boxW - 8, cx - boxW / 2));
      const by = cy - boxH / 2;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 15);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + padX, by + boxH / 2);
    }
  }, [overlayPolygons, emotion, faceAnchor, isRunning, mirrored, videoRef]);

  return (
    <div className="relative w-full aspect-video bg-slate-900 rounded-2xl overflow-hidden border border-slate-700">
      {/* Mirrored video */}
      {!demoMode ? (
        <video
          ref={videoRef}
          className="w-full h-full object-cover"
          style={{ transform: mirrored ? 'scaleX(-1)' : undefined }}
          autoPlay
          playsInline
          muted
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
          <div className="text-center">
            <div className="text-6xl mb-3">
              {isRunning && emotion ? EMOTION_META[emotion.label].emoji : '🤖'}
            </div>
            <p className="text-cyan-400 font-medium">Demo Mode Active</p>
            <p className="text-slate-400 text-sm mt-1">
              {isRunning && emotion
                ? `72 BPM • ${emotion.label}`
                : 'Synthetic 72 BPM signal'}
            </p>
          </div>
        </div>
      )}

      {/* ROI & emotion overlay canvas (not CSS-mirrored so text stays readable) */}
      {!demoMode && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />
      )}

      {/* Quality warning banner */}
      {qualityWarning && isRunning && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-amber-500/90 backdrop-blur text-slate-900 font-semibold text-sm px-4 py-2 rounded-full shadow-lg animate-pulse">
          ⚠️ {qualityWarning}
        </div>
      )}

      {/* Not running overlay */}
      {!isRunning && !demoMode && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm">
          <div className="text-center">
            <div className="text-5xl mb-3">📷</div>
            <p className="text-slate-300 font-medium">Camera not active</p>
            <p className="text-slate-500 text-sm mt-1">Click Start to begin</p>
          </div>
        </div>
      )}

      {/* Live indicator */}
      {isRunning && (
        <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping absolute" />
          <span className="w-2 h-2 rounded-full bg-rose-500 relative" />
          <span className="text-xs font-medium text-rose-400 ml-1">LIVE</span>
        </div>
      )}

      {/* ROI legend */}
      {isRunning && overlayPolygons.length > 0 && (
        <div className="absolute bottom-3 right-3 flex flex-col gap-1">
          {[['bg-cyan-500', 'Forehead'], ['bg-purple-500', 'L. Cheek'], ['bg-rose-500', 'R. Cheek']].map(
            ([color, label]) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-sm ${color} opacity-70`} />
                <span className="text-xs text-slate-400">{label}</span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

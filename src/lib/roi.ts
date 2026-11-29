/**
 * Region of Interest (ROI) extraction from face landmarks.
 *
 * We sample three skin regions to increase SNR:
 *   - Forehead (top of face, relatively motion-stable)
 *   - Left cheek
 *   - Right cheek
 *
 * For each ROI we:
 *   1. Project normalised landmark coordinates to pixel coords.
 *   2. Draw the polygon onto a small offscreen canvas (320 px wide) as a mask.
 *   3. Read all pixels inside the polygon via getImageData.
 *   4. Compute mean R, G, B of pixels inside the polygon.
 *   5. Weight-average the three ROIs by pixel count.
 *
 * MediaPipe FaceLandmarker landmark indices used:
 *   Forehead: [10, 338, 297, 332, 284, 251, 21, 54, 103, 67, 109]
 *   Left cheek: [50, 101, 118, 117, 116, 123, 187, 205, 36]
 *   Right cheek: [280, 330, 347, 346, 345, 352, 411, 425, 266]
 */

import type { FaceLandmarkerResult } from './faceTracker';

export interface ROIMeanRGB {
  r: number;
  g: number;
  b: number;
  pixelCount: number;
}

// Landmark indices defining each ROI polygon
const FOREHEAD_INDICES = [10, 338, 297, 332, 284, 251, 21, 54, 103, 67, 109];
const LEFT_CHEEK_INDICES = [50, 101, 118, 117, 116, 123, 187, 205, 36];
const RIGHT_CHEEK_INDICES = [280, 330, 347, 346, 345, 352, 411, 425, 266];

/** Offscreen canvas (created once and reused). */
let offscreen: HTMLCanvasElement | null = null;
let offscreenCtx: CanvasRenderingContext2D | null = null;

const OFFSCREEN_W = 320;
const OFFSCREEN_H = 240;

function getOffscreen(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  if (!offscreen) {
    offscreen = document.createElement('canvas');
    offscreen.width = OFFSCREEN_W;
    offscreen.height = OFFSCREEN_H;
  }
  if (!offscreenCtx) {
    offscreenCtx = offscreen.getContext('2d', { willReadFrequently: true })!;
  }
  return [offscreen, offscreenCtx];
}

/**
 * Draw the video frame (scaled to OFFSCREEN_W × OFFSCREEN_H) onto the
 * offscreen canvas, then extract mean RGB for a polygon ROI.
 */
function extractROIMean(
  imageData: ImageData,
  polygonPixels: { x: number; y: number }[]
): ROIMeanRGB | null {
  if (polygonPixels.length < 3) return null;

  const { width, height, data } = imageData;

  // Rasterise polygon using scanline fill to avoid per-pixel canvas ops
  // Find bounding box
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of polygonPixels) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  minX = Math.max(0, Math.floor(minX));
  minY = Math.max(0, Math.floor(minY));
  maxX = Math.min(width - 1, Math.ceil(maxX));
  maxY = Math.min(height - 1, Math.ceil(maxY));

  let rSum = 0, gSum = 0, bSum = 0, count = 0;

  for (let y = minY; y <= maxY; y++) {
    // Find x intersections for this scanline using the polygon edges
    const intersections: number[] = [];
    const n = polygonPixels.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = polygonPixels[i].y;
      const yj = polygonPixels[j].y;
      if ((yi <= y && yj > y) || (yj <= y && yi > y)) {
        const xi = polygonPixels[i].x;
        const xj = polygonPixels[j].x;
        const xIntersect = xi + ((y - yi) / (yj - yi)) * (xj - xi);
        intersections.push(xIntersect);
      }
    }
    intersections.sort((a, b) => a - b);

    for (let k = 0; k + 1 < intersections.length; k += 2) {
      const xStart = Math.max(minX, Math.ceil(intersections[k]));
      const xEnd = Math.min(maxX, Math.floor(intersections[k + 1]));
      for (let x = xStart; x <= xEnd; x++) {
        const idx = (y * width + x) * 4;
        rSum += data[idx];
        gSum += data[idx + 1];
        bSum += data[idx + 2];
        count++;
      }
    }
  }

  if (count === 0) return null;
  return { r: rSum / count, g: gSum / count, b: bSum / count, pixelCount: count };
}

export interface ROIResult {
  combined: ROIMeanRGB | null;
  rois: (ROIMeanRGB | null)[];
  /** Polygon screen coordinates for overlay drawing, in original video space. */
  overlayPolygons: { x: number; y: number }[][];
}

/**
 * Extract mean RGB from the three skin ROIs.
 *
 * @param result     - MediaPipe FaceLandmarker result for current frame
 * @param video      - the source video element
 */
export function extractROI(
  result: FaceLandmarkerResult,
  video: HTMLVideoElement
): ROIResult {
  const noResult: ROIResult = { combined: null, rois: [null, null, null], overlayPolygons: [] };

  if (!result.faceLandmarks || result.faceLandmarks.length === 0) return noResult;

  const landmarks = result.faceLandmarks[0];
  const vidW = video.videoWidth;
  const vidH = video.videoHeight;

  if (vidW === 0 || vidH === 0) return noResult;

  const [, ctx] = getOffscreen();

  // Draw the video frame onto the offscreen canvas
  ctx.drawImage(video, 0, 0, OFFSCREEN_W, OFFSCREEN_H);
  const imageData = ctx.getImageData(0, 0, OFFSCREEN_W, OFFSCREEN_H);

  const roiGroups = [FOREHEAD_INDICES, LEFT_CHEEK_INDICES, RIGHT_CHEEK_INDICES];
  const overlayPolygons: { x: number; y: number }[][] = [];
  const roiResults: (ROIMeanRGB | null)[] = [];

  for (const indices of roiGroups) {
    const offscreenPoly = indices.map((idx) => ({
      x: landmarks[idx].x * OFFSCREEN_W,
      y: landmarks[idx].y * OFFSCREEN_H,
    }));
    const overlayPoly = indices.map((idx) => ({
      x: landmarks[idx].x * vidW,
      y: landmarks[idx].y * vidH,
    }));

    overlayPolygons.push(overlayPoly);
    roiResults.push(extractROIMean(imageData, offscreenPoly));
  }

  // Weighted average
  let totalPixels = 0;
  let rSum = 0, gSum = 0, bSum = 0;
  for (const roi of roiResults) {
    if (!roi) continue;
    rSum += roi.r * roi.pixelCount;
    gSum += roi.g * roi.pixelCount;
    bSum += roi.b * roi.pixelCount;
    totalPixels += roi.pixelCount;
  }

  const combined: ROIMeanRGB | null =
    totalPixels > 0
      ? { r: rSum / totalPixels, g: gSum / totalPixels, b: bSum / totalPixels, pixelCount: totalPixels }
      : null;

  return { combined, rois: roiResults, overlayPolygons };
}

/** Face quality check result. */
export interface QualityCheck {
  ok: boolean;
  warning: string | null;
}

export interface NoseTipHistory {
  times: number[];
  xs: number[];
}

/**
 * Assess face ROI quality: size, brightness, motion.
 *
 * @param result     - landmark result
 * @param video      - video element (for frame size)
 * @param combined   - combined ROI mean RGB (for brightness check)
 * @param noseTip    - sliding window of nose-tip x positions and timestamps
 */
export function assessQuality(
  result: FaceLandmarkerResult,
  _video: HTMLVideoElement,
  combined: ROIMeanRGB | null,
  noseTip: NoseTipHistory
): QualityCheck {
  if (!result.faceLandmarks || result.faceLandmarks.length === 0) {
    return { ok: false, warning: 'No face found. Face the camera.' };
  }

  const landmarks = result.faceLandmarks[0];

  // Face size check: use vertical extent of face mesh
  let minY = Infinity, maxY = -Infinity;
  for (const lm of landmarks) {
    if (lm.y < minY) minY = lm.y;
    if (lm.y > maxY) maxY = lm.y;
  }
  const faceHeightFraction = (maxY - minY);
  if (faceHeightFraction < 0.25) {
    return { ok: false, warning: 'Move closer to the camera.' };
  }

  // Brightness check
  if (combined) {
    const brightness = (combined.r + combined.g + combined.b) / 3;
    if (brightness < 60) {
      return { ok: false, warning: 'Need more light on your face.' };
    }
  }

  // Motion check: average nose-tip movement over last 0.5 s
  const noseLm = landmarks[1]; // nose tip landmark index 1
  const noseX = noseLm.x; // normalised 0-1

  const now = performance.now();
  noseTip.times.push(now);
  noseTip.xs.push(noseX);

  // Keep only last 0.5 s
  while (noseTip.times.length > 0 && now - noseTip.times[0] > 500) {
    noseTip.times.shift();
    noseTip.xs.shift();
  }

  if (noseTip.xs.length >= 2) {
    let totalMotion = 0;
    for (let i = 1; i < noseTip.xs.length; i++) {
      totalMotion += Math.abs(noseTip.xs[i] - noseTip.xs[i - 1]);
    }
    const avgMotion = totalMotion / (noseTip.xs.length - 1);
    if (avgMotion > 0.02) {
      return { ok: false, warning: 'Hold still.' };
    }
  }

  return { ok: true, warning: null };
}

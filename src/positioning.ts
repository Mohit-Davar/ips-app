// Exact port of positioning.py (PC project): log-distance path loss,
// closed-form least-squares trilateration, residual sanity check, clamping,
// moving-average smoothing, confidence.

export const MAX_DISTANCE_M = 100.0;

export function rssiToDistance(rssi: number, txPower: number, n: number): number {
  if (rssi === 0 || n <= 0) return MAX_DISTANCE_M;
  const d = Math.pow(10, (txPower - rssi) / (10 * n));
  return Math.min(d, MAX_DISTANCE_M);
}

export type XYD = [number, number, number]; // x, y, distance

/**
 * Closed-form linear least-squares trilateration in 2D.
 * Solves the 2x2 normal equations (A^T A) p = A^T b — the same solution
 * numpy.linalg.lstsq returns for this 2-unknown system.
 * Returns null when fewer than 3 anchors or the system is singular.
 */
export function trilaterate(pts: XYD[]): [number, number] | null {
  if (pts.length < 3) return null;
  const [x0, y0, d0] = pts[0];
  let atA00 = 0;
  let atA01 = 0;
  let atA11 = 0;
  let atB0 = 0;
  let atB1 = 0;
  for (let i = 1; i < pts.length; i++) {
    const [xi, yi, di] = pts[i];
    const a0 = 2 * (xi - x0);
    const a1 = 2 * (yi - y0);
    const b = d0 * d0 - di * di - (x0 * x0 - xi * xi) - (y0 * y0 - yi * yi);
    atA00 += a0 * a0;
    atA01 += a0 * a1;
    atA11 += a1 * a1;
    atB0 += a0 * b;
    atB1 += a1 * b;
  }
  const det = atA00 * atA11 - atA01 * atA01;
  if (Math.abs(det) < 1e-9) return null;
  const x = (atB0 * atA11 - atB1 * atA01) / det;
  const y = (atA00 * atB1 - atA01 * atB0) / det;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return [x, y];
}

export interface PositionResult {
  x: number;
  y: number;
  confidence: number;
  residualM: number;
}

/** Port of PositionEngine from positioning.py. */
export class PositionEngine {
  private buffer: Array<[number, number]> = [];
  private kf: { x: number; y: number; p: number } | null = null;

  constructor(
    private smoothingWindow: number,
    private boundsW: number,
    private boundsH: number,
  ) {}

  updateSettings(smoothingWindow: number, boundsW: number, boundsH: number): void {
    this.smoothingWindow = Math.max(1, smoothingWindow);
    while (this.buffer.length > this.smoothingWindow) this.buffer.shift();
    this.boundsW = boundsW;
    this.boundsH = boundsH;
  }

  reset(): void {
    this.buffer = [];
    this.kf = null;
  }

  compute(freshAnchors: XYD[], totalAnchors: number): PositionResult | null {
    if (freshAnchors.length < 3 || totalAnchors < 3) return null;
    const raw = trilaterate(freshAnchors);
    if (!raw) return null;
    const [rx, ry] = raw;
    // Residual check: mean |measured distance - distance from fix|.
    // A huge residual means the rings don't intersect — reject the fix.
    const residuals = freshAnchors.map(([ax, ay, d]) => Math.abs(Math.hypot(rx - ax, ry - ay) - d));
    const meanResidual = residuals.reduce((a, b) => a + b, 0) / residuals.length;
    if (meanResidual > 8.0) return null;
    const cx = Math.min(Math.max(rx, 0), this.boundsW);
    const cy = Math.min(Math.max(ry, 0), this.boundsH);
    this.buffer.push([cx, cy]);
    while (this.buffer.length > this.smoothingWindow) this.buffer.shift();
    // 1D Kalman per axis (constant-position model). Measurement noise grows
    // with the residual, so bad fixes move the estimate less.
    const r = 0.5 + meanResidual * meanResidual;
    const q = 0.15; // process noise: how fast a walking person moves per tick
    if (!this.kf) this.kf = { x: cx, y: cy, p: r };
    else {
      const p = this.kf.p + q;
      const k = p / (p + r);
      this.kf = { x: this.kf.x + k * (cx - this.kf.x), y: this.kf.y + k * (cy - this.kf.y), p: (1 - k) * p };
    }
    const avgX = this.kf.x;
    const avgY = this.kf.y;
    const baseConf = Math.min(1, freshAnchors.length / Math.max(3, totalAnchors));
    const confidence = baseConf * Math.max(0.2, 1 - meanResidual / 6);
    return { x: avgX, y: avgY, confidence, residualM: meanResidual };
  }
}

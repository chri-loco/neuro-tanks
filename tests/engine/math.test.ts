import { describe, expect, it } from 'vitest';

import {
  angleDelta,
  atan2,
  clamp,
  cos,
  HALF_PI,
  length,
  PI,
  sin,
  TAU,
  wrapAngle,
} from '../../src/engine/math.ts';

/** Angles from -4π to 4π in small steps, plus the quadrant boundaries. */
const ANGLES = [
  ...Array.from({ length: 4001 }, (_, i) => -4 * PI + (i * 8 * PI) / 4000),
  0,
  HALF_PI,
  PI,
  -PI,
  -HALF_PI,
  PI / 4,
  -PI / 4,
  1e-9,
  100,
  -1234.5,
];

describe('constants', () => {
  it('match the platform values', () => {
    expect(PI).toBe(Math.PI);
    expect(TAU).toBe(2 * Math.PI);
    expect(HALF_PI).toBe(Math.PI / 2);
  });
});

describe('wrapAngle', () => {
  it('maps every angle into [-π, π) without changing its direction', () => {
    for (const a of ANGLES) {
      const w = wrapAngle(a);
      expect(w).toBeGreaterThanOrEqual(-PI);
      expect(w).toBeLessThan(PI);
      expect(Math.abs(Math.sin(w) - Math.sin(a))).toBeLessThan(1e-9);
    }
    expect(wrapAngle(PI)).toBe(-PI);
  });
});

describe('sin and cos', () => {
  it('agree with Math within 1e-10', () => {
    for (const a of ANGLES) {
      expect(Math.abs(sin(a) - Math.sin(a))).toBeLessThan(1e-10);
      expect(Math.abs(cos(a) - Math.cos(a))).toBeLessThan(1e-10);
    }
  });

  it('hit the exact values at the axes', () => {
    expect(sin(0)).toBe(0);
    expect(cos(0)).toBe(1);
    expect(sin(HALF_PI)).toBe(1);
    expect(cos(PI)).toBe(-1);
  });
});

describe('atan2', () => {
  it('agrees with Math.atan2 within 1e-10 in every quadrant', () => {
    for (const a of ANGLES) {
      for (const r of [0.001, 1, 250]) {
        const y = r * Math.sin(a);
        const x = r * Math.cos(a);
        const diff = Math.abs(wrapAngle(atan2(y, x) - Math.atan2(y, x)));
        expect(diff).toBeLessThan(1e-10);
      }
    }
  });

  it('handles the axes and the origin', () => {
    expect(atan2(0, 0)).toBe(0);
    expect(atan2(0, 5)).toBe(0);
    expect(atan2(5, 0)).toBeCloseTo(HALF_PI, 15);
    expect(atan2(0, -5)).toBeCloseTo(PI, 15);
    expect(atan2(-5, 0)).toBeCloseTo(-HALF_PI, 15);
  });
});

describe('helpers', () => {
  it('clamps into an interval', () => {
    expect(clamp(-2, -1, 1)).toBe(-1);
    expect(clamp(2, -1, 1)).toBe(1);
    expect(clamp(0.5, -1, 1)).toBe(0.5);
  });

  it('measures vector length', () => {
    expect(length(3, 4)).toBe(5);
    expect(length(0, 0)).toBe(0);
  });

  it('gives the shortest signed rotation', () => {
    expect(angleDelta(0, HALF_PI)).toBeCloseTo(HALF_PI, 15);
    expect(angleDelta(PI - 0.1, -PI + 0.1)).toBeCloseTo(0.2, 12);
    expect(angleDelta(-PI + 0.1, PI - 0.1)).toBeCloseTo(-0.2, 12);
  });
});

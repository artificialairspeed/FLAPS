import { describe, expect, it } from 'vitest';
import { DESIGN_WIDTH, MAX_ZOOM, MIN_ZOOM, solveFitZoom, zoomCeiling } from './useFitZoom';
/**
 * Fake room: at zoom z the layout is DESIGN_WIDTH / z wide and wraps less as it
 * widens, so its own height falls with width; rendered height is z times that.
 */
function room(baseHeight: number, wrapGain = 0) {
  return (zoom: number) => {
    const layoutWidth = DESIGN_WIDTH / zoom;
    const ownHeight = baseHeight * (1 + wrapGain * (DESIGN_WIDTH / layoutWidth - 1));
    return zoom * ownHeight;
  };
}
describe('zoomCeiling', () => {
  it('is 1 at or below the design width', () => {
    expect(zoomCeiling(DESIGN_WIDTH)).toBe(1);
    expect(zoomCeiling(1200)).toBe(1);
  });
  it('grows with the width and caps at MAX_ZOOM', () => {
    expect(zoomCeiling(DESIGN_WIDTH * 1.5)).toBe(1.5);
    expect(zoomCeiling(DESIGN_WIDTH * 10)).toBe(MAX_ZOOM);
  });
  it('falls back to 1 when the frame has no size yet', () => {
    expect(zoomCeiling(0)).toBe(1);
    expect(zoomCeiling(Number.NaN)).toBe(1);
  });
});
describe('solveFitZoom', () => {
  it('keeps the ceiling when the content already fits', () => {
    expect(solveFitZoom(1000, 1.5, room(500))).toBe(1.5);
  });
  it('zooms below 1 when the content is taller than the frame', () => {
    expect(solveFitZoom(800, 1, room(1600))).toBe(0.5);
  });
  it('finds the largest fitting zoom when narrowing the layout makes it taller', () => {
    const measure = room(1000, 0.5);
    const zoom = solveFitZoom(900, 1, measure);
    expect(measure(zoom)).toBeLessThanOrEqual(900.5);
    expect(measure(zoom + 0.01)).toBeGreaterThan(900.5);
  });
  it('always returns whole hundredths', () => {
    const zoom = solveFitZoom(777, 1.37, room(1234, 0.3));
    expect(Math.round(zoom * 100) / 100).toBe(zoom);
  });
  it('never goes below MIN_ZOOM', () => {
    expect(solveFitZoom(1, 1, room(100_000))).toBe(MIN_ZOOM);
  });
  it('keeps the ceiling while the frame has no height yet', () => {
    expect(solveFitZoom(0, 1, room(500))).toBe(1);
  });
});

import { useLayoutEffect, type RefObject } from 'react';
/**
 * Main-column width the room layout is designed for, in CSS px at zoom 1.
 * 1640 wide is the narrowest width where the Vote column still fits the
 * Finalize Estimate row, so the room only grows past zoom 1 beyond it.
 */
export const DESIGN_WIDTH = 1640;
export const MAX_ZOOM = 2;
/** Numeric floor only; the fit never needs it for a real room. */
export const MIN_ZOOM = 0.1;
/** Zooms are whole hundredths, so the search below works on integers. */
const STEPS = 100;
/** Sub-pixel slack when comparing rendered heights. */
const TOLERANCE = 0.5;
/** Largest zoom the column width allows: 1 up to the design width, then in step with it, capped at MAX_ZOOM. */
export function zoomCeiling(width: number): number {
  if (!(width > 0)) return 1;
  const zoom = Math.floor((width / DESIGN_WIDTH) * STEPS) / STEPS;
  return Math.min(MAX_ZOOM, Math.max(1, zoom));
}
/**
 * Largest zoom, at most `ceiling`, whose rendered content fits `height`.
 * `measure(zoom)` applies the zoom and returns the content's rendered height in
 * screen px. Zooming out widens the layout, which never makes it taller, so
 * shrinking by the overflow ratio always fits; a binary search then takes back
 * whatever that step gave away.
 */
export function solveFitZoom(height: number, ceiling: number, measure: (zoom: number) => number): number {
  const min = Math.round(MIN_ZOOM * STEPS);
  const fits = (steps: number) => measure(steps / STEPS) <= height + TOLERANCE;
  let fail = Math.round(ceiling * STEPS);
  let rendered = measure(fail / STEPS);
  if (!(height > 0) || rendered <= height + TOLERANCE) return fail / STEPS;
  let ok = fail;
  // Guard against a layout that is not monotonic: keep shrinking until it fits.
  while (ok > min) {
    ok = Math.max(min, Math.min(ok - 1, Math.floor((ok * height) / rendered)));
    rendered = measure(ok / STEPS);
    if (rendered <= height + TOLERANCE) break;
    fail = ok;
  }
  while (fail - ok > 1) {
    const mid = Math.floor((ok + fail) / 2);
    if (fits(mid)) ok = mid;
    else fail = mid;
  }
  return ok / STEPS;
}
/**
 * Scales the room so it always fits its frame, with no scrolling. `frameRef` is
 * the column next to the SideNav, sized by the surrounding flex layout; `fitRef`
 * is the zoomed element inside it, whose children are the room content. When
 * `enabled` is false (phones, where the page scrolls) the zoom stays at 1.
 */
export function useFitZoom(
  frameRef: RefObject<HTMLElement | null>,
  fitRef: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const fit = fitRef.current;
    if (!fit) return;
    if (!enabled) {
      fit.style.setProperty('--flaps-zoom', '1');
      return;
    }
    if (!frame || typeof ResizeObserver === 'undefined') return;
    const children = Array.from(fit.children);
    const setZoom = (zoom: number) => fit.style.setProperty('--flaps-zoom', String(zoom));
    // Natural content height: the fit element itself stretches to the frame.
    const contentHeight = () => children.reduce((sum, child) => sum + child.getBoundingClientRect().height, 0);
    let lastKey = '';
    const key = () => {
      const { width, height } = frame.getBoundingClientRect();
      return `${width}x${height}|${contentHeight()}`;
    };
    const apply = () => {
      // Each zoom change resizes the observed children; skip the echo of our own update.
      if (key() === lastKey) return;
      const { width, height } = frame.getBoundingClientRect();
      setZoom(
        solveFitZoom(height, zoomCeiling(width), (zoom) => {
          setZoom(zoom);
          return contentHeight();
        }),
      );
      lastKey = key();
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(frame);
    children.forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [frameRef, fitRef, enabled]);
}

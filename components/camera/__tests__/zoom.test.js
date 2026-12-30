/* eslint-env jest */
import {
  MAX_ZOOM, applyPinch, formatZoom, getActiveStep, getZoomRange, getZoomSteps,
} from '@/components/camera/zoom';

// iPhone with an ultra-wide: the camera's factor 1 is the ultra-wide, 2 is the normal lens.
const DUAL_WIDE = { minZoom: 1, maxZoom: 123.75, neutralZoom: 2 };
const SINGLE = { minZoom: 1, maxZoom: 4, neutralZoom: 1 };

describe('camera zoom', () => {
  it('expresses the range relative to the normal lens, capped at a usable maximum', () => {
    expect(getZoomRange(DUAL_WIDE)).toEqual({ neutral: 2, min: 0.5, max: MAX_ZOOM });
    expect(getZoomRange(SINGLE)).toEqual({ neutral: 1, min: 1, max: 4 });
    expect(getZoomRange({ minZoom: 1, maxZoom: 6, neutralZoom: 2 }).max).toBe(3);
  });

  it('falls back to no zoom without a camera or with unusable numbers', () => {
    expect(getZoomRange(undefined)).toEqual({ neutral: 1, min: 1, max: 1 });
    expect(getZoomRange({ minZoom: 0, maxZoom: NaN })).toEqual({ neutral: 1, min: 1, max: 1 });
  });

  it('offers only the steps the camera reaches', () => {
    expect(getZoomSteps(getZoomRange(DUAL_WIDE))).toEqual([0.5, 1, 2]);
    expect(getZoomSteps(getZoomRange(SINGLE))).toEqual([1, 2]);
    expect(getZoomSteps({ min: 1, max: 1.5 })).toEqual([1]);
  });

  it('multiplies by the pinch and stays within the range', () => {
    expect(applyPinch(2, 1.2, 0.5, 8)).toBeCloseTo(2.4);
    expect(applyPinch(6, 2, 0.5, 8)).toBe(8);
    expect(applyPinch(0.6, 0.5, 0.5, 8)).toBe(0.5);
    expect(applyPinch(2, NaN, 0.5, 8)).toBe(2);
  });

  it('shows one decimal at most', () => {
    expect([0.5, 1, 1.04, 2.44, 8].map(formatZoom)).toEqual(['0.5x', '1x', '1x', '2.4x', '8x']);
  });

  it('puts the readout on the last step passed, agreeing with the rounded number', () => {
    const steps = [0.5, 1, 2];
    expect([0.5, 0.9, 0.97, 1, 1.9, 1.96, 7].map((zoom) => getActiveStep(steps, zoom)))
      .toEqual([0.5, 0.5, 1, 1, 1, 2, 2]);
  });
});

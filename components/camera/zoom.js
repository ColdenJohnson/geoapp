// components/camera/zoom.js
// Zoom numbers for the camera, relative to the normal lens: 1 = normal, 0.5 = ultra-wide, 2 = twice as close.
// The camera's own scale differs per device: on an iPhone with an ultra-wide, factor 1 is the ultra-wide and
// the normal lens sits at `neutralZoom` (2). Camera factor = relative zoom * neutral.

// Past this the picture is mostly blur, although devices report far higher maximums.
export const MAX_ZOOM = 8;

const finiteOr = (value, fallback) => (Number.isFinite(value) && value > 0 ? value : fallback);

export function getZoomRange(device) {
  const deviceMin = finiteOr(device?.minZoom, 1);
  const deviceMax = Math.max(deviceMin, finiteOr(device?.maxZoom, 1));
  const neutral = Math.min(deviceMax, Math.max(deviceMin, finiteOr(device?.neutralZoom, 1)));
  return {
    neutral,
    min: deviceMin / neutral,
    max: Math.max(1, Math.min(MAX_ZOOM, deviceMax / neutral)),
  };
}

// The buttons: the widest view if there is one, normal, and 2x if the camera reaches it.
export function getZoomSteps({ min, max }) {
  return [min < 0.95 ? min : null, 1, max >= 2 ? 2 : null].filter((step) => step !== null);
}

// Multiplying (not adding) makes the same finger spread feel the same at 1x and at 6x.
export function applyPinch(zoom, scaleChange, min, max) {
  'worklet';
  const next = zoom * scaleChange;
  return Number.isFinite(next) ? Math.min(max, Math.max(min, next)) : zoom;
}

export function roundZoom(zoom) {
  'worklet';
  return Math.round(zoom * 10) / 10;
}

export function formatZoom(zoom) {
  return `${roundZoom(zoom)}x`;
}

// The button that carries the current zoom: the last step at or below it.
export function getActiveStep(steps, zoom) {
  return steps.reduce((active, step) => (roundZoom(step) <= roundZoom(zoom) ? step : active), steps[0]);
}

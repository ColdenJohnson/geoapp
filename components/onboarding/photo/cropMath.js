// The geometry of the round cropper. `size` is the circle's diameter, x and y how far the photo's center is from the circle's,
// `zoom` 1 = the photo just covers the circle. Worklets, so dragging stays on the UI thread.
export const MAX_ZOOM = 4;
const GIVE = 0.35; // how much the photo follows the finger past its edge

export function fitPhoto(photo, size) {
  'worklet';
  const fit = size / Math.min(photo.width, photo.height);
  return { width: photo.width * fit, height: photo.height * fit, fit };
}

export function clampZoom(zoom) {
  'worklet';
  return Math.max(1, Math.min(MAX_ZOOM, zoom));
}

// How far the photo can move along one side before the circle would show past its edge.
export function reach(side, zoom, size) {
  'worklet';
  return Math.max(0, (side * zoom - size) / 2);
}

export function clampTo(value, limit) {
  'worklet';
  return Math.max(-limit, Math.min(limit, value));
}

// Past the limit it follows more and more slowly.
export function rubber(value, limit) {
  'worklet';
  const over = Math.abs(value) - limit;
  return over <= 0 ? value : Math.sign(value) * (limit + over * GIVE);
}

// Zooming keeps the point under the fingers where it is.
export function zoomAround(offset, focal, factor) {
  'worklet';
  return focal - (focal - offset) * factor;
}

// The square around the circle, in pixels of the photo.
export function cropRect({ photo, size, x, y, zoom }) {
  const { width, height, fit } = fitPhoto(photo, size);
  const z = clampZoom(zoom);
  const scale = fit * z;
  const side = Math.min(Math.round(size / scale), photo.width, photo.height);
  const origin = (offset, length, pixels) => {
    const start = pixels / 2 - side / 2 - clampTo(offset, reach(length, z, size)) / scale;
    return Math.max(0, Math.min(pixels - side, Math.round(start)));
  };
  return { originX: origin(x, width, photo.width), originY: origin(y, height, photo.height), width: side, height: side };
}

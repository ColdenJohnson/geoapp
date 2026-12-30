// The geometry of the round cropper. `size` is the circle's diameter, x and y how far the photo's center is from the circle's,
// `zoom` 1 = the photo just covers the circle. A view { x, y, zoom } is always what's on screen, also past a limit.
// Worklets, so dragging stays on the UI thread.
export const MAX_ZOOM = 4;
const GIVE = 0.35; // how much the photo follows the finger past its edge
const FARTHEST = 8; // zooming in stops here, with the fingers still going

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

// The other way round: where the finger is, for a photo shown at `value`.
export function unrubber(value, limit) {
  'worklet';
  const over = Math.abs(value) - limit;
  return over <= 0 ? value : Math.sign(value) * (limit + over / GIVE);
}

function softZoom(zoom) {
  'worklet';
  return clampZoom(zoom) + (zoom - clampZoom(zoom)) * GIVE;
}

function unsoftZoom(zoom) {
  'worklet';
  return clampZoom(zoom) + (zoom - clampZoom(zoom)) / GIVE;
}

// Zooming keeps the point under the fingers where it is.
export function zoomAround(offset, focal, factor) {
  'worklet';
  return focal - (focal - offset) * factor;
}

// The fingers as one grip, from the circle's center: their middle, and how far they are from it on average (0 for one finger).
export function gripOf(touches, centerX, centerY) {
  'worklet';
  const count = touches.length;
  if (!count) return null;
  let x = 0;
  let y = 0;
  for (const touch of touches) { x += touch.x / count; y += touch.y / count; }
  let spread = 0;
  for (const touch of touches) spread += Math.hypot(touch.x - x, touch.y - y) / count;
  return { x: x - centerX, y: y - centerY, spread };
}

// The view after the same fingers went from one grip to the next: what was under them stays under them.
export function moveView(view, from, to, fitted, size) {
  'worklet';
  const factor = from.spread > 0 && to.spread > 0 ? to.spread / from.spread : 1;
  const zoom = softZoom(Math.min(FARTHEST, unsoftZoom(view.zoom) * factor));
  const along = (offset, side, start, end) => {
    const free = unrubber(offset, reach(side, view.zoom, size));
    return rubber(zoomAround(free, start, zoom / view.zoom) + end - start, reach(side, zoom, size));
  };
  return { x: along(view.x, fitted.width, from.x, to.x), y: along(view.y, fitted.height, from.y, to.y), zoom };
}

// The nearest view that covers the circle: where the photo comes to rest once it's let go.
export function restView(view, fitted, size) {
  'worklet';
  const zoom = clampZoom(view.zoom);
  const factor = zoom / view.zoom;
  return {
    x: clampTo(view.x * factor, reach(fitted.width, zoom, size)),
    y: clampTo(view.y * factor, reach(fitted.height, zoom, size)),
    zoom,
  };
}

// A double tap zooms in on that spot, or goes back to the start.
export function doubleTapView(view, spot, fitted, size) {
  'worklet';
  const isStart = view.zoom < 1.01 && Math.abs(view.x) < 1 && Math.abs(view.y) < 1;
  if (!isStart) return { x: 0, y: 0, zoom: 1 };
  return restView({ x: zoomAround(view.x, spot.x, 2), y: zoomAround(view.y, spot.y, 2), zoom: 2 }, fitted, size);
}

// The square around the circle, in pixels of the photo.
export function cropRect({ photo, size, ...view }) {
  const fitted = fitPhoto(photo, size);
  const { x, y, zoom } = restView(view, fitted, size);
  const scale = fitted.fit * zoom;
  const side = Math.min(Math.round(size / scale), photo.width, photo.height);
  const origin = (offset, pixels) => (
    Math.max(0, Math.min(pixels - side, Math.round(pixels / 2 - side / 2 - offset / scale)))
  );
  return { originX: origin(x, photo.width), originY: origin(y, photo.height), width: side, height: side };
}

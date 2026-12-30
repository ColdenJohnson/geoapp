/* eslint-env jest */
import {
  cropRect, doubleTapView, fitPhoto, gripOf, moveView, reach, restView, rubber, unrubber, zoomAround,
} from '../cropMath';

const tall = { width: 3000, height: 4000 };

describe('cropRect', () => {
  it('keeps the middle square when nothing was moved', () => {
    expect(cropRect({ photo: tall, size: 300, x: 0, y: 0, zoom: 1 })).toEqual({ originX: 0, originY: 500, width: 3000, height: 3000 });
  });
  it('follows a drag: moving the photo down keeps more of its top', () => {
    expect(cropRect({ photo: tall, size: 300, x: 0, y: 50, zoom: 1 }).originY).toBe(0);
    expect(cropRect({ photo: tall, size: 300, x: 0, y: -50, zoom: 1 }).originY).toBe(1000);
  });
  it('halves the square at zoom 2', () => {
    expect(cropRect({ photo: tall, size: 300, x: 0, y: 0, zoom: 2 })).toEqual({ originX: 750, originY: 1250, width: 1500, height: 1500 });
  });
  it.each([[tall], [{ width: 4032, height: 3024 }], [{ width: 101, height: 97 }], [{ width: 640, height: 640 }]])(
    'never leaves the photo %j, however far it was thrown', (photo) => {
      for (const zoom of [0.7, 1, 1.37, 4, 5]) {
        for (const far of [-9999, -13.3, 13.3, 9999]) {
          const rect = cropRect({ photo, size: 281, x: far, y: -far, zoom });
          expect(rect.width).toBe(rect.height);
          expect(rect.originX).toBeGreaterThanOrEqual(0);
          expect(rect.originY).toBeGreaterThanOrEqual(0);
          expect(rect.originX + rect.width).toBeLessThanOrEqual(photo.width);
          expect(rect.originY + rect.height).toBeLessThanOrEqual(photo.height);
        }
      }
    },
  );
});

it('gives way slowly past the edge, and not before it', () => {
  const limit = reach(400, 1, 300);
  expect(limit).toBe(50);
  expect(rubber(40, limit)).toBe(40);
  expect(rubber(-150, limit)).toBeCloseTo(-85);
  for (const finger of [-150, -50, 0, 49, 51, 300]) expect(unrubber(rubber(finger, limit), limit)).toBeCloseTo(finger);
});

it('zooms around the fingers', () => {
  expect(zoomAround(0, 100, 2)).toBe(-100);
  expect(zoomAround(30, 30, 3)).toBe(30);
});

// Where a pixel of the photo shows, from the circle's center: what PhotoCropper's transform does.
const shownAt = (pixel, length, offset, zoom, fit) => (pixel - length / 2) * fit * zoom + offset;
const SIZE = 267;

describe('the preview is what gets saved', () => {
  // An iPhone photo with its rotation in EXIF reaches us turned: 3024 x 4032 for a file of 4032 x 3024. Same as the portrait.
  it.each([
    ['portrait', 3024, 4032], ['landscape', 4032, 3024], ['tiny', 90, 61], ['huge', 8064, 6048], ['panorama', 12000, 2400], ['square', 640, 640],
  ])('%s', (_, width, height) => {
    const photo = { width, height };
    const fitted = fitPhoto(photo, SIZE);
    for (const zoom of [1, 1.31, 2.7, 4]) {
      for (const [x, y] of [[0, 0], [40, -25], [-9999, 9999], [31.7, 18.2]]) {
        const view = restView({ x, y, zoom }, fitted, SIZE);
        const rect = cropRect({ photo, size: SIZE, ...view });
        const pixel = fitted.fit * zoom; // one pixel of the photo on screen: the most that rounding may shift
        const edges = [
          shownAt(rect.originX, width, view.x, zoom, fitted.fit) + SIZE / 2,
          shownAt(rect.originX + rect.width, width, view.x, zoom, fitted.fit) - SIZE / 2,
          shownAt(rect.originY, height, view.y, zoom, fitted.fit) + SIZE / 2,
          shownAt(rect.originY + rect.height, height, view.y, zoom, fitted.fit) - SIZE / 2,
        ];
        for (const off of edges) expect(Math.abs(off)).toBeLessThanOrEqual(pixel * 1.01);
      }
    }
  });
});

describe('moving with the fingers', () => {
  const fitted = fitPhoto(tall, SIZE);
  const grip = (...touches) => gripOf(touches.map(([x, y]) => ({ x, y })), 0, 0);

  it('follows one finger exactly, from the first point on', () => {
    expect(moveView({ x: 3, y: 5, zoom: 2 }, grip([10, 10]), grip([10.5, 9]), fitted, SIZE)).toEqual({ x: 3.5, y: 4, zoom: 2 });
  });

  it('keeps the same spot of the photo under two fingers that move and spread at once', () => {
    const start = { x: 10, y: -20, zoom: 1.5 };
    const before = [[-20, 0], [40, 10]];
    const after = [[-30, 12], [60, 27]]; // moved, and exactly 1.5 times as far apart
    const end = moveView(start, grip(...before), grip(...after), fitted, SIZE);
    expect(end.zoom).toBeCloseTo(2.25);
    before.forEach(([x, y], i) => {
      expect((x - start.x) / start.zoom).toBeCloseTo((after[i][0] - end.x) / end.zoom);
      expect((y - start.y) / start.zoom).toBeCloseTo((after[i][1] - end.y) / end.zoom);
    });
  });

  it('does not move when a second finger lands or one is lifted', () => {
    const view = { x: 12, y: 7, zoom: 1.8 };
    const [one, two] = [grip([5, 5]), grip([5, 5], [80, 90])];
    expect(moveView(view, two, two, fitted, SIZE)).toEqual(view);
    expect(moveView(view, one, one, fitted, SIZE)).toEqual(view);
    expect(grip()).toBeNull();
  });

  it('gives way at the edge and comes back the same way', () => {
    const start = { x: 0, y: 0, zoom: 1 };
    const out = moveView(start, grip([0, 0]), grip([100, 0]), fitted, SIZE);
    expect(out.x).toBeCloseTo(35);
    expect(moveView(out, grip([100, 0]), grip([0, 0]), fitted, SIZE).x).toBeCloseTo(0);
    expect(restView(out, fitted, SIZE)).toEqual(start);
  });

  it('comes to rest covering the circle, however far it was pinched', () => {
    for (const far of [0.1, 0.9, 30]) {
      const pinched = moveView({ x: 30, y: 30, zoom: 1.2 }, grip([-50, 0], [50, 0]), grip([-50 * far, 0], [50 * far, 0]), fitted, SIZE);
      const { x, y, zoom } = restView(pinched, fitted, SIZE);
      expect(zoom).toBeGreaterThanOrEqual(1);
      expect(zoom).toBeLessThanOrEqual(4);
      expect(Math.abs(x)).toBeLessThanOrEqual(reach(fitted.width, zoom, SIZE));
      expect(Math.abs(y)).toBeLessThanOrEqual(reach(fitted.height, zoom, SIZE));
    }
  });

  it('zooms in on a double tap, and back out on the next', () => {
    const close = doubleTapView({ x: 0, y: 0, zoom: 1 }, { x: 40, y: 0 }, fitted, SIZE);
    expect(close).toEqual({ x: -40, y: 0, zoom: 2 });
    expect(doubleTapView(close, { x: 0, y: 0 }, fitted, SIZE)).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});

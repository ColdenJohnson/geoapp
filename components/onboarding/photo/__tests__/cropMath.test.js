/* eslint-env jest */
import { cropRect, reach, rubber, zoomAround } from '../cropMath';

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
});

it('zooms around the fingers', () => {
  expect(zoomAround(0, 100, 2)).toBe(-100);
  expect(zoomAround(30, 30, 3)).toBe(30);
});

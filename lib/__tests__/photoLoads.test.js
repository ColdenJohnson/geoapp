import { countPhotoLoad, returnPhotoLoads, takePhotoLoads } from '../photoLoads';

const load = (cacheType, url = 'https://x.test/a.jpg') => countPhotoLoad({ cacheType, source: { url } });

it('counts where photos came from, hands them over once, and takes them back when sending failed', () => {
  expect(takePhotoLoads()).toBeUndefined();
  load('none'); load('disk'); load('disk'); load('memory');
  load('none', 'file:///upload.jpg'); // still uploading
  countPhotoLoad(undefined);
  const taken = takePhotoLoads();
  expect(taken).toEqual({ network: 1, disk: 2, memory: 1 });
  expect(takePhotoLoads()).toBeUndefined();
  load('disk');
  returnPhotoLoads(taken);
  expect(takePhotoLoads()).toEqual({ network: 1, disk: 3, memory: 1 });
});

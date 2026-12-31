/* eslint-env jest */
// The high-quality copy after a post: arrives in the background, survives failures, and never keeps files for good.
const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
}));
const mockAuth = { currentUser: { uid: 'u1' } };
jest.mock('@react-native-firebase/auth', () => () => mockAuth);
jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn(async () => ({ isConnected: true })) }));
const mockFiles = new Set();
jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///docs/',
  getInfoAsync: jest.fn(async (uri) => ({ exists: mockFiles.has(uri) })),
  deleteAsync: jest.fn(async (uri) => { mockFiles.delete(uri); }),
}));
jest.mock('@/lib/api', () => ({ attachPhotoOriginal: jest.fn() }));
jest.mock('@/lib/uploadHelpers', () => ({ uploadOriginal: jest.fn() }));

const NetInfo = require('@react-native-community/netinfo');
const { attachPhotoOriginal } = require('@/lib/api');
const { uploadOriginal } = require('@/lib/uploadHelpers');
const { keepOriginal, sendOriginals, waitingOriginalUri } = require('../photoOriginals');

const uriOf = (id) => `file:///docs/queued-uploads/${id}-capture.jpg`;
const list = () => JSON.parse(mockStore['photo_originals_v1:u1'] || '[]');
const answer = (status) => Object.assign(new Error(`HTTP ${status}`), { response: { status } });
async function keep(id) {
  mockFiles.add(uriOf(id));
  await keepOriginal({ id, photoId: `photo-${id}`, localUri: uriOf(id) });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.keys(mockStore).forEach((key) => delete mockStore[key]);
  mockFiles.clear();
  mockAuth.currentUser = { uid: 'u1' };
  uploadOriginal.mockReset().mockImplementation(async (_uri, { uploadKey }) => `https://x/${uploadKey}`);
  attachPhotoOriginal.mockReset().mockResolvedValue({ status: 200 });
});
afterEach(() => jest.restoreAllMocks());

it('uploads each one, attaches it to its photo, then deletes the capture', async () => {
  await Promise.all([keep('a'), keep('b')]);
  await sendOriginals();
  expect(uploadOriginal.mock.calls).toEqual([[uriOf('a'), { uid: 'u1', uploadKey: 'a' }], [uriOf('b'), { uid: 'u1', uploadKey: 'b' }]]);
  expect(attachPhotoOriginal.mock.calls).toEqual([['photo-a', 'https://x/a'], ['photo-b', 'https://x/b']]);
  expect(list()).toEqual([]);
  expect(mockFiles.size).toBe(0);
});

it('a failed upload stays, does not stop the others, and goes up the next time', async () => {
  await keep('a');
  await keep('b');
  uploadOriginal.mockRejectedValueOnce(new Error('storage/retry-limit-exceeded'));
  await sendOriginals();
  expect(list().map((item) => item.id)).toEqual(['a']);
  expect(mockFiles.has(uriOf('a'))).toBe(true);
  await sendOriginals();
  expect(list()).toEqual([]);
});

it('does not upload again when only the server call failed', async () => {
  await keep('a');
  attachPhotoOriginal.mockRejectedValueOnce(answer(503));
  await sendOriginals();
  expect(list()).toEqual([expect.objectContaining({ url: 'https://x/a' })]);
  await sendOriginals();
  expect(uploadOriginal).toHaveBeenCalledTimes(1);
  expect(attachPhotoOriginal).toHaveBeenCalledTimes(2);
  expect(list()).toEqual([]);
});

it('lets go when the photo was deleted, the file is missing, or a week has passed', async () => {
  await keep('deleted');
  attachPhotoOriginal.mockRejectedValueOnce(answer(404));
  await sendOriginals();
  expect(list()).toEqual([]);
  expect(mockFiles.size).toBe(0);

  uploadOriginal.mockClear();
  await keep('missing');
  mockFiles.clear();
  await keep('old');
  mockStore['photo_originals_v1:u1'] = JSON.stringify(list().map((item) => ({ ...item, at: item.id === 'old' ? 0 : item.at })));
  await sendOriginals();
  expect(uploadOriginal).not.toHaveBeenCalled();
  expect(list()).toEqual([]);
  expect(mockFiles.size).toBe(0);
});

it('waits while offline and while photos are being posted', async () => {
  await keep('a');
  NetInfo.fetch.mockResolvedValueOnce({ isConnected: false });
  await sendOriginals();
  await sendOriginals(() => true);
  expect(uploadOriginal).not.toHaveBeenCalled();
  expect(list()).toHaveLength(1);
});

it('signing out during an upload never attaches it as somebody else', async () => {
  await keep('a');
  uploadOriginal.mockImplementationOnce(async () => { mockAuth.currentUser = { uid: 'u2' }; return 'https://x/a'; });
  await sendOriginals();
  expect(attachPhotoOriginal).not.toHaveBeenCalled();
  mockAuth.currentUser = { uid: 'u1' };
  await sendOriginals();
  expect(attachPhotoOriginal).toHaveBeenCalledWith('photo-a', 'https://x/a');
});

it('gives the capture itself while its original is on the way', async () => {
  await keep('a');
  expect(await waitingOriginalUri('photo-a')).toBe(uriOf('a'));
  expect(await waitingOriginalUri('photo-b')).toBeNull();
  await sendOriginals();
  expect(await waitingOriginalUri('photo-a')).toBeNull();
});

it('deletes the capture at once when there is no photo to attach it to', async () => {
  mockFiles.add(uriOf('a'));
  await keepOriginal({ id: 'a', photoId: undefined, localUri: uriOf('a') });
  expect(mockFiles.size).toBe(0);
  expect(list()).toEqual([]);
});

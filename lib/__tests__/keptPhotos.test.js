let mockUid = 'me';
jest.mock('@react-native-firebase/auth', () => () => ({ currentUser: mockUid ? { uid: mockUid } : null }));
jest.mock('expo-file-system', () => {
  const files = new Map(); // uri -> { size, modificationTime }
  const under = (dir) => [...files.keys()].filter((uri) => uri.startsWith(dir));
  return {
    __files: files,
    cacheDirectory: 'file:///cache/',
    makeDirectoryAsync: jest.fn(async () => {}),
    moveAsync: jest.fn(async ({ from, to }) => {
      if (!files.has(from)) throw new Error(`missing ${from}`);
      files.set(to, files.get(from));
      files.delete(from);
    }),
    getInfoAsync: jest.fn(async (uri) => ({ exists: files.has(uri) || (uri.endsWith('/') && under(uri).length > 0), ...files.get(uri) })),
    readDirectoryAsync: jest.fn(async (dir) => [...new Set(under(dir).map((uri) => uri.slice(dir.length).split('/')[0]))]),
    deleteAsync: jest.fn(async (uri) => { [uri, ...under(`${uri.replace(/\/$/, '')}/`)].forEach((path) => files.delete(path)); }),
  };
});

const FileSystem = require('expo-file-system');
const { forgetOtherUsersPhotos, forgetPhoto, keepPhoto, keptPhotoUri } = require('../keptPhotos');

const files = FileSystem.__files;
const MB = 1000 * 1000;
const QUEUED = 'file:///docs/queued-uploads/a.jpg';
const URL = 'https://img/a.jpg?alt=media&token=1';
const photo = (over = {}) => ({ _id: 'p1', created_by: 'me', file_url: URL, ...over });
const add = (uri, size = MB, modificationTime = 1) => files.set(uri, { size, modificationTime });

beforeEach(() => {
  mockUid = 'me';
  files.clear();
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  add(QUEUED);
});

it.each([['quest', photo()], ['daily', { _id: 'p1', uid: 'me', file_url: URL }]])('keeps the camera file of a %s photo under its id and user', async (_kind, posted) => {
  await keepPhoto(posted, QUEUED, URL);
  expect([...files.keys()]).toEqual(['file:///cache/kept-photos/me/p1.jpg']);
  expect(await keptPhotoUri('p1')).toBe('file:///cache/kept-photos/me/p1.jpg');
  expect(await keptPhotoUri('p2')).toBeNull();
});

it.each([
  ['the server answered with an earlier photo', photo({ file_url: 'https://img/first.jpg' })],
  ['someone else signed in meanwhile', photo({ created_by: 'other' })],
  ['the answer has no photo', undefined],
])('keeps nothing when %s', async (_why, posted) => {
  await keepPhoto(posted, QUEUED, URL);
  expect([...files.keys()]).toEqual([QUEUED]);
});

it('removes the oldest above 500 MB', async () => {
  add('file:///cache/kept-photos/me/oldest.jpg', 200 * MB, 10);
  add('file:///cache/kept-photos/me/older.jpg', 200 * MB, 20);
  add('file:///cache/kept-photos/me/newer.jpg', 200 * MB, 30);
  add(QUEUED, 100 * MB, 40);
  await keepPhoto(photo(), QUEUED, URL);
  expect([...files.keys()].map((uri) => uri.split('/').pop()).sort()).toEqual(['newer.jpg', 'older.jpg', 'p1.jpg']);
});

it('never throws when the phone cannot store it', async () => {
  FileSystem.moveAsync.mockRejectedValueOnce(new Error('disk full'));
  await expect(keepPhoto(photo(), QUEUED, URL)).resolves.toBeUndefined();
});

it('forgets a deleted photo', async () => {
  await keepPhoto(photo(), QUEUED, URL);
  await forgetPhoto('p1');
  expect(await keptPhotoUri('p1')).toBeNull();
});

it('clears everything on sign-out and everyone else on a user switch, and touches nothing outside its folder', async () => {
  const draft = 'file:///docs/capture-drafts/me/d1.jpg';
  const setUp = () => [draft, 'file:///cache/kept-photos/me/p1.jpg', 'file:///cache/kept-photos/other/p9.jpg'].forEach((uri) => add(uri));
  setUp();
  await forgetOtherUsersPhotos('me');
  expect([...files.keys()]).toEqual([QUEUED, draft, 'file:///cache/kept-photos/me/p1.jpg']);
  setUp();
  await forgetOtherUsersPhotos(null);
  expect([...files.keys()]).toEqual([QUEUED, draft]);
});

it('leaves nothing behind when the user signs out during the move', async () => {
  FileSystem.moveAsync.mockImplementationOnce(async ({ from, to }) => { files.set(to, files.get(from)); files.delete(from); mockUid = null; });
  await keepPhoto(photo(), QUEUED, URL);
  expect(files.size).toBe(0);
});

/* eslint-env jest */
const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
  removeItem: jest.fn(async (key) => { delete mockStore[key]; }),
}));
jest.mock('@react-native-firebase/auth', () => () => ({ currentUser: { uid: 'u1' } }));
jest.mock('expo-media-library', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  saveToLibraryAsync: jest.fn(async () => {}),
}));

const MediaLibrary = require('expo-media-library');
const { autoSavePhoto, getAutoSave, setAutoSave } = require('../autoSavePhotos');

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.keys(mockStore).forEach((key) => delete mockStore[key]);
});
afterEach(() => console.warn.mockRestore());

it('is off by default: posting saves nothing and never touches the permission', async () => {
  await autoSavePhoto('file:///a.jpg');
  expect(await getAutoSave('u1')).toBe(false);
  expect(MediaLibrary.getPermissionsAsync).not.toHaveBeenCalled();
  expect(MediaLibrary.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(MediaLibrary.saveToLibraryAsync).not.toHaveBeenCalled();
});

it('turning it on asks for add-only access, then each post is saved, for this user only', async () => {
  expect(await setAutoSave('u1', true)).toBe(true);
  expect(MediaLibrary.requestPermissionsAsync).toHaveBeenCalledWith(true);
  await autoSavePhoto('file:///a.jpg');
  expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalledWith('file:///a.jpg');
  expect(await getAutoSave('u2')).toBe(false);

  expect(await setAutoSave('u1', false)).toBe(false);
  await autoSavePhoto('file:///b.jpg');
  expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalledTimes(1);
});

it('stays off when refused, and goes quiet when access is taken away later', async () => {
  MediaLibrary.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });
  expect(await setAutoSave('u1', true)).toBe(false);
  expect(await getAutoSave('u1')).toBe(false);

  await setAutoSave('u1', true);
  MediaLibrary.requestPermissionsAsync.mockClear();
  MediaLibrary.getPermissionsAsync.mockResolvedValue({ granted: false });
  await autoSavePhoto('file:///a.jpg');
  expect(MediaLibrary.saveToLibraryAsync).not.toHaveBeenCalled();
  expect(MediaLibrary.requestPermissionsAsync).not.toHaveBeenCalled();
});

it('a failed save never throws', async () => {
  MediaLibrary.getPermissionsAsync.mockResolvedValue({ granted: true });
  await setAutoSave('u1', true);
  MediaLibrary.saveToLibraryAsync.mockRejectedValueOnce(new Error('disk full'));
  await expect(autoSavePhoto('file:///a.jpg')).resolves.toBeUndefined();
});

/* eslint-env jest */
import { cropPhoto, pickPhoto, resumeProfilePhoto, sendProfilePhoto } from '../profilePhoto';

const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
  removeItem: jest.fn(async (key) => { delete mockStore[key]; }),
}));
const mockAuth = { currentUser: { uid: 'u1' } };
jest.mock('@react-native-firebase/auth', () => () => mockAuth);
const mockPut = jest.fn(async () => {});
const mockRef = jest.fn(() => ({ putFile: mockPut, getDownloadURL: async () => 'https://x.test/p.jpg' }));
jest.mock('@react-native-firebase/storage', () => () => ({ ref: mockRef }));
jest.mock('@/lib/api', () => ({ updateUserProfile: jest.fn(async (_uid, patch) => patch) }));
jest.mock('@/lib/globalToast', () => ({ showGlobalToast: jest.fn() }));
jest.mock('expo-file-system', () => ({
  documentDirectory: 'file:///docs/',
  EncodingType: { Base64: 'base64' },
  moveAsync: jest.fn(async () => {}),
  writeAsStringAsync: jest.fn(async () => {}),
  getInfoAsync: jest.fn(async () => ({ exists: true })),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: jest.fn(async () => ({ uri: 'file:///cache/out.jpg' })),
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///big.png', width: 3024, height: 4032 }] })),
  launchCameraAsync: jest.fn(),
}));

const FileSystem = require('expo-file-system');
const { manipulateAsync } = require('expo-image-manipulator');
const Picker = require('expo-image-picker');
const { updateUserProfile } = require('@/lib/api');
const { showGlobalToast } = require('@/lib/globalToast');
const KEY = 'profile_photo_pending_v1:u1';

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Object.keys(mockStore).forEach((key) => delete mockStore[key]);
  mockAuth.currentUser = { uid: 'u1' };
});
afterEach(() => jest.useRealTimers());

describe('pickPhoto', () => {
  it('opens the library without asking for a permission', async () => {
    expect(await pickPhoto('library')).toEqual({ status: 'picked', photo: { uri: 'file:///big.png', width: 3024, height: 4032 } });
    expect(Picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
    expect(Picker.launchImageLibraryAsync.mock.calls[0][0].allowsEditing).toBeUndefined();
  });
  it('reports a refused camera, a camera that fails, and a cancel', async () => {
    Picker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false });
    expect(await pickPhoto('camera')).toEqual({ status: 'denied' });
    expect(Picker.launchCameraAsync).not.toHaveBeenCalled();
    Picker.launchCameraAsync.mockRejectedValueOnce(new Error('no camera'));
    expect(await pickPhoto('camera')).toEqual({ status: 'failed' });
    Picker.launchImageLibraryAsync.mockResolvedValueOnce({ canceled: true });
    expect(await pickPhoto('library')).toEqual({ status: 'canceled' });
  });
});

describe('cropPhoto', () => {
  it('makes a JPEG of 400 px, but never enlarges a small one', async () => {
    const rect = { originX: 0, originY: 500, width: 3000, height: 3000 };
    const uri = await cropPhoto('u1', { uri: 'file:///big.png' }, rect);
    expect(manipulateAsync).toHaveBeenCalledWith('file:///big.png', [{ crop: rect }, { resize: { width: 400, height: 400 } }], { compress: 0.85, format: 'jpeg', base64: false });
    expect(uri).toMatch(/^file:\/\/\/docs\/profile_u1_\d+\.jpg$/);
    await cropPhoto('u1', { uri: 'a' }, { ...rect, width: 200, height: 200 });
    expect(manipulateAsync.mock.calls[1][1][1]).toEqual({ resize: { width: 200, height: 200 } });
  });
  it('draws the effect into the cropped photo, which is compressed only once', async () => {
    manipulateAsync.mockResolvedValueOnce({ uri: 'file:///cache/out.jpg', base64: 'PLAIN' });
    const bake = jest.fn(async () => 'WARM');
    const uri = await cropPhoto('u1', { uri: 'a' }, { originX: 0, originY: 0, width: 900, height: 900 }, bake);
    expect(manipulateAsync.mock.calls[0][2]).toEqual({ compress: 1, format: 'jpeg', base64: true });
    expect(bake).toHaveBeenCalledWith('PLAIN', 0.85);
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(uri, 'WARM', { encoding: 'base64' });
    expect(FileSystem.moveAsync).not.toHaveBeenCalled();
  });
});

describe('sendProfilePhoto', () => {
  const send = async (uri, onSaved) => {
    const result = sendProfilePhoto('u1', uri, onSaved);
    await jest.advanceTimersByTimeAsync(20000);
    return result;
  };

  it('uploads, saves the link, and forgets the pending copy', async () => {
    const onSaved = jest.fn();
    expect(await send('file:///docs/a.jpg', onSaved)).toBe(true);
    expect(mockRef.mock.calls[0][0]).toMatch(/^profile_photos\/profile_u1_\d+_photo\.jpg$/);
    expect(updateUserProfile).toHaveBeenCalledWith('u1', { photo_url: 'https://x.test/p.jpg' });
    expect(onSaved).toHaveBeenCalledWith({ photo_url: 'https://x.test/p.jpg' });
    expect(mockStore[KEY]).toBeUndefined();
  });

  it('tries again without uploading twice', async () => {
    mockPut.mockRejectedValueOnce(new Error('offline'));
    updateUserProfile.mockResolvedValueOnce(null);
    expect(await send('file:///docs/a.jpg')).toBe(true);
    expect(mockPut).toHaveBeenCalledTimes(2);
    expect(updateUserProfile).toHaveBeenCalledTimes(2);
  });

  it('lets a newer photo win', async () => {
    let finishFirst;
    mockPut.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }));
    const onFirst = jest.fn();
    const first = sendProfilePhoto('u1', 'file:///docs/a.jpg', onFirst);
    await jest.advanceTimersByTimeAsync(0);
    await send('file:///docs/b.jpg');
    finishFirst();
    expect(await first).toBe(false);
    expect(onFirst).not.toHaveBeenCalled();
    expect(updateUserProfile).toHaveBeenCalledTimes(1);
  });

  it('saves nothing once someone else is signed in', async () => {
    mockPut.mockImplementationOnce(async () => { mockAuth.currentUser = { uid: 'u2' }; });
    expect(await send('file:///docs/a.jpg')).toBe(false);
    expect(updateUserProfile).not.toHaveBeenCalled();
  });
});

describe('resumeProfilePhoto', () => {
  const resume = async () => {
    const result = resumeProfilePhoto('u1', jest.fn());
    await jest.advanceTimersByTimeAsync(20000);
    await result;
  };
  it('does nothing without a photo waiting, or when its file is gone', async () => {
    await resume();
    mockStore[KEY] = 'file:///old/docs/a.jpg';
    FileSystem.getInfoAsync.mockResolvedValueOnce({ exists: false });
    await resume();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockStore[KEY]).toBeUndefined();
  });
  it('finds the file after an app update moved the folder, and offers a retry if it fails again', async () => {
    mockStore[KEY] = 'file:///old/docs/a.jpg';
    mockPut.mockRejectedValue(new Error('offline'));
    await resume();
    expect(mockPut.mock.calls[0][0]).toBe('file:///docs/a.jpg');
    expect(showGlobalToast).toHaveBeenCalledWith('Your photo didn’t upload. Tap to retry.', expect.any(Number), expect.any(Function));
    mockPut.mockResolvedValue();
    showGlobalToast.mock.calls[0][2]();
    await jest.advanceTimersByTimeAsync(20000);
    expect(mockStore[KEY]).toBeUndefined();
  });
});

const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
  removeItem: jest.fn(async (key) => { delete mockStore[key]; }),
}));
jest.mock('@react-native-firebase/auth', () => () => ({ currentUser: { uid: 'me' } }));
jest.mock('@/lib/api', () => ({ updateUserProfile: jest.fn() }));

const { updateUserProfile } = require('@/lib/api');
const { forgetPendingName, resumeProfileName, saveProfileName } = require('../profileName');

const KEY = 'profile_name_pending_v1:me';

beforeEach(async () => {
  jest.useFakeTimers();
  updateUserProfile.mockReset();
  await forgetPendingName('me');
});
afterEach(() => jest.useRealTimers());

it('forgets the name once the server has it', async () => {
  updateUserProfile.mockResolvedValue({});
  expect(await saveProfileName('me', 'Juno')).toBe(true);
  expect(mockStore[KEY]).toBeUndefined();
});

it('keeps a name that couldn’t be saved, and saves it at the next launch', async () => {
  updateUserProfile.mockResolvedValue(null);
  const saving = saveProfileName('me', 'Juno');
  await jest.advanceTimersByTimeAsync(11000);
  expect(await saving).toBe(false);
  expect(mockStore[KEY]).toBe('Juno');

  jest.resetModules();
  const relaunched = require('../profileName');
  const api = require('@/lib/api');
  api.updateUserProfile.mockResolvedValue({});
  const onSaved = jest.fn();
  await relaunched.resumeProfileName('me', onSaved);
  expect(api.updateUserProfile).toHaveBeenCalledWith('me', { display_name: 'Juno' });
  expect(onSaved).toHaveBeenCalledWith({ display_name: 'Juno' });
  expect(mockStore[KEY]).toBeUndefined();
});

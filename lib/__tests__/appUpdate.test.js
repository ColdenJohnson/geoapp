/* eslint-env jest */
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('react-native-device-info', () => ({ getVersion: jest.fn(() => '1.3.5') }));

const AsyncStorage = require('@react-native-async-storage/async-storage');
const DeviceInfo = require('react-native-device-info');
const {
  SNOOZE_MS,
  checkForUpdate,
  compareVersions,
  dismissUpdatePrompt,
  fetchStoreVersion,
  shouldPrompt,
} = require('../appUpdate');

const NOW = 1_800_000_000_000;
const lookup = (version) => Promise.resolve({ ok: true, json: () => Promise.resolve({ results: [{ version }] }) });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn(() => lookup('1.4.0'));
});

describe('compareVersions', () => {
  it('compares numerically, not lexically', () => {
    expect(compareVersions('1.10.0', '1.9.2')).toBe(1);
    expect(compareVersions('1.9.2', '1.10.0')).toBe(-1);
    expect(compareVersions('2.0', '1.99.99')).toBe(1);
  });
  it('treats missing parts as zero', () => {
    expect(compareVersions('1.3', '1.3.0')).toBe(0);
    expect(compareVersions('1.3.1', '1.3')).toBe(1);
  });
});

describe('shouldPrompt', () => {
  const base = { installedVersion: '1.3.5', now: NOW, dismissal: null };
  it('prompts when the store is newer', () => {
    expect(shouldPrompt({ ...base, storeVersion: '1.4.0' })).toBe(true);
  });
  it('does not prompt for the same version', () => {
    expect(shouldPrompt({ ...base, storeVersion: '1.3.5' })).toBe(false);
  });
  it('does not prompt when installed is newer (TestFlight/dev)', () => {
    expect(shouldPrompt({ ...base, storeVersion: '1.3.4' })).toBe(false);
  });
  it('does not prompt when this version was dismissed recently', () => {
    const dismissal = { version: '1.4.0', dismissedAt: NOW - 60_000 };
    expect(shouldPrompt({ ...base, storeVersion: '1.4.0', dismissal })).toBe(false);
  });
  it('prompts again once the snooze has passed', () => {
    const dismissal = { version: '1.4.0', dismissedAt: NOW - SNOOZE_MS - 1 };
    expect(shouldPrompt({ ...base, storeVersion: '1.4.0', dismissal })).toBe(true);
  });
  it('prompts right away for a newer version after a dismissal', () => {
    const dismissal = { version: '1.4.0', dismissedAt: NOW - 60_000 };
    expect(shouldPrompt({ ...base, storeVersion: '1.4.1', dismissal })).toBe(true);
  });
  it('handles missing versions', () => {
    expect(shouldPrompt({ ...base, storeVersion: null })).toBe(false);
  });
});

describe('fetchStoreVersion', () => {
  it('reads the version from the lookup with a cache-busting param', async () => {
    await expect(fetchStoreVersion()).resolves.toBe('1.4.0');
    expect(global.fetch.mock.calls[0][0]).toMatch(/lookup\?bundleId=com\.coldenjohnson\.geode&_=\d+/);
  });
  it('fails silently on network errors, bad status and empty results', async () => {
    global.fetch.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    await expect(fetchStoreVersion()).resolves.toBeNull();
    global.fetch.mockImplementationOnce(() => Promise.resolve({ ok: false }));
    await expect(fetchStoreVersion()).resolves.toBeNull();
    global.fetch.mockImplementationOnce(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ results: [] }) }));
    await expect(fetchStoreVersion()).resolves.toBeNull();
  });
  it('aborts after the timeout', async () => {
    jest.useFakeTimers();
    global.fetch.mockImplementationOnce((url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const pending = fetchStoreVersion();
    jest.advanceTimersByTime(8000);
    await expect(pending).resolves.toBeNull();
    jest.useRealTimers();
  });
});

describe('checkForUpdate', () => {
  it('returns the store version when an update is due', async () => {
    await expect(checkForUpdate(NOW)).resolves.toBe('1.4.0');
  });
  it('respects a stored recent dismissal', async () => {
    AsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify({ version: '1.4.0', dismissedAt: NOW - 1000 }));
    await expect(checkForUpdate(NOW)).resolves.toBeNull();
  });
  it('returns null when installed is ahead of the store', async () => {
    DeviceInfo.getVersion.mockReturnValueOnce('1.5.0');
    await expect(checkForUpdate(NOW)).resolves.toBeNull();
  });
  it('returns null when the lookup fails', async () => {
    global.fetch.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    await expect(checkForUpdate(NOW)).resolves.toBeNull();
  });
});

it('dismissUpdatePrompt persists the version and time', async () => {
  await dismissUpdatePrompt('1.4.0', NOW);
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(
    'app_update_prompt_v1',
    JSON.stringify({ version: '1.4.0', dismissedAt: NOW }),
  );
});

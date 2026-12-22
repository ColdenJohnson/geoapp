/* eslint-env jest */
// Quiet location prompt: only after ~7 days and ~10 photos, once per user, only on the Quests tab.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { AppState } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { usePathname } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';

import {
  CALM_DELAY_MS,
  MIN_ACCOUNT_AGE_MS,
  MIN_PHOTO_COUNT,
  PROMPT_PATHNAME,
  maybePromptForLocation,
  readPhotoLocation,
  useLocationPrompt,
} from '@/lib/locationConsent';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const OLD_ACCOUNT = new Date(NOW - MIN_ACCOUNT_AGE_MS - 1000).toISOString();
const due = (overrides = {}) => ({
  uid: 'u1',
  createdAt: OLD_ACCOUNT,
  photoCount: MIN_PHOTO_COUNT,
  pathname: PROMPT_PATHNAME,
  now: NOW,
  ...overrides,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
  Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
});

describe('maybePromptForLocation', () => {
  it('prompts once when the account is old enough and has enough photos', async () => {
    await expect(maybePromptForLocation(due())).resolves.toBe(true);
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('does not prompt before 7 days', async () => {
    const young = new Date(NOW - MIN_ACCOUNT_AGE_MS + 60 * 60 * 1000).toISOString();
    await expect(maybePromptForLocation(due({ createdAt: young }))).resolves.toBe(false);
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does not prompt before 10 photos', async () => {
    await expect(maybePromptForLocation(due({ photoCount: MIN_PHOTO_COUNT - 1 }))).resolves.toBe(false);
    await expect(maybePromptForLocation(due({ photoCount: undefined }))).resolves.toBe(false);
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('never prompts again after it has been shown, whatever the answer', async () => {
    Location.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: false });
    await maybePromptForLocation(due());
    // Even if the OS status somehow reads as undetermined again, the persisted flag wins.
    await expect(maybePromptForLocation(due({ now: NOW + 30 * MIN_ACCOUNT_AGE_MS }))).resolves.toBe(false);
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem('location_prompt_shown_v1:u1')).toBeTruthy();
  });

  it('is tracked per user', async () => {
    await maybePromptForLocation(due());
    await expect(maybePromptForLocation(due({ uid: 'u2' }))).resolves.toBe(true);
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(2);
  });

  it.each(['/quick_capture', '/vote_now', '/upload', '/enter_message', '/', '/profile', undefined])(
    'never prompts on %s',
    async (pathname) => {
      await expect(maybePromptForLocation(due({ pathname }))).resolves.toBe(false);
      expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    }
  );

  it('does not prompt when not calm, and can still prompt later', async () => {
    await expect(maybePromptForLocation(due({ isCalm: () => false }))).resolves.toBe(false);
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    await expect(maybePromptForLocation(due())).resolves.toBe(true);
  });

  it('does not show a dialog if the OS already has an answer, and stops checking', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted', canAskAgain: true });
    await expect(maybePromptForLocation(due())).resolves.toBe(false);
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    await expect(maybePromptForLocation(due())).resolves.toBe(false);
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('without a profile createdAt, counts 7 days from when this device first saw the uid', async () => {
    await expect(maybePromptForLocation(due({ createdAt: null }))).resolves.toBe(false);
    await expect(maybePromptForLocation(due({ createdAt: null, now: NOW + MIN_ACCOUNT_AGE_MS - 1000 }))).resolves.toBe(false);
    await expect(maybePromptForLocation(due({ createdAt: null, now: NOW + MIN_ACCOUNT_AGE_MS }))).resolves.toBe(true);
  });
});

describe('useLocationPrompt', () => {
  function Probe(props) {
    useLocationPrompt(props);
    return null;
  }
  // The hook uses the real clock, so use an account that is old by any measure.
  const ready = { uid: 'u1', createdAt: '2020-01-01T00:00:00Z', photoCount: 12 };

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    usePathname.mockReturnValue(PROMPT_PATHNAME);
    useIsFocused.mockReturnValue(true);
    AppState.currentState = 'active';
  });
  afterEach(() => {
    jest.useRealTimers();
    usePathname.mockReturnValue('/');
  });

  async function flush(ms = CALM_DELAY_MS) {
    await act(async () => {
      jest.advanceTimersByTime(ms);
      for (let i = 0; i < 10; i += 1) await new Promise((r) => setImmediate(r));
    });
  }

  it('prompts after a calm delay on the focused Quests tab', async () => {
    render(<Probe {...ready} />);
    await flush(CALM_DELAY_MS - 100);
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    await flush(100);
    expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('does nothing while blocked, unfocused, or on another route', async () => {
    const view = render(<Probe {...ready} blocked />);
    await flush();
    useIsFocused.mockReturnValue(false);
    view.rerender(<Probe {...ready} />);
    await flush();
    useIsFocused.mockReturnValue(true);
    usePathname.mockReturnValue('/vote_now');
    view.rerender(<Probe {...ready} />);
    await flush();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('readPhotoLocation', () => {
  it('returns the last known position when permission is granted', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getLastKnownPositionAsync.mockResolvedValue({ coords: { latitude: 31.2, longitude: 121.4, accuracy: 15 } });
    await expect(readPhotoLocation()).resolves.toEqual({ latitude: 31.2, longitude: 121.4, accuracy: 15 });
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('falls back to a current fix when there is no last known position', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getLastKnownPositionAsync.mockResolvedValue(null);
    Location.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 1, longitude: 2 } });
    await expect(readPhotoLocation()).resolves.toEqual({ latitude: 1, longitude: 2, accuracy: null });
  });

  it('returns null without permission and never prompts', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    await expect(readPhotoLocation()).resolves.toBeNull();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
  });
});

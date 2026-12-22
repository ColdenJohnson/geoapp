/* eslint-env jest */
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { __resetHapticsForTests } from '@/lib/haptics';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('react-native-device-info', () => ({ getVersion: jest.fn(() => '1.3.5') }));
jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({ surface: '#111', border: '#222', text: '#fff', textMuted: '#aaa', primary: '#f00', primaryTextOn: '#fff' }),
}));

// jest.setup.js's expo-router mock has no usePathname; add one we can steer.
const mockPathname = { current: '/' };
require('expo-router').usePathname = () => mockPathname.current;

const AsyncStorage = require('@react-native-async-storage/async-storage');
const UpdatePrompt = require('../UpdatePrompt').default;

async function renderAndCheck(props) {
  const utils = render(<UpdatePrompt {...props} />);
  await act(async () => {
    jest.advanceTimersByTime(4000);
  });
  return utils;
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetHapticsForTests();
  jest.useFakeTimers();
  mockPathname.current = '/';
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ results: [{ version: '1.4.0' }] }) }));
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
});

afterEach(() => jest.useRealTimers());

it('checks after a startup delay, not immediately', async () => {
  render(<UpdatePrompt />);
  expect(global.fetch).not.toHaveBeenCalled();
  await act(async () => {
    jest.advanceTimersByTime(4000);
  });
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

it('Update opens the App Store app and records the dismissal', async () => {
  const { getByText, queryByText } = await renderAndCheck();
  expect(getByText('A new version of SideQuest is ready')).toBeTruthy();
  fireEvent.press(getByText('Update'));
  expect(Haptics.impactAsync).toHaveBeenCalled();
  expect(Linking.openURL).toHaveBeenCalledWith('itms-apps://apps.apple.com/app/id6753264647');
  expect(AsyncStorage.setItem).toHaveBeenCalledWith('app_update_prompt_v1', expect.stringContaining('"version":"1.4.0"'));
  expect(queryByText('Update')).toBeNull();
});

it('Later hides the prompt and persists the dismissal', async () => {
  const { getByText, queryByText } = await renderAndCheck();
  fireEvent.press(getByText('Later'));
  // The pressed highlight shows briefly before the prompt closes.
  expect(getByText('Later')).toBeTruthy();
  expect(Haptics.selectionAsync).toHaveBeenCalled();
  await act(async () => {
    jest.advanceTimersByTime(200);
  });
  expect(Linking.openURL).not.toHaveBeenCalled();
  expect(AsyncStorage.setItem).toHaveBeenCalledWith('app_update_prompt_v1', expect.stringContaining('"version":"1.4.0"'));
  expect(queryByText('Later')).toBeNull();
});

it('stays hidden when the store is not newer', async () => {
  global.fetch.mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ results: [{ version: '1.3.5' }] }) }));
  const { queryByText } = await renderAndCheck();
  expect(queryByText('Update')).toBeNull();
});

it('stays hidden when the lookup fails', async () => {
  global.fetch.mockImplementation(() => Promise.reject(new Error('offline')));
  const { queryByText } = await renderAndCheck();
  expect(queryByText('Update')).toBeNull();
});

it('waits while disabled or over /vote_now, then shows', async () => {
  mockPathname.current = '/vote_now';
  const { queryByText, rerender } = await renderAndCheck();
  expect(queryByText('Update')).toBeNull();
  mockPathname.current = '/';
  rerender(<UpdatePrompt enabled={false} />);
  expect(queryByText('Update')).toBeNull();
  rerender(<UpdatePrompt enabled />);
  expect(queryByText('Update')).toBeTruthy();
});

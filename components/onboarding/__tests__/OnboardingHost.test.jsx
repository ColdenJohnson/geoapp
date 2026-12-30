/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import OnboardingHost from '../OnboardingHost';

let mockState;
const mockControls = {
  flow: { get: jest.fn(), set: jest.fn() },
  advance: jest.fn(),
  goBack: jest.fn(),
  reportView: jest.fn(),
  reportsOwnView: (id) => id === 'add_friends',
  whoElse: null,
};
jest.mock('@/hooks/useOnboarding', () => ({ useOnboarding: () => mockState, useOnboardingControls: () => mockControls }));
jest.mock('@/lib/onboarding/brightness', () => ({ raiseBrightness: jest.fn(), restoreBrightness: jest.fn() }));
jest.mock('@/components/onboarding/auth/filmSound', () => ({ closeFilm: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));
jest.mock('../DevPanel', () => ({ __esModule: true, default: () => null }));
jest.mock('../ResolvingGate', () => {
  const { Text } = require('react-native');
  return () => <Text>resolving gate</Text>;
});
jest.mock('../../firstQuest/FirstQuestGuide', () => {
  const { Text } = require('react-native');
  return () => <Text>guide</Text>;
});
jest.mock('../steps', () => {
  const { Text } = require('react-native');
  const step = (id) => function Step({ active, onNext, onBack }) {
    return <Text onPress={() => onNext('x')} onLongPress={onBack}>{`${id} ${active}`}</Text>;
  };
  return Object.fromEntries(['notif', 'video', 'login', 'number', 'code', 'handle', 'name', 'invite', 'add_friends'].map((id) => [id, step(id)]));
});
const { closeFilm } = require('@/components/onboarding/auth/filmSound');
const { raiseBrightness, restoreBrightness } = require('@/lib/onboarding/brightness');

const hidden = { includeHiddenElements: true };
const view = async (phase, step) => {
  mockState = { phase, step };
  render(<OnboardingHost />);
  await act(async () => {});
};
const move = async (phase, step, ms = 0) => {
  mockState = { phase, step };
  screen.rerender(<OnboardingHost />);
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

it('draws nothing for existing users', async () => {
  await view('off', null);
  expect(screen.toJSON()).toBeNull();
});

it('preloads the video under the notification card, then plays it', async () => {
  await view('pre', 'notif');
  expect(screen.getByText('notif true')).toBeTruthy();
  expect(screen.getByText('video false', hidden)).toBeTruthy();
  expect(mockControls.reportView.mock.calls).toEqual([['notif', undefined]]); // the preloaded step isn't "viewed"
  expect(raiseBrightness).not.toHaveBeenCalled();
  await move('pre', 'video', 299);
  expect(screen.getByText('video true')).toBeTruthy();
  expect(screen.queryByText(/^notif/, hidden)).toBeNull();
  expect(mockControls.reportView).toHaveBeenLastCalledWith('video', { variant: 'wall-5' });
});

it('keeps full brightness from the video to the login page, and restores it on the number sheet and in the app', async () => {
  await view('pre', 'video');
  await move('pre', 'login');
  expect(raiseBrightness).toHaveBeenCalledTimes(1);
  expect(restoreBrightness).not.toHaveBeenCalled();
  await move('pre', 'number');
  expect(restoreBrightness).toHaveBeenCalledTimes(1);
});

it('cuts from the video to the login page, and slides the number over it', async () => {
  await view('pre', 'video');
  await move('pre', 'login');
  expect(screen.getByText('login true')).toBeTruthy();
  fireEvent.press(screen.getByText('login true'));
  await move('pre', 'number');
  expect(screen.getByText('number true')).toBeTruthy();
  expect(screen.getByText('login false', hidden)).toBeTruthy();
  fireEvent(screen.getByText('number true'), 'longPress');
  expect(mockControls.goBack).toHaveBeenCalledWith('number');
  await move('pre', 'login', 400);
  fireEvent.press(screen.getByText('login true')); // back on it: it counts again
  expect(mockControls.advance).toHaveBeenCalledTimes(2);
});

it('keeps the film on top for a moment, so the login page never starts on an empty frame', async () => {
  await view('pre', 'video');
  await move('pre', 'login', 100);
  expect(screen.getByText('video false', hidden)).toBeTruthy();
  expect(screen.getByText('login true')).toBeTruthy();
  await move('pre', 'login', 100);
  expect(screen.queryByText(/^video/, hidden)).toBeNull();
});

it('lets the film’s music go on until the login is done', async () => {
  await view('pre', 'notif');
  for (const step of ['video', 'login', 'number', 'code', 'number', 'login']) await move('pre', step, 400);
  expect(closeFilm).not.toHaveBeenCalled();
  await move('resolving', null);
  expect(closeFilm).toHaveBeenCalledTimes(1);
});

it('lets a step finish only once, and tells it when it is leaving', async () => {
  await view('post', 'handle');
  fireEvent.press(screen.getByText('handle true'));
  fireEvent.press(screen.getByText('handle true'));
  expect(mockControls.advance.mock.calls).toEqual([['handle', 'x', undefined]]);
  await move('post', 'name', 100);
  expect(screen.getByText('handle false', hidden)).toBeTruthy();
  await move('post', 'name', 200);
  expect(screen.getByText('name true')).toBeTruthy();
});

it('gives the accepted code a moment, and goes straight on if the profile was quick', async () => {
  await view('pre', 'code');
  await move('resolving', null, 300);
  expect(screen.getByText('code true')).toBeTruthy();
  await move('post', 'handle', 1100);
  expect(screen.getByText('handle true')).toBeTruthy();
  expect(screen.queryByText('resolving gate')).toBeNull();
});

it('leaves "viewed" to the steps that report what they show, but never loses it', async () => {
  await view('post', 'add_friends');
  expect(mockControls.reportView).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('add_friends true'));
  expect(mockControls.reportView).toHaveBeenCalledWith('add_friends', undefined);
});

it('fades away into the guide', async () => {
  await view('post', 'invite');
  await move('guide', 'first_quest', 400);
  expect(screen.queryByText(/^invite/, hidden)).toBeNull();
  expect(screen.getByText('guide')).toBeTruthy();
});

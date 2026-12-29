/* eslint-env jest */
// The hold-then-swipe vote: what is on screen between letting go and the next pair at rest.
import React from 'react';
import { act, render } from '@testing-library/react-native';

jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({
    canvas: '#000', surface: '#111', surfaceRaised: '#222', chip: '#333', text: '#fff', textMuted: '#aaa',
    accent: '#f00', overlay: '#0008', scrim: '#0008', accentTextOn: '#fff',
  }),
}));
jest.mock('@/lib/haptics', () => ({ primary: jest.fn(), tap: jest.fn() }));

// Gestures are captured so a test can drive them: [split pan, left thumb, right thumb] of the latest render.
const mockGestures = [];
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }) => children,
  Gesture: {
    Pan: () => {
      const handlers = {};
      const gesture = new Proxy({}, { get: (_t, name) => (arg) => { handlers[name] = arg; return gesture; } });
      mockGestures.push(handlers);
      return gesture;
    },
  },
}));

// Animations end, and UI-thread work runs, only when the test says so.
const mockTimings = [];
const mockUi = [];
jest.mock('react-native-reanimated', () => {
  const { useRef } = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: (component) => component },
    useSharedValue: (value) => useRef({ value }).current,
    useAnimatedStyle: (fn) => fn(),
    withSpring: (value) => value,
    withTiming: (value, _config, done) => { if (done) mockTimings.push(done); return value; },
    runOnJS: (fn) => fn,
    runOnUI: (fn) => () => mockUi.push(fn),
  };
});

const DuelDeck = require('../DuelDeck').default;

const pair = (a, b) => [a, b].map((id) => ({ _id: id, file_url: `f/${id}`, message: 'Coffee art' }));
const swipe = (index, x) => {
  const hold = mockGestures.slice(-3)[index + 1];
  hold.onStart();
  hold.onUpdate({ translationX: x, translationY: 0 });
  hold.onEnd({ translationX: x, translationY: 0 }, true);
  hold.onFinalize();
};
const opacity = (node) => [node.props.style].flat(Infinity).reduce((last, s) => s?.opacity ?? last, undefined);

let screen;
let onVote;
beforeEach(() => {
  mockGestures.length = 0;
  mockTimings.length = 0;
  mockUi.length = 0;
  globalThis.requestAnimationFrame = (fn) => fn();
  onVote = jest.fn(() => screen.rerender(<DuelDeck pair={pair('c', 'd')} onVote={onVote} />));
  screen = render(<DuelDeck pair={pair('a', 'b')} onVote={onVote} />);
});

const cover = () => screen.queryByTestId('duel-cover', { includeHiddenElements: true });

it.each([[0, 120], [1, -120]])('hold thumb %i and swipe: the next pair waits hidden, then covers the swap until it has settled', (index, x) => {
  act(() => swipe(index, x));
  expect(onVote).toHaveBeenCalledTimes(1);
  expect(onVote.mock.calls[0][0]).toBe(index);
  expect(opacity(cover())).toBe(0);
  expect(opacity(screen.getByTestId(`duel-chosen-${index}`))).toBe(1); // the check doesn't blink on release

  act(() => mockTimings.pop()(true));
  expect(opacity(cover())).toBe(1);
  act(() => mockUi.splice(0).forEach((fn) => fn()));
  expect(cover()).toBeNull();
  expect(opacity(screen.getByTestId(`duel-chosen-${index}`))).toBe(0);
});

it('a cancelled hold-swipe votes for nothing', () => {
  act(() => swipe(0, 30));
  expect(onVote).not.toHaveBeenCalled();
  expect(cover()).toBeNull();
});

it('a normal swipe votes without the cover', () => {
  const pan = mockGestures.slice(-3)[0];
  act(() => {
    pan.onStart();
    pan.onUpdate({ translationX: 200 });
    pan.onEnd({ translationX: 200, velocityX: 0 });
    pan.onFinalize({}, true);
  });
  expect(onVote).toHaveBeenCalledTimes(1);
  expect(cover()).toBeNull();
  act(() => mockTimings.pop()(true));
  expect(cover()).toBeNull();
});

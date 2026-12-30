/* eslint-env jest */
// Pinch, zoom buttons and resets on the camera stage. Reanimated is replaced by a small stand-in whose
// shared values persist and re-render, so the zoom that reaches the (mocked) camera can be checked.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const mock = require('react-native-reanimated/mock');
  return {
    ...mock,
    runOnJS: (fn) => fn,
    useSharedValue: (initial) => {
      const [, render] = React.useReducer((n) => n + 1, 0);
      const ref = React.useRef(null);
      if (!ref.current) {
        let current = initial;
        ref.current = {
          get value() { return current; },
          set value(next) { if (next !== current) { current = next; render(); } },
        };
      }
      return ref.current;
    },
    useAnimatedReaction: (prepare, react) => {
      const previous = React.useRef(null);
      React.useEffect(() => {
        const current = prepare();
        react(current, previous.current);
        previous.current = current;
      });
    },
  };
});

const { __mocks__: camera, useCameraDevice } = require('react-native-vision-camera');
const { useIsFocused } = require('@react-navigation/native');

// The numbers a real iPhone with an ultra-wide reports.
const back = { ...camera.devices.back, minZoom: 1, neutralZoom: 2, maxZoom: 123.75 };
const nativeZoom = () => camera.getLastCameraProps().animatedProps.zoom;

function pinch(...scales) {
  act(() => {
    fireGestureHandler(getByGestureTestId('camera-pinch'), [
      { state: State.BEGAN, scale: 1 },
      { state: State.ACTIVE, scale: 1 },
      ...scales.map((scale) => ({ scale })),
      { state: State.END, scale: scales[scales.length - 1] },
    ]);
  });
}

// Gesture Handler applies a changed gesture (new limits, enabled) in a microtask.
const settle = () => act(async () => {});

describe('camera zoom on the stage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useIsFocused.mockReturnValue(true);
    useCameraDevice.mockImplementation((position) => (position === 'front' ? camera.devices.front : back));
  });

  it('starts on the normal lens and steps to 0.5x and 2x', () => {
    const { getByTestId } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    expect(nativeZoom()).toBe(2);
    fireEvent.press(getByTestId('camera-zoom-0.5'));
    expect(nativeZoom()).toBe(1);
    fireEvent.press(getByTestId('camera-zoom-2'));
    expect(nativeZoom()).toBe(4);
  });

  it('pinches on from the chosen step, shows the zoom and stops at the limits', () => {
    const { getByTestId, getByText } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    fireEvent.press(getByTestId('camera-zoom-2'));
    pinch(1.1, 1.2);
    expect(nativeZoom()).toBeCloseTo(4.8);
    expect(getByText('2.4x')).toBeTruthy();
    pinch(3, 9);
    expect(nativeZoom()).toBe(16);
    expect(getByText('8x')).toBeTruthy();
    pinch(0.1, 0.01);
    expect(nativeZoom()).toBe(1);
    expect(getByText('0.5x')).toBeTruthy();
  });

  it('goes back to normal on a flip, in both directions', async () => {
    const { getByTestId, queryByTestId } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    pinch(3);
    fireEvent.press(getByTestId('camera-flip'));
    await settle();
    expect(camera.getLastCameraProps().device.position).toBe('front');
    expect(nativeZoom()).toBe(1);
    expect(queryByTestId('camera-zoom-0.5')).toBeNull();
    pinch(9);
    expect(nativeZoom()).toBe(4);
    fireEvent.press(getByTestId('camera-flip'));
    expect(nativeZoom()).toBe(2);
  });

  it('goes back to normal when the camera is left', () => {
    const props = { onPhotoCaptured: jest.fn() };
    const { rerender } = render(<ChallengeCameraStage {...props} />);
    pinch(3);
    useIsFocused.mockReturnValue(false);
    rerender(<ChallengeCameraStage {...props} />);
    expect(nativeZoom()).toBe(2);
  });

  it('keeps the zoom for the photo and ignores pinches while it is taken', async () => {
    let finish;
    camera.takePhotoMock.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const onPhotoCaptured = jest.fn();
    const { getByTestId } = render(<ChallengeCameraStage onPhotoCaptured={onPhotoCaptured} />);
    pinch(3);
    fireEvent.press(getByTestId('camera-shutter'));
    await settle();
    expect(getByGestureTestId('camera-pinch').config.enabled).toBe(false);
    expect(nativeZoom()).toBe(6);
    await act(async () => { finish({ path: '/tmp/photo.jpg' }); });
    expect(onPhotoCaptured).toHaveBeenCalledWith('file:///tmp/photo.jpg');
    expect(getByGestureTestId('camera-pinch').config.enabled).toBe(true);
  });
});

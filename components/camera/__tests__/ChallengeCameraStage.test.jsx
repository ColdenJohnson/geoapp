/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';

const cameraModule = require('react-native-vision-camera');
const Haptics = require('expo-haptics');
const { __resetHapticsForTests } = require('@/lib/haptics');
const { VolumeManager } = require('react-native-volume-manager');

describe('ChallengeCameraStage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('selects a native 4:3 capture format while keeping the preview high quality', () => {
    render(
      <ChallengeCameraStage
        onPhotoCaptured={jest.fn()}
      />
    );

    expect(cameraModule.useCameraFormat).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mock-back-camera' }),
      [
        { photoAspectRatio: 4 / 3 },
        { photoResolution: 'max' },
        { videoResolution: 'max' },
      ]
    );
    expect(cameraModule.__mocks__.getLastCameraProps().format).toEqual(cameraModule.__mocks__.mockFormat);
  });

  it('fires the primary haptic on the shutter', async () => {
    __resetHapticsForTests();
    const utils = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
    fireEvent.press(utils.getByTestId('camera-shutter'));
    expect(Haptics.impactAsync).toHaveBeenCalledWith('medium');
  });

  it('fires the primary haptic for the volume-button shutter too', async () => {
    __resetHapticsForTests();
    render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
    const calls = VolumeManager.addVolumeListener.mock.calls;
    // Presses right after the camera parks the volume are ignored; step past that window.
    const realNow = Date.now();
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(realNow + 5000);
    act(() => { calls[calls.length - 1][0]({ volume: 0.75 }); });
    nowSpy.mockRestore();
    expect(Haptics.impactAsync).toHaveBeenCalledWith('medium');
  });
});

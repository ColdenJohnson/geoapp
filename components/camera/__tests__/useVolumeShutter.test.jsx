/* eslint-env jest */
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { VolumeManager } from 'react-native-volume-manager';
import { useIsFocused } from '@react-navigation/native';

import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { MID_VOLUME } from '@/components/camera/useVolumeShutter';

const cameraModule = require('react-native-vision-camera');

// The mock Camera's mount-time onInitialized races the stage's own reset, so mark it ready explicitly.
async function markCameraReady() {
  await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
}

function latestVolumeListener() {
  const calls = VolumeManager.addVolumeListener.mock.calls;
  return calls[calls.length - 1][0];
}

describe('volume-button shutter', () => {
  let nowSpy;
  let now;

  beforeEach(() => {
    jest.clearAllMocks();
    useIsFocused.mockReturnValue(true);
    VolumeManager.getVolume.mockResolvedValue({ volume: 1 });
    now = 10_000;
    nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    nowSpy.mockRestore();
  });

  it('parks the volume mid-way while mounted and restores it on unmount', async () => {
    const { unmount } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);

    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalledWith(MID_VOLUME, { showUI: false }));
    expect(VolumeManager.showNativeVolumeUI).toHaveBeenCalledWith({ enabled: false });

    unmount();
    expect(VolumeManager.setVolume).toHaveBeenLastCalledWith(1, { showUI: false });
    expect(VolumeManager.showNativeVolumeUI).toHaveBeenLastCalledWith({ enabled: true });
  });

  it('captures on volume up at max volume and keeps working on repeated presses', async () => {
    const onPhotoCaptured = jest.fn();
    render(<ChallengeCameraStage onPhotoCaptured={onPhotoCaptured} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalledWith(MID_VOLUME, { showUI: false }));
    await markCameraReady();

    // Volume up from the parked level
    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME + 0.0625 }); });
    await waitFor(() => expect(onPhotoCaptured).toHaveBeenCalledTimes(1));
    expect(VolumeManager.setVolume).toHaveBeenLastCalledWith(MID_VOLUME, { showUI: false });

    // Our own re-center echoes back as an event and must not capture
    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME }); });

    // Same direction again, after the debounce window
    now += 1000;
    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME + 0.0625 }); });
    await waitFor(() => expect(onPhotoCaptured).toHaveBeenCalledTimes(2));

    // Volume down also works
    now += 1000;
    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME - 0.0625 }); });
    await waitFor(() => expect(onPhotoCaptured).toHaveBeenCalledTimes(3));
    expect(cameraModule.__mocks__.takePhotoMock).toHaveBeenCalledTimes(3);
  });

  it('debounces rapid presses', async () => {
    const onPhotoCaptured = jest.fn();
    render(<ChallengeCameraStage onPhotoCaptured={onPhotoCaptured} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalled());
    await markCameraReady();

    await act(async () => { latestVolumeListener()({ volume: 0.5625 }); });
    now += 100;
    await act(async () => { latestVolumeListener()({ volume: 0.4375 }); });
    await waitFor(() => expect(onPhotoCaptured).toHaveBeenCalledTimes(1));
  });

  it('subscribes once instead of on every shutter handler change', async () => {
    const { rerender } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    rerender(<ChallengeCameraStage onPhotoCaptured={jest.fn()} disabled />);
    rerender(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalled());
    expect(VolumeManager.addVolumeListener).toHaveBeenCalledTimes(1);
  });

  it('releases the volume buttons when the screen loses focus', async () => {
    const { rerender } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalledWith(MID_VOLUME, { showUI: false }));
    const subscription = VolumeManager.addVolumeListener.mock.results[0].value;

    useIsFocused.mockReturnValue(false);
    rerender(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);

    expect(subscription.remove).toHaveBeenCalled();
    expect(VolumeManager.setVolume).toHaveBeenLastCalledWith(1, { showUI: false });
    expect(cameraModule.__mocks__.getLastCameraProps().isActive).toBe(false);
  });
});

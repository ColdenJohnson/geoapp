/* eslint-env jest */
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { VolumeManager } from 'react-native-volume-manager';
import { useIsFocused } from '@react-navigation/native';

import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { MID_VOLUME, cancelPendingHudReenable } from '@/components/camera/useVolumeShutter';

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

  // The last test's auto-unmount schedules a real 1.5s re-enable; drop it so the worker exits cleanly.
  afterAll(cancelPendingHudReenable);

  afterEach(() => {
    nowSpy.mockRestore();
  });

  it('parks the volume mid-way while mounted and restores it on unmount', async () => {
    const { unmount } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);

    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalledWith(MID_VOLUME, { showUI: false }));
    expect(VolumeManager.showNativeVolumeUI).toHaveBeenCalledWith({ enabled: false });

    unmount();
    expect(VolumeManager.setVolume).toHaveBeenLastCalledWith(1, { showUI: false });
    // The native HUD stays suppressed while the restore settles, then comes back.
    expect(VolumeManager.showNativeVolumeUI).toHaveBeenLastCalledWith({ enabled: false });
    await waitFor(() => expect(VolumeManager.showNativeVolumeUI).toHaveBeenLastCalledWith({ enabled: true }), { timeout: 3000 });
  });

  it('holds the HUD before the first park and never parks if the camera closes first', async () => {
    const { unmount } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    expect(VolumeManager.showNativeVolumeUI).toHaveBeenCalledWith({ enabled: false });
    expect(VolumeManager.setVolume).not.toHaveBeenCalledWith(MID_VOLUME, expect.anything());
    unmount();
    await new Promise((resolve) => globalThis.setTimeout(resolve, 300));
    expect(VolumeManager.setVolume).not.toHaveBeenCalledWith(MID_VOLUME, expect.anything());
  });

  it('keeps the HUD suppressed when the camera reopens before the delayed re-enable', async () => {
    const first = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalledWith(MID_VOLUME, { showUI: false }));
    first.unmount();
    render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    await new Promise((resolve) => globalThis.setTimeout(resolve, 2000));
    expect(VolumeManager.showNativeVolumeUI).not.toHaveBeenCalledWith({ enabled: true });
  });

  it('captures on volume up at max volume and keeps working on repeated presses', async () => {
    const onPhotoCaptured = jest.fn();
    render(<ChallengeCameraStage onPhotoCaptured={onPhotoCaptured} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalledWith(MID_VOLUME, { showUI: false }));
    await markCameraReady();
    now += 1000; // past the post-park settle window

    // Volume up from the parked level
    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME + 0.0625 }); });
    await waitFor(() => expect(onPhotoCaptured).toHaveBeenCalledTimes(1));
    expect(VolumeManager.setVolume).toHaveBeenLastCalledWith(MID_VOLUME, { showUI: false });

    // Our own re-center echoes back as an event and must not capture
    now += 50;
    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME }); });
    expect(onPhotoCaptured).toHaveBeenCalledTimes(1);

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
    now += 1000;

    await act(async () => { latestVolumeListener()({ volume: 0.5625 }); });
    now += 400; // past the settle window, still inside the debounce window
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

  it('parks and captures even when reading the current volume never resolves', async () => {
    VolumeManager.getVolume.mockReturnValue(new Promise(() => {}));
    const onPhotoCaptured = jest.fn();
    render(<ChallengeCameraStage onPhotoCaptured={onPhotoCaptured} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalledWith(MID_VOLUME, { showUI: false }));
    await markCameraReady();
    now += 1000;

    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME - 0.0625 }); });
    await waitFor(() => expect(onPhotoCaptured).toHaveBeenCalledTimes(1));
  });

  it('counts a press that lands on the mid level once the park echo window is over', async () => {
    // If parking silently fails the user keeps their own volume, and a press can land on 0.5.
    const onPhotoCaptured = jest.fn();
    render(<ChallengeCameraStage onPhotoCaptured={onPhotoCaptured} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalled());
    await markCameraReady();
    now += 5000;

    await act(async () => { latestVolumeListener()({ volume: MID_VOLUME }); });
    await waitFor(() => expect(onPhotoCaptured).toHaveBeenCalledTimes(1));
  });

  it('ignores the stepped echo of the very first park', async () => {
    const onPhotoCaptured = jest.fn();
    render(<ChallengeCameraStage onPhotoCaptured={onPhotoCaptured} />);
    await waitFor(() => expect(VolumeManager.setVolume).toHaveBeenCalled());
    await markCameraReady();

    now += 100;
    await act(async () => { latestVolumeListener()({ volume: 0.75 }); });
    expect(onPhotoCaptured).not.toHaveBeenCalled();
  });

  it('restores the volume that was read even if the screen is left before the read resolves', async () => {
    let resolveRead;
    VolumeManager.getVolume.mockReturnValue(new Promise((resolve) => { resolveRead = resolve; }));
    const { unmount } = render(<ChallengeCameraStage onPhotoCaptured={jest.fn()} />);
    unmount();
    await act(async () => { resolveRead({ volume: 0.8125 }); });
    expect(VolumeManager.setVolume).toHaveBeenLastCalledWith(0.8125, { showUI: false });
  });
});

/* eslint-env jest */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import Upload from '@/app/upload';

jest.mock('@/lib/postUploadDuels', () => ({ prefetchPostUploadDuels: jest.fn(() => Promise.resolve()) }));
jest.mock('@/hooks/useOnboarding', () => ({ useOnboarding: () => ({ phase: 'off', guideStep: null }) })); // an existing user

jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
jest.mock('@/lib/promiseStore', () => ({
  resolveUpload: jest.fn(),
  resolveUploadSubmit: jest.fn(),
}));

jest.mock('@/lib/uploadQueue', () => ({
  enqueueAddPhotoUpload: jest.fn(),
  waitForUploadQueueItem: jest.fn(),
}));

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return {
    AuthContext: React.createContext({ profile: { handle: 'tester' }, applyUploadResult: jest.fn() }),
  };
});

jest.mock('@/lib/captureDrafts', () => ({
  saveCaptureDraft: jest.fn(async () => ({ id: 'draft-1', uri: 'file:///docs/draft-1.jpg' })),
  removeCaptureDraft: jest.fn(async () => {}),
  markDraftOpen: jest.fn(),
  markDraftClosed: jest.fn(),
  captureFileExists: jest.fn(async () => true),
  MAX_CAPTURE_DRAFTS: 3,
}));

const { enqueueAddPhotoUpload, waitForUploadQueueItem } = require('@/lib/uploadQueue');
const { resolveUpload, resolveUploadSubmit } = require('@/lib/promiseStore');
const { router } = require('expo-router');
const cameraModule = require('react-native-vision-camera');
const expoRouter = require('expo-router');
const { saveCaptureDraft, removeCaptureDraft } = require('@/lib/captureDrafts');
const { act } = require('@testing-library/react-native');

describe('Upload screen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    router.back.mockClear();
    router.push.mockClear();
    router.replace.mockClear();
    expoRouter.useLocalSearchParams.mockReturnValue({});
    cameraModule.useCameraPermission.mockReturnValue({ hasPermission: true, requestPermission: jest.fn() });
    waitForUploadQueueItem.mockResolvedValue({});
  });

  it('requests permission when camera access denied', () => {
    cameraModule.useCameraPermission.mockReturnValue({ hasPermission: false, requestPermission: jest.fn() });

    const { getByText } = render(<Upload />);

    expect(getByText(/Camera access needed/i)).toBeTruthy();
  });

  it('closes from the camera and wires it to navigation', () => {
    const { getByTestId } = render(<Upload />);

    fireEvent.press(getByTestId('camera-close'));

    expect(router.back).toHaveBeenCalled();
  });

  it('renders the shared camera controls before a photo is taken', async () => {
    const { getByTestId } = render(<Upload />);

    expect(getByTestId('camera-lens-toggle')).toBeTruthy();
    expect(getByTestId('camera-timer-toggle')).toBeTruthy();
    expect(getByTestId('camera-flash-toggle')).toBeTruthy();
    expect(getByTestId('camera-shutter')).toBeTruthy();
  });

  it('uploads existing photo when Upload is pressed', async () => {
    cameraModule.useCameraPermission.mockReturnValue({ hasPermission: true, requestPermission: jest.fn() });
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'queue-1' });

    const { getByText } = render(<Upload initialUri="file://mock.jpg" />);

    fireEvent.press(getByText('Upload'));

    await waitFor(() => expect(enqueueAddPhotoUpload).toHaveBeenCalledWith({
      sourceUri: 'file://mock.jpg',
      pinId: '',
      createdByHandle: 'tester',
      queueId: null,
    }));
    expect(router.back).toHaveBeenCalled();
    expect(resolveUploadSubmit).toHaveBeenCalledWith({ submitted: true });
    expect(resolveUpload).toHaveBeenCalledWith({ queued: true });
  });

  it('routes to the quest immediately after submit while the queued upload continues in the background', async () => {
    cameraModule.useCameraPermission.mockReturnValue({ hasPermission: true, requestPermission: jest.fn() });
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'req-123' });
    expoRouter.useLocalSearchParams.mockReturnValue({
      next: '/view_photochallenge',
      pinId: 'pin-123',
      prompt: 'Quest prompt',
      created_by_handle: 'maker',
      uploadRequestId: 'req-123',
    });

    const { getByText } = render(<Upload initialUri="file://mock.jpg" />);

    fireEvent.press(getByText('Upload'));

    await waitFor(() => expect(enqueueAddPhotoUpload).toHaveBeenCalledWith({
      sourceUri: 'file://mock.jpg',
      pinId: 'pin-123',
      createdByHandle: 'tester',
      queueId: 'req-123',
    }));
    expect(resolveUploadSubmit).toHaveBeenCalledWith({ submitted: true }, 'req-123');
    expect(resolveUpload).toHaveBeenCalledWith(
      { queued: true, queueId: 'req-123' },
      'req-123'
    );
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/view_photochallenge',
      params: {
        pinId: 'pin-123',
        message: 'Quest prompt',
        created_by_handle: 'maker',
        justUploaded: '1',
      },
    });
    // The post-upload vote opens on top of the quest.
    expect(router.push).toHaveBeenCalledWith({ pathname: '/vote_now', params: { pinId: 'pin-123' } });
  });

  it('shows the vote after a join from the quest page without stacking a second quest', async () => {
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'queue-1' });
    expoRouter.useLocalSearchParams.mockReturnValue({ pinId: 'pin-123', prompt: 'Quest prompt' });
    // Stack: feed -> quest -> upload (what the quest page's Join leaves behind; it passes no `next`).
    const navigation = expoRouter.useNavigation();
    navigation.dispatch = jest.fn();
    navigation.getState = () => ({
      routes: [
        { key: 'feed', name: '(tabs)' },
        { key: 'quest-1', name: 'view_photochallenge', params: { pinId: 'pin-123' } },
        { key: 'upload-1', name: 'upload' },
      ],
    });

    const { getByText } = render(<Upload initialUri="file://mock.jpg" />);
    fireEvent.press(getByText('Upload'));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: '/vote_now', params: { pinId: 'pin-123' } }));
    expect(router.back).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(navigation.dispatch).toHaveBeenCalledWith(expect.objectContaining({
      source: 'quest-1',
      payload: { params: { justUploaded: '1' } },
    }));
    delete navigation.dispatch;
    delete navigation.getState;
  });

  it.each([
    ['the deep-link quest route', 'view_photochallenge/[pinId]', () => 'pin-123'],
    ['a quest still carrying its resolved placeholder id', 'view_photochallenge', () => {
      const { pendingPinIdFor, recordResolvedPin } = require('@/lib/optimisticPins');
      recordResolvedPin('q-new', 'pin-123');
      return pendingPinIdFor('q-new');
    }],
  ])('pops back to the quest beneath instead of stacking another: %s', async (_label, routeName, beneathPinId) => {
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'queue-2' });
    expoRouter.useLocalSearchParams.mockReturnValue({ pinId: 'pin-123', prompt: 'Quest prompt' });
    const navigation = expoRouter.useNavigation();
    navigation.dispatch = jest.fn();
    const beneathId = beneathPinId();
    navigation.getState = () => ({
      routes: [
        { key: 'feed', name: '(tabs)' },
        { key: 'quest-1', name: routeName, params: { pinId: beneathId } },
        { key: 'upload-1', name: 'upload' },
      ],
    });

    const { getByText } = render(<Upload initialUri="file://mock.jpg" />);
    fireEvent.press(getByText('Upload'));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: '/vote_now', params: { pinId: 'pin-123' } }));
    expect(router.back).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    delete navigation.dispatch;
    delete navigation.getState;
  });

  it('marks the draft open while previewing and alerts instead of enqueueing a missing file', async () => {
    const drafts = require('@/lib/captureDrafts');
    const alertSpy = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => {});
    drafts.captureFileExists.mockResolvedValueOnce(false);
    const { getByTestId, getByText } = render(<Upload />);
    await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
    await act(async () => { fireEvent.press(getByTestId('camera-shutter')); });
    expect(drafts.markDraftOpen).toHaveBeenCalledWith('draft-1');

    await act(async () => { fireEvent.press(getByText('Upload')); });
    expect(alertSpy).toHaveBeenCalledWith('Photo missing', expect.any(String));
    expect(enqueueAddPhotoUpload).not.toHaveBeenCalled();
    expect(drafts.markDraftClosed).toHaveBeenCalledWith('draft-1');
    alertSpy.mockRestore();
  });

  it('saves the capture as a draft and removes it once queued', async () => {
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'queue-1' });
    const { getByTestId, getByText } = render(<Upload />);
    await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
    await act(async () => { fireEvent.press(getByTestId('camera-shutter')); });

    expect(saveCaptureDraft).toHaveBeenCalledWith('file://mock://photo.jpg');
    fireEvent.press(getByText('Upload'));
    await waitFor(() => expect(enqueueAddPhotoUpload).toHaveBeenCalledWith(expect.objectContaining({
      sourceUri: 'file:///docs/draft-1.jpg',
    })));
    expect(removeCaptureDraft).toHaveBeenCalledWith('draft-1');
  });

  it('discarding the preview discards the draft', async () => {
    const { getByTestId } = render(<Upload />);
    await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
    await act(async () => { fireEvent.press(getByTestId('camera-shutter')); });
    fireEvent.press(getByTestId('upload-discard'));
    expect(removeCaptureDraft).toHaveBeenCalledWith('draft-1');
    expect(getByTestId('camera-shutter')).toBeTruthy();
  });
});

/* eslint-env jest */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import EnterMessageScreen from '@/app/enter_message';

jest.mock('@/lib/promiseStore', () => ({
  resolveMessage: jest.fn(),
  resolveUpload: jest.fn(),
}));

jest.mock('@/lib/uploadQueue', () => ({
  enqueueNewChallengeUpload: jest.fn(),
}));

jest.mock('@/lib/captureDrafts', () => ({
  saveCaptureDraft: jest.fn(async () => ({ id: 'draft-1', uri: 'file:///docs/draft-1.jpg' })),
  removeCaptureDraft: jest.fn(async () => {}),
  markDraftOpen: jest.fn(),
  markDraftClosed: jest.fn(),
  captureFileExists: jest.fn(async () => true),
  MAX_CAPTURE_DRAFTS: 3,
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => <>{children}</>,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const { resolveMessage, resolveUpload } = require('@/lib/promiseStore');
const { enqueueNewChallengeUpload } = require('@/lib/uploadQueue');
const { router } = require('expo-router');
const cameraModule = require('react-native-vision-camera');

describe('EnterMessageScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    router.back.mockClear();
    cameraModule.useCameraPermission.mockReturnValue({ hasPermission: true, requestPermission: jest.fn() });
  });

  it('saves captures as drafts and removes the draft once queued', async () => {
    const { saveCaptureDraft, removeCaptureDraft } = require('@/lib/captureDrafts');
    const { act } = require('@testing-library/react-native');
    enqueueNewChallengeUpload.mockResolvedValue({ id: 'queue-1' });
    const { getByTestId, getByPlaceholderText, getByText } = render(<EnterMessageScreen />);
    await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
    await act(async () => { fireEvent.press(getByTestId('camera-shutter')); });
    expect(saveCaptureDraft).toHaveBeenCalledWith('file://mock://photo.jpg');

    fireEvent.changeText(getByPlaceholderText(/challenge prompt/i), 'hi');
    fireEvent.press(getByText('CREATE>'));
    await waitFor(() => expect(enqueueNewChallengeUpload).toHaveBeenCalledWith({
      sourceUri: 'file:///docs/draft-1.jpg',
      message: 'hi',
    }));
    expect(removeCaptureDraft).toHaveBeenCalledWith('draft-1');
  });

  it('marks the draft open while previewing and alerts instead of enqueueing a missing file', async () => {
    const drafts = require('@/lib/captureDrafts');
    const { act } = require('@testing-library/react-native');
    const alertSpy = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => {});
    drafts.captureFileExists.mockResolvedValueOnce(false);
    const { getByTestId, getByPlaceholderText, getByText } = render(<EnterMessageScreen />);
    await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
    await act(async () => { fireEvent.press(getByTestId('camera-shutter')); });
    expect(drafts.markDraftOpen).toHaveBeenCalledWith('draft-1');

    fireEvent.changeText(getByPlaceholderText(/challenge prompt/i), 'hi');
    await act(async () => { fireEvent.press(getByText('CREATE>')); });
    expect(alertSpy).toHaveBeenCalledWith('Photo missing', expect.any(String));
    expect(enqueueNewChallengeUpload).not.toHaveBeenCalled();
    expect(drafts.markDraftClosed).toHaveBeenCalledWith('draft-1');
    alertSpy.mockRestore();
  });

  it('queues the captured photo and resolves promises in the background', async () => {
    enqueueNewChallengeUpload.mockResolvedValue({ id: 'queue-1' });

    const { getByPlaceholderText, getByText } = render(<EnterMessageScreen initialUri="file://mock.jpg" />);

    fireEvent.changeText(getByPlaceholderText(/challenge prompt/i), '  hello world  ');
    fireEvent.press(getByText('CREATE>'));

    await waitFor(() => expect(enqueueNewChallengeUpload).toHaveBeenCalledWith({
      sourceUri: 'file://mock.jpg',
      message: 'hello world',
    }));
    await waitFor(() => expect(resolveMessage).toHaveBeenCalledWith('hello world'));
    await waitFor(() => expect(resolveUpload).toHaveBeenCalledWith({ queued: true, queueId: 'queue-1' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('renders the shared camera controls before a photo is taken', () => {
    const { getByTestId } = render(<EnterMessageScreen />);

    expect(getByTestId('camera-lens-toggle')).toBeTruthy();
    expect(getByTestId('camera-timer-toggle')).toBeTruthy();
    expect(getByTestId('camera-flash-toggle')).toBeTruthy();
    expect(getByTestId('camera-shutter')).toBeTruthy();
  });
  it('requests permission when camera access is denied', () => {
    cameraModule.useCameraPermission.mockReturnValue({ hasPermission: false, requestPermission: jest.fn() });

    const { getByText } = render(<EnterMessageScreen />);

    expect(getByText(/Camera access needed/i)).toBeTruthy();
  });

  it('renders the corner back button and wires it to navigation', () => {
    const { getByText } = render(<EnterMessageScreen initialUri="file://mock.jpg" />);

    fireEvent.press(getByText('Back'));

    expect(router.back).toHaveBeenCalled();
  });

  it('resolves both promises when leaving before submit', () => {
    const { unmount } = render(<EnterMessageScreen initialUri="file://mock.jpg" />);

    unmount();

    expect(resolveUpload).toHaveBeenCalledWith(null);
    expect(resolveMessage).toHaveBeenCalledWith('');
  });
});

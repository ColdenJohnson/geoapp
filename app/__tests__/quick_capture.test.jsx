/* eslint-env jest */
import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import QuickCaptureScreen from '@/app/(tabs)/quick_capture';

jest.mock('@/lib/postUploadDuels', () => ({ prefetchPostUploadDuels: jest.fn(() => Promise.resolve()) }));
jest.mock('@/lib/api', () => ({
  fetchRankedQuests: jest.fn(),
}));

jest.mock('@/lib/uploadQueue', () => ({
  enqueueAddPhotoUpload: jest.fn(),
  enqueueNewChallengeUpload: jest.fn(),
  waitForUploadQueueItem: jest.fn(),
}));

jest.mock('@/lib/questCache', () => ({
  readRankedQuestCache: jest.fn(),
}));

jest.mock('@/lib/captureDrafts', () => ({
  saveCaptureDraft: jest.fn(),
  removeCaptureDraft: jest.fn(async () => {}),
  listCaptureDrafts: jest.fn(async () => []),
  markDraftOpen: jest.fn(),
  markDraftClosed: jest.fn(),
  captureFileExists: jest.fn(async () => true),
  MAX_CAPTURE_DRAFTS: 3,
}));

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return {
    AuthContext: React.createContext({
      user: { uid: 'u1' },
      profile: { handle: 'tester' },
      applyUploadResult: jest.fn(),
    }),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }) => <>{children}</>,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const { fetchRankedQuests } = require('@/lib/api');
const { enqueueAddPhotoUpload, enqueueNewChallengeUpload, waitForUploadQueueItem } = require('@/lib/uploadQueue');
const { readRankedQuestCache } = require('@/lib/questCache');
const { saveCaptureDraft, removeCaptureDraft, listCaptureDrafts, captureFileExists, markDraftOpen, markDraftClosed } = require('@/lib/captureDrafts');
const { Alert, Dimensions, Keyboard, StyleSheet } = require('react-native');
const { space } = require('@/theme/tokens');
const { router } = require('expo-router');
const cameraModule = require('react-native-vision-camera');

const cachedQuest = (n) => ({
  pinId: `cached-${n}`,
  prompt: `Cached quest ${n}`,
  creatorHandleRaw: `maker${n}`,
  teaserPhoto: null,
  uploadsCount: 3,
});

async function flushInitialEffects() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

async function takePhoto(utils) {
  await act(async () => { cameraModule.__mocks__.getLastCameraProps().onInitialized(); });
  await act(async () => { fireEvent.press(utils.getByTestId('camera-shutter')); });
  await flushInitialEffects();
}

function questRows(utils) {
  return utils.queryAllByTestId(/^quick-capture-quest-/);
}

function joinButton(utils) {
  const matches = utils.getAllByText('Join');
  return matches[matches.length - 1]; // the toggle also says "Join"; the CTA comes after it
}

describe('QuickCaptureScreen', () => {
  let draftCount;

  beforeEach(() => {
    jest.clearAllMocks();
    cameraModule.useCameraPermission.mockReturnValue({ hasPermission: true, requestPermission: jest.fn() });
    fetchRankedQuests.mockResolvedValue([]);
    readRankedQuestCache.mockResolvedValue(null);
    listCaptureDrafts.mockResolvedValue([]);
    waitForUploadQueueItem.mockResolvedValue({});
    draftCount = 0;
    saveCaptureDraft.mockImplementation(async () => {
      draftCount += 1;
      return { id: `draft-${draftCount}`, uri: `file:///docs/capture-drafts/u1/draft-${draftCount}.jpg` };
    });
  });

  it('renders the shared camera controls before a photo is taken', async () => {
    const { findByTestId, getByTestId } = render(<QuickCaptureScreen />);

    await findByTestId('camera-shutter');
    await flushInitialEffects();
    expect(getByTestId('camera-lens-toggle')).toBeTruthy();
    expect(getByTestId('camera-flash-toggle')).toBeTruthy();
  });

  it('defaults to join mode after a photo is captured', async () => {
    const { getByTestId } = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);

    await flushInitialEffects();
    expect(getByTestId('quick-capture-mode-create')).toHaveAccessibilityState({ selected: false });
    expect(getByTestId('quick-capture-mode-existing')).toHaveAccessibilityState({ selected: true });
  });

  it('selects nothing after a capture and keeps Join disabled until a quest is tapped', async () => {
    readRankedQuestCache.mockResolvedValue({ challenges: [1, 2, 3].map(cachedQuest) });
    const utils = render(<QuickCaptureScreen />);
    await flushInitialEffects();
    await takePhoto(utils);

    await waitFor(() => expect(questRows(utils)).toHaveLength(3));
    questRows(utils).forEach((row) => expect(row).toHaveAccessibilityState({ selected: false }));

    fireEvent.press(joinButton(utils));
    await flushInitialEffects();
    expect(enqueueAddPhotoUpload).not.toHaveBeenCalled();

    fireEvent.press(utils.getByTestId('quick-capture-quest-cached-2'));
    expect(utils.getByTestId('quick-capture-quest-cached-2')).toHaveAccessibilityState({ selected: true });
  });

  it('does not carry the last joined quest over to the next capture (tab stays mounted)', async () => {
    readRankedQuestCache.mockResolvedValue({ challenges: [1, 2].map(cachedQuest) });
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'queue-1' });
    const utils = render(<QuickCaptureScreen />);
    await flushInitialEffects();

    await takePhoto(utils);
    await waitFor(() => expect(questRows(utils)).toHaveLength(2));
    fireEvent.press(utils.getByTestId('quick-capture-quest-cached-1'));
    await act(async () => { fireEvent.press(joinButton(utils)); });
    await waitFor(() => expect(enqueueAddPhotoUpload).toHaveBeenCalled());
    await waitFor(() => expect(utils.getByTestId('camera-shutter')).toBeTruthy());

    await takePhoto(utils);
    await waitFor(() => expect(questRows(utils)).toHaveLength(2));
    questRows(utils).forEach((row) => expect(row).toHaveAccessibilityState({ selected: false }));
  });

  it('joins a quest (also offline): enqueues add_photo, removes the draft, opens the quest', async () => {
    readRankedQuestCache.mockResolvedValue({ challenges: [cachedQuest(1)] });
    fetchRankedQuests.mockResolvedValue([]); // offline: fetch helper resolves []
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'queue-1' });
    const utils = render(<QuickCaptureScreen />);
    await flushInitialEffects();
    await takePhoto(utils);

    await waitFor(() => expect(utils.getByText('Cached quest 1')).toBeTruthy());
    fireEvent.press(utils.getByTestId('quick-capture-quest-cached-1'));
    await act(async () => { fireEvent.press(joinButton(utils)); });

    await waitFor(() => expect(enqueueAddPhotoUpload).toHaveBeenCalledWith(expect.objectContaining({
      sourceUri: 'file:///docs/capture-drafts/u1/draft-1.jpg',
      pinId: 'cached-1',
      createdByHandle: 'tester',
    })));
    expect(enqueueAddPhotoUpload.mock.calls[0][0]).not.toHaveProperty('photoLocation');
    expect(removeCaptureDraft).toHaveBeenCalledWith('draft-1');
    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({
      pathname: '/view_photochallenge',
      params: expect.objectContaining({ pinId: 'cached-1', justUploaded: '1' }),
    }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/vote_now', params: { pinId: 'cached-1' } });
    // Selecting the quest warmed its post-upload vote pair.
    expect(require('@/lib/postUploadDuels').prefetchPostUploadDuels).toHaveBeenCalledWith('cached-1');
  });

  it('marks the open draft so it is never evicted, and releases it after submit', async () => {
    readRankedQuestCache.mockResolvedValue({ challenges: [cachedQuest(1)] });
    enqueueAddPhotoUpload.mockResolvedValue({ id: 'queue-1' });
    const utils = render(<QuickCaptureScreen />);
    await flushInitialEffects();
    await takePhoto(utils);
    expect(markDraftOpen).toHaveBeenCalledWith('draft-1');
    expect(markDraftClosed).not.toHaveBeenCalled();

    await waitFor(() => expect(utils.getByText('Cached quest 1')).toBeTruthy());
    fireEvent.press(utils.getByTestId('quick-capture-quest-cached-1'));
    await act(async () => { fireEvent.press(joinButton(utils)); });
    await waitFor(() => expect(markDraftClosed).toHaveBeenCalledWith('draft-1'));
  });

  it('alerts instead of enqueueing when the photo file is gone', async () => {
    readRankedQuestCache.mockResolvedValue({ challenges: [cachedQuest(1)] });
    captureFileExists.mockResolvedValueOnce(false);
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const utils = render(<QuickCaptureScreen />);
    await flushInitialEffects();
    await takePhoto(utils);
    await waitFor(() => expect(utils.getByText('Cached quest 1')).toBeTruthy());
    fireEvent.press(utils.getByTestId('quick-capture-quest-cached-1'));
    await act(async () => { fireEvent.press(joinButton(utils)); });

    expect(captureFileExists).toHaveBeenCalledWith('file:///docs/capture-drafts/u1/draft-1.jpg');
    expect(alertSpy).toHaveBeenCalledWith('Photo missing', expect.any(String));
    expect(enqueueAddPhotoUpload).not.toHaveBeenCalled();
    expect(removeCaptureDraft).toHaveBeenCalledWith('draft-1');
    await waitFor(() => expect(utils.getByTestId('camera-shutter')).toBeTruthy());
    alertSpy.mockRestore();
  });

  it('keeps the draft when queueing fails', async () => {
    readRankedQuestCache.mockResolvedValue({ challenges: [cachedQuest(1)] });
    enqueueAddPhotoUpload.mockRejectedValue(new Error('disk full'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const utils = render(<QuickCaptureScreen />);
    await flushInitialEffects();
    await takePhoto(utils);
    await waitFor(() => expect(utils.getByText('Cached quest 1')).toBeTruthy());
    fireEvent.press(utils.getByTestId('quick-capture-quest-cached-1'));
    await act(async () => { fireEvent.press(joinButton(utils)); });

    await waitFor(() => expect(enqueueAddPhotoUpload).toHaveBeenCalled());
    expect(removeCaptureDraft).not.toHaveBeenCalled();
    console.error.mockRestore();
  });

  it('shows at most 4 suggestions', async () => {
    readRankedQuestCache.mockResolvedValue({ challenges: [1, 2, 3, 4, 5, 6].map(cachedQuest) });
    const utils = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);
    await waitFor(() => expect(questRows(utils)).toHaveLength(4));
  });

  it('renders cached quests first, then swaps in the network refresh', async () => {
    let resolveFetch;
    fetchRankedQuests.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve; }));
    readRankedQuestCache.mockResolvedValue({ challenges: [cachedQuest(1)] });
    const utils = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);

    await waitFor(() => expect(utils.getByText('Cached quest 1')).toBeTruthy());
    await act(async () => { resolveFetch([{ _id: 'fresh-pin', message: 'Fresh quest' }]); });
    await waitFor(() => expect(utils.getByText('Fresh quest')).toBeTruthy());
    expect(utils.queryByText('Cached quest 1')).toBeNull();
  });

  it('keeps the cached list when the refresh fails or returns nothing', async () => {
    fetchRankedQuests.mockRejectedValue(new Error('offline'));
    readRankedQuestCache.mockResolvedValue({ challenges: [cachedQuest(1)] });
    const utils = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);
    await flushInitialEffects();
    await waitFor(() => expect(utils.getByText('Cached quest 1')).toBeTruthy());
  });

  it('searches over the cached quests', async () => {
    readRankedQuestCache.mockResolvedValue({
      challenges: [cachedQuest(1), { ...cachedQuest(2), prompt: 'Sunset over water' }],
    });
    const utils = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);
    await waitFor(() => expect(questRows(utils)).toHaveLength(2));

    fireEvent.changeText(utils.getByTestId('quick-capture-search-input'), 'sunset');
    expect(questRows(utils)).toHaveLength(1);
    expect(utils.getByText('Sunset over water')).toBeTruthy();
  });

  it('shows ranked quests from the network when there is no cache', async () => {
    fetchRankedQuests.mockResolvedValue([{ _id: 'open-pin', message: 'Open quest' }]);
    const { getByText } = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);
    await waitFor(() => expect(getByText('Open quest')).toBeTruthy());
  });

  it('queues a new quest, then lands on the new quest page (placeholder id) under the vote', async () => {
    enqueueNewChallengeUpload.mockResolvedValue({ id: 'queue-1', pendingPinId: 'pending-queue-1' });
    waitForUploadQueueItem.mockResolvedValue({ pinId: 'pin-1' });

    const { getByPlaceholderText, getByTestId, getAllByText } = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);

    await flushInitialEffects();
    fireEvent.press(getByTestId('quick-capture-mode-create'));
    fireEvent.changeText(getByPlaceholderText(/name your quest/i), '  hello world  ');
    const createButtons = getAllByText('Create');
    fireEvent.press(createButtons[createButtons.length - 1]);

    await waitFor(() => expect(enqueueNewChallengeUpload).toHaveBeenCalledWith({
      sourceUri: 'file://mock.jpg',
      message: 'hello world',
      createdByHandle: 'tester',
    }));
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith('/(tabs)/active_challenges'));
    // Quest page first (so back from the vote lands on it), then the vote with a generic pair.
    const pushes = router.push.mock.calls.map(([target]) => target);
    expect(pushes).toEqual([
      {
        pathname: '/view_photochallenge',
        params: {
          pinId: 'pending-queue-1',
          message: 'hello world',
          created_by_handle: 'tester',
          justUploaded: '1',
        },
      },
      '/vote_now',
    ]);
  });

  describe('keyboard', () => {
    // The photo form must lift above the keyboard from the keyboard event alone (no layout pass needed).
    function bottomPadding(utils) {
      const { ScrollView } = require('react-native');
      return StyleSheet.flatten(utils.UNSAFE_getByType(ScrollView).props.contentContainerStyle).paddingBottom;
    }

    it('adds the keyboard height to the form every time the keyboard shows', async () => {
      const listeners = {};
      const addListener = jest.spyOn(Keyboard, 'addListener').mockImplementation((name, handler) => {
        listeners[name] = handler;
        return { remove: jest.fn() };
      });
      const { height } = Dimensions.get('window');
      const utils = render(<QuickCaptureScreen initialUri="file://mock.jpg" />);
      await flushInitialEffects();
      const resting = bottomPadding(utils);

      fireEvent(utils.getByTestId('quick-capture-search-input'), 'focus');
      act(() => { listeners.keyboardWillChangeFrame({ endCoordinates: { screenY: height - 300, height: 300 } }); });
      expect(bottomPadding(utils)).toBe(300 + space.s4);

      act(() => { listeners.keyboardWillHide({}); });
      expect(bottomPadding(utils)).toBe(resting);

      // Showing again (second time round) behaves the same.
      act(() => { listeners.keyboardWillShow({ endCoordinates: { screenY: height - 336, height: 336 } }); });
      expect(bottomPadding(utils)).toBe(336 + space.s4);
      addListener.mockRestore();
    });
  });

  describe('drafts', () => {
    it('saves every capture as a draft and previews the persisted copy', async () => {
      const utils = render(<QuickCaptureScreen />);
      await flushInitialEffects();
      await takePhoto(utils);

      expect(saveCaptureDraft).toHaveBeenCalledWith('file://mock://photo.jpg');
      expect(utils.getByTestId('quick-capture-mode-existing')).toBeTruthy();
    });

    it('shows a tray of drafts on the camera; tap resumes, X discards', async () => {
      readRankedQuestCache.mockResolvedValue({ challenges: [cachedQuest(1)] });
      listCaptureDrafts.mockResolvedValue([
        { id: 'd1', uri: 'file:///docs/d1.jpg' },
        { id: 'd2', uri: 'file:///docs/d2.jpg' },
      ]);
      const utils = render(<QuickCaptureScreen />);
      await waitFor(() => expect(utils.getByTestId('capture-draft-tray')).toBeTruthy());

      fireEvent.press(utils.getByTestId('capture-draft-discard-d2'));
      expect(removeCaptureDraft).toHaveBeenCalledWith('d2');
      expect(utils.queryByTestId('capture-draft-d2')).toBeNull();

      fireEvent.press(utils.getByTestId('capture-draft-d1'));
      await flushInitialEffects();
      expect(utils.getByTestId('quick-capture-mode-existing')).toHaveAccessibilityState({ selected: true });
      await waitFor(() => expect(questRows(utils)).toHaveLength(1));
      questRows(utils).forEach((row) => expect(row).toHaveAccessibilityState({ selected: false }));

      // Closing the preview discards that draft
      fireEvent.press(utils.getByTestId('quick-capture-discard'));
      expect(removeCaptureDraft).toHaveBeenCalledWith('d1');
    });

    it('falls back to the raw capture if saving the draft fails', async () => {
      saveCaptureDraft.mockRejectedValue(new Error('no space'));
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      enqueueNewChallengeUpload.mockResolvedValue({ id: 'q', pendingPinId: 'pending-q' });
      const utils = render(<QuickCaptureScreen />);
      await flushInitialEffects();
      await takePhoto(utils);

      fireEvent.press(utils.getByTestId('quick-capture-mode-create'));
      fireEvent.changeText(utils.getByPlaceholderText(/name your quest/i), 'x');
      const createButtons = utils.getAllByText('Create');
      await act(async () => { fireEvent.press(createButtons[createButtons.length - 1]); });
      await waitFor(() => expect(enqueueNewChallengeUpload).toHaveBeenCalledWith({
        sourceUri: 'file://mock://photo.jpg',
        message: 'x',
        createdByHandle: 'tester',
      }));
      console.warn.mockRestore();
    });
  });
});

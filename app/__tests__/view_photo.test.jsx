/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));

jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    useIsFocused: jest.fn(() => true),
    useFocusEffect: (effect) => React.useEffect(effect, [effect]),
  };
});

jest.mock('expo-file-system', () => ({
  cacheDirectory: 'file:///cache/',
  downloadAsync: jest.fn(async (_url, uri) => ({ uri, status: 200 })),
  deleteAsync: jest.fn(async () => {}),
}));

jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  saveToLibraryAsync: jest.fn(async () => {}),
}));

jest.mock('react-native-gesture-handler', () => {
  const chain = () => new Proxy({}, { get: () => chain });
  return {
    Gesture: new Proxy({}, { get: () => chain }),
    GestureDetector: ({ children }) => children,
  };
});

jest.mock('@react-native-firebase/auth', () => () => ({ currentUser: null }));

const mockPhoto = {
  _id: 'photo-1',
  file_url: 'https://x/full.jpg',
  thumb_url: 'https://x/thumb.jpg',
  created_by: 'me',
  created_by_handle: 'me',
  global_elo: 1000,
};

const mockLongText = 'This is a very long comment that goes on and on. '.repeat(6);

jest.mock('@/lib/api', () => ({
  addPhotoReaction: jest.fn(async () => true),
  createPhotoComment: jest.fn(),
  deletePhoto: jest.fn(),
  deletePhotoReaction: jest.fn(async () => true),
  fetchPhotoComments: jest.fn(async () => [
    { _id: 'c1', text: mockLongText, created_by: 'u2', created_by_handle: 'bob', createdAt: '2026-01-01' },
  ]),
  fetchChallengeByPinId: jest.fn(async () => ({ message: 'Something blue' })),
  fetchPhotoReactions: jest.fn(async () => ({ groups: [], viewer_emoji: null })),
  fetchPhotosByPinId: jest.fn(async () => [mockPhoto]),
  likePhotoComment: jest.fn(),
  unlikePhotoComment: jest.fn(),
}));

jest.mock('@/lib/keptPhotos', () => ({ forgetPhoto: jest.fn(async () => {}), keptPhotoUri: jest.fn(async () => null) }));
jest.mock('@/lib/uploadQueue', () => ({
  removeUploadQueueItem: jest.fn(),
  retryUploadQueueItem: jest.fn(),
  subscribeUploadQueue: jest.fn(() => jest.fn()),
  syncQueuedPhotosForPin: jest.fn(async () => null),
}));

jest.mock('@/lib/apiClient', () => ({ PUBLIC_BASE_URL: 'https://api.example.com', PUBLIC_WEB_URL: 'https://example.com' }));

jest.mock('@/hooks/usePalette', () => {
  const palette = {
    canvas: '#000', surface: '#111', surfaceRaised: '#222', chip: '#333', divider: '#222', text: '#fff',
    textMuted: '#999', accent: '#EB0A46', accentTextOn: '#fff', danger: '#f00', scrim: 'rgba(0,0,0,0.6)',
    blurTint: 'rgba(0,0,0,0.5)',
  };
  return { usePalette: () => palette, useIsDarkMode: () => true };
});

jest.mock('@/lib/actionSheet', () => ({ showActionSheet: jest.fn() }));

jest.mock('@/components/ui/Toast', () => ({
  Toast: () => null,
  useToast: () => ({ message: null, show: jest.fn() }),
}));

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return {
    AuthContext: React.createContext({
      user: { uid: 'me' },
      profile: { handle: 'me', photo_attribution: true },
      friends: [],
      invalidateStats: jest.fn(),
      applyUploadResult: jest.fn(),
    }),
  };
});

const { useLocalSearchParams, __mocks__: { routerMock } } = require('expo-router');
const { primePinPhotoCache, writePinPhotosCache } = require('@/lib/pinChallengeCache');
const FileSystem = require('expo-file-system');
const MediaLibrary = require('expo-media-library');
const { addPhotoReaction, deletePhoto, fetchPhotosByPinId } = require('@/lib/api');
const { forgetPhoto, keptPhotoUri } = require('@/lib/keptPhotos');
const { ActivityIndicator, Image } = require('react-native');
const { showActionSheet } = require('@/lib/actionSheet');
const { default: ViewPhotoScreen, REACTION_EMOJIS } = require('../view_photo');

// Opens the ••• menu and runs the action with this label.
async function runMenuAction(screen, label) {
  fireEvent.press(await screen.findByLabelText('More'));
  const actions = showActionSheet.mock.calls.at(-1)[0].filter(Boolean);
  await act(async () => { actions.find((a) => a.label === label).onPress(); });
}

describe('view_photo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Image.prefetch = jest.fn(() => Promise.resolve(true));
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-1', photoId: 'photo-1' });
  });

  it('offers the 😋 reaction', async () => {
    expect(REACTION_EMOJIS).toContain('😋');
    const screen = render(<ViewPhotoScreen />);
    fireEvent.press(await screen.findByLabelText('React'));
    fireEvent.press(await screen.findByTestId('reaction-option-😋'));
    await waitFor(() => expect(addPhotoReaction).toHaveBeenCalledWith('photo-1', '😋'));
  });

  it('a failed earlier reaction does not roll back over a newer one', async () => {
    let failFirst;
    addPhotoReaction.mockImplementationOnce(() => new Promise((resolve) => { failFirst = resolve; }));
    addPhotoReaction.mockImplementationOnce(async () => true);
    const screen = render(<ViewPhotoScreen />);
    fireEvent.press(await screen.findByLabelText('React'));
    fireEvent.press(await screen.findByTestId('reaction-option-❤️'));
    fireEvent.press(await screen.findByLabelText('React'));
    fireEvent.press(await screen.findByTestId('reaction-option-🔥'));
    await act(async () => { failFirst(false); });
    await waitFor(() => expect(addPhotoReaction).toHaveBeenCalledWith('photo-1', '🔥'));
    expect(screen.getByTestId('reaction-pill-🔥')).toBeTruthy();
    expect(screen.queryByTestId('reaction-pill-❤️')).toBeNull();
  });

  it('shows the quest prompt chip and the full comment list', async () => {
    const { fetchPhotoComments } = require('@/lib/api');
    fetchPhotoComments.mockResolvedValueOnce([
      { _id: 'c1', text: 'first', created_by: 'u2', created_by_handle: 'bob', createdAt: '2026-01-01' },
      { _id: 'c2', text: 'second', created_by: 'u3', created_by_handle: 'cy', createdAt: '2026-01-02' },
      { _id: 'c3', text: 'third', created_by: 'u4', created_by_handle: 'di', createdAt: '2026-01-03' },
    ]);
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-1', photoId: 'photo-1', message: 'Something green' });
    const screen = render(<ViewPhotoScreen />);

    expect(await screen.findByText('Something green')).toBeTruthy();
    expect(await screen.findByText('third')).toBeTruthy();
    expect(screen.getByText('first')).toBeTruthy();
    expect(screen.getByText('3 comments')).toBeTruthy();
  });

  it('an unpublished daily photo shares and opens the Daily tab, and deleting it never says the quest goes', async () => {
    fetchPhotosByPinId.mockResolvedValue([{ ...mockPhoto, prompt: 'Something blue', daily_submission: true, daily_unpublished: true }]);
    const { Alert, Share } = require('react-native');
    jest.spyOn(Share, 'share').mockResolvedValue({});
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    useLocalSearchParams.mockReturnValue({ pinId: 'daily-1', photoId: 'photo-1' });
    const screen = render(<ViewPhotoScreen />);
    await runMenuAction(screen, 'Share');
    expect(Share.share.mock.calls[0][0].url).toBe('https://example.com/active_challenges?scope=daily');
    await runMenuAction(screen, 'View quest');
    expect(routerMock.push).toHaveBeenCalledWith({ pathname: '/(tabs)/active_challenges', params: { scope: 'daily' } });
    await runMenuAction(screen, 'Delete');
    expect(Alert.alert.mock.calls[0][0]).toBe('Delete photo?');
    fetchPhotosByPinId.mockResolvedValue([mockPhoto]);
  });

  it('saves the full camera file, with no download, when this phone still has it', async () => {
    keptPhotoUri.mockResolvedValueOnce('file:///cache/kept-photos/me/photo-1.jpg');
    const screen = render(<ViewPhotoScreen />);
    await runMenuAction(screen, 'Save photo');
    await waitFor(() => expect(MediaLibrary.saveToLibraryAsync.mock.calls).toEqual([['file:///cache/kept-photos/me/photo-1.jpg']]));
    expect(keptPhotoUri).toHaveBeenCalledWith('photo-1');
    expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
  });

  it('downloads the normal photo when the camera file cannot be saved (e.g. iOS just cleared it)', async () => {
    keptPhotoUri.mockResolvedValueOnce('file:///cache/kept-photos/me/photo-1.jpg');
    MediaLibrary.saveToLibraryAsync.mockRejectedValueOnce(new Error('gone'));
    const screen = render(<ViewPhotoScreen />);
    await runMenuAction(screen, 'Save photo');
    await waitFor(() => expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalledTimes(2));
    expect(FileSystem.downloadAsync.mock.calls[0][0]).toBe('https://x/full.jpg');
  });

  it('forgets the camera file of a deleted photo', async () => {
    const { Alert } = require('react-native');
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    deletePhoto.mockResolvedValueOnce({ success: true });
    const screen = render(<ViewPhotoScreen />);
    await runMenuAction(screen, 'Delete');
    await act(async () => { await Alert.alert.mock.calls.at(-1)[2].find((button) => button.style === 'destructive').onPress(); });
    expect(forgetPhoto).toHaveBeenCalledWith('photo-1');
  });

  it('saves the raw photo without the watermark endpoint and cleans up the temp file', async () => {
    const screen = render(<ViewPhotoScreen />);
    await runMenuAction(screen, 'Save photo');

    await waitFor(() => expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalled());
    expect(FileSystem.downloadAsync).toHaveBeenCalledTimes(1);
    expect(FileSystem.downloadAsync.mock.calls[0][0]).toBe('https://x/full.jpg');
    expect(FileSystem.downloadAsync.mock.calls[0][0]).not.toMatch(/watermark/);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(FileSystem.downloadAsync.mock.calls[0][1], { idempotent: true });
    expect(MediaLibrary.requestPermissionsAsync).toHaveBeenCalledWith(true); // add-only
  });

  it('does not save to the library when the download fails', async () => {
    FileSystem.downloadAsync.mockResolvedValueOnce({ uri: 'file:///cache/x.jpg', status: 404 });
    const screen = render(<ViewPhotoScreen />);
    await runMenuAction(screen, 'Save photo');

    await waitFor(() => expect(FileSystem.deleteAsync).toHaveBeenCalled());
    expect(MediaLibrary.saveToLibraryAsync).not.toHaveBeenCalled();
  });

  it('clamps long comments and expands on tap', async () => {
    const screen = render(<ViewPhotoScreen />);
    const comment = await screen.findByText(mockLongText);
    expect(comment.props.numberOfLines).toBe(2);
    fireEvent.press(comment);
    expect(screen.getByText(mockLongText).props.numberOfLines).toBeUndefined();
  });

  it('fetches instead of bouncing when a fresh pin cache predates the opened photo', async () => {
    await writePinPhotosCache('pin-2', [{ _id: 'older', file_url: 'https://x/older.jpg' }]);
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-2', photoId: 'photo-1' });
    const screen = render(<ViewPhotoScreen />);

    expect(await screen.findByText('@me')).toBeTruthy();
    expect(fetchPhotosByPinId).toHaveBeenCalledWith('pin-2');
    expect(routerMock.back).not.toHaveBeenCalled();
  });

  it('renders a primed photo on the first render with no loading state or fade (instant open)', async () => {
    const photo = { ...mockPhoto, _id: 'photo-primed', file_url: 'https://x/primed.jpg', created_by_handle: 'ana' };
    primePinPhotoCache('pin-primed', photo);
    fetchPhotosByPinId.mockResolvedValueOnce([photo]);
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-primed', photoId: 'photo-primed', instant: '1' });

    // No awaiting: this is the synchronous first render.
    const screen = render(<ViewPhotoScreen />);

    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
    const detailImage = screen.UNSAFE_getAllByType(Image).find((img) => img.props.source?.uri === 'https://x/primed.jpg');
    expect(detailImage).toBeTruthy();
    expect(detailImage.props.transition).toBe(0);
    expect(screen.getByText('@ana')).toBeTruthy();
    await screen.findByText(mockLongText); // let the background refresh settle
  });

  it('restores the slide animation only once the instant push has finished', async () => {
    const navigation = require('expo-router').useNavigation();
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-1', photoId: 'photo-1', instant: '1' });
    const screen = render(<ViewPhotoScreen />);

    const [eventName, onTransitionEnd] = navigation.addListener.mock.calls.at(-1);
    expect(eventName).toBe('transitionEnd');
    expect(navigation.setOptions).not.toHaveBeenCalledWith({ animation: 'default' });
    onTransitionEnd({ data: { closing: false } });
    expect(navigation.setOptions).toHaveBeenCalledWith({ animation: 'default' });
    await screen.findByText(mockLongText);
  });

  it('shows the loading state first when the photo is not primed', async () => {
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-cold', photoId: 'photo-1' });
    const screen = render(<ViewPhotoScreen />);
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator).length).toBeGreaterThan(0);
    await screen.findByText(mockLongText);
  });
});

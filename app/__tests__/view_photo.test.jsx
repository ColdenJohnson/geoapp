/* eslint-env jest */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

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
  fetchPhotoReactions: jest.fn(async () => ({ groups: [], viewer_emoji: null })),
  fetchPhotosByPinId: jest.fn(async () => [mockPhoto]),
  likePhotoComment: jest.fn(),
  unlikePhotoComment: jest.fn(),
}));

jest.mock('@/lib/uploadQueue', () => ({
  removeUploadQueueItem: jest.fn(),
  retryUploadQueueItem: jest.fn(),
  subscribeUploadQueue: jest.fn(() => jest.fn()),
  syncQueuedPhotosForPin: jest.fn(async () => null),
}));

jest.mock('@/lib/apiClient', () => ({ PUBLIC_BASE_URL: 'https://api.example.com', PUBLIC_WEB_URL: 'https://example.com' }));

jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({
    surface: '#111', bg: '#000', border: '#333', text: '#fff', textMuted: '#999', textSecondary: '#aaa',
    primary: '#EB0A46', primaryTextOn: '#fff', danger: '#f00', barBorder: '#222',
  }),
}));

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
const { addPhotoReaction, fetchPhotosByPinId } = require('@/lib/api');
const { ActivityIndicator, Image } = require('react-native');
const { default: ViewPhotoScreen, REACTION_EMOJIS } = require('../view_photo');

describe('view_photo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Image.prefetch = jest.fn(() => Promise.resolve(true));
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-1', photoId: 'photo-1' });
  });

  it('offers the 😋 reaction', async () => {
    expect(REACTION_EMOJIS).toContain('😋');
    const screen = render(<ViewPhotoScreen />);
    const header = await screen.findByText('Comments');
    fireEvent(header, 'longPress', { nativeEvent: { pageX: 10, pageY: 10 } });
    fireEvent.press(await screen.findByText('😋'));
    await waitFor(() => expect(addPhotoReaction).toHaveBeenCalledWith('photo-1', '😋'));
  });

  it('saves the raw photo without the watermark endpoint and cleans up the temp file', async () => {
    const screen = render(<ViewPhotoScreen />);
    fireEvent.press(await screen.findByLabelText('Save photo to camera roll'));

    await waitFor(() => expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalled());
    expect(FileSystem.downloadAsync).toHaveBeenCalledTimes(1);
    expect(FileSystem.downloadAsync.mock.calls[0][0]).toBe('https://x/full.jpg');
    expect(FileSystem.downloadAsync.mock.calls[0][0]).not.toMatch(/watermark/);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(FileSystem.downloadAsync.mock.calls[0][1], { idempotent: true });
  });

  it('does not save to the library when the download fails', async () => {
    FileSystem.downloadAsync.mockResolvedValueOnce({ uri: 'file:///cache/x.jpg', status: 404 });
    const screen = render(<ViewPhotoScreen />);
    fireEvent.press(await screen.findByLabelText('Save photo to camera roll'));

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

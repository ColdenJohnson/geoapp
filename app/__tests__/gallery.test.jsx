/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchUserGalleryPage } from '@/lib/api';
import { galleryCacheKey } from '@/components/profile/useGalleryPages';
import GalleryScreen from '@/app/gallery';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: jest.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    setItem: jest.fn(async (key, value) => { store.set(key, value); }),
    __store: store,
  };
});

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return { AuthContext: React.createContext({ user: { uid: 'me' } }) };
});

jest.mock('@/lib/api', () => ({ fetchUserGalleryPage: jest.fn() }));
const { router } = require('expo-router');

const photo = (id) => ({ _id: id, pin_id: `pin-${id}`, file_url: `https://img/${id}.jpg`, thumb_url: `https://img/${id}_t.jpg`, createdAt: '2026-12-01T00:00:00Z' });

describe('GalleryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.__store.clear();
  });

  it('renders the cached first page before the network answers', async () => {
    AsyncStorage.__store.set(galleryCacheKey('me'), JSON.stringify({ photos: [photo('a')], nextCursor: null }));
    fetchUserGalleryPage.mockReturnValue(new Promise(() => {}));
    const { findByTestId } = render(<GalleryScreen />);
    expect(await findByTestId('grid-photo-a')).toBeTruthy();
  });

  it('appends the next page with the cursor', async () => {
    fetchUserGalleryPage
      .mockResolvedValueOnce({ photos: [photo('a'), photo('b')], nextCursor: 'cur-1', hidden: null })
      .mockResolvedValueOnce({ photos: [photo('b'), photo('c')], nextCursor: null, hidden: null });
    const { findByTestId, getByTestId, UNSAFE_getByType } = render(<GalleryScreen />);
    await findByTestId('grid-photo-b');

    const { FlatList } = require('react-native');
    await act(async () => { UNSAFE_getByType(FlatList).props.onEndReached(); });

    expect(fetchUserGalleryPage).toHaveBeenLastCalledWith('me', expect.objectContaining({ cursor: 'cur-1' }));
    await waitFor(() => expect(getByTestId('grid-photo-c')).toBeTruthy());
    expect(UNSAFE_getByType(FlatList).props.data.map((p) => p._id)).toEqual(['a', 'b', 'c']);

    await act(async () => { UNSAFE_getByType(FlatList).props.onEndReached(); });
    expect(fetchUserGalleryPage).toHaveBeenCalledTimes(2);
  });

  it('uses thumbnails for tiles and opens the tapped photo instantly', async () => {
    fetchUserGalleryPage.mockResolvedValue({ photos: [photo('a')], nextCursor: null, hidden: null });
    const { findByTestId, UNSAFE_getAllByType } = render(<GalleryScreen />);
    const tile = await findByTestId('grid-photo-a');
    const { Image } = require('react-native');
    expect(UNSAFE_getAllByType(Image)[0].props.source).toEqual({ uri: 'https://img/a_t.jpg' });
    fireEvent.press(tile);
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
      params: { pinId: 'pin-a', photoId: 'a', instant: '1' },
    });
  });

  it('shows the empty state only after the first page loaded', async () => {
    let resolve;
    fetchUserGalleryPage.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { queryByTestId, findByTestId } = render(<GalleryScreen />);
    await act(async () => {});
    expect(queryByTestId('gallery-empty')).toBeNull();
    await act(async () => { resolve({ photos: [], nextCursor: null, hidden: null }); });
    expect(await findByTestId('gallery-empty')).toBeTruthy();
  });
});

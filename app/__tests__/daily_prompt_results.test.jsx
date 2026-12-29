/* eslint-env jest */
import React from 'react';
import { Share } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import DailyPromptResultsScreen from '@/app/daily_prompt_results';
import { fetchDailyPromptResults } from '@/lib/api';
import { showGlobalToast } from '@/lib/globalToast';

jest.mock('expo-file-system', () => ({ cacheDirectory: 'file:///cache/', downloadAsync: jest.fn(async (_url, uri) => ({ status: 200, uri })) }));
jest.mock('@/lib/api', () => ({
  buildDailyPromptShareCardUrl: (id) => `https://api/daily-prompt/${id}/share-card`,
  fetchDailyPromptResults: jest.fn(),
}));
jest.mock('@/lib/apiClient', () => ({ getAuthHeader: jest.fn(async () => ({ Authorization: 'Bearer t' })), PUBLIC_WEB_URL: 'https://web' }));
jest.mock('@/lib/globalToast', () => ({ showGlobalToast: jest.fn() }));

const FileSystem = require('expo-file-system');
const { useLocalSearchParams } = require('expo-router');

const entry = (place) => ({ _id: `s${place}`, uid: `u${place}`, handle: `user${place}`, place, file_url: `https://img/${place}.jpg` });
const top = [entry(1), entry(2), entry(3)];

async function renderResults(viewer) {
  useLocalSearchParams.mockReturnValue({ challengeId: 'c1' });
  fetchDailyPromptResults.mockResolvedValue({ prompt: 'Something blue', top, viewer: viewer && { ...viewer, blurb: 'gg' } });
  const screen = render(<DailyPromptResultsScreen />);
  await screen.findByText('@user1');
  return screen;
}

describe('daily results', () => {
  let share;
  beforeEach(() => {
    jest.clearAllMocks();
    share = jest.spyOn(Share, 'share').mockResolvedValue({});
  });
  afterAll(() => useLocalSearchParams.mockReturnValue({}));

  it.each([1, 2, 3])('place %i has Share on their own photo as well as on the last slide', async (place) => {
    const screen = await renderResults(entry(place));
    expect(screen.getAllByText('Share')).toHaveLength(2);
  });

  it('has no Share for someone who did not enter', async () => {
    const screen = await renderResults(null);
    expect(screen.queryByText('Share')).toBeNull();
  });

  it('shares the downloaded card as an image, with no text to put Instagram off', async () => {
    const screen = await renderResults(entry(1));
    await act(async () => { fireEvent.press(screen.getAllByText('Share')[0]); });
    await waitFor(() => expect(share).toHaveBeenCalledWith({ url: 'file:///cache/daily-prompt-share-c1.png' }));
    expect(FileSystem.downloadAsync).toHaveBeenCalledWith(
      'https://api/daily-prompt/c1/share-card', 'file:///cache/daily-prompt-share-c1.png', { headers: { Authorization: 'Bearer t' } },
    );
  });

  it('says so instead of sharing an error page when the card cannot be made', async () => {
    FileSystem.downloadAsync.mockResolvedValueOnce({ status: 500 });
    const screen = await renderResults(entry(1));
    await act(async () => { fireEvent.press(screen.getAllByText('Share')[0]); });
    await waitFor(() => expect(showGlobalToast).toHaveBeenCalled());
    expect(share).not.toHaveBeenCalled();
  });
});

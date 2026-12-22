/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
}));

jest.mock('@/lib/api', () => ({ sendQuestChallenge: jest.fn() }));

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return { AuthContext: React.createContext({ user: { uid: 'me' } }) };
});

jest.mock('@/lib/globalToast', () => ({ showGlobalToast: jest.fn() }));

const { sendQuestChallenge } = require('@/lib/api');
const { showGlobalToast } = require('@/lib/globalToast');
const { default: QuestPickerSheet } = require('../QuestPickerSheet');

const friend = { uid: 'f1', handle: 'bo', display_name: 'Bo' };

describe('QuestPickerSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.keys(mockStore).forEach((key) => delete mockStore[key]);
    mockStore.ranked_quests_cache_me = JSON.stringify({
      challenges: [
        { pinId: 'p1', prompt: 'Find a red door', teaserThumb: 'https://img/1_t.jpg' },
        { pinId: 'p2', prompt: 'Best sunset photo' },
        { pinId: 'p3', prompt: 'Something with a dog' },
      ],
    });
  });

  async function renderSheet(props = {}) {
    const utils = render(<QuestPickerSheet visible friend={friend} onClose={jest.fn()} {...props} />);
    await act(async () => {});
    return utils;
  }

  it('searches the cached ranked quests', async () => {
    const { getByTestId, queryByTestId } = await renderSheet();
    expect(getByTestId('quest-picker-row-p1')).toBeTruthy();
    expect(getByTestId('quest-picker-row-p3')).toBeTruthy();

    fireEvent.changeText(getByTestId('quest-picker-search'), 'sun set');
    expect(getByTestId('quest-picker-row-p2')).toBeTruthy();
    expect(queryByTestId('quest-picker-row-p1')).toBeNull();
  });

  it('sends the challenge to the friend and marks it sent', async () => {
    sendQuestChallenge.mockResolvedValue({ success: true, challengeId: 'c1' });
    const onSent = jest.fn();
    const { getByTestId } = await renderSheet({ onSent });

    fireEvent.press(getByTestId('quest-picker-row-p1'));

    await waitFor(() => expect(getByTestId('quest-picker-sent-p1')).toBeTruthy());
    expect(sendQuestChallenge).toHaveBeenCalledWith('p1', 'f1');
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ pinId: 'p1' }));
    await waitFor(() => expect(JSON.parse(mockStore.challenge_sent_p1 || '[]')).toContain('f1'));
  });

  it('treats 409 already_sent as sent without an error or a second celebration', async () => {
    sendQuestChallenge.mockResolvedValue({ success: false, code: 'already_sent', error: 'Challenge already sent' });
    const onSent = jest.fn();
    const { getByTestId, queryByText } = await renderSheet({ onSent });

    fireEvent.press(getByTestId('quest-picker-row-p2'));

    await waitFor(() => expect(getByTestId('quest-picker-sent-p2')).toBeTruthy());
    expect(onSent).not.toHaveBeenCalled();
    expect(queryByText(/already sent/i)).toBeNull();
  });

  it('checks instantly, then reverts and toasts when the send ultimately fails', async () => {
    sendQuestChallenge.mockResolvedValue({ success: false, code: 'rejected', error: 'boom' });
    const { getByTestId, queryByTestId } = await renderSheet();
    fireEvent.press(getByTestId('quest-picker-row-p3'));
    expect(getByTestId('quest-picker-sent-p3')).toBeTruthy();
    await waitFor(() => expect(showGlobalToast).toHaveBeenCalled());
    await act(async () => {});
    expect(queryByTestId('quest-picker-sent-p3')).toBeNull();
    expect(showGlobalToast).toHaveBeenCalled();
    expect(mockStore['challenge_sent_p3'] ? JSON.parse(mockStore['challenge_sent_p3']) : []).toEqual([]);
  });
});

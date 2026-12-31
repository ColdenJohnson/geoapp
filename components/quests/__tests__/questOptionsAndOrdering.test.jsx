/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('@/lib/api', () => ({ fetchSavedQuests: jest.fn(), makeQuestDaily: jest.fn() }));
jest.mock('@/lib/pinChallengeCache', () => ({ readPinCommentsCache: jest.fn() }));
jest.mock('@/lib/photoCommentRanking', () => ({ getTopRankedPhotoComment: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));

const QuestOptionsPopup = require('@/components/quests/QuestOptionsPopup').default;
const {
  SESSION_CHALLENGE_CACHE,
  hideQuestForSession,
  isOfflineState,
  pinChallengedFirst,
  resetSessionChallengeCache,
  withoutHiddenQuests,
} = require('@/components/quests/questModel');

describe('QuestOptionsPopup', () => {
  const challenge = { pinId: 'q1', prompt: 'Find a duck', creatorHandle: '@maker', isSaved: false };

  it('offers View photos as the big action and Share/Save/Join/Report as small ones', () => {
    const onAction = jest.fn();
    const { getByTestId } = render(<QuestOptionsPopup challenge={challenge} onAction={onAction} onClose={jest.fn()} />);

    fireEvent.press(getByTestId('quest-options-view-photos'));
    expect(onAction).toHaveBeenLastCalledWith('view_photos');
    for (const id of ['share', 'save', 'join', 'report']) {
      fireEvent.press(getByTestId(`quest-options-${id}`));
      expect(onAction).toHaveBeenLastCalledWith(id);
    }
  });

  it('offers Daily only to admins, and the toast tells how it went', async () => {
    const onAction = jest.fn();
    const popup = (extra) => <QuestOptionsPopup challenge={challenge} onAction={onAction} onClose={jest.fn()} {...extra} />;
    const { queryByTestId, getByTestId, rerender } = render(popup());
    expect(queryByTestId('quest-options-daily')).toBeNull();
    rerender(popup({ canMakeDaily: true }));
    fireEvent.press(getByTestId('quest-options-daily'));
    expect(onAction).toHaveBeenLastCalledWith('daily');

    const { makeQuestDaily } = require('@/lib/api');
    const { makeDailyWithToast } = require('@/components/quests/makeDaily');
    const toast = jest.fn();
    makeQuestDaily.mockResolvedValueOnce({ success: true, position: 4 });
    await makeDailyWithToast('q1', toast);
    makeQuestDaily.mockResolvedValueOnce({ success: false, error: 'Already in the daily queue' });
    await makeDailyWithToast('q1', toast);
    expect(toast.mock.calls.map(([text]) => text)).toEqual(['In the daily queue, number 4', 'Already in the daily queue']);
  });

  it('closes from the backdrop', () => {
    const onClose = jest.fn();
    const { getByLabelText } = render(<QuestOptionsPopup challenge={challenge} onAction={jest.fn()} onClose={onClose} />);
    fireEvent.press(getByLabelText('Close quest options'));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('challenged quests lead the deck', () => {
  const plain = (pinId) => ({ pinId, challengeBanner: null });
  const challenged = (pinId) => ({ pinId, challengeBanner: { challengeId: `c-${pinId}`, senderHandle: 'amy' } });

  it('moves challenged quests first, keeping order otherwise', () => {
    const out = pinChallengedFirst([plain('a'), challenged('b'), plain('c'), challenged('d')]);
    expect(out.map((c) => c.pinId)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('leaves skipped (deferred) challenges where they are', () => {
    const out = pinChallengedFirst([plain('a'), challenged('b'), plain('c')], ['b']);
    expect(out.map((c) => c.pinId)).toEqual(['a', 'b', 'c']);
  });
});

describe('reported quests', () => {
  it('are stripped from the session cache and from later lists', () => {
    resetSessionChallengeCache('reporter');
    SESSION_CHALLENGE_CACHE.all = [{ pinId: 'a' }, { pinId: 'b' }];
    hideQuestForSession('a');
    expect(SESSION_CHALLENGE_CACHE.all.map((c) => c.pinId)).toEqual(['b']);
    expect(withoutHiddenQuests([{ pinId: 'a' }, { pinId: 'c' }]).map((c) => c.pinId)).toEqual(['c']);
  });
});

describe('isOfflineState', () => {
  it('is offline only without a connection, not when the reachability probe fails', () => {
    expect(isOfflineState({ isConnected: false, isInternetReachable: false })).toBe(true);
    expect(isOfflineState({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(isOfflineState({ isConnected: true, isInternetReachable: null })).toBe(false);
  });
});

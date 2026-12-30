/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import FeedCard from '@/components/feed/FeedCard';
import { DOUBLE_TAP_MS } from '@/components/feed/FeedPhoto';
import { commentOnFeedItem, reactToFeedItem } from '@/lib/feedStore';

jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({}) }));
jest.mock('@/lib/api', () => ({ addPhotoReaction: jest.fn(), deletePhotoReaction: jest.fn(), createPhotoComment: jest.fn() }));
jest.mock('@/lib/social', () => ({
  ...jest.requireActual('@/lib/social'),
  reportWithReason: jest.fn((t, id, done) => done(true)),
}));
jest.mock('@/lib/actionSheet', () => ({ showActionSheet: jest.fn() }));
jest.mock('@/lib/feedStore', () => ({
  reactToFeedItem: jest.fn(),
  commentOnFeedItem: jest.fn(),
  removeFeedPhoto: jest.fn(),
  removeFeedUser: jest.fn(),
}));

const item = {
  id: 'a',
  source: 'friend',
  actor: { uid: 'u1', handle: 'ana' },
  pin_id: 'pin-a',
  prompt: 'Find a red door',
  photo: { _id: 'p1', file_url: 'https://img/a.jpg', thumb_url: 'https://img/a_t.jpg' },
  created_at: new Date().toISOString(),
  reactions: [{ emoji: '🦆', count: 2 }],
  my_reaction: null,
  comment_count: 3,
  top_comments: [{ id: 'c1', handle: 'bo', text: 'ha' }, { id: 'c2', handle: 'cy', text: 'cool' }],
};

function setup(props = {}) {
  const onOpen = jest.fn();
  const utils = render(<FeedCard item={item} width={393} me={{ uid: 'me' }} onOpen={onOpen} onOpenQuest={jest.fn()} onOpenProfile={jest.fn()} {...props} />);
  return { onOpen, ...utils };
}

describe('FeedCard gestures', () => {
  beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
  afterEach(() => { jest.useRealTimers(); });

  it('single tap opens after the double-tap window', () => {
    const { getByTestId, onOpen } = setup();
    fireEvent.press(getByTestId('feed-photo-a'));
    expect(onOpen).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(DOUBLE_TAP_MS + 5); });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('double tap reacts with the duck and does not open', () => {
    const { getByTestId, onOpen } = setup();
    fireEvent.press(getByTestId('feed-photo-a'));
    fireEvent.press(getByTestId('feed-photo-a'));
    act(() => { jest.advanceTimersByTime(DOUBLE_TAP_MS * 2); });
    expect(reactToFeedItem).toHaveBeenCalledWith('a', '🦆');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('long press and the pills open the picker; picking reacts', () => {
    const { getByTestId, queryByTestId } = setup();
    expect(queryByTestId('reaction-picker')).toBeNull();
    fireEvent(getByTestId('feed-photo-a'), 'longPress');
    fireEvent.press(getByTestId('reaction-option-🔥'));
    expect(reactToFeedItem).toHaveBeenCalledWith('a', '🔥');
  });
});

describe('FeedCard social', () => {
  it('shows top comments, the remaining count and posts a comment', () => {
    const { getByText, getByTestId } = setup();
    expect(getByText('1 more comment')).toBeTruthy();
    fireEvent.changeText(getByTestId('comment-input'), 'nice one');
    fireEvent.press(getByTestId('comment-send'));
    expect(commentOnFeedItem).toHaveBeenCalledWith('a', 'nice one', { uid: 'me' }, undefined);
  });

  it('has no reactions or comment input on quest-only items', () => {
    const { queryByTestId, getByText } = setup({ item: { ...item, photo: null } });
    expect(queryByTestId('comment-input')).toBeNull();
    expect(queryByTestId('reaction-pills')).toBeNull();
    expect(getByText('Find a red door')).toBeTruthy();
  });

  it('comment items are a compact row (no full photo) that opens the photo', () => {
    const owner = { uid: 'u9', handle: 'bob' };
    const { getByText, getByTestId, queryByTestId, onOpen } = setup({
      item: { ...item, type: 'comment', comment_text: 'love this', photo: { ...item.photo, created_by: 'u9', owner } },
    });
    expect(getByText('love this')).toBeTruthy();
    expect(getByText(/commented on @bob's photo/)).toBeTruthy();
    expect(queryByTestId('feed-photo-a')).toBeNull();
    fireEvent.press(getByTestId('feed-comment-row'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('FeedCard layout', () => {
  const long = 'Take a photo of something that looks like it is smiling at you from across the street';

  it('shows the full prompt under the photo, never truncated, and opens the quest on tap', () => {
    const onOpenQuest = jest.fn();
    const { getByTestId, getByText } = setup({ item: { ...item, prompt: long }, onOpenQuest });
    const prompt = getByText(long);
    expect(prompt.props.numberOfLines).toBeUndefined();
    fireEvent.press(getByTestId('feed-prompt'));
    expect(onOpenQuest).toHaveBeenCalledTimes(1);
  });

  it('puts the source label in a quiet badge, and none on friend items', () => {
    const { getByText, queryByText, rerender } = setup({ item: { ...item, source: 'same_quest' } });
    expect(getByText('Same quest')).toBeTruthy();
    rerender(<FeedCard item={item} width={393} me={{ uid: 'me' }} />);
    expect(queryByText('Same quest')).toBeNull();
    expect(queryByText('Trending')).toBeNull();
  });

  it('so does the top photo of a day', () => {
    const { getByText } = setup({ item: { ...item, source: 'trending', highlight: 'top_photo' } });
    expect(getByText('Top photo')).toBeTruthy();
  });
});

describe('FeedCard report', () => {
  it('a successful report hides the photo from the feed', async () => {
    const { getByLabelText } = setup();
    require('@/lib/actionSheet').showActionSheet.mockClear();
    fireEvent.press(getByLabelText('More'));
    const report = require('@/lib/actionSheet').showActionSheet.mock.calls.at(-1)[0].find((a) => a?.label === 'Report');
    report.onPress();
    expect(require('@/lib/feedStore').removeFeedPhoto).toHaveBeenCalledWith('p1');
  });
});

describe('FeedCard menu', () => {
  const sheet = () => require('@/lib/actionSheet').showActionSheet.mock.calls.at(-1)[0].filter(Boolean).map((a) => a.label);

  it('others\' photos: View profile, View quest, Share, Report, Block', () => {
    const { getByLabelText } = setup();
    fireEvent.press(getByLabelText('More'));
    expect(sheet()).toEqual(['View profile', 'View quest', 'Share', 'Report', 'Block']);
  });

  it('own photos have no Report, Block or View profile', () => {
    const { getByLabelText } = setup({ me: { uid: 'u1' } });
    fireEvent.press(getByLabelText('More'));
    expect(sheet()).toEqual(['View quest', 'Share']);
  });
});

describe('FeedCard reaction control', () => {
  it('is bottom right with a touch area well beyond the pills', () => {
    const { StyleSheet } = require('react-native');
    const { getByTestId } = setup();
    const pills = getByTestId('reaction-pills');
    const { paddingLeft, paddingTop } = StyleSheet.flatten(pills.props.style);
    expect(Math.min(paddingLeft, paddingTop)).toBeGreaterThanOrEqual(40);
    let overlay = pills.parent;
    while (overlay && !StyleSheet.flatten(overlay.props.style)?.justifyContent) overlay = overlay.parent;
    expect(StyleSheet.flatten(overlay.props.style)).toMatchObject({ justifyContent: 'flex-end', alignItems: 'flex-end' });
    fireEvent.press(pills);
    expect(getByTestId('reaction-picker')).toBeTruthy();
  });
});

describe('FeedCard daily quest', () => {
  const locked = {
    ...item, id: 'daily:s1', type: 'daily_locked', photo: null, pin_id: null, prompt: 'Something round',
    reactions: [], comment_count: 0, top_comments: [], daily: { challenge_id: 'c1', place: null },
  };
  const unlocked = {
    ...locked, type: 'daily', pin_id: 'c1',
    photo: { _id: 's1', file_url: 'https://img/d.jpg', thumb_url: null, created_by: 'u1', daily_submission: true, daily_unpublished: true },
  };

  it('locked: a compact row, no photo, that opens the submit camera', () => {
    const onOpenDaily = jest.fn();
    const { getByText, getByTestId, queryByTestId } = setup({ item: locked, onOpenDaily });
    expect(getByText('@ana completed the daily quest')).toBeTruthy();
    expect(getByText('Submit yours to see it')).toBeTruthy();
    expect(queryByTestId('feed-photo-daily:s1')).toBeNull();
    fireEvent.press(getByTestId('feed-daily-locked'));
    expect(onOpenDaily).toHaveBeenCalledWith(locked);
  });

  it('unlocks in place into a card like any other, plus the Daily Quest label', () => {
    jest.useFakeTimers();
    const { getByText, getByTestId, getByLabelText, onOpen, rerender } = setup({ item: locked });
    rerender(<FeedCard item={unlocked} width={393} me={{ uid: 'me' }} onOpen={onOpen} />);
    expect(getByText(/Daily Quest/)).toBeTruthy();
    expect(getByText(/Something round/)).toBeTruthy();

    const photo = getByTestId('feed-photo-daily:s1');
    fireEvent.press(photo);
    fireEvent.press(photo);
    act(() => { jest.advanceTimersByTime(DOUBLE_TAP_MS * 2); });
    expect(reactToFeedItem).toHaveBeenCalledWith('daily:s1', '🦆');
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.press(photo);
    act(() => { jest.advanceTimersByTime(DOUBLE_TAP_MS + 5); });
    expect(onOpen).toHaveBeenCalledWith(unlocked);

    fireEvent.press(getByTestId('reaction-pills'));
    fireEvent.press(getByTestId('reaction-option-🔥'));
    expect(reactToFeedItem).toHaveBeenCalledWith('daily:s1', '🔥');
    fireEvent.changeText(getByTestId('comment-input'), 'so round');
    fireEvent.press(getByTestId('comment-send'));
    expect(commentOnFeedItem).toHaveBeenCalledWith('daily:s1', 'so round', { uid: 'me' }, undefined);

    fireEvent.press(getByLabelText('More'));
    const actions = require('@/lib/actionSheet').showActionSheet.mock.calls.at(-1)[0].filter(Boolean);
    expect(actions.map((a) => a.label)).toEqual(['View profile', 'View quest', 'Share', 'Report', 'Block']);
    actions.find((a) => a.label === 'Report').onPress();
    expect(require('@/lib/social').reportWithReason).toHaveBeenCalledWith('photo', 's1', expect.any(Function));
    jest.useRealTimers();
  });

  it.each([
    [1, 'daily_winner', 'won the daily quest'],
    [2, 'daily_place', 'placed 2nd in the daily quest'],
    [3, 'daily_place', 'placed 3rd in the daily quest'],
  ])('place %i: a normal photo card with the medal and no source badge', (place, kind, label) => {
    const { getByText, getByTestId, queryByText } = setup({
      item: { ...item, type: kind, source: 'trending', daily: { challenge_id: 'c1', place } },
    });
    expect(getByText(label)).toBeTruthy();
    expect(getByText(/Daily Quest/)).toBeTruthy();
    expect(getByTestId(`daily-place-${place}`)).toBeTruthy();
    expect(getByTestId('feed-photo-a')).toBeTruthy();
    expect(getByTestId('reaction-pills')).toBeTruthy();
    expect(getByTestId('comment-input')).toBeTruthy();
    expect(queryByText('Trending')).toBeNull();
  });

  it('a friend of a friend gets their own label', () => {
    const { getByText, queryByText } = setup({ item: { ...item, source: 'trending', label: 'friend_of_friend' } });
    expect(getByText('Friend of a friend')).toBeTruthy();
    expect(queryByText('Trending')).toBeNull();
  });

  it('so does the top photo of a day', () => {
    const { getByText } = setup({ item: { ...item, source: 'trending', highlight: 'top_photo' } });
    expect(getByText('Top photo')).toBeTruthy();
  });
});

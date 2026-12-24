/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import FeedCard from '@/components/feed/FeedCard';
import { DOUBLE_TAP_MS } from '@/components/feed/FeedPhoto';
import { commentOnFeedItem, reactToFeedItem } from '@/lib/feedStore';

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

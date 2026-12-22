/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import FeedCard from '@/components/feed/FeedCard';
import { DOUBLE_TAP_MS } from '@/components/feed/FeedPhoto';
import { commentOnFeedItem, reactToFeedItem } from '@/lib/feedStore';

jest.mock('@/lib/api', () => ({ addPhotoReaction: jest.fn(), deletePhotoReaction: jest.fn(), createPhotoComment: jest.fn() }));
jest.mock('@/lib/feedStore', () => ({
  reactToFeedItem: jest.fn(),
  commentOnFeedItem: jest.fn(),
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

  it('comment items show the comment and credit the photo owner', () => {
    const owner = { uid: 'u9', handle: 'bob' };
    const onOpenProfile = jest.fn();
    const { getByText, getByTestId } = setup({
      item: { ...item, type: 'comment', comment_text: 'love this', photo: { ...item.photo, created_by: 'u9', owner } },
      onOpenProfile,
    });
    expect(getByText('love this')).toBeTruthy();
    expect(getByText("commented on @bob's photo")).toBeTruthy();
    fireEvent.press(getByTestId('feed-comment-context'));
    expect(onOpenProfile).toHaveBeenCalledWith('u9');
  });
});

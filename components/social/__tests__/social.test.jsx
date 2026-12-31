/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import { CommentInput, InlineComments, ReactionPicker, ReactionPills, REACTION_EMOJIS } from '@/components/social';

jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({ achievementCatalog: [{ id: 'elo_1500', description: 'Reach 1500 global ELO' }] }) }));
jest.mock('@/lib/reactionUnlocks', () => ({
  ...jest.requireActual('@/lib/reactionUnlocks'),
  refreshReactionUnlocks: jest.fn(),
  useReactionUnlocks: jest.fn(() => null),
}));
const { useReactionUnlocks } = require('@/lib/reactionUnlocks');
const { router } = require('expo-router');

jest.mock('@/lib/api', () => ({ addPhotoReaction: jest.fn(), deletePhotoReaction: jest.fn(), createPhotoComment: jest.fn() }));

describe('ReactionPills', () => {
  it('shows counts, collapses extras and opens the picker on press', () => {
    const onPress = jest.fn();
    const reactions = [
      { emoji: '🦆', count: 4 }, { emoji: '❤️', count: 1 }, { emoji: '🔥', count: 1 },
      { emoji: '😂', count: 1 }, { emoji: '💀', count: 2 },
    ];
    const { getByTestId, getByText, queryByTestId } = render(<ReactionPills reactions={reactions} myReaction="❤️" onPress={onPress} />);
    expect(getByText('4')).toBeTruthy();
    expect(queryByTestId('reaction-pill-💀')).toBeNull();
    expect(getByText('+2')).toBeTruthy();
    fireEvent.press(getByTestId('reaction-pills'));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('ReactionPicker', () => {
  it('offers the 9 emojis and reports the pick, or null for your current one', () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    const { getByTestId } = render(<ReactionPicker visible selected="🦆" onSelect={onSelect} onClose={onClose} />);
    expect(REACTION_EMOJIS).toHaveLength(9);
    fireEvent.press(getByTestId('reaction-option-🔥'));
    expect(onSelect).toHaveBeenLastCalledWith('🔥');
    fireEvent.press(getByTestId('reaction-option-🦆'));
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  describe('with emojis to unlock', () => {
    const items = [
      { emoji: '🤝', kind: 'invite', id: 'invites_1', label: '1 friend', threshold: 1, progress: 1, unlocked: true },
      { emoji: '🎉', kind: 'invite', id: 'invites_3', label: '3 friends', threshold: 3, progress: 1, unlocked: false },
      { emoji: '👑', kind: 'achievement', id: 'elo_1500', label: 'Epic Quest', threshold: 1500, progress: 1040, unlocked: false },
    ];
    beforeEach(() => useReactionUnlocks.mockReturnValue({ items, invitesJoined: 1 }));
    afterEach(() => useReactionUnlocks.mockReturnValue(null));

    it('lets you pick what you unlocked; a locked one only says how to get it', () => {
      const onSelect = jest.fn();
      const onClose = jest.fn();
      const { getByTestId, queryByTestId, getByText } = render(<ReactionPicker visible onSelect={onSelect} onClose={onClose} />);
      expect(queryByTestId('reaction-option-🎉')).toBeNull();

      expect(queryByTestId('reaction-hint')).toBeNull();
      fireEvent.press(getByTestId('reaction-locked-👑'));
      expect(getByText('Earn Epic Quest')).toBeTruthy();
      expect(getByText('Reach 1500 global ELO · 1040/1500')).toBeTruthy();
      expect(queryByTestId('reaction-invite')).toBeNull();
      fireEvent.press(getByTestId('reaction-locked-🎉'));
      expect(getByText('Invite 3 friends')).toBeTruthy();
      expect(getByText('1 of 3 joined')).toBeTruthy();
      expect(onSelect).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('reaction-invite'));
      expect(onClose).toHaveBeenCalled();
      expect(router.push).toHaveBeenCalledWith('/friends');

      fireEvent.press(getByTestId('reaction-option-🤝'));
      expect(onSelect).toHaveBeenCalledWith('🤝');
    });

    it('your current reaction can always be removed', () => {
      const onSelect = jest.fn();
      const { getByTestId } = render(<ReactionPicker visible selected="👑" onSelect={onSelect} onClose={jest.fn()} />);
      fireEvent.press(getByTestId('reaction-option-👑'));
      expect(onSelect).toHaveBeenCalledWith(null);
    });
  });
});

describe('InlineComments', () => {
  const comments = [{ id: 'a', handle: 'ana', text: 'nice' }, { id: 'b', handle: 'bo', text: 'wow' }];

  it('renders lines and an "N more comments" link', () => {
    const onOpenAll = jest.fn();
    const { getByText, getByTestId } = render(<InlineComments comments={comments} total={6} onOpenAll={onOpenAll} />);
    expect(getByText('4 more comments')).toBeTruthy();
    fireEvent.press(getByTestId('inline-comments-more'));
    expect(onOpenAll).toHaveBeenCalled();
  });

  it('has no link when everything is shown, and nothing when empty', () => {
    const { queryByTestId, toJSON } = render(<InlineComments comments={comments} total={2} />);
    expect(queryByTestId('inline-comments-more')).toBeNull();
    expect(render(<InlineComments comments={[]} total={0} />).toJSON()).toBeNull();
    expect(toJSON()).toBeTruthy();
  });
});

describe('CommentInput', () => {
  it('submits trimmed text once and clears the field', () => {
    const onSubmit = jest.fn();
    const { getByTestId, queryByTestId } = render(<CommentInput me={{ handle: 'me' }} onSubmit={onSubmit} />);
    expect(queryByTestId('comment-send')).toBeNull();
    fireEvent.changeText(getByTestId('comment-input'), '  hello  ');
    fireEvent.press(getByTestId('comment-send'));
    expect(onSubmit).toHaveBeenCalledWith('hello');
    expect(getByTestId('comment-input').props.value).toBe('');
    fireEvent(getByTestId('comment-input'), 'submitEditing');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('suggests friends after @ and inserts the picked handle', () => {
    const friends = [{ uid: 'a', handle: 'alice', display_name: 'Alice' }, { uid: 'b', handle: 'bob', display_name: 'Bob' }];
    const { getByTestId, queryByTestId } = render(<CommentInput me={{ handle: 'me' }} friends={friends} onSubmit={jest.fn()} />);
    fireEvent.changeText(getByTestId('comment-input'), 'nice @a');
    expect(queryByTestId('mention-row-bob')).toBeNull();
    fireEvent.press(getByTestId('mention-row-alice'));
    expect(getByTestId('comment-input').props.value).toBe('nice @alice ');
    expect(queryByTestId('mention-row-alice')).toBeNull();
  });
});

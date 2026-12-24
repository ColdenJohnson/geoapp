/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import { CommentInput, InlineComments, ReactionPicker, ReactionPills, REACTION_EMOJIS } from '@/components/social';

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

/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import ActivityRow from '@/components/activity/ActivityRow';
import { openActivityItem } from '@/components/activity/openActivityItem';

const actor = { uid: 'u1', handle: 'ava', display_name: 'Ava', avatar: null };
const base = { id: 'x', actor, photo: { id: 'p1', thumb_url: 'https://img/t.jpg' }, pin: { id: 'q1', prompt: 'Something blue' }, created_at: new Date().toISOString() };

describe('ActivityRow', () => {
  it('describes a reaction with its emoji and a thumb', () => {
    const { getByText, UNSAFE_getAllByType } = render(<ActivityRow item={{ ...base, type: 'reaction', emoji: '🦆' }} />);
    expect(getByText(/reacted 🦆/)).toBeTruthy();
    const { Image } = require('react-native');
    expect(UNSAFE_getAllByType(Image).some((img) => img.props.source?.uri === 'https://img/t.jpg')).toBe(true);
  });

  it('quotes a comment and shows the quest prompt for challenges', () => {
    const { getByText, rerender } = render(<ActivityRow item={{ ...base, type: 'comment', text: 'wow' }} />);
    expect(getByText(/“wow”/)).toBeTruthy();
    rerender(<ActivityRow item={{ ...base, photo: null, type: 'challenge_received' }} />);
    expect(getByText(/@ava challenged you/)).toBeTruthy();
    expect(getByText('Something blue')).toBeTruthy();
  });

  it('says when the comment tags you', () => {
    const { getByText, getByLabelText } = render(<ActivityRow item={{ ...base, type: 'comment', mentioned: true, text: 'look @me' }} />);
    expect(getByLabelText('Ava mentioned you in a comment')).toBeTruthy();
    expect(getByText(/“look @me”/)).toBeTruthy();
  });

  it('friend requests offer accept and decline, then show the answer', () => {
    const onAccept = jest.fn();
    const onDecline = jest.fn();
    const item = { ...base, photo: null, pin: null, type: 'friend_request' };
    const { getByTestId, queryByTestId, rerender } = render(<ActivityRow item={item} onAccept={onAccept} onDecline={onDecline} />);
    fireEvent.press(getByTestId('activity-accept-x'));
    fireEvent.press(getByTestId('activity-decline-x'));
    expect(onAccept).toHaveBeenCalled();
    expect(onDecline).toHaveBeenCalled();
    rerender(<ActivityRow item={item} resolved="accepted" />);
    expect(queryByTestId('activity-accept-x')).toBeNull();
    expect(getByTestId('activity-resolved-x')).toHaveTextContent('Friends');
  });
});

describe('openActivityItem', () => {
  beforeEach(() => require('@/lib/navigation').resetNavigationLock());

  it('routes photo items to the photo, challenges to the quest page, requests to the profile', () => {
    const router = { push: jest.fn() };
    openActivityItem(router, { ...base, type: 'reaction' });
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
      params: { pinId: 'q1', photoId: 'p1', instant: '1' },
    });
    router.push.mockClear();
    require('@/lib/navigation').resetNavigationLock();
    openActivityItem(router, { ...base, type: 'challenge_received', photo: null });
    openActivityItem(router, { ...base, type: 'challenge_received', photo: null }); // double tap
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/view_photochallenge',
      params: { pinId: 'q1', message: 'Something blue', created_by_handle: '' },
    });
    require('@/lib/navigation').resetNavigationLock();
    openActivityItem(router, { ...base, type: 'friend_request', pin: null });
    expect(router.push).toHaveBeenLastCalledWith('/user_profile/u1');
  });
});

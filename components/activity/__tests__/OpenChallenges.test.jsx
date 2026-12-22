/* eslint-env jest */
import React from 'react';
import { useRouter } from 'expo-router';
import { fireEvent, render } from '@testing-library/react-native';

import OpenChallenges from '@/components/activity/OpenChallenges';
import { declineQuestChallenge } from '@/lib/api';
import { removePendingChallenge, useFeed } from '@/lib/feedStore';
import { resetNavigationLock } from '@/lib/navigation';

jest.mock('@/lib/api', () => ({ declineQuestChallenge: jest.fn(() => Promise.resolve({ success: true })) }));
jest.mock('@/lib/feedStore', () => ({ useFeed: jest.fn(), removePendingChallenge: jest.fn() }));

const make = (n) => ({
  id: `c${n}`,
  pin_id: `p${n}`,
  prompt: `Quest ${n}`,
  sender: { uid: `u${n}`, handle: `friend${n}`, display_name: null, photo_url: null },
  cover_photo: null,
});

describe('OpenChallenges', () => {
  const router = useRouter();
  beforeEach(() => {
    jest.clearAllMocks();
    resetNavigationLock();
  });

  it('renders nothing when there are no open challenges', () => {
    useFeed.mockReturnValue({ pendingChallenges: [] });
    const { queryByTestId } = render(<OpenChallenges />);
    expect(queryByTestId('open-challenges')).toBeNull();
  });

  it('shows at most five, sender small and prompt big', () => {
    useFeed.mockReturnValue({ pendingChallenges: [1, 2, 3, 4, 5, 6, 7].map(make) });
    const { getByText, queryByTestId } = render(<OpenChallenges />);
    expect(getByText('@friend1 challenged you')).toBeTruthy();
    expect(getByText('Quest 5')).toBeTruthy();
    expect(queryByTestId('open-challenge-c6')).toBeNull();
  });

  it('routes avatar to the profile, middle to the camera, thumb to the quest, and declines optimistically', () => {
    useFeed.mockReturnValue({ pendingChallenges: [make(1)] });
    const { getByTestId } = render(<OpenChallenges />);
    fireEvent.press(getByTestId('open-challenge-sender-c1'));
    expect(router.push).toHaveBeenLastCalledWith('/user_profile/u1');
    fireEvent.press(getByTestId('open-challenge-c1'));
    expect(router.push).toHaveBeenLastCalledWith(expect.objectContaining({
      pathname: '/upload',
      params: expect.objectContaining({ pinId: 'p1', prompt: 'Quest 1' }),
    }));
    fireEvent.press(getByTestId('open-challenge-quest-c1'));
    expect(router.push).toHaveBeenLastCalledWith({
      pathname: '/view_photochallenge',
      params: { pinId: 'p1', message: 'Quest 1', created_by_handle: '' },
    });
    fireEvent.press(getByTestId('open-challenge-decline-c1'));
    expect(removePendingChallenge).toHaveBeenCalledWith('c1');
    expect(declineQuestChallenge).toHaveBeenCalledWith('c1');
  });
});

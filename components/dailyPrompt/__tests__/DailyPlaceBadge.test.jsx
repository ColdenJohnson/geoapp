/* eslint-env jest */
import React from 'react';
import { render } from '@testing-library/react-native';

import DailyPlaceBadge from '../DailyPlaceBadge';
import PhotoTile from '@/components/quests/PhotoTile';
import { Tile } from '@/components/profile/PhotoGrid';

jest.mock('expo-blur', () => ({ BlurView: () => null }));

describe('DailyPlaceBadge', () => {
  it('labels 1st, 2nd and 3rd, and renders nothing for anything else', () => {
    [[1, '1st'], [2, '2nd'], [3, '3rd']].forEach(([place, label]) => {
      expect(render(<DailyPlaceBadge place={place} />).getByText(label)).toBeTruthy();
    });
    [null, undefined, 0, 4].forEach((place) => {
      expect(render(<DailyPlaceBadge place={place} />).toJSON()).toBeNull();
    });
  });

  it('shows on quest tiles and profile tiles of photos that placed', () => {
    const photo = { _id: 'p1', file_url: 'https://img/1.jpg', daily_place: 2 };
    const size = { width: 100, height: 133 };
    expect(render(<PhotoTile photo={photo} {...size} onPress={jest.fn()} />).getByTestId('daily-place-2')).toBeTruthy();
    expect(render(<Tile photo={photo} size={size} index={0} />).getByTestId('daily-place-2')).toBeTruthy();
    expect(render(<Tile photo={{ ...photo, daily_place: null }} size={size} index={0} />).queryByTestId('daily-place-2')).toBeNull();
  });
});

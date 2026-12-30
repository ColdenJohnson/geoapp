/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import AchievementsRow from '@/components/profile/AchievementsRow';
import ProfileHeader, { buildProfileStats } from '@/components/profile/ProfileHeader';
import PhotoGrid from '@/components/profile/PhotoGrid';
import ProfilePhotos from '@/components/profile/ProfilePhotos';
import { AchievementCelebrationModal } from '@/components/ui/AchievementCelebrationModal';
import { AchievementsCatalogModal } from '@/components/ui/AchievementsCatalogModal';
import { achievementSymbol } from '@/components/profile/achievementSymbols';

jest.mock('@/lib/api', () => ({}));

const catalog = [
  { id: 'photos_1', label: 'First Photo', description: 'Upload your first photo', icon: 'camera-alt', metric: 'photo_count', threshold: 1 },
  { id: 'photos_10', label: 'Many Photos', description: 'Upload 10 photos', icon: 'photo-camera', metric: 'photo_count', threshold: 10 },
  { id: 'popular', label: 'Popular', description: 'Add 10 friends', icon: 'people', metric: 'friend_count', threshold: 10 },
];

describe('ProfileHeader', () => {
  it('shows name, handle, bio and stats', () => {
    const stats = buildProfileStats({ stats: { photo_count: 7, friend_count: 3, current_streak: 4 }, profile: {} });
    const { getByText, getByLabelText } = render(
      <ProfileHeader profile={{ display_name: 'Test User', handle: 'tester', bio: 'Hello' }} stats={stats} />
    );
    expect(getByText('Test User')).toBeTruthy();
    expect(getByText('@tester')).toBeTruthy();
    expect(getByText('Hello')).toBeTruthy();
    expect(getByLabelText('7 photos')).toBeTruthy();
    expect(getByLabelText('4 day streak')).toBeTruthy();
  });

  it('falls back to the profile doc for photo count on public profiles', () => {
    expect(buildProfileStats({ stats: null, profile: { photo_count: 5 } }).find((s) => s.key === 'photos').value).toBe(5);
  });
});

describe('AchievementsRow', () => {
  it('shows n/total and opens the catalog', () => {
    const onPress = jest.fn();
    const { getByText, getByTestId } = render(
      <AchievementsRow achievementCatalog={catalog} earnedAchievements={[{ id: 'photos_10' }]} onPress={onPress} />
    );
    expect(getByText('1/3')).toBeTruthy();
    fireEvent.press(getByTestId('achievements-open'));
    expect(onPress).toHaveBeenCalled();
  });

  it('renders nothing without a catalog', () => {
    const { toJSON } = render(<AchievementsRow achievementCatalog={[]} onPress={() => {}} />);
    expect(toJSON()).toBeNull();
  });
});

describe('AchievementsCatalogModal', () => {
  it('lists every achievement with its one-line how-to', () => {
    const { getByText } = render(
      <AchievementsCatalogModal achievementCatalog={catalog} earnedBadgeIds={['photos_1']} visible onClose={() => {}} />
    );
    expect(getByText('1/3')).toBeTruthy();
    expect(getByText('Many Photos')).toBeTruthy();
    expect(getByText('Add 10 friends')).toBeTruthy();
  });
});

describe('achievementSymbol', () => {
  it('maps catalog icons to SF symbols with a fallback', () => {
    expect(achievementSymbol('flag')).toBe('flag.fill');
    expect(achievementSymbol('unknown')).toBe('star.fill');
  });
});

describe('ProfilePhotos', () => {
  const photo = (id) => ({ _id: id, thumb_url: `https://img/${id}.jpg` });

  it('renders top photos and opens one', () => {
    const onPressPhoto = jest.fn();
    const { getByTestId } = render(<ProfilePhotos topPhotos={[photo('a'), photo('b')]} onPressPhoto={onPressPhoto} showAllLabel />);
    fireEvent.press(getByTestId('top-photo-a'));
    expect(onPressPhoto).toHaveBeenCalledWith(expect.objectContaining({ _id: 'a' }));
  });

  it('shows the score on top photos but not on the full gallery grid', () => {
    const rated = { ...photo('a'), global_elo: 1287 };
    const top = render(<ProfilePhotos topPhotos={[rated, photo('b')]} />);
    expect(top.getByText('1287')).toBeTruthy();
    expect(top.getByText('1000')).toBeTruthy(); // never voted on, same fallback as quest tiles
    const grid = render(<PhotoGrid photos={[rated]} />);
    expect(grid.getByTestId('grid-photo-a')).toBeTruthy();
    expect(grid.queryByText('1287')).toBeNull();
  });

  it('shows the daily quest medal and the score together on a top photo', () => {
    const { getByTestId, getByText } = render(<ProfilePhotos topPhotos={[{ ...photo('a'), global_elo: 1287, daily_place: 2 }]} />);
    expect(getByTestId('daily-place-2')).toBeTruthy();
    expect(getByText('1287')).toBeTruthy();
  });

  it('shows a lock when the gallery is hidden and nothing without photos', () => {
    const { getByTestId, queryByTestId } = render(<ProfilePhotos topPhotos={[]} hidden />);
    expect(getByTestId('gallery-hidden')).toBeTruthy();
    expect(queryByTestId('profile-top-photos')).toBeNull();
  });
});

describe('achievements that come with an emoji', () => {
  const [first, ...rest] = catalog;
  const withEmoji = [{ ...first, unlocks_emoji: '📸' }, ...rest];

  it('the catalog says which', () => {
    const { getByText, rerender, queryByTestId } = render(<AchievementsCatalogModal achievementCatalog={withEmoji} earnedBadgeIds={[]} visible onClose={() => {}} />);
    expect(getByText('Unlocks 📸')).toBeTruthy();
    expect(queryByTestId('achievement-emoji-popular')).toBeNull();
    rerender(<AchievementsCatalogModal achievementCatalog={withEmoji} earnedBadgeIds={['photos_1']} visible onClose={() => {}} />);
    expect(getByText('📸 unlocked')).toBeTruthy();
  });

  it('the celebration says so too, also when only the server’s reply names it', () => {
    const { getByText, rerender, queryByTestId } = render(<AchievementCelebrationModal achievement={{ id: 'photos_1' }} achievementCatalog={withEmoji} visible onClose={() => {}} />);
    expect(getByText('New emoji unlocked')).toBeTruthy();
    rerender(<AchievementCelebrationModal achievement={{ id: 'popular' }} achievementCatalog={catalog} visible onClose={() => {}} />);
    expect(queryByTestId('achievement-emoji')).toBeNull();
    rerender(<AchievementCelebrationModal achievement={{ id: 'popular', unlocks_emoji: '🚀' }} achievementCatalog={catalog} visible onClose={() => {}} />);
    expect(getByText('🚀')).toBeTruthy();
  });
});

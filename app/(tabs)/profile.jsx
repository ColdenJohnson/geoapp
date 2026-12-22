import { Alert, Share, RefreshControl, View } from 'react-native';
import { useCallback, useContext, useRef, useState } from 'react';
import { APP_TUTORIAL_STEPS, AuthContext } from '../../hooks/AuthContext';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ActivitySummary, { invalidateActivitySummary } from '@/components/activity/ActivitySummary';
import AchievementsRow from '@/components/profile/AchievementsRow';
import PhotoGrid from '@/components/profile/PhotoGrid';
import ProfileHeader, { buildProfileStats } from '@/components/profile/ProfileHeader';
import ProfilePhotos from '@/components/profile/ProfilePhotos';
import { useGalleryPages } from '@/components/profile/useGalleryPages';
import { useTopPhotos } from '@/components/profile/useTopPhotos';
import { AchievementsCatalogModal } from '@/components/ui/AchievementsCatalogModal';
import { GroupedList, ListRow } from '@/components/ui/GroupedList';
import IconButton from '@/components/ui/IconButton';
import { useTabBarInset } from '@/components/ui/tabBarMetrics';
import { TutorialCallout } from '@/components/ui/TutorialCallout';
import { usePalette } from '@/hooks/usePalette';
import { PUBLIC_WEB_URL } from '@/lib/apiClient';
import { openPhotoInstant } from '@/lib/navigation';
import { useProfileUnread } from '@/lib/tabBadges';
import { space } from '@/theme/tokens';

export default function ProfileScreen() {
  const {
    user,
    profile,
    friendRequests,
    stats,
    achievementCatalog,
    refreshStats,
    isAppTutorialStepVisible,
    advanceAppTutorial,
  } = useContext(AuthContext);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [achievementsModalVisible, setAchievementsModalVisible] = useState(false);
  const router = useRouter();
  const colors = usePalette();
  const inset = useTabBarInset();
  const unread = useProfileUnread();
  const showProfileEditTutorial = isAppTutorialStepVisible(APP_TUTORIAL_STEPS.PROFILE_EDIT);
  const profileTutorialVisitedRef = useRef(false);
  const incomingCount = friendRequests?.incoming?.length || 0;
  const gallery = useGalleryPages(user?.uid);
  const { photos: topPhotos, refresh: refreshTop } = useTopPhotos(user?.uid);
  const { top: topInset } = useSafeAreaInsets();

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshStats({ force: true }), refreshTop({ force: true }), gallery.refresh()]);
    invalidateActivitySummary();
    setRefreshKey((key) => key + 1);
    setRefreshing(false);
  }, [gallery, refreshStats, refreshTop]);

  useFocusEffect(
    useCallback(() => {
      refreshTop().catch((error) => console.warn('Failed to refresh top photos', error));
      setRefreshKey((key) => key + 1);
    }, [refreshTop])
  );

  useFocusEffect(
    useCallback(() => {
      if (!showProfileEditTutorial) {
        profileTutorialVisitedRef.current = false;
        return undefined;
      }

      profileTutorialVisitedRef.current = true;

      return () => {
        if (!profileTutorialVisitedRef.current) {
          return;
        }
        profileTutorialVisitedRef.current = false;
        advanceAppTutorial(APP_TUTORIAL_STEPS.PROFILE_EDIT);
      };
    }, [advanceAppTutorial, showProfileEditTutorial])
  );

  const onShareProfile = useCallback(async () => {
    if (!user?.uid) {
      Alert.alert('Share Profile', 'Unable to build your profile link right now.');
      return;
    }
    const message = `Let's Quest together. Join me on SideQuest!`;
    try {
      await Share.share({
        title: 'Add me on SideQuest',
        message,
        url: `${PUBLIC_WEB_URL}/user_profile/${encodeURIComponent(user.uid)}`,
      });
    } catch (error) {
      console.warn('Failed to share profile', error);
      Alert.alert('Share Profile', 'Unable to open the share menu right now.');
    }
  }, [user?.uid]);

  const onEditProfile = useCallback(() => {
    if (showProfileEditTutorial) {
      profileTutorialVisitedRef.current = false;
      advanceAppTutorial(APP_TUTORIAL_STEPS.PROFILE_EDIT);
    }
    router.push('/edit_profile');
  }, [advanceAppTutorial, router, showProfileEditTutorial]);

  const onPressPhoto = useCallback((photo) => {
    openPhotoInstant(router, { pinId: photo?.pin_id, photoId: photo?._id, photo });
  }, [router]);

  const actions = (
    <>
      <IconButton name="bell" accessibilityLabel="Activity" testID="profile-activity-button" unread={unread} onPress={() => router.push('/activity')} />
      <IconButton name="square.and.arrow.up" accessibilityLabel="Share Profile" onPress={onShareProfile} />
      <IconButton name="pencil" accessibilityLabel="Edit Profile" testID="profile-edit-button" onPress={onEditProfile} />
    </>
  );

  const header = (
    <View style={{ paddingTop: space.s2 }}>
      {showProfileEditTutorial ? (
        <View style={{ position: 'absolute', right: 0, top: 96, zIndex: 5, alignItems: 'flex-end' }}>
          <TutorialCallout
            title="Profile"
            body="Edit profile for your friends!"
            maxWidth={212}
            arrowSide="right"
            arrowOffset={16}
          />
        </View>
      ) : null}
      <ProfileHeader
        profile={profile}
        stats={buildProfileStats({ stats, profile })}
        actions={actions}
        onPressAvatar={onEditProfile}
      />
      <View style={{ marginTop: space.s6 }}>
        <GroupedList>
          <ListRow
            icon="person.badge.plus"
            label="Friend requests"
            value={incomingCount > 0 ? String(incomingCount) : undefined}
            onPress={() => router.push({ pathname: '/friends', params: { section: 'requests' } })}
            testID="profile-friends-button"
          />
        </GroupedList>
      </View>
      <ActivitySummary refreshKey={refreshKey} unread={unread} />
      <View style={{ marginTop: space.s6 }}>
        <AchievementsRow
          achievementCatalog={achievementCatalog}
          earnedAchievements={stats?.earned_achievements}
          earnedBadgeIds={stats?.earned_badges}
          onPress={() => setAchievementsModalVisible(true)}
        />
      </View>
      <ProfilePhotos topPhotos={topPhotos} onPressPhoto={onPressPhoto} showAllLabel={gallery.photos.length > 0} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: topInset }}>
      <PhotoGrid
        photos={gallery.photos}
        header={header}
        onPressPhoto={onPressPhoto}
        onEndReached={gallery.loadMore}
        bottomInset={inset + space.s4}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} />}
      />
      <AchievementsCatalogModal
        achievementCatalog={achievementCatalog}
        earnedAchievements={stats?.earned_achievements}
        earnedBadgeIds={stats?.earned_badges}
        visible={achievementsModalVisible}
        onClose={() => setAchievementsModalVisible(false)}
      />
    </View>
  );
}

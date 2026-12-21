import { SafeAreaView, View, Text, ScrollView, RefreshControl, Pressable, Alert, Share, StyleSheet } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { APP_TUTORIAL_STEPS, AuthContext } from '../../hooks/AuthContext';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';

import { usePalette } from '@/hooks/usePalette';
import { TutorialCallout } from '@/components/ui/TutorialCallout';
import { openPhotoInstant } from '@/lib/navigation';
import { AchievementsCatalogModal } from '@/components/ui/AchievementsCatalogModal';
import {
  createProfileStyles,
  ProfileAchievementsCard,
  ProfileHeaderCard,
  ProfileStatsCard,
  ProfileTopPhotosCard,
} from '@/components/profile/ProfileShared';
import { spacing } from '@/theme/tokens';
import { PUBLIC_WEB_URL } from '@/lib/apiClient';

export default function UserProfileScreen() {
  const {
    user,
    profile,
    friends,
    friendRequests,
    stats,
    statsLoading,
    achievementCatalog,
    refreshStats,
    topPhotos,
    topPhotosLoading,
    refreshTopPhotos,
    isAppTutorialStepVisible,
    advanceAppTutorial,
  } = useContext(AuthContext);
  const [refreshing, setRefreshing] = useState(false);
  const [achievementsModalVisible, setAchievementsModalVisible] = useState(false);
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createProfileStyles(colors), [colors]);
  const tutorialStyles = useMemo(() => createTutorialStyles(), []);
  const showProfileEditTutorial = isAppTutorialStepVisible(APP_TUTORIAL_STEPS.PROFILE_EDIT);
  const profileTutorialVisitedRef = useRef(false);
  const friendCount = Array.isArray(friends) ? friends.length : 0;
  const incomingCount = friendRequests?.incoming?.length || 0;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      refreshStats({ force: true }),
      refreshTopPhotos({ force: true }),
    ]);
    setRefreshing(false);
  }, [refreshStats, refreshTopPhotos]);

  useFocusEffect(
    useCallback(() => {
      refreshTopPhotos({ force: false }).catch((error) => {
        console.warn('Failed to refresh top photos', error);
      });
    }, [refreshTopPhotos])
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

  const shareProfileUrl = useMemo(() => {
    if (!user?.uid) return null;
    return `${PUBLIC_WEB_URL}/user_profile/${encodeURIComponent(user.uid)}`;
  }, [user?.uid]);

  const onShareProfile = useCallback(async () => {
    if (!shareProfileUrl) {
      Alert.alert('Share Profile', 'Unable to build your profile link right now.');
      return;
    }
    const message = `Let's Quest together. Join me on SideQuest!`;
    try {
      await Share.share({
        title: 'Add me on SideQuest',
        message,
        url: shareProfileUrl,
      });
    } catch (error) {
      console.warn('Failed to share profile', error);
      Alert.alert('Share Profile', 'Unable to open the share menu right now.');
    }
  }, [shareProfileUrl]);

  const onEditProfile = useCallback(() => {
    if (showProfileEditTutorial) {
      profileTutorialVisitedRef.current = false;
      advanceAppTutorial(APP_TUTORIAL_STEPS.PROFILE_EDIT);
    }
    router.push('/edit_profile');
  }, [advanceAppTutorial, router, showProfileEditTutorial]);

  const onOpenAchievementsModal = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setAchievementsModalVisible(true);
  }, []);

  const onCloseAchievementsModal = useCallback(() => {
    setAchievementsModalVisible(false);
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: spacing['4xl'] }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing || statsLoading} onRefresh={onRefresh} />}
      >
        <ProfileHeaderCard
          profile={profile}
          streak={stats?.current_streak}
          onPressAvatar={onEditProfile}
          styles={styles}
        />
        <ProfileStatsCard
          fallbackProfile={profile}
          showFriends={false}
          stats={stats}
          styles={styles}
        />
        <View style={tutorialStyles.shareRowTutorialWrap}>
          {showProfileEditTutorial ? (
            <TutorialCallout
              title="Profile"
              body="Edit profile for your friends!"
              style={tutorialStyles.profileTutorialWrap}
              maxWidth={212}
              arrowSide="right"
              arrowOffset={16}
            />
          ) : null}
          <View style={styles.shareRow}>
            <Pressable
              onPress={() => router.push('/friends')}
              style={({ pressed }) => [styles.sharePressable, styles.friendsPressable, pressed && styles.sharePressablePressed]}
              accessibilityRole="button"
              accessibilityLabel={`${friendCount} friends${incomingCount ? `, ${incomingCount} requests` : ''}`}
              testID="profile-friends-button"
            >
              <MaterialIcons name="people" size={18} color={colors.primary} />
              <Text style={styles.sharePressableText}>{friendCount}</Text>
              {incomingCount > 0 ? (
                <View style={[tutorialStyles.requestBadge, { backgroundColor: colors.primary }]} testID="profile-friends-badge">
                  <Text style={[tutorialStyles.requestBadgeText, { color: colors.primaryTextOn }]}>
                    {incomingCount > 9 ? '9+' : incomingCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            <Pressable
              onPress={onShareProfile}
              style={({ pressed }) => [styles.editIconPressable, pressed && styles.sharePressablePressed]}
              accessibilityRole="button"
              accessibilityLabel="Share Profile"
            >
              <MaterialIcons name="ios-share" size={20} color={colors.primary} />
            </Pressable>
            <Pressable
              onPress={onEditProfile}
              style={({ pressed }) => [styles.editIconPressable, pressed && styles.sharePressablePressed]}
              accessibilityRole="button"
              accessibilityLabel="Edit Profile"
              testID="profile-edit-button"
            >
              <MaterialIcons name="edit" size={20} color={colors.primary} />
            </Pressable>
          </View>
        </View>

        <ProfileAchievementsCard
          achievementCatalog={achievementCatalog}
          earnedAchievements={stats?.earned_achievements}
          earnedBadgeIds={stats?.earned_badges}
          maxVisible={4}
          onPress={onOpenAchievementsModal}
          showViewAllHint={true}
          colors={colors}
          styles={styles}
        />
        <ProfileTopPhotosCard
          colors={colors}
          onPressPhoto={(photo) => openPhotoInstant(router, { pinId: photo?.pin_id, photoId: photo?._id, photo })}
          styles={styles}
          topPhotos={topPhotos}
          topPhotosLoading={topPhotosLoading}
        />
        <Pressable
          onPress={() => router.push('/gallery')}
          style={({ pressed }) => [styles.galleryButton, pressed && styles.sharePressablePressed]}
          accessibilityRole="button"
          accessibilityLabel="View gallery"
        >
          <MaterialIcons name="grid-on" size={16} color={colors.primary} style={styles.galleryButtonIcon} />
          <Text style={styles.sharePressableText}>Gallery</Text>
        </Pressable>
      </ScrollView>
      <AchievementsCatalogModal
        achievementCatalog={achievementCatalog}
        earnedAchievements={stats?.earned_achievements}
        earnedBadgeIds={stats?.earned_badges}
        profileStyles={styles}
        colors={colors}
        visible={achievementsModalVisible}
        onClose={onCloseAchievementsModal}
      />
    </SafeAreaView>
  );
}

function createTutorialStyles() {
  return StyleSheet.create({
    requestBadge: {
      minWidth: 18,
      height: 18,
      paddingHorizontal: 5,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
    },
    requestBadgeText: {
      fontSize: 11,
      fontWeight: '800',
    },
    shareRowTutorialWrap: {
      width: '100%',
      position: 'relative',
      overflow: 'visible',
    },
    profileTutorialWrap: {
      position: 'absolute',
      right: 0,
      bottom: 50,
      alignItems: 'flex-end',
      zIndex: 5,
    },
  });
}

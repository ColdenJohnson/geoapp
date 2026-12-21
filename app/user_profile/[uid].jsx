import { ActivityIndicator, Alert, Pressable, RefreshControl, SafeAreaView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AuthContext } from '@/hooks/AuthContext';
import {
  acceptFriendRequest,
  fetchUserStats,
  fetchUserTopPhotos,
  fetchUsersByUID,
  removeFriend,
  requestFriend,
} from '@/lib/api';
import { goBackOrHome, openPhotoInstant } from '@/lib/navigation';
import { usePalette } from '@/hooks/usePalette';
import { AchievementsCatalogModal } from '@/components/ui/AchievementsCatalogModal';
import {
  createProfileStyles,
  ProfileAchievementsCard,
  ProfileHeaderCard,
  ProfileStatsCard,
} from '@/components/profile/ProfileShared';
import PhotoGrid, { GRID_COLUMNS, GRID_GAP, gridTileSize } from '@/components/profile/PhotoGrid';
import { useGalleryPages } from '@/components/profile/useGalleryPages';
import QuestPickerSheet from '@/components/challenge/QuestPickerSheet';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const TOP_PHOTOS_LIMIT = 6;

function publicProfileCacheKey(uid) {
  return `public_profile_cache_v1_${uid}`;
}

function getFriendshipStatus(targetUid, viewerUid, friends, friendRequests) {
  if (!targetUid) return 'none';
  if (targetUid === viewerUid) return 'self';
  if (Array.isArray(friends) && friends.some((friend) => friend?.uid === targetUid)) {
    return 'accepted';
  }
  if (Array.isArray(friendRequests?.incoming) && friendRequests.incoming.some((friend) => friend?.uid === targetUid)) {
    return 'incoming';
  }
  if (Array.isArray(friendRequests?.outgoing) && friendRequests.outgoing.some((friend) => friend?.uid === targetUid)) {
    return 'outgoing';
  }
  return 'none';
}

export default function PublicUserProfileScreen() {
  const { uid: uidParam } = useLocalSearchParams();
  const {
    user,
    friends,
    friendsLoading,
    friendRequests,
    achievementCatalog,
    refreshFriends,
    applyUploadResult,
  } = useContext(AuthContext);
  const [profileData, setProfileData] = useState(null);
  const [statsData, setStatsData] = useState(null);
  const [topPhotosData, setTopPhotosData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [friendActionBusy, setFriendActionBusy] = useState(false);
  const [optimisticFriendshipStatus, setOptimisticFriendshipStatus] = useState(null);
  const [achievementsModalVisible, setAchievementsModalVisible] = useState(false);
  const [questPickerVisible, setQuestPickerVisible] = useState(false);
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createProfileStyles(colors), [colors]);
  const localStyles = useMemo(() => createLocalStyles(colors), [colors]);
  const { width: windowWidth } = useWindowDimensions();
  const tile = useMemo(() => gridTileSize(Math.min(windowWidth, 520)), [windowWidth]);
  const targetUid = useMemo(
    () => (Array.isArray(uidParam) ? uidParam[0] : uidParam) || null,
    [uidParam]
  );

  useEffect(() => {
    if (!targetUid || !user?.uid || targetUid !== user.uid) return;
    router.replace('/(tabs)/profile');
  }, [router, targetUid, user?.uid]);

  useEffect(() => {
    setOptimisticFriendshipStatus(null);
  }, [targetUid]);

  const loadProfileData = useCallback(async ({ silent = false } = {}) => {
    if (!targetUid) {
      setProfileData(null);
      setStatsData(null);
      setTopPhotosData([]);
      setLoading(false);
      return;
    }

    if (!silent) {
      setLoading(true);
    }

    try {
      const [nextProfile, nextStats, nextTopPhotos] = await Promise.all([
        fetchUsersByUID(targetUid),
        fetchUserStats(targetUid),
        fetchUserTopPhotos(targetUid, { limit: TOP_PHOTOS_LIMIT }),
      ]);
      if (nextProfile) {
        const topPhotos = Array.isArray(nextTopPhotos) ? nextTopPhotos : [];
        setProfileData(nextProfile);
        setStatsData(nextStats);
        setTopPhotosData(topPhotos);
        AsyncStorage.setItem(
          publicProfileCacheKey(targetUid),
          JSON.stringify({ profile: nextProfile, stats: nextStats, topPhotos })
        ).catch(() => {});
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [targetUid]);

  // Cache-first: show the last copy of this profile immediately, then refresh.
  useEffect(() => {
    let cancelled = false;
    setProfileData(null);
    setStatsData(null);
    setTopPhotosData([]);
    if (!targetUid) {
      setLoading(false);
      return undefined;
    }
    AsyncStorage.getItem(publicProfileCacheKey(targetUid))
      .then((raw) => {
        const cached = raw ? JSON.parse(raw) : null;
        if (cancelled || !cached?.profile) return;
        setProfileData(cached.profile);
        setStatsData(cached.stats || null);
        setTopPhotosData(Array.isArray(cached.topPhotos) ? cached.topPhotos : []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) loadProfileData();
      });
    return () => {
      cancelled = true;
    };
  }, [loadProfileData, targetUid]);

  const friendshipStatus = useMemo(
    () => getFriendshipStatus(targetUid, user?.uid, friends, friendRequests),
    [targetUid, user?.uid, friends, friendRequests]
  );

  useEffect(() => {
    if (optimisticFriendshipStatus && friendshipStatus === optimisticFriendshipStatus) {
      setOptimisticFriendshipStatus(null);
    }
  }, [friendshipStatus, optimisticFriendshipStatus]);

  const effectiveFriendshipStatus = optimisticFriendshipStatus || friendshipStatus;
  const isFriend = effectiveFriendshipStatus === 'accepted' || profileData?.is_friend === true;
  const galleryEnabled = isFriend && profileData?.hide_gallery !== true;
  const gallery = useGalleryPages(targetUid, { enabled: galleryEnabled });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        loadProfileData({ silent: true }),
        refreshFriends({ force: true }),
        galleryEnabled ? gallery.refresh() : null,
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [gallery, galleryEnabled, loadProfileData, refreshFriends]);

  const onPressAddFriend = useCallback(async () => {
    if (!targetUid) return;
    setFriendActionBusy(true);
    setOptimisticFriendshipStatus('outgoing');
    try {
      const response = await requestFriend({ target_uid: targetUid });
      if (!response?.success) {
        setOptimisticFriendshipStatus(null);
        Alert.alert('Friend Request', response?.error || 'Failed to send friend request.');
        return;
      }
      setOptimisticFriendshipStatus(response?.status === 'accepted' ? 'accepted' : 'outgoing');
      await refreshFriends({ force: true });
    } finally {
      setFriendActionBusy(false);
    }
  }, [refreshFriends, targetUid]);

  const onPressAcceptFriend = useCallback(async () => {
    if (!targetUid) return;
    setFriendActionBusy(true);
    setOptimisticFriendshipStatus('accepted');
    try {
      const response = await acceptFriendRequest(targetUid);
      if (!response?.success) {
        setOptimisticFriendshipStatus(null);
        Alert.alert('Friend Request', response?.error || 'Failed to accept friend request.');
        return;
      }
      void applyUploadResult?.(response);
      await refreshFriends({ force: true });
    } finally {
      setFriendActionBusy(false);
    }
  }, [applyUploadResult, refreshFriends, targetUid]);

  const removeFriendNow = useCallback(async () => {
    if (!targetUid) return;
    setFriendActionBusy(true);
    setOptimisticFriendshipStatus('none');
    try {
      const response = await removeFriend(targetUid);
      if (!response?.success) {
        if (response?.statusCode === 404) {
          await Promise.all([
            loadProfileData({ silent: true }),
            refreshFriends({ force: true }),
          ]);
          return;
        }
        setOptimisticFriendshipStatus(null);
        Alert.alert('Remove Friend', response?.error || 'Failed to remove friend.');
        return;
      }
      await refreshFriends({ force: true });
    } finally {
      setFriendActionBusy(false);
    }
  }, [loadProfileData, refreshFriends, targetUid]);

  const onPressRemoveFriend = useCallback(() => {
    Alert.alert('Remove friend?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: removeFriendNow },
    ]);
  }, [removeFriendNow]);

  const friendAction = useMemo(() => {
    if (friendsLoading && !optimisticFriendshipStatus) return null;
    switch (effectiveFriendshipStatus) {
      case 'none':
        return { icon: 'person-add', label: 'Add', primary: true, onPress: onPressAddFriend };
      case 'incoming':
        return { icon: 'check', label: 'Accept', primary: true, onPress: onPressAcceptFriend };
      case 'outgoing':
        return { icon: 'schedule', label: 'Requested', disabled: true };
      case 'accepted':
        return { icon: 'how-to-reg', label: 'Friends', onPress: onPressRemoveFriend };
      default:
        return null;
    }
  }, [effectiveFriendshipStatus, friendsLoading, onPressAcceptFriend, onPressAddFriend, onPressRemoveFriend, optimisticFriendshipStatus]);

  const onPressPhoto = useCallback((photo) => {
    openPhotoInstant(router, { pinId: photo?.pin_id, photoId: photo?._id, photo });
  }, [router]);

  const header = profileData ? (
    <View style={localStyles.headerWrap}>
      <ProfileHeaderCard profile={profileData} streak={statsData?.current_streak} styles={styles} />
      <ProfileStatsCard fallbackProfile={profileData} stats={statsData} styles={styles} />
      {friendAction ? (
        <View style={localStyles.actionRow}>
          <Pressable
            onPress={friendAction.onPress}
            disabled={friendAction.disabled || friendActionBusy}
            style={({ pressed }) => [
              localStyles.actionButton,
              friendAction.primary && localStyles.actionButtonPrimary,
              pressed && localStyles.pressed,
            ]}
            accessibilityRole="button"
            testID="profile-friend-action"
          >
            <MaterialIcons
              name={friendAction.icon}
              size={18}
              color={friendAction.primary ? colors.primaryTextOn : colors.text}
            />
            <Text style={[localStyles.actionText, friendAction.primary && { color: colors.primaryTextOn }]}>
              {friendAction.label}
            </Text>
          </Pressable>
          {effectiveFriendshipStatus === 'accepted' ? (
            <Pressable
              onPress={() => setQuestPickerVisible(true)}
              style={({ pressed }) => [localStyles.challengeButton, pressed && localStyles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Challenge"
              testID="profile-challenge-button"
            >
              <MaterialIcons name="send" size={18} color={colors.primaryTextOn} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ProfileAchievementsCard
        achievementCatalog={achievementCatalog}
        earnedAchievements={statsData?.earned_achievements}
        earnedBadgeIds={statsData?.earned_badges}
        maxVisible={4}
        onPress={() => setAchievementsModalVisible(true)}
        colors={colors}
        styles={styles}
      />
      {topPhotosData.length ? (
        <>
          <View style={localStyles.sectionLabel}>
            <MaterialIcons name="emoji-events" size={15} color={colors.primary} />
            <Text style={localStyles.sectionLabelText}>Top</Text>
          </View>
          <View style={localStyles.topGrid} testID="profile-top-photos">
            {topPhotosData.slice(0, TOP_PHOTOS_LIMIT).map((photo, index) => (
              <Pressable
                key={String(photo._id)}
                onPress={() => onPressPhoto(photo)}
                style={[tile, localStyles.topTile, index % GRID_COLUMNS !== 0 && { marginLeft: GRID_GAP }]}
                testID={`top-photo-${photo._id}`}
              >
                <Image
                  source={{ uri: photo.thumb_url || photo.file_url }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  recyclingKey={String(photo._id)}
                  transition={100}
                />
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {gallery.hidden || (isFriend && profileData?.hide_gallery === true) ? (
        <View style={localStyles.hiddenGallery} testID="gallery-hidden">
          <MaterialIcons name="lock-outline" size={16} color={colors.textMuted} />
        </View>
      ) : gallery.photos.length ? (
        <View style={localStyles.sectionLabel}>
          <MaterialIcons name="grid-on" size={15} color={colors.primary} />
          <Text style={localStyles.sectionLabelText}>All</Text>
        </View>
      ) : null}
    </View>
  ) : loading ? (
    <ActivityIndicator style={localStyles.center} color={colors.textMuted} />
  ) : (
    <View style={localStyles.center}>
      <MaterialIcons name="person-off" size={32} color={colors.textMuted} />
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={localStyles.topBar}>
        <Pressable onPress={() => goBackOrHome(router)} hitSlop={10} accessibilityLabel="Back">
          <MaterialIcons name="arrow-back-ios-new" size={22} color={colors.text} />
        </Pressable>
      </View>
      <PhotoGrid
        photos={galleryEnabled && !gallery.hidden ? gallery.photos : []}
        header={header}
        onPressPhoto={onPressPhoto}
        onEndReached={galleryEnabled ? gallery.loadMore : undefined}
        footer={gallery.loadingMore ? <ActivityIndicator style={localStyles.footer} color={colors.textMuted} /> : null}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      />
      <AchievementsCatalogModal
        achievementCatalog={achievementCatalog}
        earnedAchievements={statsData?.earned_achievements}
        earnedBadgeIds={statsData?.earned_badges}
        profileStyles={styles}
        colors={colors}
        visible={achievementsModalVisible}
        onClose={() => setAchievementsModalVisible(false)}
      />
      <QuestPickerSheet
        visible={questPickerVisible}
        friend={profileData ? { ...profileData, uid: targetUid } : null}
        onClose={() => setQuestPickerVisible(false)}
      />
    </SafeAreaView>
  );
}

function createLocalStyles(colors) {
  return StyleSheet.create({
    topBar: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    headerWrap: {
      paddingHorizontal: spacing.md,
    },
    center: {
      alignItems: 'center',
      paddingTop: spacing['4xl'],
    },
    actionRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginBottom: spacing.xl,
    },
    actionButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.bg,
    },
    actionButtonPrimary: {
      backgroundColor: colors.primary,
    },
    actionText: {
      ...textStyles.bodySmallBold,
      color: colors.text,
    },
    challengeButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    pressed: { opacity: 0.7 },
    sectionLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: spacing.sm,
    },
    sectionLabelText: {
      ...textStyles.bodySmallBold,
      color: colors.text,
    },
    topGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      rowGap: GRID_GAP,
      marginHorizontal: -spacing.md,
      marginBottom: spacing.lg,
    },
    topTile: {
      backgroundColor: colors.bg,
    },
    hiddenGallery: {
      alignItems: 'center',
      paddingVertical: spacing.lg,
    },
    footer: {
      paddingVertical: spacing.lg,
    },
  });
}

import { ActivityIndicator, Alert, RefreshControl, View } from 'react-native';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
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
import { refreshActivityUnread } from '@/lib/activity';
import { openPhotoInstant } from '@/lib/navigation';
import { usePalette } from '@/hooks/usePalette';
import AchievementsRow from '@/components/profile/AchievementsRow';
import PhotoGrid from '@/components/profile/PhotoGrid';
import ProfileHeader, { buildProfileStats } from '@/components/profile/ProfileHeader';
import ProfilePhotos, { TOP_PHOTOS_LIMIT } from '@/components/profile/ProfilePhotos';
import { useGalleryPages } from '@/components/profile/useGalleryPages';
import QuestPickerSheet from '@/components/challenge/QuestPickerSheet';
import { AchievementsCatalogModal } from '@/components/ui/AchievementsCatalogModal';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { space } from '@/theme/tokens';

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
    refreshFriendRequests,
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

  // Opened from a friend request push, the request is newer than our list; without it the button says Add.
  useEffect(() => {
    if (targetUid) refreshFriendRequests({ force: true });
  }, [refreshFriendRequests, targetUid]);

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
      refreshActivityUnread({ force: true }); // the request was what lit the Profile dot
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

  // Challenge is the primary action between friends; otherwise the friend action is.
  const friendAction = useMemo(() => {
    if (friendsLoading && !optimisticFriendshipStatus) return null;
    switch (effectiveFriendshipStatus) {
      case 'none':
        return { icon: 'person.badge.plus', label: 'Add', primary: true, onPress: onPressAddFriend };
      case 'incoming':
        return { icon: 'checkmark', label: 'Accept', primary: true, onPress: onPressAcceptFriend };
      case 'outgoing':
        return { icon: 'clock', label: 'Requested', disabled: true };
      case 'accepted':
        return { icon: 'person.fill.checkmark', label: 'Friends', onPress: onPressRemoveFriend };
      default:
        return null;
    }
  }, [effectiveFriendshipStatus, friendsLoading, onPressAcceptFriend, onPressAddFriend, onPressRemoveFriend, optimisticFriendshipStatus]);

  const onPressPhoto = useCallback((photo) => {
    openPhotoInstant(router, { pinId: photo?.pin_id, photoId: photo?._id, photo });
  }, [router]);

  const header = profileData ? (
    <View>
      <ProfileHeader profile={profileData} stats={buildProfileStats({ stats: statsData, profile: profileData })} />
      {friendAction ? (
        <View style={{ flexDirection: 'row', gap: space.s2, marginTop: space.s5 }}>
          {effectiveFriendshipStatus === 'accepted' ? (
            <PillButton
              label="Challenge"
              icon="paperplane.fill"
              onPress={() => setQuestPickerVisible(true)}
              style={{ flex: 1 }}
              testID="profile-challenge-button"
            />
          ) : null}
          <PillButton
            label={friendAction.label}
            icon={friendAction.icon}
            variant={friendAction.primary ? 'primary' : 'secondary'}
            onPress={friendAction.onPress}
            disabled={friendAction.disabled || friendActionBusy}
            style={friendAction.primary ? { flex: 1 } : null}
            testID="profile-friend-action"
          />
        </View>
      ) : null}
      <View style={{ marginTop: space.s6 }}>
        <AchievementsRow
          achievementCatalog={achievementCatalog}
          earnedAchievements={statsData?.earned_achievements}
          earnedBadgeIds={statsData?.earned_badges}
          onPress={() => setAchievementsModalVisible(true)}
        />
      </View>
      <ProfilePhotos
        topPhotos={topPhotosData}
        onPressPhoto={onPressPhoto}
        hidden={Boolean(gallery.hidden) || (isFriend && profileData?.hide_gallery === true)}
        showAllLabel={galleryEnabled && gallery.photos.length > 0}
      />
    </View>
  ) : loading ? (
    <ActivityIndicator style={{ paddingTop: space.s16 }} color={colors.textMuted} />
  ) : (
    <View style={{ alignItems: 'center', paddingTop: space.s16 }}>
      <IconSymbol name="person.slash" size={32} color={colors.textMuted} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader back safeArea />
      <PhotoGrid
        photos={galleryEnabled && !gallery.hidden ? gallery.photos : []}
        header={header}
        onPressPhoto={onPressPhoto}
        onEndReached={galleryEnabled ? gallery.loadMore : undefined}
        footer={gallery.loadingMore ? <ActivityIndicator style={{ paddingVertical: space.s4 }} color={colors.textMuted} /> : null}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} />}
      />
      <AchievementsCatalogModal
        achievementCatalog={achievementCatalog}
        earnedAchievements={statsData?.earned_achievements}
        earnedBadgeIds={statsData?.earned_badges}
        visible={achievementsModalVisible}
        onClose={() => setAchievementsModalVisible(false)}
      />
      <QuestPickerSheet
        visible={questPickerVisible}
        friend={profileData ? { ...profileData, uid: targetUid } : null}
        onClose={() => setQuestPickerVisible(false)}
      />
    </View>
  );
}

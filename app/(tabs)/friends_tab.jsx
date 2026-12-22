import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { APP_TUTORIAL_STEPS, AuthContext } from '@/hooks/AuthContext';
import {
  ensurePushRegistration,
  getNotificationPermissionStatus,
  requestNotificationPermission,
} from '@/hooks/usePushNotifications';
import { declineQuestChallenge, dismissFriendSuggestion, requestFriend } from '@/lib/api';
import {
  isFeedFailedEmpty,
  isFeedSettledEmpty,
  loadMoreFeed,
  prefetchFeedImages,
  refreshFeed,
  removeFeedSuggestion,
  removePendingChallenge,
  useFeed,
} from '@/lib/feedStore';
import { buildViewPhotoChallengeRoute, openPhotoInstant } from '@/lib/navigation';
import FeedCard from '@/components/feed/FeedCard';
import PendingChallengesStrip from '@/components/feed/PendingChallengesStrip';
import SuggestionsRow from '@/components/feed/SuggestionsRow';
import ConsentModal from '@/components/friends/ConsentModal';
import { usePalette } from '@/hooks/usePalette';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const NOTIFICATIONS_INTRO_SEEN_KEY_PREFIX = 'friends_notifications_intro_seen';
const SUGGESTIONS_ROW_INDEX = 3;
const PREFETCH_AHEAD = 3;
const MAX_CONTENT_WIDTH = 520;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 30 };

function FeedSkeleton({ width, styles }) {
  return (
    <View testID="feed-skeleton">
      {[0, 1].map((key) => (
        <View key={key} style={styles.skeletonCard}>
          <View style={styles.skeletonHeader}>
            <View style={styles.skeletonAvatar} />
            <View style={styles.skeletonLine} />
          </View>
          <View style={[styles.skeletonPhoto, { width, height: Math.round((width * 4) / 3) }]} />
        </View>
      ))}
    </View>
  );
}

export default function FriendsTabScreen() {
  const {
    user,
    friendRequests,
    refreshFriendRequests,
    markFriendActivitySeen,
    isAppTutorialStepVisible,
    advanceAppTutorial,
  } = useContext(AuthContext);
  const feed = useFeed();
  const { handle: sharedHandleParam } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingAdds, setPendingAdds] = useState({});
  const [notificationsIntroVisible, setNotificationsIntroVisible] = useState(false);
  const [notificationsBusy, setNotificationsBusy] = useState(false);
  const hasScrolledRef = useRef(false);
  const notificationsCheckedRef = useRef(false);
  const incomingCount = friendRequests?.incoming?.length || 0;

  // Old share links land on /friends_tab?handle=x; handle search lives in the hub now.
  useEffect(() => {
    const handle = Array.isArray(sharedHandleParam) ? sharedHandleParam[0] : sharedHandleParam;
    if (handle) router.push({ pathname: '/friends', params: { handle } });
  }, [router, sharedHandleParam]);

  useEffect(() => {
    if (isAppTutorialStepVisible(APP_TUTORIAL_STEPS.FRIENDS_ADD)) {
      advanceAppTutorial(APP_TUTORIAL_STEPS.FRIENDS_ADD);
    }
  }, [advanceAppTutorial, isAppTutorialStepVisible]);

  useFocusEffect(
    useCallback(() => {
      markFriendActivitySeen();
      refreshFeed();
      refreshFriendRequests({ force: false });
    }, [markFriendActivitySeen, refreshFriendRequests])
  );

  // First visit: explain notifications before the system prompt.
  useEffect(() => {
    if (!user?.uid || notificationsCheckedRef.current) return;
    notificationsCheckedRef.current = true;
    const key = `${NOTIFICATIONS_INTRO_SEEN_KEY_PREFIX}_${user.uid}`;
    Promise.all([AsyncStorage.getItem(key), getNotificationPermissionStatus()])
      .then(([seen, status]) => {
        if (seen !== 'true' && status !== 'granted') setNotificationsIntroVisible(true);
      })
      .catch(() => {});
  }, [user?.uid]);

  const closeNotificationsIntro = useCallback(() => {
    setNotificationsIntroVisible(false);
    if (user?.uid) {
      AsyncStorage.setItem(`${NOTIFICATIONS_INTRO_SEEN_KEY_PREFIX}_${user.uid}`, 'true').catch(() => {});
    }
  }, [user?.uid]);

  const allowNotifications = useCallback(async () => {
    setNotificationsBusy(true);
    try {
      const status = await requestNotificationPermission();
      if (status === 'granted') await ensurePushRegistration(user);
    } catch (error) {
      console.warn('Failed to enable notifications', error);
    } finally {
      setNotificationsBusy(false);
      closeNotificationsIntro();
    }
  }, [closeNotificationsIntro, user]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    hasScrolledRef.current = false;
    await Promise.all([refreshFeed({ force: true }), refreshFriendRequests({ force: true })]);
    setPendingAdds({});
    setRefreshing(false);
  }, [refreshFriendRequests]);

  const openProfile = useCallback((uid) => {
    if (!uid) return;
    router.push({ pathname: '/user_profile/[uid]', params: { uid } });
  }, [router]);

  const openItem = useCallback((item) => {
    if (!item?.pin_id) return;
    openPhotoInstant(router, {
      pinId: item.pin_id,
      photoId: item.photo?._id,
      photo: item.photo
        ? { ...item.photo, created_by: item.actor?.uid, created_by_handle: item.actor?.handle }
        : null,
      message: item.prompt || '',
    });
  }, [router]);

  const openChallengeQuest = useCallback((challenge) => {
    if (!challenge?.pin_id) return;
    router.push(buildViewPhotoChallengeRoute({ pinId: challenge.pin_id, message: challenge.prompt || '' }));
  }, [router]);

  const captureForChallenge = useCallback((challenge) => {
    if (!challenge?.pin_id) return;
    Haptics.selectionAsync().catch(() => {});
    router.push({
      pathname: '/upload',
      params: {
        next: '/view_photochallenge',
        pinId: challenge.pin_id,
        prompt: challenge.prompt || '',
        created_by_handle: '',
        uploadRequestId: `challenge-upload-${challenge.pin_id}-${Date.now()}`,
      },
    });
  }, [router]);

  const declineChallenge = useCallback((challenge) => {
    if (!challenge?.id) return;
    Haptics.selectionAsync().catch(() => {});
    removePendingChallenge(challenge.id);
    declineQuestChallenge(challenge.id).catch((error) => console.warn('Failed to decline challenge', error));
  }, []);

  const addSuggestion = useCallback(async (uid) => {
    setPendingAdds((prev) => ({ ...prev, [uid]: true }));
    const resp = await requestFriend({ target_uid: uid });
    if (resp?.success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      refreshFriendRequests({ force: true });
    } else {
      setPendingAdds((prev) => ({ ...prev, [uid]: false }));
    }
  }, [refreshFriendRequests]);

  const dismissSuggestion = useCallback((uid) => {
    removeFeedSuggestion(uid);
    dismissFriendSuggestion(uid);
  }, []);

  const rows = useMemo(() => {
    const itemRows = feed.items.map((item) => ({ key: `item-${item.id}`, item }));
    if (!feed.suggestions.length) return itemRows;
    const at = Math.min(SUGGESTIONS_ROW_INDEX, itemRows.length);
    return [...itemRows.slice(0, at), { key: 'suggestions' }, ...itemRows.slice(at)];
  }, [feed.items, feed.suggestions.length]);

  const renderRow = useCallback(({ item: row }) => {
    if (row.key === 'suggestions') {
      return (
        <SuggestionsRow
          suggestions={feed.suggestions}
          pendingUids={pendingAdds}
          onAdd={addSuggestion}
          onDismiss={dismissSuggestion}
          onOpenProfile={openProfile}
          style={styles.suggestions}
        />
      );
    }
    return <FeedCard item={row.item} width={cardWidth} onOpen={openItem} onOpenProfile={openProfile} />;
  }, [addSuggestion, cardWidth, dismissSuggestion, feed.suggestions, openItem, openProfile, pendingAdds, styles.suggestions]);

  // Warm the next few photos so they're decoded before they scroll in.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    const last = viewableItems.reduce((max, v) => Math.max(max, v.index ?? -1), -1);
    if (last < 0) return;
    const upcoming = rowsRef.current.slice(last + 1, last + 1 + PREFETCH_AHEAD).map((row) => row.item).filter(Boolean);
    prefetchFeedImages(upcoming);
  }).current;

  const onEndReached = useCallback(() => {
    if (hasScrolledRef.current) loadMoreFeed();
  }, []);

  const header = (
    <View>
      <View style={styles.topBar}>
        <Text style={styles.title}>Friends</Text>
        <Pressable
          onPress={() => router.push('/friends')}
          hitSlop={10}
          style={({ pressed }) => [styles.hubButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Friends and requests"
          testID="open-friends-hub"
        >
          <MaterialIcons name="person-add-alt-1" size={24} color={colors.text} />
          {incomingCount > 0 ? (
            <View style={styles.badge} testID="friends-hub-badge">
              <Text style={styles.badgeText}>{incomingCount > 9 ? '9+' : incomingCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      <PendingChallengesStrip
        challenges={feed.pendingChallenges}
        onOpen={openChallengeQuest}
        onCapture={captureForChallenge}
        onDecline={declineChallenge}
        onOpenSender={openProfile}
      />
    </View>
  );

  const empty = isFeedSettledEmpty(feed) ? (
    <Pressable onPress={() => router.push('/friends')} style={styles.empty} testID="feed-empty">
      <MaterialIcons name="group-add" size={44} color={colors.primary} />
      <Text style={styles.emptyText}>Add friends to fill your feed</Text>
    </Pressable>
  ) : isFeedFailedEmpty(feed) ? (
    <Pressable
      onPress={() => refreshFeed({ force: true })}
      style={styles.empty}
      accessibilityRole="button"
      accessibilityLabel="Retry"
      testID="feed-error"
    >
      <MaterialIcons name="refresh" size={40} color={colors.textMuted} />
    </Pressable>
  ) : (
    <FeedSkeleton width={cardWidth} styles={styles} />
  );

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={renderRow}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={feed.loadingMore ? <ActivityIndicator style={styles.footer} color={colors.textMuted} /> : null}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        onEndReached={onEndReached}
        onEndReachedThreshold={1.5}
        onScrollBeginDrag={() => { hasScrolledRef.current = true; }}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={7}
        removeClippedSubviews
      />
      <ConsentModal
        visible={notificationsIntroVisible}
        icon="notifications-active"
        title="Stay in the loop"
        body="Know when friends challenge you or join your quests. No spam."
        primaryLabel="Allow"
        onPrimary={allowNotifications}
        onSkip={closeNotificationsIntro}
        loading={notificationsBusy}
        testID="notifications-consent-overlay"
      />
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    content: {
      flexGrow: 1,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      paddingBottom: spacing['4xl'],
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingTop: spacing.md,
      paddingBottom: spacing.md,
    },
    title: {
      ...textStyles.pageTitleCompact,
      color: colors.primary,
    },
    hubButton: {
      padding: 4,
    },
    pressed: { opacity: 0.6 },
    badge: {
      position: 'absolute',
      top: -2,
      right: -4,
      minWidth: 17,
      height: 17,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    badgeText: {
      ...textStyles.body3xsBold,
      color: colors.primaryTextOn,
    },
    suggestions: {
      marginBottom: spacing.lg,
    },
    footer: {
      paddingVertical: spacing.lg,
    },
    empty: {
      alignItems: 'center',
      paddingTop: spacing['4xl'],
      gap: spacing.sm,
    },
    emptyText: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
    },
    skeletonCard: {
      marginBottom: spacing.lg,
    },
    skeletonHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.sm,
    },
    skeletonAvatar: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.bg,
    },
    skeletonLine: {
      width: 110,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.bg,
    },
    skeletonPhoto: {
      backgroundColor: colors.bg,
    },
  });
}

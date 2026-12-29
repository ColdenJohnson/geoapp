import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { APP_TUTORIAL_STEPS, AuthContext } from '@/hooks/AuthContext';
import {
  ensurePushRegistration,
  getNotificationPermissionStatus,
  requestNotificationPermission,
} from '@/hooks/usePushNotifications';
import { dismissFriendSuggestion, requestFriend } from '@/lib/api';
import {
  declineChallenge as declineChallengeOptimistic,
  flushFeedViews,
  getFeedState,
  hideOlderPosts,
  isFeedFailedEmpty,
  isFeedLine,
  isFeedSettledEmpty,
  loadMoreFeed,
  markFeedSeen,
  prefetchFeedImages,
  refreshFeed,
  removeFeedSuggestion,
  switchFeedPath,
  useFeed,
} from '@/lib/feedStore';
import { buildViewPhotoChallengeRoute, claimNavigation, openDailyTab, openPhotoInstant } from '@/lib/navigation';
import FeedCard, { CARD_FRAME, CARD_MARGIN, photoHeight as feedPhotoHeight } from '@/components/feed/FeedCard';
import FeedLine, { FeedPathButton } from '@/components/feed/FeedLine';
import PendingChallengesStrip from '@/components/feed/PendingChallengesStrip';
import SuggestionsRow from '@/components/feed/SuggestionsRow';
import ConsentModal from '@/components/friends/ConsentModal';
import IconButton from '@/components/ui/IconButton';
import { Toast, useToast } from '@/components/ui/Toast';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { useTabBarInset } from '@/components/ui/tabBarMetrics';
import { usePalette } from '@/hooks/usePalette';
import useSeenItems from '@/hooks/useSeenItems';
import { tap, success } from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const NOTIFICATIONS_INTRO_SEEN_KEY_PREFIX = 'friends_notifications_intro_seen';
const SUGGESTIONS_ROW_INDEX = 2; // after two cards: cards are tall now, so deeper than this is never seen
const PREFETCH_AHEAD = 3;
const SHOW_OLDER = "Show older friends' posts";
const MAX_CONTENT_WIDTH = 520;
const PREFETCH_VIEWABILITY = { itemVisiblePercentThreshold: 30 };
const SEEN_VIEWABILITY = { itemVisiblePercentThreshold: 50, minimumViewTime: 0 }; // useSeenItems adds the 1 second
const SCROLLED_Y = 400; // past this, coming back keeps the user's place...
const KEEP_PLACE_MS = 30 * 60 * 1000; // ...unless the feed is older than this

function FeedSkeleton({ width, photoHeight, styles }) {
  const photoSize = width - 2 * (CARD_MARGIN + CARD_FRAME);
  return (
    <View testID="feed-skeleton">
      {[0, 1].map((key) => (
        <View key={key} style={styles.skeletonCard}>
          <View style={styles.skeletonHeader}>
            <View style={styles.skeletonAvatar} />
            <View style={styles.skeletonLine} />
          </View>
          <View style={[styles.skeletonPhoto, { width: photoSize, height: photoHeight }]} />
        </View>
      ))}
    </View>
  );
}

export default function FriendsTabScreen() {
  const {
    user,
    profile,
    friends,
    friendRequests,
    refreshFriendRequests,
    markFriendActivitySeen,
    isAppTutorialStepVisible,
    advanceAppTutorial,
    applyUploadResult,
  } = useContext(AuthContext);
  const feed = useFeed();
  const { message: toastMessage, show: showToast } = useToast(2500);
  const { handle: sharedHandleParam } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const tabBarInset = useTabBarInset();
  const { width: windowWidth } = useWindowDimensions();
  const cardWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH);
  const photoHeight = feedPhotoHeight(cardWidth);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingAdds, setPendingAdds] = useState({});
  const [notificationsIntroVisible, setNotificationsIntroVisible] = useState(false);
  const [notificationsBusy, setNotificationsBusy] = useState(false);
  const hasScrolledRef = useRef(false);
  const listRef = useRef(null);
  const scrollYRef = useRef(0);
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

  // Coming back to the feed. A refresh reorders it (what was just seen moves down), so don't do that to
  // someone halfway down who only looked at a photo; after a longer break start over at the top.
  const revisit = useCallback(() => {
    if (scrollYRef.current > SCROLLED_Y) {
      if (Date.now() - (getFeedState().fetchedAt || 0) < KEEP_PLACE_MS) return;
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      scrollYRef.current = 0;
    }
    refreshFeed();
  }, []);

  useFocusEffect(
    useCallback(() => {
      markFriendActivitySeen();
      revisit();
      refreshFriendRequests({ force: false });
      const subscription = AppState.addEventListener('change', (next) => (next === 'active' ? revisit() : flushFeedViews()));
      return () => {
        subscription?.remove?.();
        flushFeedViews();
      };
    }, [markFriendActivitySeen, refreshFriendRequests, revisit])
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
    markFeedSeen(item.id);
    openPhotoInstant(router, {
      pinId: item.pin_id,
      photoId: item.photo?._id,
      photo: item.photo
        ? {
          ...item.photo,
          // The photo's owner, not the actor (they differ on comment items).
          created_by: item.photo.created_by || item.photo.owner?.uid || item.actor?.uid,
          created_by_handle: item.photo.owner ? item.photo.owner.handle : item.actor?.handle,
        }
        : null,
      message: item.prompt || '',
      questPage: !item.photo?.daily_unpublished,
    });
  }, [router]);

  const openChallengeQuest = useCallback((challenge) => {
    if (!challenge?.pin_id) return;
    router.push(buildViewPhotoChallengeRoute({ pinId: challenge.pin_id, message: challenge.prompt || '' }));
  }, [router]);

  const openQuest = useCallback((item) => {
    if (!item?.pin_id) return;
    if (item.photo?.daily_unpublished) {
      openDailyTab(router);
      return;
    }
    router.push(buildViewPhotoChallengeRoute({ pinId: item.pin_id, message: item.prompt || '' }));
  }, [router]);

  const openDaily = useCallback((item) => {
    if (!item?.daily?.challenge_id || !claimNavigation()) return;
    router.push({
      pathname: '/daily_prompt_submit',
      params: { challengeId: item.daily.challenge_id, prompt: item.prompt || '' },
    });
  }, [router]);

  const captureForChallenge = useCallback((challenge) => {
    if (!challenge?.pin_id) return;
    tap();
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
    tap();
    declineChallengeOptimistic(challenge.id);
  }, []);

  const addSuggestion = useCallback(async (uid) => {
    setPendingAdds((prev) => ({ ...prev, [uid]: true }));
    const resp = await requestFriend({ target_uid: uid });
    if (resp?.success) {
      success();
      refreshFriendRequests({ force: true });
    } else {
      setPendingAdds((prev) => ({ ...prev, [uid]: false }));
    }
  }, [refreshFriendRequests]);

  const dismissSuggestion = useCallback((uid) => {
    removeFeedSuggestion(uid);
    dismissFriendSuggestion(uid);
  }, []);

  // The "all caught up" line: suggestions only below it, or friends' older posts too.
  const switchPath = useCallback(async (older, options) => {
    tap();
    if (!(await switchFeedPath(older, options))) showToast("Couldn't load. Try again.");
  }, [showToast]);
  const atEnd = feed.items.length > 0 && !feed.nextCursor && Number.isFinite(feed.fetchedAt);
  const lastItem = feed.items[feed.items.length - 1];
  const nothingBelowLine = atEnd && isFeedLine(lastItem);

  const renderLine = useCallback((item) => {
    if (item.type === 'older_start') {
      return <FeedLine text="Older friends' posts" button={{ label: 'Hide', onPress: hideOlderPosts }} />;
    }
    const button = item.older
      ? { label: 'Show suggested only', onPress: () => switchPath(false) }
      : item.older_cursor ? { label: SHOW_OLDER, onPress: () => switchPath(true) } : null;
    return (
      <FeedLine
        text="You're all caught up on friends' posts"
        label={nothingBelowLine ? null : item.older ? 'Older posts and suggestions' : 'Suggested'}
        button={button}
        busy={feed.switching}
      />
    );
  }, [feed.switching, nothingBelowLine, switchPath]);

  // Own identity for the comment row avatar and optimistic comments.
  const me = useMemo(() => ({ uid: user?.uid, ...profile }), [profile, user?.uid]);

  // Inline comments: credit stats/achievements from the response, and say so when one didn't post.
  const commentCallbacks = useMemo(() => ({
    onSaved: (result) => { void applyUploadResult?.(result); },
    onFailed: () => showToast('Failed to add comment.'),
  }), [applyUploadResult, showToast]);

  // Friends-of-friends sit among the first cards; with no cards at all they sit above the "add friends" prompt.
  const settledEmpty = isFeedSettledEmpty(feed);
  const rows = useMemo(() => {
    const itemRows = feed.items.map((item) => ({ key: `item-${item.id}`, item }));
    if (settledEmpty) return [...(feed.suggestions.length ? [{ key: 'suggestions' }] : []), { key: 'empty' }];
    if (!feed.suggestions.length) return itemRows;
    const at = Math.min(SUGGESTIONS_ROW_INDEX, itemRows.length);
    return [...itemRows.slice(0, at), { key: 'suggestions' }, ...itemRows.slice(at)];
  }, [feed.items, feed.suggestions.length, settledEmpty]);

  const emptyPrompt = useMemo(() => (
    <PressableScale onPress={() => router.push('/friends')} style={styles.empty} testID="feed-empty">
      <IconSymbol name="person.2.fill" size={40} color={colors.textMuted} />
      <Text style={[type.bodyStrong, { color: colors.textMuted }]}>Add friends to fill your feed</Text>
    </PressableScale>
  ), [colors.textMuted, router, styles.empty]);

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
    if (row.key === 'empty') return emptyPrompt;
    if (isFeedLine(row.item)) return renderLine(row.item);
    return (
      <FeedCard
        item={row.item}
        width={cardWidth}
        me={me}
        friends={friends}
        commentCallbacks={commentCallbacks}
        onOpen={openItem}
        onOpenQuest={openQuest}
        onOpenDaily={openDaily}
        onOpenProfile={openProfile}
        onToast={showToast}
      />
    );
  }, [addSuggestion, emptyPrompt, cardWidth, commentCallbacks, dismissSuggestion, feed.suggestions, friends, me, openDaily, openItem, openProfile, openQuest, pendingAdds, renderLine, showToast, styles.suggestions]);

  // Warm the next few photos so they're decoded before they scroll in.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    const last = viewableItems.reduce((max, v) => Math.max(max, v.index ?? -1), -1);
    if (last < 0) return;
    const upcoming = rowsRef.current.slice(last + 1, last + 1 + PREFETCH_AHEAD).map((row) => row.item).filter(Boolean);
    prefetchFeedImages(upcoming);
  }).current;

  // Report what was really seen: half a card on screen for a second.
  const setVisibleItems = useSeenItems(markFeedSeen);
  const visibleIdsRef = useRef([]);
  const coveredRef = useRef(false); // the notifications intro is over the feed
  coveredRef.current = notificationsIntroVisible;
  const onSeenItemsChanged = useRef(({ viewableItems }) => {
    visibleIdsRef.current = viewableItems.map((v) => v.item?.item?.id).filter(Boolean);
    if (!coveredRef.current) setVisibleItems(visibleIdsRef.current);
  }).current;
  const viewabilityPairs = useRef([
    { viewabilityConfig: PREFETCH_VIEWABILITY, onViewableItemsChanged },
    { viewabilityConfig: SEEN_VIEWABILITY, onViewableItemsChanged: onSeenItemsChanged },
  ]).current;
  // Start over when the intro closes, and when a daily card on screen unlocks (it keeps its id but is a new sight).
  const lockedIds = feed.items.filter((item) => item.type === 'daily_locked').map((item) => item.id).join();
  useEffect(() => {
    setVisibleItems([]);
    if (!notificationsIntroVisible) setVisibleItems(visibleIdsRef.current);
  }, [lockedIds, notificationsIntroVisible, setVisibleItems]);

  const onEndReached = useCallback(() => {
    if (hasScrolledRef.current) loadMoreFeed();
  }, []);

  const header = (
    <View>
      <View style={styles.topBar}>
        <IconButton
          name="person.badge.plus"
          onPress={() => router.push('/friends')}
          unread={incomingCount > 0}
          accessibilityLabel="Friends and requests"
          testID="open-friends-hub"
        />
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

  const empty = isFeedFailedEmpty(feed) ? (
    <PressableScale
      onPress={() => refreshFeed({ force: true })}
      style={styles.empty}
      accessibilityLabel="Retry"
      testID="feed-error"
    >
      <IconSymbol name="arrow.clockwise" size={32} color={colors.textMuted} />
      <Text style={[type.bodyStrong, { color: colors.textMuted }]}>Can&apos;t load. Tap to retry</Text>
    </PressableScale>
  ) : (
    <FeedSkeleton width={cardWidth} photoHeight={photoHeight} styles={styles} />
  );

  // Ran out of suggestions: offer the older posts here too, unless the line right above does or they're already shown.
  const offerOlder = !nothingBelowLine && !feed.items.some((item) => item.type === 'older_start')
    && feed.items.some((item) => isFeedLine(item) && item.older_cursor && !item.older);
  const footer = feed.loadingMore ? (
    <ActivityIndicator style={styles.footer} color={colors.textMuted} />
  ) : atEnd ? (
    <View style={styles.end} testID="feed-end">
      <Text style={[type.meta, { color: colors.textMuted }]}>That&apos;s everything for now</Text>
      {offerOlder ? (
        <FeedPathButton label={SHOW_OLDER} busy={feed.switching} onPress={() => switchPath(true, { atEnd: true })} testID="feed-end-older" />
      ) : null}
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={renderRow}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarInset + space.s4 }]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        onEndReached={onEndReached}
        onEndReachedThreshold={1.5}
        onScrollBeginDrag={() => { hasScrolledRef.current = true; }}
        onScroll={(event) => { scrollYRef.current = event.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={100}
        viewabilityConfigCallbackPairs={viewabilityPairs}
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={7}
        removeClippedSubviews
      />
      <Toast message={toastMessage} bottomOffset={tabBarInset + space.s2} />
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
      backgroundColor: colors.canvas,
    },
    content: {
      flexGrow: 1,
      width: '100%',
      maxWidth: MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      paddingHorizontal: space.s4,
      paddingTop: space.s2,
      paddingBottom: space.s3,
    },
    suggestions: {
      marginBottom: space.s4,
    },
    footer: {
      paddingVertical: space.s4,
    },
    end: {
      alignItems: 'center',
      gap: space.s3,
      paddingVertical: space.s8,
    },
    empty: {
      alignItems: 'center',
      paddingTop: space.s16,
      gap: space.s2,
    },
    skeletonCard: {
      marginHorizontal: CARD_MARGIN,
      marginBottom: space.s4,
      padding: CARD_FRAME,
      borderRadius: radii.card,
      backgroundColor: colors.surface,
    },
    skeletonHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s2,
      paddingBottom: space.s2,
    },
    skeletonAvatar: {
      width: 28,
      height: 28,
      borderRadius: radii.full,
      backgroundColor: colors.chip,
    },
    skeletonLine: {
      width: 110,
      height: 10,
      borderRadius: radii.full,
      backgroundColor: colors.chip,
    },
    skeletonPhoto: {
      borderRadius: radii.media,
      backgroundColor: colors.surfaceRaised,
    },
  });
}

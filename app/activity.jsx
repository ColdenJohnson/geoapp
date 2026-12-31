// Notifications (the bell): friend requests, reactions/comments on my photos, comments that tag me, challenges received/completed.
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ActivityRow from '@/components/activity/ActivityRow';
import ReactorsSheet from '@/components/activity/ReactorsSheet';
import { openActivityItem } from '@/components/activity/openActivityItem';
import Card from '@/components/ui/Card';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { acceptFriendRequest, rejectFriendRequest } from '@/lib/api';
import { fetchActivity, markActivitySeen, setPendingFriendRequests } from '@/lib/activity';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function ActivityScreen() {
  const router = useRouter();
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { refreshFriends, applyUploadResult } = useContext(AuthContext);
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [resolved, setResolved] = useState({}); // item id -> 'accepted' | 'declined'
  const [busyId, setBusyId] = useState(null);
  const [reactionsOf, setReactionsOf] = useState(null); // the grouped reactions row whose list is open
  const loadingMoreRef = useRef(false);

  const loadFirstPage = useCallback(async () => {
    try {
      const page = await fetchActivity();
      setItems(page.items);
      setNextCursor(page.nextCursor);
      setPendingFriendRequests(page.items.filter((item) => item.type === 'friend_request').length);
    } catch (error) {
      console.warn('Failed to load activity', error);
    } finally {
      setLoaded(true);
    }
  }, []);

  // Opening the screen is what "seen" means; the dot clears right away.
  useEffect(() => {
    markActivitySeen();
    loadFirstPage();
  }, [loadFirstPage]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadFirstPage();
    setRefreshing(false);
  }, [loadFirstPage]);

  const onEndReached = useCallback(async () => {
    if (!nextCursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchActivity({ cursor: nextCursor });
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setNextCursor(page.nextCursor);
    } catch (error) {
      console.warn('Failed to load more activity', error);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextCursor]);

  const answerRequest = useCallback(async (item, accept) => {
    setBusyId(item.id);
    try {
      const response = accept ? await acceptFriendRequest(item.actor.uid) : await rejectFriendRequest(item.actor.uid);
      if (!response?.success) return;
      const nextResolved = { ...resolved, [item.id]: accept ? 'accepted' : 'declined' };
      setResolved(nextResolved);
      setPendingFriendRequests(items.filter((other) => other.type === 'friend_request' && !nextResolved[other.id]).length);
      if (accept) void applyUploadResult?.(response);
      await refreshFriends?.({ force: true });
    } finally {
      setBusyId(null);
    }
  }, [applyUploadResult, items, refreshFriends, resolved]);

  const renderItem = useCallback(({ item }) => (
    <Card radius="group" style={{ marginBottom: space.s2 }}>
      <ActivityRow
        item={item}
        resolved={resolved[item.id] || null}
        busy={busyId === item.id}
        onPress={() => (item.type === 'reactions' ? setReactionsOf(item) : openActivityItem(router, item))}
        onAccept={() => answerRequest(item, true)}
        onDecline={() => answerRequest(item, false)}
      />
    </Card>
  ), [answerRequest, busyId, resolved, router]);

  const empty = loaded ? (
    <View style={{ alignItems: 'center', paddingTop: space.s16, gap: space.s3 }} testID="activity-empty">
      <IconSymbol name="bell" size={36} color={colors.textMuted} />
      <Text style={[type.body, { color: colors.textMuted }]}>Nothing yet</Text>
    </View>
  ) : (
    <ActivityIndicator style={{ paddingTop: space.s16 }} color={colors.textMuted} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader title="Notifications" back safeArea />
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={empty}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{ paddingVertical: space.s4 }} color={colors.textMuted} /> : null}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} />}
        contentContainerStyle={{ paddingHorizontal: space.s5, paddingTop: space.s2, paddingBottom: insets.bottom + space.s6 }}
        showsVerticalScrollIndicator={false}
      />
      <ReactorsSheet item={reactionsOf} onClose={() => setReactionsOf(null)} />
    </View>
  );
}

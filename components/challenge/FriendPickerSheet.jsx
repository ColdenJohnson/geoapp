import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { sendQuestChallenge } from '@/lib/api';
import {
  markChallengeSent,
  readRecentChallengeRecipients,
  readSentChallengeUids,
} from '@/lib/pinChallengeCache';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { radii, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export const FRIEND_PICKER_DEFAULT_LIMIT = 8;

function normalizeQuery(value) {
  return typeof value === 'string' ? value.trim().replace(/^@+/, '').toLowerCase() : '';
}

function acceptedAtMs(friend) {
  const ms = Date.parse(friend?.accepted_at);
  return Number.isFinite(ms) ? ms : 0;
}

/*
Empty query: recently challenged friends first, then newest friendships, capped at `limit`.
With a query: handle/display-name matches, prefix matches before substring matches.
*/
export function rankFriendsForPicker(friends, query, recentUids = [], limit = FRIEND_PICKER_DEFAULT_LIMIT) {
  const list = Array.isArray(friends) ? friends.filter((friend) => friend?.uid) : [];
  const q = normalizeQuery(query);

  if (!q) {
    const recentIndex = new Map(recentUids.map((uid, index) => [uid, index]));
    return [...list]
      .sort((a, b) => {
        const aRecent = recentIndex.has(a.uid) ? recentIndex.get(a.uid) : Infinity;
        const bRecent = recentIndex.has(b.uid) ? recentIndex.get(b.uid) : Infinity;
        if (aRecent !== bRecent) return aRecent - bRecent;
        return acceptedAtMs(b) - acceptedAtMs(a);
      })
      .slice(0, limit);
  }

  const scored = [];
  for (const friend of list) {
    const fields = [friend.handle, friend.display_name]
      .filter((value) => typeof value === 'string')
      .map((value) => value.toLowerCase());
    if (fields.some((field) => field.startsWith(q))) scored.push([0, friend]);
    else if (fields.some((field) => field.includes(q))) scored.push([1, friend]);
  }
  return scored.sort((a, b) => a[0] - b[0]).map(([, friend]) => friend);
}

function FriendAvatar({ friend, styles }) {
  if (friend?.photo_url) {
    return (
      <Image
        source={{ uri: friend.photo_url }}
        style={styles.avatar}
        cachePolicy="memory-disk"
        recyclingKey={friend.uid}
        transition={120}
      />
    );
  }
  return (
    <View style={[styles.avatar, styles.avatarFallback]}>
      <Text style={styles.avatarText}>
        {(friend?.display_name || friend?.handle || '?').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

export default function FriendPickerSheet({ visible, pinId, prompt, onClose, onSent }) {
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { friends } = useContext(AuthContext);
  const [query, setQuery] = useState('');
  const [recentUids, setRecentUids] = useState([]);
  const [sentUids, setSentUids] = useState(() => new Set());
  const [statusByUid, setStatusByUid] = useState({});

  useEffect(() => {
    if (!visible || !pinId) return undefined;
    let cancelled = false;
    setQuery('');
    setStatusByUid({});
    Promise.all([readSentChallengeUids(pinId), readRecentChallengeRecipients()]).then(([sent, recent]) => {
      if (cancelled) return;
      setSentUids(new Set(sent));
      setRecentUids(recent);
    });
    return () => {
      cancelled = true;
    };
  }, [pinId, visible]);

  const rows = useMemo(
    () => rankFriendsForPicker(friends, query, recentUids),
    [friends, query, recentUids]
  );

  const handleSend = useCallback(async (friend) => {
    if (!pinId || !friend?.uid || sentUids.has(friend.uid) || statusByUid[friend.uid] === 'sending') return;
    setStatusByUid((prev) => ({ ...prev, [friend.uid]: 'sending' }));
    const result = await sendQuestChallenge(pinId, friend.uid);
    const ok = result?.success !== false || result?.code === 'already_sent';
    if (!ok) {
      setStatusByUid((prev) => ({ ...prev, [friend.uid]: 'error' }));
      return;
    }
    setStatusByUid((prev) => ({ ...prev, [friend.uid]: undefined }));
    setSentUids((prev) => new Set(prev).add(friend.uid));
    void markChallengeSent(pinId, friend.uid);
    if (result?.code !== 'already_sent') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSent?.(friend);
    }
  }, [onSent, pinId, sentUids, statusByUid]);

  const renderRow = useCallback(({ item: friend }) => {
    const sent = sentUids.has(friend.uid);
    const status = statusByUid[friend.uid];
    const name = friend.display_name || friend.handle || 'Friend';
    return (
      <Pressable
        onPress={() => handleSend(friend)}
        disabled={sent || status === 'sending'}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={sent ? `Challenged ${name}` : `Challenge ${name}`}
        testID={`friend-picker-row-${friend.uid}`}
      >
        <FriendAvatar friend={friend} styles={styles} />
        <View style={styles.rowText}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          {friend.handle && friend.display_name ? (
            <Text style={styles.handle} numberOfLines={1}>@{friend.handle}</Text>
          ) : null}
        </View>
        {status === 'sending' ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : sent ? (
          <View style={[styles.action, styles.actionSent]} testID={`friend-picker-sent-${friend.uid}`}>
            <MaterialIcons name="check" size={18} color={colors.textMuted} />
          </View>
        ) : (
          <View style={styles.action}>
            <MaterialIcons
              name={status === 'error' ? 'refresh' : 'send'}
              size={18}
              color={colors.primaryTextOn}
            />
          </View>
        )}
      </Pressable>
    );
  }, [colors, handleSend, sentUids, statusByUid, styles]);

  const hasFriends = Array.isArray(friends) && friends.length > 0;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.overlay} onPress={onClose} testID="friend-picker-overlay">
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.dragHandle} />
            {prompt ? (
              <Text style={styles.prompt} numberOfLines={2}>{prompt}</Text>
            ) : null}
            <View style={styles.reward}>
              <MaterialIcons name="how-to-vote" size={14} color={colors.primary} />
              <Text style={styles.rewardText}>+1 vote for you both when they complete it</Text>
            </View>

            {!hasFriends ? (
              <Pressable
                style={({ pressed }) => [styles.empty, pressed && styles.pressed]}
                onPress={() => {
                  onClose?.();
                  router.push('/friends');
                }}
                accessibilityRole="button"
              >
                <MaterialIcons name="person-add-alt-1" size={28} color={colors.primary} />
                <Text style={styles.emptyText}>Add friends</Text>
              </Pressable>
            ) : (
              <>
                <View style={styles.search}>
                  <MaterialIcons name="search" size={18} color={colors.textMuted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="search"
                    style={styles.searchInput}
                    testID="friend-picker-search"
                  />
                  {query ? (
                    <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
                      <MaterialIcons name="close" size={16} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </View>
                <FlatList
                  data={rows}
                  keyExtractor={(item) => item.uid}
                  renderItem={renderRow}
                  keyboardShouldPersistTaps="handled"
                  style={styles.list}
                  ListEmptyComponent={(
                    <View style={styles.noMatch}>
                      <MaterialIcons name="search-off" size={22} color={colors.textMuted} />
                    </View>
                  )}
                />
              </>
            )}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    flex: { flex: 1 },
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing['2xl'],
      maxHeight: '80%',
    },
    dragHandle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: spacing.md,
    },
    prompt: {
      ...textStyles.titleStrong,
      color: colors.text,
    },
    reward: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 4,
      marginBottom: spacing.md,
    },
    rewardText: {
      ...textStyles.bodyXs,
      color: colors.textMuted,
    },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      height: 40,
      borderRadius: radii.md,
      backgroundColor: colors.bg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      marginBottom: spacing.xs,
    },
    searchInput: {
      ...textStyles.input,
      flex: 1,
      color: colors.text,
      paddingVertical: 0,
    },
    list: { flexGrow: 0 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
    },
    pressed: { opacity: 0.6 },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.border,
    },
    avatarFallback: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      ...textStyles.bodyStrong,
      color: colors.text,
    },
    rowText: { flex: 1 },
    name: {
      ...textStyles.bodyStrong,
      color: colors.text,
    },
    handle: {
      ...textStyles.bodyXs,
      color: colors.textMuted,
    },
    action: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    actionSent: {
      backgroundColor: 'transparent',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    empty: {
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.xl,
    },
    emptyText: {
      ...textStyles.bodyStrong,
      color: colors.text,
    },
    noMatch: {
      alignItems: 'center',
      paddingVertical: spacing.lg,
    },
  });
}

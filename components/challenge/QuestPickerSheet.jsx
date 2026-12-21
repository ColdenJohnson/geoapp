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
import AsyncStorage from '@react-native-async-storage/async-storage';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { sendQuestChallenge } from '@/lib/api';
import { markChallengeSent } from '@/lib/pinChallengeCache';
import { filterChallengesByPrompt } from '@/lib/questSearch';
import { radii, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const DEFAULT_VISIBLE = 20;

// Same AsyncStorage entry the Quests tab persists its ranked list to, so this works offline.
export async function readCachedQuests(uid) {
  if (!uid) return [];
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(`ranked_quests_cache_${uid}`)) || 'null');
    const list = Array.isArray(parsed?.challenges) ? parsed.challenges : [];
    return list.filter((quest) => quest?.pinId && quest?.prompt);
  } catch (error) {
    console.warn('Failed to read cached quests', error);
    return [];
  }
}

// Pick one of the cached quests and challenge `friend` to it.
export default function QuestPickerSheet({ visible, friend, onClose, onSent }) {
  const { user } = useContext(AuthContext);
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [quests, setQuests] = useState(null);
  const [query, setQuery] = useState('');
  const [statusByPin, setStatusByPin] = useState({});

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    setQuery('');
    setStatusByPin({});
    readCachedQuests(user?.uid).then((list) => {
      if (!cancelled) setQuests(list);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, visible]);

  const rows = useMemo(() => {
    const list = quests || [];
    return query.trim() ? filterChallengesByPrompt(list, query) : list.slice(0, DEFAULT_VISIBLE);
  }, [query, quests]);

  const send = useCallback(async (quest) => {
    const pinId = quest.pinId;
    if (!friend?.uid || statusByPin[pinId]) return;
    setStatusByPin((prev) => ({ ...prev, [pinId]: 'sending' }));
    const result = await sendQuestChallenge(pinId, friend.uid);
    const alreadySent = result?.code === 'already_sent';
    if (result?.success === false && !alreadySent) {
      setStatusByPin((prev) => ({ ...prev, [pinId]: 'error' }));
      return;
    }
    setStatusByPin((prev) => ({ ...prev, [pinId]: 'sent' }));
    void markChallengeSent(pinId, friend.uid);
    if (!alreadySent) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSent?.(quest);
    }
  }, [friend?.uid, onSent, statusByPin]);

  const retry = useCallback((quest) => {
    setStatusByPin((prev) => ({ ...prev, [quest.pinId]: undefined }));
  }, []);

  const renderRow = useCallback(({ item: quest }) => {
    const status = statusByPin[quest.pinId];
    const thumb = quest.teaserThumb || quest.teaserPhoto;
    return (
      <Pressable
        onPress={() => (status === 'error' ? retry(quest) : send(quest))}
        disabled={status === 'sending' || status === 'sent'}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Challenge with: ${quest.prompt}`}
        testID={`quest-picker-row-${quest.pinId}`}
      >
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={styles.thumb}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={String(quest.pinId)}
            transition={100}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <MaterialIcons name="flag" size={18} color={colors.primary} />
          </View>
        )}
        <Text style={styles.prompt} numberOfLines={2}>{quest.prompt}</Text>
        {status === 'sending' ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : status === 'sent' ? (
          <View style={[styles.action, styles.actionSent]} testID={`quest-picker-sent-${quest.pinId}`}>
            <MaterialIcons name="check" size={18} color={colors.textMuted} />
          </View>
        ) : (
          <View style={styles.action}>
            <MaterialIcons name={status === 'error' ? 'refresh' : 'send'} size={18} color={colors.primaryTextOn} />
          </View>
        )}
      </Pressable>
    );
  }, [colors, retry, send, statusByPin, styles]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.overlay} onPress={onClose} testID="quest-picker-overlay">
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.dragHandle} />
            <View style={styles.titleRow}>
              <Avatar user={friend} size={28} />
              <Text style={styles.title} numberOfLines={1}>{userHandle(friend)}</Text>
            </View>
            <View style={styles.search}>
              <MaterialIcons name="search" size={18} color={colors.textMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search quests"
                placeholderTextColor={colors.textMuted}
                autoCorrect={false}
                returnKeyType="search"
                style={styles.searchInput}
                testID="quest-picker-search"
              />
              {query ? (
                <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
                  <MaterialIcons name="close" size={16} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>
            {quests === null ? (
              <ActivityIndicator style={styles.empty} color={colors.textMuted} />
            ) : (
              <FlatList
                data={rows}
                keyExtractor={(quest) => String(quest.pinId)}
                renderItem={renderRow}
                keyboardShouldPersistTaps="handled"
                style={styles.list}
                ListEmptyComponent={(
                  <View style={styles.empty}>
                    <MaterialIcons name="search-off" size={22} color={colors.textMuted} />
                  </View>
                )}
              />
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
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    title: {
      ...textStyles.titleStrong,
      color: colors.text,
      flex: 1,
    },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      height: 40,
      borderRadius: radii.md,
      backgroundColor: colors.bg,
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
      paddingVertical: 8,
    },
    pressed: { opacity: 0.6 },
    thumb: {
      width: 42,
      height: 56,
      borderRadius: 8,
      backgroundColor: colors.bg,
    },
    thumbEmpty: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    prompt: {
      ...textStyles.bodySmallBold,
      color: colors.text,
      flex: 1,
    },
    action: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    actionSent: {
      backgroundColor: colors.bg,
    },
    empty: {
      alignItems: 'center',
      paddingVertical: spacing.xl,
    },
  });
}

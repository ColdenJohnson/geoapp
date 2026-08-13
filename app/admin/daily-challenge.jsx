import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ImageBackground,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';

import { CTAButton } from '@/components/ui/Buttons';
import {
  fetchAdminDailyChallengeQueue,
  fetchAdminQuests,
  fillAdminDailyChallengeQueue,
  setAdminDailyChallenge,
  skipAdminDailyChallenge,
} from '@/lib/api';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { spacing, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const ADMIN_UIDS = String(process.env.EXPO_PUBLIC_ADMIN_UIDS || process.env.EXPO_PUBLIC_ADMIN_UID || '')
  .split(',')
  .map((uid) => uid.trim())
  .filter(Boolean);

function isAdminUid(uid) {
  return !!uid && ADMIN_UIDS.includes(uid);
}

function getQuestImage(quest) {
  return quest?.top_global_photo?.file_url || quest?.most_recent_photo_url || null;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-');
  const d = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function getTodayUtcDate() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default function AdminDailyChallengeScreen() {
  const router = useRouter();
  const { user, refreshDailyChallenge } = useContext(AuthContext); // refreshDailyChallenge used via ref on unmount
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [queue, setQueue] = useState([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [questBrowser, setQuestBrowser] = useState(null); // { date } when open
  const [allQuests, setAllQuests] = useState([]);
  const [questsLoading, setQuestsLoading] = useState(false);
  const [questFilter, setQuestFilter] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [busyDate, setBusyDate] = useState(null);
  const [filling, setFilling] = useState(false);
  // Deferred refresh: call refreshDailyChallenge when leaving the screen, not mid-handler,
  // to avoid triggering AuthContext re-renders that race with queue state updates.
  const needsRefreshRef = useRef(false);
  const refreshDailyChallengeRef = useRef(refreshDailyChallenge);
  useEffect(() => { refreshDailyChallengeRef.current = refreshDailyChallenge; }, [refreshDailyChallenge]);
  useEffect(() => () => { if (needsRefreshRef.current) refreshDailyChallengeRef.current?.(); }, []);

  const isAdmin = isAdminUid(user?.uid);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    setStatusMessage('');
    const items = await fetchAdminDailyChallengeQueue();
    // Fill missing days with empty slots
    const today = getTodayUtcDate();
    const filled = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i);
      const existing = items.find((item) => item.date === date);
      filled.push(existing || { date, status: 'empty', pin: null });
    }
    setQueue(filled);
    setQueueLoading(false);
  }, []);

  const openQuestBrowser = useCallback(async (date) => {
    setQuestBrowser({ date });
    setQuestFilter('');
    if (allQuests.length === 0) {
      setQuestsLoading(true);
      const items = await fetchAdminQuests();
      setAllQuests(items);
      setQuestsLoading(false);
    }
  }, [allQuests.length]);

  const closeQuestBrowser = useCallback(() => {
    setQuestBrowser(null);
  }, []);

  const handleFill = useCallback(async () => {
    setFilling(true);
    setStatusMessage('');
    const result = await fillAdminDailyChallengeQueue();
    setFilling(false);
    if (result.success) {
      setStatusMessage(`Auto-fill complete — ${result.scheduled} day(s) now scheduled.`);
      await loadQueue();
    } else {
      setStatusMessage(result.error || 'Auto-fill failed.');
    }
  }, [loadQueue]);

  const handleSkip = useCallback(async (date) => {
    setBusyDate(date);
    setStatusMessage('');
    const result = await skipAdminDailyChallenge(date);
    setBusyDate(null);
    if (result.success) {
      setStatusMessage(`Skipped. Replacement auto-selected for ${formatDate(date)}.`);
      if (date === getTodayUtcDate()) needsRefreshRef.current = true;
      await loadQueue();
    } else {
      setStatusMessage(result.error || 'Failed to skip.');
    }
  }, [loadQueue]);

  const handleSelectQuest = useCallback(async (pinId) => {
    if (!questBrowser?.date) return;
    const { date } = questBrowser;
    setBusyDate(date);
    setStatusMessage('');
    closeQuestBrowser();
    const result = await setAdminDailyChallenge(date, pinId);
    setBusyDate(null);
    if (result.success) {
      setStatusMessage(`Set for ${formatDate(date)}.`);
      // Only refresh the live daily challenge when today's slot is changed.
      if (date === getTodayUtcDate()) needsRefreshRef.current = true;
      await loadQueue();
    } else {
      setStatusMessage(result.error || 'Failed to set.');
    }
  }, [questBrowser, closeQuestBrowser, loadQueue]);

  useEffect(() => {
    if (isAdmin) loadQueue();
  }, [isAdmin, loadQueue]);

  const filteredQuests = useMemo(() => {
    if (!questFilter.trim()) return allQuests;
    const q = questFilter.trim().toLowerCase();
    return allQuests.filter((quest) =>
      (quest?.message || '').toLowerCase().includes(q)
    );
  }, [allQuests, questFilter]);

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centeredState}>
          <MaterialIcons name="lock" size={36} color={colors.textMuted} />
          <Text style={styles.stateTitle}>Admin access required</Text>
          <CTAButton title="Back" onPress={() => router.back()} style={styles.stateButton} />
        </View>
      </SafeAreaView>
    );
  }

  if (questBrowser) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.container}>
          <View style={styles.topBar}>
            <Pressable onPress={closeQuestBrowser} style={styles.iconButton} accessibilityLabel="Back">
              <MaterialIcons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <View style={styles.titleBlock}>
              <Text style={styles.title}>Select Quest</Text>
              <Text style={styles.subtitle}>{formatDate(questBrowser.date)}</Text>
            </View>
          </View>

          <TextInput
            style={styles.searchInput}
            placeholder="Filter quests..."
            value={questFilter}
            onChangeText={setQuestFilter}
            autoCapitalize="none"
            autoCorrect={false}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.primary}
            cursorColor={colors.text}
          />

          {questsLoading ? (
            <View style={styles.centeredState}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <FlatList
              data={filteredQuests}
              keyExtractor={(item) => String(item?._id || Math.random())}
              renderItem={({ item }) => {
                const img = getQuestImage(item);
                return (
                  <Pressable
                    onPress={() => handleSelectQuest(String(item._id))}
                    style={({ pressed }) => [styles.questRow, pressed && styles.pressed]}
                  >
                    {img ? (
                      <ImageBackground source={{ uri: img }} style={styles.questRowThumb} imageStyle={styles.questRowThumbImage}>
                        <View style={styles.questRowDim} />
                      </ImageBackground>
                    ) : (
                      <View style={[styles.questRowThumb, styles.questRowThumbFallback]}>
                        <MaterialIcons name="image" size={20} color="rgba(255,255,255,0.5)" />
                      </View>
                    )}
                    <View style={styles.questRowContent}>
                      <Text style={styles.questRowPrompt} numberOfLines={2}>"{item?.message || 'Untitled'}"</Text>
                      <Text style={styles.questRowMeta}>{item?.photo_count || 0} photos</Text>
                    </View>
                    <MaterialIcons name="chevron-right" size={20} color={colors.textMuted} />
                  </Pressable>
                );
              }}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.iconButton} accessibilityLabel="Back">
            <MaterialIcons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>Daily Challenge Queue</Text>
            <Text style={styles.subtitle}>Next 7 days</Text>
          </View>
          <Pressable onPress={loadQueue} style={styles.iconButton} accessibilityLabel="Refresh queue">
            <MaterialIcons name="refresh" size={22} color={colors.text} />
          </Pressable>
        </View>

        {statusMessage ? (
          <Text style={styles.statusText}>{statusMessage}</Text>
        ) : null}

        {queueLoading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {queue.every((e) => !e.pin) ? (
              <Pressable
                onPress={handleFill}
                disabled={filling}
                style={({ pressed }) => [styles.fillBanner, (pressed || filling) && styles.pressed]}
              >
                {filling
                  ? <ActivityIndicator size="small" color={colors.primary} />
                  : <MaterialIcons name="auto-awesome" size={18} color={colors.primary} />}
                <Text style={styles.fillBannerText}>
                  {filling ? 'Auto-filling…' : 'Auto-fill queue'}
                </Text>
              </Pressable>
            ) : null}
            {queue.map((entry) => {
              const img = getQuestImage(entry.pin);
              const isBusy = busyDate === entry.date;
              const isEmpty = entry.status === 'empty' || !entry.pin;
              const isToday = entry.date === getTodayUtcDate();
              return (
                <View key={entry.date} style={[styles.queueCard, isToday && styles.queueCardToday]}>
                  <View style={styles.queueCardHeader}>
                    <View style={styles.queueDateBlock}>
                      <Text style={styles.queueDate}>{formatDate(entry.date)}</Text>
                      {isToday ? <Text style={styles.queueTodayBadge}>Today</Text> : null}
                      {entry.selected_by === 'admin' ? (
                        <Text style={styles.queueAdminBadge}>Admin pick</Text>
                      ) : null}
                    </View>
                    {!isEmpty && !isBusy && (
                      <View style={styles.queueActions}>
                        <Pressable
                          onPress={() => openQuestBrowser(entry.date)}
                          style={({ pressed }) => [styles.queueActionBtn, pressed && styles.pressed]}
                          accessibilityLabel="Override quest"
                        >
                          <MaterialIcons name="swap-horiz" size={18} color={colors.primary} />
                        </Pressable>
                        {!isToday && !entry.notification_sent ? (
                          <Pressable
                            onPress={() => handleSkip(entry.date)}
                            style={({ pressed }) => [styles.queueActionBtn, pressed && styles.pressed]}
                            accessibilityLabel="Skip this date"
                          >
                            <MaterialIcons name="delete-outline" size={18} color={colors.danger || colors.textMuted} />
                          </Pressable>
                        ) : null}
                      </View>
                    )}
                    {isBusy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
                  </View>

                  {isEmpty ? (
                    <Pressable
                      onPress={() => openQuestBrowser(entry.date)}
                      style={({ pressed }) => [styles.emptySlot, pressed && styles.pressed]}
                    >
                      <MaterialIcons name="add-circle-outline" size={22} color={colors.primary} />
                      <Text style={styles.emptySlotText}>No quest selected — tap to set</Text>
                    </Pressable>
                  ) : (
                    <View style={styles.queuePinRow}>
                      {img ? (
                        <ImageBackground source={{ uri: img }} style={styles.queueThumb} imageStyle={styles.queueThumbImage}>
                          <View style={styles.queueThumbDim} />
                        </ImageBackground>
                      ) : (
                        <View style={[styles.queueThumb, styles.queueThumbFallback]}>
                          <MaterialIcons name="image" size={22} color="rgba(255,255,255,0.5)" />
                        </View>
                      )}
                      <Text style={styles.queuePrompt} numberOfLines={3}>
                        "{entry.pin?.message || 'Untitled'}"
                      </Text>
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.surface },
    container: { flex: 1, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
    iconButton: {
      width: 44, height: 44, borderRadius: 16,
      borderWidth: 1, borderColor: colors.border,
      backgroundColor: colors.bg,
      alignItems: 'center', justifyContent: 'center',
    },
    titleBlock: { flex: 1, minWidth: 0 },
    title: { ...textStyles.heading, color: colors.text },
    subtitle: { ...textStyles.bodySmallStrong, color: colors.textMuted },
    centeredState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
    stateTitle: { ...textStyles.heading, color: colors.text },
    stateButton: { minWidth: 120 },
    statusText: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
      textAlign: 'center',
      marginBottom: spacing.sm,
    },
    scroll: { flex: 1 },
    scrollContent: { gap: spacing.sm, paddingBottom: spacing.xl },
    fillBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.bg,
    },
    fillBannerText: { ...textStyles.bodySmallStrong, color: colors.primary, flex: 1 },
    queueCard: {
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bg,
      padding: spacing.md,
      gap: spacing.sm,
    },
    queueCardToday: {
      borderColor: colors.primary,
      borderWidth: 2,
    },
    queueCardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    queueDateBlock: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      flex: 1,
      flexWrap: 'wrap',
    },
    queueDate: { ...textStyles.bodySmallBold, color: colors.text },
    queueTodayBadge: {
      ...textStyles.chip,
      color: colors.primaryTextOn || '#FFFFFF',
      backgroundColor: colors.primary,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: radii.pill,
      overflow: 'hidden',
    },
    queueAdminBadge: {
      ...textStyles.chip,
      color: colors.textMuted,
      backgroundColor: colors.surface,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    queueActions: { flexDirection: 'row', gap: spacing.xs },
    queueActionBtn: {
      width: 36, height: 36,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    queuePinRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
    queueThumb: { width: 56, height: 56, borderRadius: radii.sm, overflow: 'hidden' },
    queueThumbImage: { borderRadius: radii.sm },
    queueThumbFallback: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    queueThumbDim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.2)' },
    queuePrompt: { ...textStyles.bodySmall, color: colors.text, flex: 1, fontStyle: 'italic' },
    emptySlot: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.primary,
    },
    emptySlotText: { ...textStyles.bodySmallStrong, color: colors.primary, flex: 1 },
    searchInput: {
      ...textStyles.body,
      color: colors.text,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bg,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      marginBottom: spacing.sm,
    },
    listContent: { paddingBottom: spacing.xl },
    questRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bg,
      marginBottom: spacing.xs,
    },
    questRowThumb: { width: 52, height: 52, borderRadius: radii.sm, overflow: 'hidden' },
    questRowThumbImage: { borderRadius: radii.sm },
    questRowThumbFallback: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    questRowDim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.25)' },
    questRowContent: { flex: 1, minWidth: 0 },
    questRowPrompt: { ...textStyles.bodySmall, color: colors.text, fontStyle: 'italic' },
    questRowMeta: { ...textStyles.chipSmall, color: colors.textMuted, marginTop: 2 },
    pressed: { opacity: 0.72 },
  });
}

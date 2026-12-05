import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import DraggableFlatList, { ScaleDecorator } from 'react-native-draggable-flatlist';
import { useRouter } from 'expo-router';

import { CTAButton } from '@/components/ui/Buttons';
import {
  addAdminDailyPrompt,
  decideAdminPromptSuggestion,
  fetchAdminDailyPromptQueue,
  fetchAdminPromptSuggestions,
  removeAdminDailyPrompt,
  reorderAdminDailyPromptQueue,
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

const STATUS_LABELS = {
  queued: 'Queued',
  submissions_open: 'Submissions open',
  voting_open: 'Voting open',
  results_open: 'Results open',
};

export default function AdminDailyPromptScreen() {
  const router = useRouter();
  const { user } = useContext(AuthContext);
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isAdmin = isAdminUid(user?.uid);

  const [items, setItems] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [promptInput, setPromptInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [reordering, setReordering] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    const [rows, pending] = await Promise.all([fetchAdminDailyPromptQueue(), fetchAdminPromptSuggestions()]);
    setItems(rows);
    setSuggestions(pending);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isAdmin) loadQueue();
  }, [isAdmin, loadQueue]);

  const handleAdd = useCallback(async () => {
    const trimmed = promptInput.trim();
    if (!trimmed || adding) return;
    setAdding(true);
    setStatusMessage('');
    const result = await addAdminDailyPrompt(trimmed);
    setAdding(false);
    if (result.success) {
      setPromptInput('');
      await loadQueue();
    } else {
      setStatusMessage(result.error || 'Failed to add prompt.');
    }
  }, [promptInput, adding, loadQueue]);

  const handleRemove = useCallback(async (id) => {
    setBusyId(id);
    const result = await removeAdminDailyPrompt(id);
    setBusyId(null);
    if (result.success) {
      await loadQueue();
    } else {
      setStatusMessage(result.error || 'Failed to remove prompt.');
    }
  }, [loadQueue]);

  const queuedItems = useMemo(() => items.filter((item) => item.status === 'queued'), [items]);

  // Reorder mode drags only queued prompts; released ones keep their place after them.
  const handleDragEnd = useCallback(async ({ data }) => {
    setItems([...data, ...items.filter((item) => item.status !== 'queued')]); // optimistic
    setStatusMessage('');
    const result = await reorderAdminDailyPromptQueue(data.map((item) => item._id));
    if (!result.success) {
      setStatusMessage(result.error || 'Failed to reorder queue.');
      await loadQueue();
    }
  }, [items, loadQueue]);

  // Approve appends the suggestion to the back of the release queue; reject just closes it.
  const handleDecision = useCallback(async (id, approve) => {
    setBusyId(id);
    setStatusMessage('');
    const result = await decideAdminPromptSuggestion(id, approve);
    setBusyId(null);
    if (result.success) {
      await loadQueue();
    } else {
      setStatusMessage(result.error || 'Failed to record decision.');
    }
  }, [loadQueue]);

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

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.iconButton} accessibilityLabel="Back">
            <MaterialIcons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>Daily Prompt Queue</Text>
            <Text style={styles.subtitle}>Released one every 24 hours</Text>
          </View>
          {queuedItems.length > 1 || reordering ? (
            <Pressable
              onPress={() => setReordering((value) => !value)}
              style={[styles.iconButton, reordering && styles.iconButtonActive]}
              accessibilityLabel={reordering ? 'Done reordering' : 'Reorder queue'}
            >
              <MaterialIcons name={reordering ? 'check' : 'swap-vert'} size={22} color={reordering ? colors.primaryTextOn : colors.text} />
            </Pressable>
          ) : null}
          <Pressable onPress={loadQueue} style={styles.iconButton} accessibilityLabel="Refresh queue">
            <MaterialIcons name="refresh" size={22} color={colors.text} />
          </Pressable>
        </View>

        {reordering ? null : (
          <View style={styles.addRow}>
            <TextInput
              style={styles.addInput}
              placeholder="New prompt…"
              value={promptInput}
              // Prompts are one line: strip pasted newlines, and Return submits instead of adding one.
              onChangeText={(text) => setPromptInput(text.replace(/[\r\n]+/g, ' '))}
              placeholderTextColor={colors.textMuted}
              selectionColor={colors.primary}
              cursorColor={colors.text}
              multiline
              submitBehavior="blurAndSubmit"
              returnKeyType="done"
              onSubmitEditing={handleAdd}
            />
            <CTAButton title="Add" onPress={handleAdd} loading={adding} disabled={!promptInput.trim()} />
          </View>
        )}

        {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}

        {loading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : reordering ? (
          <>
            <Text style={styles.sectionTitle}>Next release ↓</Text>
            <DraggableFlatList
              data={queuedItems}
              keyExtractor={(item) => String(item._id)}
              contentContainerStyle={styles.listContent}
              onDragEnd={handleDragEnd}
              renderItem={({ item, drag, isActive }) => (
                <ScaleDecorator>
                  <Pressable onLongPress={drag} disabled={isActive} style={[styles.row, isActive && styles.rowDragging]}>
                    <View style={styles.rowContent}>
                      <Text style={styles.rowPrompt} numberOfLines={3}>"{item.prompt}"</Text>
                    </View>
                    <Pressable onPressIn={drag} disabled={isActive} hitSlop={8} accessibilityLabel="Drag to reorder">
                      <MaterialIcons name="drag-handle" size={24} color={colors.textMuted} />
                    </Pressable>
                  </Pressable>
                </ScaleDecorator>
              )}
            />
          </>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item._id)}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={suggestions.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Suggestions ({suggestions.length})</Text>
                {suggestions.map((suggestion) => (
                  <View key={String(suggestion._id)} style={styles.row}>
                    <View style={styles.rowContent}>
                      <Text style={styles.rowPrompt} numberOfLines={3}>"{suggestion.prompt}"</Text>
                      <Text style={styles.rowStatus}>
                        {suggestion.suggested_by_handle ? `@${suggestion.suggested_by_handle}` : 'Unknown user'}
                      </Text>
                    </View>
                    {busyId === suggestion._id ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <>
                        <Pressable
                          onPress={() => handleDecision(suggestion._id, false)}
                          style={styles.rowDeleteButton}
                          accessibilityLabel="Reject suggestion"
                        >
                          <MaterialIcons name="thumb-down-off-alt" size={20} color={colors.danger || colors.textMuted} />
                        </Pressable>
                        <Pressable
                          onPress={() => handleDecision(suggestion._id, true)}
                          style={styles.rowDeleteButton}
                          accessibilityLabel="Approve suggestion and add it to the queue"
                        >
                          <MaterialIcons name="thumb-up-off-alt" size={20} color={colors.success || colors.primary} />
                        </Pressable>
                      </>
                    )}
                  </View>
                ))}
                <Text style={styles.sectionTitle}>Queue</Text>
              </View>
            ) : null}
            ListEmptyComponent={<Text style={styles.emptyText}>Nothing queued yet.</Text>}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <View style={styles.rowContent}>
                  <Text style={styles.rowPrompt} numberOfLines={3}>"{item.prompt}"</Text>
                  <Text style={styles.rowStatus}>{STATUS_LABELS[item.status] || item.status}</Text>
                </View>
                {item.status === 'queued' ? (
                  busyId === item._id ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <Pressable
                      onPress={() => handleRemove(item._id)}
                      style={styles.rowDeleteButton}
                      accessibilityLabel="Remove prompt"
                    >
                      <MaterialIcons name="delete-outline" size={20} color={colors.danger || colors.textMuted} />
                    </Pressable>
                  )
                ) : null}
              </View>
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.surface },
    container: { flex: 1, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
    topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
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
    addRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end', marginBottom: spacing.sm },
    addInput: {
      ...textStyles.input,
      flex: 1,
      color: colors.text,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bg,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      maxHeight: 90,
    },
    section: { gap: spacing.xs, marginBottom: spacing.sm },
    sectionTitle: { ...textStyles.bodySmallStrong, color: colors.textMuted, marginTop: spacing.xs },
    statusText: { ...textStyles.bodySmallStrong, color: colors.textMuted, marginBottom: spacing.sm },
    listContent: { gap: spacing.sm, paddingBottom: spacing.xl },
    emptyText: { ...textStyles.body, color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bg,
      marginBottom: spacing.xs,
    },
    rowContent: { flex: 1, minWidth: 0, gap: 2 },
    rowPrompt: { ...textStyles.bodySmall, color: colors.text, fontStyle: 'italic' },
    rowStatus: { ...textStyles.chipSmall, color: colors.textMuted },
    rowDragging: { borderColor: colors.primary },
    iconButtonActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    rowDeleteButton: {
      width: 36, height: 36, borderRadius: 10,
      borderWidth: 1, borderColor: colors.border,
      alignItems: 'center', justifyContent: 'center',
    },
  });
}

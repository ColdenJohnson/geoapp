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
import { useRouter } from 'expo-router';

import { CTAButton } from '@/components/ui/Buttons';
import { addAdminDailyPrompt, fetchAdminDailyPromptQueue, removeAdminDailyPrompt } from '@/lib/api';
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
  const [loading, setLoading] = useState(true);
  const [promptInput, setPromptInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [busyId, setBusyId] = useState(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    const rows = await fetchAdminDailyPromptQueue();
    setItems(rows);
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
          <Pressable onPress={loadQueue} style={styles.iconButton} accessibilityLabel="Refresh queue">
            <MaterialIcons name="refresh" size={22} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.addRow}>
          <TextInput
            style={styles.addInput}
            placeholder="New prompt…"
            value={promptInput}
            onChangeText={setPromptInput}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.primary}
            cursorColor={colors.text}
            multiline
          />
          <CTAButton title="Add" onPress={handleAdd} loading={adding} disabled={!promptInput.trim()} />
        </View>

        {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}

        {loading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => String(item._id)}
            contentContainerStyle={styles.listContent}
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
      ...textStyles.body,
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
    rowDeleteButton: {
      width: 36, height: 36, borderRadius: 10,
      borderWidth: 1, borderColor: colors.border,
      alignItems: 'center', justifyContent: 'center',
    },
  });
}

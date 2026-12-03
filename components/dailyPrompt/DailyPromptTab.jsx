import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useRouter } from 'expo-router';

import { fetchDailyPromptState } from '@/lib/api';
import { subscribeUploadQueue } from '@/lib/uploadQueue';
import { usePalette } from '@/hooks/usePalette';
import { spacing, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export function DailyPromptTab() {
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const result = await fetchDailyPromptState();
    setState(result);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Submits/votes go through the upload queue, so the focus refetch can run before they land.
  // Refetch whenever a queued daily item finishes (leaves the queue).
  useEffect(() => {
    let pendingDaily = null;
    return subscribeUploadQueue((items) => {
      const count = items.filter((i) => i.type === 'daily_submit' || i.type === 'daily_vote').length;
      if (pendingDaily !== null && count < pendingDaily) load();
      pendingDaily = count;
    });
  }, [load]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const { today, yesterday, twoDaysAgo } = state || {};

  return (
    <View style={styles.container}>
      {today ? (
        <Pressable
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          disabled={today.viewerHasSubmitted}
          onPress={() => router.push({
            pathname: '/daily_prompt_submit',
            params: {
              challengeId: today.challengeId,
              prompt: today.prompt,
              // Lets the submit screen go straight into voting on yesterday's prompt.
              ...(yesterday && !yesterday.viewerHasVoted
                ? { voteChallengeId: yesterday.challengeId, votePrompt: yesterday.prompt }
                : {}),
            },
          })}
        >
          <Text style={styles.cardEyebrow}>Today</Text>
          <Text style={styles.cardPrompt} numberOfLines={3}>"{today.prompt}"</Text>
          {today.viewerHasSubmitted ? (
            <View style={styles.cardStatusRow}>
              <MaterialIcons name="check-circle" size={18} color={colors.success} />
              <Text style={styles.cardStatusText}>Submitted</Text>
            </View>
          ) : (
            <Text style={styles.cardCta}>Take a photo →</Text>
          )}
        </Pressable>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardEyebrow}>Today</Text>
          <Text style={styles.cardEmpty}>No challenge yet — check back soon.</Text>
        </View>
      )}

      {yesterday ? (
        <Pressable
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          disabled={yesterday.viewerHasVoted || !yesterday.unlockedByTodaySubmission}
          onPress={() => router.push({
            pathname: '/daily_prompt_vote',
            params: { challengeId: yesterday.challengeId, prompt: yesterday.prompt },
          })}
        >
          <Text style={styles.cardEyebrow}>Yesterday</Text>
          <Text style={styles.cardPrompt} numberOfLines={3}>"{yesterday.prompt}"</Text>
          {yesterday.viewerHasVoted ? (
            <View style={styles.cardStatusRow}>
              <MaterialIcons name="check-circle" size={18} color={colors.success} />
              <Text style={styles.cardStatusText}>Voted</Text>
            </View>
          ) : !yesterday.unlockedByTodaySubmission ? (
            <View style={styles.cardStatusRow}>
              <MaterialIcons name="lock" size={16} color={colors.textMuted} />
              <Text style={styles.cardStatusTextMuted}>Submit today's photo to unlock voting</Text>
            </View>
          ) : (
            <Text style={styles.cardCta}>Vote now →</Text>
          )}
        </Pressable>
      ) : null}

      {twoDaysAgo ? (
        <Pressable
          style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
          onPress={() => router.push({
            pathname: '/daily_prompt_results',
            params: { challengeId: twoDaysAgo.challengeId },
          })}
        >
          <Text style={styles.cardEyebrow}>Results</Text>
          <Text style={styles.cardPrompt} numberOfLines={3}>"{twoDaysAgo.prompt}"</Text>
          <Text style={styles.cardCta}>View results →</Text>
        </Pressable>
      ) : null}

      {!today && !yesterday && !twoDaysAgo ? (
        <View style={styles.centered}>
          <Text style={styles.cardEmpty}>No daily challenges yet — check back soon.</Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: { gap: spacing.md, paddingTop: spacing.sm },
    centered: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing['4xl'] },
    card: {
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      padding: spacing.lg,
      gap: spacing.xs,
    },
    cardPressed: { opacity: 0.85 },
    cardEyebrow: { ...textStyles.eyebrow, color: colors.textMuted },
    cardPrompt: { ...textStyles.title, color: colors.text, fontStyle: 'italic' },
    cardCta: { ...textStyles.bodyStrong, color: colors.primary, marginTop: spacing.xs },
    cardEmpty: { ...textStyles.body, color: colors.textMuted },
    cardStatusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
    cardStatusText: { ...textStyles.bodyStrong, color: colors.success },
    cardStatusTextMuted: { ...textStyles.bodySmall, color: colors.textMuted },
  });
}

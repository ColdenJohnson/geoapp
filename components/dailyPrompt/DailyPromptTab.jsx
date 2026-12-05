import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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
  const { height: windowHeight } = useWindowDimensions();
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
          {today.submissionsCloseAt ? (
            <Countdown
              key={today.challengeId}
              closesAt={today.submissionsCloseAt}
              // Submissions closing is also when voting on this prompt opens.
              label={today.viewerHasSubmitted ? 'Voting opening soon' : 'Time left to submit'}
              onExpire={load}
              styles={styles}
            />
          ) : null}
        </Pressable>
      ) : (
        // RN percentage margins resolve against width, so offset by 20% of the window height.
        <View style={[styles.emptyState, { marginTop: windowHeight * 0.2 }]}>
          <Text style={styles.emptyTitle}>No challenge yet.</Text>
          <Pressable
            onPress={() => router.push('/suggest_prompt')}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel="Suggest a daily challenge"
          >
            <Text style={styles.emptyLink}>Suggest one?</Text>
          </Pressable>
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
    </View>
  );
}

const pad2 = (n) => String(n).padStart(2, '0');

// HH:MM:SS to `closesAt`, ticking every second. At zero it refetches every 15s until the
// backend scheduler (60s poll) moves the stage on and this card gets new data.
function Countdown({ closesAt, label, onExpire, styles }) {
  const [now, setNow] = useState(() => Date.now());
  const remainingMs = Math.max(0, new Date(closesAt).getTime() - now);
  const expired = remainingMs === 0;

  useEffect(() => {
    const id = globalThis.setInterval(() => (expired ? onExpire() : setNow(Date.now())), expired ? 15000 : 1000);
    return () => globalThis.clearInterval(id);
  }, [expired, onExpire]);

  const totalSeconds = Math.floor(remainingMs / 1000);
  const units = [
    [Math.floor(totalSeconds / 3600), 'Hrs'],
    [Math.floor(totalSeconds / 60) % 60, 'Mins'],
    [totalSeconds % 60, 'Secs'],
  ];

  return (
    <View style={styles.timerPanel} accessibilityLabel={`${label}: ${units.map(([n, u]) => `${n} ${u}`).join(' ')}`}>
      <Text style={styles.timerLabel}>{label}</Text>
      <View style={styles.timerRow}>
        {units.map(([value, unit], index) => (
          <View key={unit} style={styles.timerRow}>
            {index > 0 ? <Text style={styles.timerColon}>:</Text> : null}
            <View style={styles.timerUnit}>
              <Text style={styles.timerDigits}>{pad2(value)}</Text>
              <Text style={styles.timerUnitLabel}>{unit}</Text>
            </View>
          </View>
        ))}
      </View>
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
    emptyState: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
    emptyTitle: { ...textStyles.heading, color: colors.text, textAlign: 'center' },
    emptyLink: { ...textStyles.bodyStrong, color: colors.primary, textDecorationLine: 'underline' },
    // Sleeper-style countdown band across the bottom of the Today card.
    timerPanel: {
      marginTop: spacing.md,
      marginHorizontal: -spacing.lg,
      marginBottom: -spacing.lg,
      paddingVertical: spacing.md,
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: colors.bg,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      borderBottomLeftRadius: radii.lg,
      borderBottomRightRadius: radii.lg,
    },
    timerLabel: { ...textStyles.eyebrow, color: colors.textMuted },
    timerRow: { flexDirection: 'row', alignItems: 'flex-start' },
    timerUnit: { alignItems: 'center', minWidth: 64 },
    timerDigits: { ...textStyles.headingLg, color: colors.primary, fontVariant: ['tabular-nums'] },
    timerColon: { ...textStyles.headingLg, color: colors.textMuted, marginHorizontal: spacing.xs },
    timerUnitLabel: { ...textStyles.eyebrow, color: colors.textMuted },
    cardStatusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
    cardStatusText: { ...textStyles.bodyStrong, color: colors.success },
    cardStatusTextMuted: { ...textStyles.bodySmall, color: colors.textMuted },
  });
}

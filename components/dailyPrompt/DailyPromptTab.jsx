import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import Card from '@/components/ui/Card';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { fetchDailyPromptState } from '@/lib/api';
import { subscribeUploadQueue } from '@/lib/uploadQueue';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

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
        <ActivityIndicator size="large" color={colors.textMuted} />
      </View>
    );
  }

  const { today, yesterday, twoDaysAgo } = state || {};
  const openToday = () => router.push({
    pathname: '/daily_prompt_submit',
    params: {
      challengeId: today.challengeId,
      prompt: today.prompt,
      // Lets the submit screen go straight into voting on yesterday's prompt.
      ...(yesterday && !yesterday.viewerHasVoted
        ? { voteChallengeId: yesterday.challengeId, votePrompt: yesterday.prompt }
        : {}),
    },
  });
  const openYesterday = () => router.push({
    pathname: '/daily_prompt_vote',
    params: { challengeId: yesterday.challengeId, prompt: yesterday.prompt },
  });
  const openResults = () => router.push({
    pathname: '/daily_prompt_results',
    params: { challengeId: twoDaysAgo.challengeId },
  });

  return (
    <View style={styles.container}>
      {today ? (
        <DayCard eyebrow="Today" prompt={today.prompt} onPress={openToday} disabled={today.viewerHasSubmitted} styles={styles}>
          {today.viewerHasSubmitted ? (
            <View style={styles.cardStatusRow}>
              <IconSymbol name="checkmark.circle.fill" size={18} color={colors.success} />
              <Text style={styles.cardStatusText}>Submitted</Text>
            </View>
          ) : (
            <PillButton label="Take a photo" icon="camera.fill" size="sm" onPress={openToday} style={styles.cardCta} />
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
        </DayCard>
      ) : (
        // RN percentage margins resolve against width, so offset by 20% of the window height.
        <View style={[styles.emptyState, { marginTop: windowHeight * 0.2 }]}>
          <Text style={styles.emptyTitle}>No challenge yet.</Text>
          <PillButton
            label="Suggest one"
            variant="secondary"
            size="sm"
            onPress={() => router.push('/suggest_prompt')}
            accessibilityLabel="Suggest a daily challenge"
          />
        </View>
      )}

      {yesterday ? (
        <DayCard
          eyebrow="Yesterday"
          prompt={yesterday.prompt}
          onPress={openYesterday}
          disabled={yesterday.viewerHasVoted || !yesterday.unlockedByTodaySubmission}
          styles={styles}
        >
          {yesterday.viewerHasVoted ? (
            <View style={styles.cardStatusRow}>
              <IconSymbol name="checkmark.circle.fill" size={18} color={colors.success} />
              <Text style={styles.cardStatusText}>Voted</Text>
            </View>
          ) : !yesterday.unlockedByTodaySubmission ? (
            <View style={styles.cardStatusRow}>
              <IconSymbol name="lock.fill" size={14} color={colors.textMuted} />
              <Text style={styles.cardStatusTextMuted}>Submit today's photo to unlock voting</Text>
            </View>
          ) : (
            <PillButton label="Vote" variant="secondary" size="sm" onPress={openYesterday} style={styles.cardCta} />
          )}
        </DayCard>
      ) : null}

      {twoDaysAgo ? (
        <DayCard eyebrow="Results" prompt={twoDaysAgo.prompt} onPress={openResults} styles={styles}>
          <PillButton label="View results" variant="secondary" size="sm" onPress={openResults} style={styles.cardCta} />
        </DayCard>
      ) : null}
    </View>
  );
}

function DayCard({ eyebrow, prompt, onPress, disabled = false, styles, children }) {
  return (
    <PressableScale onPress={onPress} disabled={disabled} scaleTo={0.98} accessibilityLabel={`${eyebrow}: ${prompt}`}>
      <Card padded style={styles.card}>
        <Text style={styles.cardEyebrow}>{eyebrow}</Text>
        <Text style={styles.cardPrompt} numberOfLines={3}>{prompt}</Text>
        {children}
      </Card>
    </PressableScale>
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
    container: { gap: space.s3, paddingTop: space.s2 },
    centered: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.s16 },
    card: { padding: space.s5, gap: space.s2 },
    cardEyebrow: { ...type.meta, color: colors.textMuted },
    cardPrompt: { ...type.displayM, color: colors.text },
    cardCta: { alignSelf: 'flex-start', marginTop: space.s2 },
    emptyState: { alignItems: 'center', gap: space.s3, paddingVertical: space.s6 },
    emptyTitle: { ...type.title, color: colors.text, textAlign: 'center' },
    // Countdown tile at the bottom of the Today card.
    timerPanel: {
      marginTop: space.s2,
      paddingVertical: space.s3,
      alignItems: 'center',
      gap: space.s1,
      borderRadius: 20,
      backgroundColor: colors.surfaceRaised,
    },
    timerLabel: { ...type.meta, color: colors.textMuted },
    timerRow: { flexDirection: 'row', alignItems: 'flex-start' },
    timerUnit: { alignItems: 'center', minWidth: 64 },
    timerDigits: { ...type.displayM, color: colors.text, fontVariant: ['tabular-nums'] },
    timerColon: { ...type.displayM, color: colors.textMuted, marginHorizontal: space.s1 },
    timerUnitLabel: { ...type.meta, color: colors.textMuted },
    cardStatusRow: { flexDirection: 'row', alignItems: 'center', gap: space.s1, marginTop: space.s1 },
    cardStatusText: { ...type.bodyStrong, color: colors.success },
    cardStatusTextMuted: { ...type.meta, color: colors.textMuted },
  });
}

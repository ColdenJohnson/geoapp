import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const pad2 = (value) => String(value).padStart(2, '0');

// "New votes in 42:17": a small version of the daily prompt's countdown (components/dailyPrompt/DailyPromptTab.jsx).
// Display only; the vote screen refreshes the wallet when it ends. Votes refill hourly, so no hours are shown.
export default function VoteCountdown({ refillAt }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    const id = globalThis.setInterval(() => setNow(Date.now()), 1000);
    return () => globalThis.clearInterval(id);
  }, [refillAt]);

  if (!refillAt) return null;
  const totalSeconds = Math.ceil(Math.max(0, refillAt - now) / 1000);
  const minutes = pad2(Math.floor(totalSeconds / 60));
  const seconds = pad2(totalSeconds % 60);

  return (
    <View style={styles.panel} accessible accessibilityLabel={`New votes in ${minutes}:${seconds}`} testID="vote-countdown">
      <Text style={styles.label}>New votes in</Text>
      <View style={styles.row}>
        <Text style={styles.digits}>{minutes}</Text>
        <Text style={styles.colon}>:</Text>
        <Text style={styles.digits}>{seconds}</Text>
      </View>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    panel: {
      paddingVertical: space.s2,
      paddingHorizontal: space.s4,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceRaised,
    },
    label: { ...type.meta, color: colors.textMuted },
    row: { flexDirection: 'row' },
    digits: { ...type.displayM, color: colors.text, fontVariant: ['tabular-nums'] },
    colon: { ...type.displayM, color: colors.textMuted, marginHorizontal: 2 },
  });
}

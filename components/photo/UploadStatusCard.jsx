// Shown instead of reactions while a photo is still a queued upload: its state, and Retry/Remove if it failed.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import Card from '@/components/ui/Card';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';


export default function UploadStatusCard({ label, message, failed, onRetry, onRemove }) {
  const colors = usePalette();
  return (
    <Card radius="media" padded style={styles.card}>
      <Text style={[type.title, { color: colors.text }]}>{label}</Text>
      <Text style={[type.meta, { color: colors.textMuted }]}>{message}</Text>
      {failed ? (
        <View style={styles.actions}>
          <PillButton label="Retry" size="sm" onPress={onRetry} />
          <PillButton label="Remove" size="sm" variant="secondary" onPress={onRemove} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s1 },
  actions: { flexDirection: 'row', gap: space.s2, marginTop: space.s2 },
});

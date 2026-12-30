// The line under a field: an error, or what is happening. VoiceOver says it.
import React, { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import Arrive from '@/components/onboarding/Arrive';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function FormStatus({ text, tone = 'error' }) {
  const colors = usePalette();
  useEffect(() => { if (text) AccessibilityInfo.announceForAccessibility(text); }, [text]);
  const color = { error: colors.danger, good: colors.text, quiet: colors.textMuted }[tone];
  return (
    <View style={styles.room}>
      {text ? (
        <Arrive key={text} rise={4}>
          <Text testID="form-status" style={[type.label, { color }]}>{text}</Text>
        </Arrive>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ room: { minHeight: 24, marginTop: space.s3 } });

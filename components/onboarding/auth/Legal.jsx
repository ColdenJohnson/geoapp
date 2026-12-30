import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { usePalette } from '@/hooks/usePalette';
import { showPrivacy, showTerms } from '@/lib/terms';
import { type } from '@/theme/typography';

export default function Legal({ style }) {
  const colors = usePalette();
  const link = [styles.link, { color: colors.text }];
  return (
    <Text maxFontSizeMultiplier={1.5} style={[type.meta, styles.text, { color: colors.textMuted }, style]}>
      By signing up, you agree to our{' '}
      <Text accessibilityRole="link" style={link} onPress={showTerms} testID="legal-terms">Terms</Text>
      {' '}and{' '}
      <Text accessibilityRole="link" style={link} onPress={showPrivacy} testID="legal-privacy">Privacy Policy</Text>
      , and that you’re 13 or older.
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontSize: 12, lineHeight: 17 },
  link: { fontWeight: '700' },
});

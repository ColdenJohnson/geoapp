import { useMemo } from 'react';
import { Modal, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { CTAButton } from '@/components/ui/Buttons';
import { usePalette } from '@/hooks/usePalette';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

// Full-screen pre-permission explainer: icon, title, one short line, Skip / Continue.
export default function ConsentModal({ visible, icon, title, body, primaryLabel, onPrimary, onSkip, loading, testID }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Modal visible={visible} transparent={false} animationType="fade" onRequestClose={onSkip}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.content} testID={testID}>
          <View style={styles.iconWrap}>
            <MaterialIcons name={icon} size={40} color={colors.primary} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>
        </View>
        <View style={styles.footer}>
          <CTAButton title={primaryLabel} onPress={onPrimary} variant="filled" disabled={loading} loading={loading} />
          <Pressable onPress={onSkip} hitSlop={8} style={styles.skip}>
            <Text style={styles.skipText}>Not now</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    content: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing['2xl'],
    },
    iconWrap: {
      width: 84,
      height: 84,
      borderRadius: 42,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
      marginBottom: spacing.xl,
    },
    title: {
      ...textStyles.pageTitleCompact,
      color: colors.text,
      textAlign: 'center',
    },
    body: {
      ...textStyles.body,
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    footer: {
      paddingHorizontal: spacing.xl,
      paddingBottom: spacing.xl,
      gap: spacing.md,
    },
    skip: {
      alignSelf: 'center',
      paddingVertical: spacing.xs,
    },
    skipText: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
    },
  });
}

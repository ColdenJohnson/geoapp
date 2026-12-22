// components/ui/Buttons.jsx
// Legacy buttons, restyled to v2 (new screens use PillButton). Same props as before:
// `filled` = accent pill, `primary`/`secondary` = chip-grey pill.
import React, { useMemo } from 'react';
import { ActivityIndicator, Text, StyleSheet, View } from 'react-native';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function CTAButton({
  title,
  onPress,
  variant = 'primary',
  style,
  textStyle,
  disabled = false,
  loading = false,
}) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isFilled = variant === 'filled';
  const spinnerColor = isFilled ? colors.accentTextOn : colors.text;

  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      haptic={isFilled ? 'primary' : 'tap'}
      style={[
        styles.base,
        isFilled ? styles.filled : styles.chip,
        disabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.content}>
        {loading ? <ActivityIndicator size="small" color={spinnerColor} style={styles.spinner} /> : null}
        <Text style={[styles.text, { color: isFilled ? colors.accentTextOn : colors.text }, textStyle]}>
          {title}
        </Text>
      </View>
    </PressableScale>
  );
}

export function SecondaryButton(props) {
  return <CTAButton {...props} variant="secondary" />;
}

export function OutlineIconButton({ title, onPress, icon = null, style, textStyle }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <PressableScale onPress={onPress} style={[styles.base, styles.chip, style]}>
      <View style={styles.content}>
        {icon ? <View style={styles.iconWrap}>{icon}</View> : null}
        <Text style={[styles.text, { color: colors.text }, textStyle]}>{title}</Text>
      </View>
    </PressableScale>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    base: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 52,
      paddingHorizontal: space.s6,
      borderRadius: 999,
    },
    chip: {
      backgroundColor: colors.chip,
    },
    filled: {
      backgroundColor: colors.accent,
    },
    disabled: {
      opacity: 0.45,
    },
    text: {
      ...type.label,
    },
    content: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    spinner: {
      marginRight: space.s2,
    },
    iconWrap: {
      marginRight: space.s2,
    },
  });
}

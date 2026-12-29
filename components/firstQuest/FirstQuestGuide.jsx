// STUB: APP-D replaces this. OnboardingHost draws it over the real app while `phase === 'guide'`.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PillButton from '@/components/ui/PillButton';
import { useOnboarding } from '@/hooks/useOnboarding';

export default function FirstQuestGuide() {
  const insets = useSafeAreaInsets();
  const { finishGuide } = useOnboarding();
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 56 }]}>
      <PillButton label="Skip the tour" size="sm" variant="secondary" onPress={() => finishGuide('skipped')} testID="guide-skip" />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' } });

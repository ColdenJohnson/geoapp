// Sits at the top of a footer: the list above fades out under it.
import React from 'react';
import { StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';

const HEIGHT = 28;

export default function FooterFade() {
  const { canvas } = usePalette();
  return <LinearGradient pointerEvents="none" colors={[`${canvas}00`, canvas]} style={styles.fade} />;
}

const styles = StyleSheet.create({ fade: { position: 'absolute', left: 0, right: 0, top: space.s2 / 2 - HEIGHT, height: HEIGHT } });

// The ways to send an invite without picking someone from the list.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const ALL = [
  { id: 'sms', label: 'Messages', icon: 'message.fill' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'phone.bubble.fill' },
  { id: 'copy', label: 'Copy link', icon: 'link' },
  { id: 'share', label: 'More', icon: 'square.and.arrow.up' },
];

export default function Channels({ onPress, withMessages, copied }) {
  const colors = usePalette();
  return (
    <View style={styles.row}>
      {ALL.filter(({ id }) => id !== 'sms' || withMessages).map(({ id, label, icon }) => {
        const isCopied = id === 'copy' && copied;
        return (
          <PressableScale key={id} onPress={() => onPress(id)} accessibilityLabel={isCopied ? 'Copied' : label} testID={`channel-${id}`} style={styles.channel}>
            <View style={[styles.icon, { backgroundColor: isCopied ? colors.accent : colors.chip }]}>
              <IconSymbol name={isCopied ? 'checkmark' : icon} size={21} weight="semibold" color={isCopied ? colors.accentTextOn : colors.text} />
            </View>
            <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[type.meta, { color: colors.textMuted }]}>{isCopied ? 'Copied' : label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-around' },
  channel: { flex: 1, alignItems: 'center', gap: space.s1 },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});

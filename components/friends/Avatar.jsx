import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { usePalette } from '@/hooks/usePalette';

export function userLabel(user) {
  return user?.display_name || user?.handle || 'Someone';
}

export function userHandle(user) {
  return user?.handle ? `@${String(user.handle).replace(/^@/, '')}` : userLabel(user);
}

function Avatar({ user, size = 36, style }) {
  const colors = usePalette();
  const frame = { width: size, height: size, borderRadius: size / 2 };
  if (user?.photo_url) {
    return (
      <Image
        source={{ uri: user.photo_url }}
        style={[frame, { backgroundColor: colors.border }, style]}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={user.uid || user.photo_url}
        transition={120}
      />
    );
  }
  return (
    <View style={[frame, styles.fallback, { backgroundColor: colors.border }, style]}>
      <Text style={[styles.initial, { color: colors.text, fontSize: Math.round(size * 0.42) }]}>
        {userLabel(user).charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontWeight: '800' },
});

export default memo(Avatar);

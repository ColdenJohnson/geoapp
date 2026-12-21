import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import Avatar, { userLabel } from '@/components/friends/Avatar';
import { usePalette } from '@/hooks/usePalette';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

// Avatar + name + handle; `actions` is a list of icon buttons on the right.
function UserRow({ user, onPress, actions = [], muted = false, testID }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const showHandle = user?.handle && user?.display_name;
  return (
    <View style={[styles.row, muted && styles.muted]} testID={testID}>
      <Pressable
        onPress={() => onPress?.(user?.uid)}
        style={({ pressed }) => [styles.identity, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Avatar user={user} size={44} />
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={1}>{userLabel(user)}</Text>
          {showHandle ? <Text style={styles.handle} numberOfLines={1}>@{user.handle}</Text> : null}
        </View>
      </Pressable>
      {actions.map((action) => (
        <Pressable
          key={action.icon}
          onPress={action.onPress}
          disabled={action.disabled}
          hitSlop={6}
          style={({ pressed }) => [
            styles.action,
            action.primary && styles.actionPrimary,
            action.disabled && styles.actionDisabled,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          testID={action.testID}
        >
          <MaterialIcons
            name={action.icon}
            size={18}
            color={action.primary ? colors.primaryTextOn : colors.text}
          />
        </Pressable>
      ))}
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: 8,
    },
    muted: { opacity: 0.6 },
    identity: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minWidth: 0,
    },
    text: { flex: 1, minWidth: 0 },
    name: {
      ...textStyles.bodySmallBold,
      fontSize: 15,
      color: colors.text,
    },
    handle: {
      ...textStyles.bodyXs,
      color: colors.textMuted,
      opacity: 0.8,
    },
    action: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
    },
    actionPrimary: {
      backgroundColor: colors.primary,
    },
    actionDisabled: { opacity: 0.5 },
    pressed: { opacity: 0.6 },
  });
}

export default memo(UserRow);

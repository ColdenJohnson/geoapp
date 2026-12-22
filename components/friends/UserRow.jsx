import { memo } from 'react';
import { Text, View } from 'react-native';

import Avatar, { userLabel } from '@/components/friends/Avatar';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const AVATAR = 44;

// Compact action pill: accent only for the primary one, chip grey otherwise.
function ActionPill({ action, colors }) {
  const { label, icon, primary, disabled, onPress, testID } = action;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityLabel={label}
      testID={testID}
      style={{
        height: 36,
        minWidth: icon ? 36 : 64,
        paddingHorizontal: icon ? 0 : space.s4,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? colors.accent : colors.chip,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {icon ? (
        <IconSymbol name={icon} size={14} color={primary ? colors.accentTextOn : colors.text} weight="bold" />
      ) : (
        <Text style={[type.label, { color: primary ? colors.accentTextOn : colors.text }]} numberOfLines={1}>{label}</Text>
      )}
    </PressableScale>
  );
}

// Avatar + name + @handle; `actions` are compact pills on the right: { label, icon?, primary, disabled, onPress, testID } (`icon` = SF symbol, renders an icon-only round pill; `label` is then the a11y label).
// Sits as a direct child of <GroupedList> (draws its own inset divider when it isn't the last row).
function UserRow({ user, onPress, actions = [], muted = false, last, testID }) {
  const colors = usePalette();
  const showHandle = user?.handle && user?.display_name;
  return (
    <View testID={testID} style={{ opacity: muted ? 0.6 : 1 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s2,
          minHeight: 64,
          paddingHorizontal: space.s4,
          paddingVertical: space.s2,
        }}
      >
        <PressableScale
          onPress={() => onPress?.(user?.uid)}
          scaleTo={0.98}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s3, minWidth: 0 }}
        >
          <Avatar user={user} size={AVATAR} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={1}>{userLabel(user)}</Text>
            {showHandle ? <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>@{user.handle}</Text> : null}
          </View>
        </PressableScale>
        {actions.map((action) => <ActionPill key={action.label} action={action} colors={colors} />)}
      </View>
      {last === false ? (
        <View
          testID="list-row-divider"
          style={{ height: 1, backgroundColor: colors.divider, marginLeft: space.s4 + AVATAR + space.s3 }}
        />
      ) : null}
    </View>
  );
}

export default memo(UserRow);

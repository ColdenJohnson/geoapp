// components/ui/GroupedList.jsx
// Frenzy edit-profile style grouped rows: one rounded (24) container, rows separated by inset dividers.
//   <GroupedList>
//     <ListRow icon="person" label="Name" value="Ada" onPress={...} />   // chevron shown when pressable
//     <ListRow icon="at" label="Username" value="@ada" onPress={...} />
//   </GroupedList>
// Children must be <ListRow/> elements directly (no fragments); falsy children are skipped. The list tells
// each row whether it is last (no divider) and the divider insets past the icon column.
// ListRow props: icon (SF symbol), label, value (string|node, muted, right-aligned), onPress, chevron
// (default: true if onPress), right (node replacing value/chevron, e.g. a Switch), destructive, testID.
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { tap } from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const ICON_COLUMN = 28 + space.s3; // icon width + gap, used to inset dividers

export function GroupedList({ children, style, ...rest }) {
  const colors = usePalette();
  const rows = React.Children.toArray(children);
  return (
    <View {...rest} style={[{ backgroundColor: colors.surface, borderRadius: radii.group, overflow: 'hidden' }, style]}>
      {rows.map((row, index) => React.cloneElement(row, { last: index === rows.length - 1 }))}
    </View>
  );
}

export function ListRow({ icon, label, value, onPress, chevron, right, destructive = false, last = false, testID }) {
  const colors = usePalette();
  const showChevron = chevron ?? Boolean(onPress);
  const labelColor = destructive ? colors.danger : colors.text;

  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space.s4, gap: space.s3 }}>
      {icon ? (
        <View style={{ width: 28, alignItems: 'center' }}>
          <IconSymbol name={icon} size={20} color={destructive ? colors.danger : colors.textMuted} weight="medium" />
        </View>
      ) : null}
      <Text style={[type.body, { color: labelColor, flexShrink: 0 }]} numberOfLines={1}>{label}</Text>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        {right ?? (typeof value === 'string' || typeof value === 'number' ? (
          <Text style={[type.body, { color: colors.textMuted }]} numberOfLines={1}>{value}</Text>
        ) : value)}
      </View>
      {showChevron && !right ? <IconSymbol name="chevron.right" size={14} color={colors.textMuted} weight="semibold" /> : null}
    </View>
  );

  return (
    <View>
      {onPress ? (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => { tap(); onPress(); }}
          style={({ pressed }) => (pressed ? { backgroundColor: colors.surfaceRaised } : null)}
        >
          {content}
        </Pressable>
      ) : (
        <View testID={testID}>{content}</View>
      )}
      {last ? null : (
        <View
          testID="list-row-divider"
          style={{ height: 1, backgroundColor: colors.divider, marginLeft: space.s4 + (icon ? ICON_COLUMN : 0) }}
        />
      )}
    </View>
  );
}

export default GroupedList;

// This file is a fallback for using MaterialIcons on Android and web.

import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { SymbolWeight } from 'expo-symbols';
import React from 'react';
import { OpaqueColorValue, StyleProp, ViewStyle } from 'react-native';

// Add your SFSymbol to MaterialIcons mappings here.
const MAPPING = {
  // See MaterialIcons here: https://icons.expo.fyi
  // See SF Symbols in the SF Symbols app on Mac.
  'house.fill': 'home',
  'globe.americas': 'public',
  'globe.americas.fill': 'public',
  'paperplane.fill': 'send',
  'chevron.left.forwardslash.chevron.right': 'code',
  'chevron.right': 'chevron-right',
  'trophy': 'emoji-events',
  'trophy.fill': 'emoji-events',
  'flame': 'local-fire-department',
  'flame.fill': 'local-fire-department',
  'person.2': 'people',
  'person.2.fill': 'people',
  'camera': 'photo-camera',
  'camera.fill': 'photo-camera',
  'person': 'person',
  'person.fill': 'person',
  'person.crop.circle': 'account-circle',
  'person.crop.circle.fill': 'account-circle',
  'chevron.left': 'chevron-left',
  'gearshape': 'settings',
  'gearshape.fill': 'settings',
  'pencil': 'edit',
  'bell': 'notifications-none',
  'bell.fill': 'notifications',
  'ellipsis': 'more-horiz',
  'calendar.badge.plus': 'event',
  'xmark': 'close',
  'plus': 'add',
  'bookmark': 'bookmark-border',
  'bookmark.fill': 'bookmark',
  'square.and.arrow.up': 'ios-share',
  'square.split.2x1': 'view-column',
  'square.split.2x1.fill': 'view-column',
} as Partial<
  Record<
    import('expo-symbols').SymbolViewProps['name'],
    React.ComponentProps<typeof MaterialIcons>['name']
  >
>;

export type IconSymbolName = keyof typeof MAPPING;

/**
 * An icon component that uses native SFSymbols on iOS, and MaterialIcons on Android and web. This ensures a consistent look across platforms, and optimal resource usage.
 *
 * Icon `name`s are based on SFSymbols and require manual mapping to MaterialIcons.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<ViewStyle>;
  weight?: SymbolWeight;
}) {
  return <MaterialIcons color={color} size={size} name={MAPPING[name]} style={style} />;
}

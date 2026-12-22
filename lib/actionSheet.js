// lib/actionSheet.js
// A native action sheet for small ••• menus: showActionSheet([{ label, onPress, destructive }]).
// iOS shows the system sheet (with Cancel); elsewhere the same actions go through Alert.
import { ActionSheetIOS, Alert, Platform } from 'react-native';

export function showActionSheet(actions, title) {
  const list = (actions || []).filter(Boolean);
  if (!list.length) return;
  if (Platform.OS === 'ios') {
    const destructiveButtonIndex = list.findIndex((a) => a.destructive);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...list.map((a) => a.label), 'Cancel'],
        cancelButtonIndex: list.length,
        destructiveButtonIndex: destructiveButtonIndex >= 0 ? destructiveButtonIndex : undefined,
      },
      (index) => list[index]?.onPress?.()
    );
    return;
  }
  Alert.alert(title || '', undefined, [
    ...list.map((a) => ({ text: a.label, style: a.destructive ? 'destructive' : 'default', onPress: a.onPress })),
    { text: 'Cancel', style: 'cancel' },
  ]);
}

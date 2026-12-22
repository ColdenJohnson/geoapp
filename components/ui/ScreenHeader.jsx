// components/ui/ScreenHeader.jsx
// Top of a v2 screen: optional round back button (left), right-side actions (IconButtons), and a big
// display-font title underneath. `title` is text-colored (never accent). Omit `title` for a bare button row.
//   onBack: shows the round back button. `back` (boolean) shorthand uses router back-or-home.
//   right:  node (usually one or two <IconButton/>s); `subtitle`: muted meta line under the title.
//   safeArea: add the top safe-area inset (use when the screen isn't already inside a SafeAreaView).
import React from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import IconButton from '@/components/ui/IconButton';
import { usePalette } from '@/hooks/usePalette';
import { goBackOrHome } from '@/lib/navigation';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function ScreenHeader({ title, subtitle, onBack, back = false, right, safeArea = false, style }) {
  const colors = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const handleBack = onBack ?? (back ? () => goBackOrHome(router) : null);
  const hasRow = Boolean(handleBack || right);

  return (
    <View style={[{ paddingHorizontal: space.s5, paddingTop: safeArea ? insets.top + space.s2 : space.s2, paddingBottom: space.s3 }, style]}>
      {hasRow ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          {handleBack ? (
            <IconButton name="chevron.left" onPress={handleBack} accessibilityLabel="Back" testID="screen-header-back" />
          ) : <View />}
          {right ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>{right}</View> : null}
        </View>
      ) : null}
      {title ? (
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          style={[type.displayL, { color: colors.text, marginTop: hasRow ? space.s3 : space.s2 }]}
        >
          {title}
        </Text>
      ) : null}
      {subtitle ? <Text style={[type.meta, { color: colors.textMuted, marginTop: 2 }]}>{subtitle}</Text> : null}
    </View>
  );
}

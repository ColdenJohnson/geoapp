// components/ui/UnreadDot.jsx
// Small accent dot for unread/new. Absolutely position it yourself (or pass `style`), or use it inline.
// `ringColor` cuts a thin gap around it so it reads on top of an icon/avatar (pass the surface it sits on).
import React from 'react';
import { View } from 'react-native';

import { usePalette } from '@/hooks/usePalette';

export default function UnreadDot({ size = 9, ringColor, style, testID = 'unread-dot' }) {
  const colors = usePalette();
  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.accent,
        },
        ringColor ? { borderWidth: 2, borderColor: ringColor, width: size + 4, height: size + 4, borderRadius: (size + 4) / 2 } : null,
        style,
      ]}
    />
  );
}

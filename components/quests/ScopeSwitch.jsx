// components/quests/ScopeSwitch.jsx
// Quiet segmented pill (Friends / Explore / Daily). The raised segment slides under the selected label.
// No accent: the active state is just a lighter segment and full-strength text. `option.dot` adds an unread dot.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';

import UnreadDot from '@/components/ui/UnreadDot';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const PAD = space.s1;

export default function ScopeSwitch({ options, value, onChange, style }) {
  const colors = usePalette();
  const [layouts, setLayouts] = useState({});
  const x = useRef(new Animated.Value(0)).current;
  const width = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);

  useEffect(() => {
    const layout = layouts[value];
    if (!layout) return;
    if (!placed.current) {
      // First measurement: jump, don't slide in from the left edge.
      placed.current = true;
      x.setValue(layout.x);
      width.setValue(layout.width);
      return;
    }
    const spring = { useNativeDriver: false, damping: 20, stiffness: 240 };
    Animated.parallel([
      Animated.spring(x, { toValue: layout.x, ...spring }),
      Animated.spring(width, { toValue: layout.width, ...spring }),
    ]).start();
  }, [layouts, value, width, x]);

  const onLayout = useCallback((id, event) => {
    const { x: lx, width: lw } = event.nativeEvent.layout;
    setLayouts((prev) => (prev[id]?.x === lx && prev[id]?.width === lw ? prev : { ...prev, [id]: { x: lx, width: lw } }));
  }, []);

  return (
    <View
      style={[
        { flexDirection: 'row', padding: PAD, borderRadius: radii.full, backgroundColor: colors.surface },
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: PAD,
          bottom: PAD,
          left: 0,
          width,
          borderRadius: radii.full,
          backgroundColor: colors.chip,
          transform: [{ translateX: x }],
        }}
      />
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            style={{ flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s1 }}
            onLayout={(event) => onLayout(option.id, event)}
            onPress={() => onChange(option.id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`Show ${option.label} quests`}
            testID={`quest-scope-${option.id}`}
          >
            <View>
              <Text style={[type.label, { color: selected ? colors.text : colors.textMuted }]} numberOfLines={1}>
                {option.label}
              </Text>
              {option.dot ? (
                <UnreadDot size={7} testID={`quest-scope-${option.id}-dot`} style={{ position: 'absolute', top: 1, right: -9 }} />
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

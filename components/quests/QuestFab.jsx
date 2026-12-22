// components/quests/QuestFab.jsx
// The quest page's header action, collapsed into a small floating pill (bottom-right) once the header card
// scrolls away. It is a labelled pill ("Join" / "Challenge"), deliberately NOT the round camera button of
// the tab bar, so the quest-specific action can't be confused with the global quick-capture button.
import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import PillButton from '@/components/ui/PillButton';
import { shadows, space } from '@/theme/tokens';

export default function QuestFab({ visible, posted, locked, onShoot, onChallenge }) {
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(anim, { toValue: visible ? 1 : 0, useNativeDriver: true, damping: 16, stiffness: 220 }).start();
  }, [anim, visible]);

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      testID="quest-fab-wrap"
      style={[
        shadows.float,
        {
          position: 'absolute',
          right: space.s5,
          bottom: insets.bottom + space.s4,
          opacity: anim,
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
          ],
        },
      ]}
    >
      <PillButton
        size="sm"
        label={posted ? 'Challenge' : 'Join'}
        icon={posted ? 'paperplane.fill' : 'camera.fill'}
        onPress={posted ? onChallenge : onShoot}
        style={locked && !posted ? { opacity: 0.45 } : null}
        accessibilityLabel={posted ? 'Challenge a friend' : 'Shoot this quest'}
        testID="quest-fab"
      />
    </Animated.View>
  );
}

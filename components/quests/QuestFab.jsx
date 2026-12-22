// components/quests/QuestFab.jsx
// The quest page's header action, collapsed into a small floating pill (bottom-right) once the header card
// scrolls away. Same two pills in the same order as the header (Challenge, then Join at the bottom right); only the
// accent moves (Join until you've posted, then Challenge). Join is a labelled pill, deliberately NOT the round
// camera button of the tab bar, so the quest-specific action can't be confused with quick capture.
import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import PillButton from '@/components/ui/PillButton';
import { shadows, space } from '@/theme/tokens';

export default function QuestFab({ visible, posted, onShoot, onChallenge }) {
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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3 }}>
        <PillButton
          label="Challenge"
          icon="paperplane.fill"
          variant={posted ? 'primary' : 'secondary'}
          onPress={onChallenge}
          accessibilityLabel="Challenge a friend"
          testID="quest-fab-challenge"
        />
        <PillButton
          label="Join"
          icon="camera.fill"
          variant={posted ? 'secondary' : 'primary'}
          onPress={onShoot}
          accessibilityLabel="Shoot this quest"
          testID="quest-fab-shoot"
        />
      </View>
    </Animated.View>
  );
}

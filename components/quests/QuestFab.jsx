// components/quests/QuestFab.jsx
// The quest page's header action, collapsed into a small floating pill (bottom-right) once the header card
// scrolls away. It holds both actions: the accent pill ("Join" until you've posted, then "Challenge") plus a neutral
// round button for the other one. The accent action is a labelled pill, deliberately NOT the round camera button of
// the tab bar, so the quest-specific action can't be confused with the global quick-capture button.
import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import IconButton from '@/components/ui/IconButton';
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
        {posted ? (
          <>
            <IconButton
              name="camera.fill"
              size="lg"
              onPress={onShoot}
              accessibilityLabel="Shoot this quest"
              testID="quest-fab-shoot"
            />
            <PillButton
              label="Challenge"
              icon="paperplane.fill"
              onPress={onChallenge}
              accessibilityLabel="Challenge a friend"
              testID="quest-fab"
            />
          </>
        ) : (
          <>
            <IconButton
              name="paperplane.fill"
              size="lg"
              onPress={onChallenge}
              accessibilityLabel="Challenge a friend"
              testID="quest-fab-challenge"
            />
            <PillButton
              label="Join"
              icon="camera.fill"
              onPress={onShoot}
              accessibilityLabel="Shoot this quest"
              testID="quest-fab"
            />
          </>
        )}
      </View>
    </Animated.View>
  );
}

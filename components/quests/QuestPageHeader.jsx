// components/quests/QuestPageHeader.jsx
// Header card on the quest page: the prompt in the display font, a muted meta line, and the quest's own
// primary action. Before you've posted that's the round accent camera button (shoot this quest); after, it is
// "Challenge a friend" (there is no "shoot again"). Collapses into <QuestFab/> once it scrolls away.
import React from 'react';
import { Animated, Text, View } from 'react-native';

import Card from '@/components/ui/Card';
import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function QuestPageHeader({ prompt, meta, posted, locked, onShoot, onChallenge, ctaStyle, onLayout }) {
  const colors = usePalette();

  return (
    <Card padded style={{ gap: space.s4, padding: space.s5 }} onLayout={onLayout}>
      <Text accessibilityRole="header" style={[type.displayL, { color: colors.text }]}>
        {prompt}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s3 }}>
        <Text style={[type.meta, { color: colors.textMuted, flex: 1 }]} numberOfLines={2}>
          {meta}
        </Text>
        {posted ? null : (
          <IconButton
            name="camera.fill"
            size="lg"
            variant="accent"
            haptic="primary"
            onPress={onShoot}
            accessibilityLabel="Shoot this quest"
            testID="quest-shoot-button"
            style={locked ? { opacity: 0.45 } : null}
          />
        )}
      </View>
      {posted ? (
        <Animated.View style={ctaStyle}>
          <PillButton
            label="Challenge a friend"
            icon="paperplane.fill"
            onPress={onChallenge}
            testID="challenge-friend-cta"
          />
        </Animated.View>
      ) : null}
    </Card>
  );
}

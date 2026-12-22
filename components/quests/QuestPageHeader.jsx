// components/quests/QuestPageHeader.jsx
// Header card on the quest page: the prompt in the display font, a muted meta line, and the two ways to take part,
// both always available. Until you've posted, "Join" (shoot this quest) is the accent primary and "Challenge" sits
// next to it as a neutral pill. After posting, "Challenge a friend" becomes the accent and Join stays as a neutral
// round camera button. Collapses into <QuestFab/> once it scrolls away.
import React from 'react';
import { Animated, Text, View } from 'react-native';

import Card from '@/components/ui/Card';
import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function QuestPageHeader({ prompt, meta, posted, onShoot, onChallenge, ctaStyle, onLayout }) {
  const colors = usePalette();

  return (
    <Card padded style={{ gap: space.s4, padding: space.s5 }} onLayout={onLayout}>
      <Text accessibilityRole="header" style={[type.displayL, { color: colors.text }]}>
        {prompt}
      </Text>
      <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={2}>
        {meta}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3 }}>
        {posted ? (
          <>
            <Animated.View style={[{ flex: 1 }, ctaStyle]}>
              <PillButton
                label="Challenge a friend"
                icon="paperplane.fill"
                onPress={onChallenge}
                testID="challenge-friend-cta"
              />
            </Animated.View>
            <IconButton
              name="camera.fill"
              size="lg"
              onPress={onShoot}
              accessibilityLabel="Shoot this quest"
              testID="quest-shoot-button"
            />
          </>
        ) : (
          <>
            <PillButton
              label="Join"
              icon="camera.fill"
              onPress={onShoot}
              accessibilityLabel="Shoot this quest"
              testID="quest-shoot-button"
              style={{ flex: 1 }}
            />
            <PillButton
              label="Challenge"
              icon="paperplane.fill"
              variant="secondary"
              onPress={onChallenge}
              accessibilityLabel="Challenge a friend"
              testID="challenge-friend-cta"
              style={{ flex: 1 }}
            />
          </>
        )}
      </View>
    </Card>
  );
}

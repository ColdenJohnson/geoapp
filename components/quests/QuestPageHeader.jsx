// components/quests/QuestPageHeader.jsx
// Header card on the quest page: the prompt in the display font, a muted meta line, and the two ways to take part.
// Challenge (left) and Join (right) never move or change shape; only the accent does: Join is the accent until
// you've posted, then Challenge. Collapses into <QuestFab/> (same order, same pills) once it scrolls away.
import React from 'react';
import { Animated, Text, View } from 'react-native';

import Card from '@/components/ui/Card';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Equal-width pills: the wrappers own the flex, the pill just fills its wrapper.
const pillStyle = { alignSelf: 'stretch', paddingHorizontal: space.s3 };

// The first quest (new users) can't be sent to a friend and takes one photo: Join until you've posted, then `note`.
export default function QuestPageHeader({ prompt, meta, posted, onShoot, onChallenge, ctaStyle, onLayout, isFirst = false, note = null }) {
  const colors = usePalette();

  return (
    <Card padded style={{ gap: space.s4, padding: space.s5 }} onLayout={onLayout}>
      <Text accessibilityRole="header" style={[type.displayL, { color: colors.text }]}>
        {prompt}
      </Text>
      <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={2}>
        {meta}
      </Text>
      {note ? <Text style={[type.bodyStrong, { color: colors.text }]} testID="first-quest-note">{note}</Text> : null}
      {isFirst && posted ? null : <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3 }}>
        {isFirst ? null : <Animated.View style={[{ flex: 1 }, ctaStyle]}>
          <PillButton
            label="Challenge"
            icon="paperplane.fill"
            variant={posted ? 'primary' : 'secondary'}
            onPress={onChallenge}
            accessibilityLabel="Challenge a friend"
            testID="challenge-friend-cta"
            style={pillStyle}
          />
        </Animated.View>}
        <View style={{ flex: 1 }}>
          <PillButton
            label="Join"
            icon="camera.fill"
            variant={posted ? 'secondary' : 'primary'}
            onPress={onShoot}
            accessibilityLabel="Shoot this quest"
            testID="quest-shoot-button"
            style={pillStyle}
          />
        </View>
      </View>}
    </Card>
  );
}

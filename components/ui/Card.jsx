// components/ui/Card.jsx  (also exported as Surface)
// Big soft surface with no border: separation comes from the surface color alone.
//   radius: 'card' (28, default: feed cards, sheets, sections) | 'media' (20) | 'group' (24) | 'full'
//   tone:   'surface' (default) | 'raised' (one step lighter, for tiles inside a card) | 'chip'
//   flush:  'top' | 'bottom' | 'both' | 'none' — squares those edges so a card can sit flush to a screen edge
//           while keeping the other corners round (mix rounded + flush on purpose).
//   padded: 16pt padding when true (default false so media can bleed to the edges)
import React from 'react';
import { View } from 'react-native';

import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';

export default function Card({ radius = 'card', tone = 'surface', flush = 'none', padded = false, style, children, ...rest }) {
  const colors = usePalette();
  const r = radii[radius] ?? radii.card;
  const bg = tone === 'raised' ? colors.surfaceRaised : tone === 'chip' ? colors.chip : colors.surface;
  const flushTop = flush === 'top' || flush === 'both';
  const flushBottom = flush === 'bottom' || flush === 'both';

  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: bg,
          borderTopLeftRadius: flushTop ? 0 : r,
          borderTopRightRadius: flushTop ? 0 : r,
          borderBottomLeftRadius: flushBottom ? 0 : r,
          borderBottomRightRadius: flushBottom ? 0 : r,
          overflow: 'hidden',
        },
        padded ? { padding: space.s4 } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export { Card as Surface };

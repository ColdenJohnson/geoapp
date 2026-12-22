// components/ui/tabBarMetrics.js
// The floating tab bar overlays content (it takes no layout space). Pad scrollable content with this so the
// last item can scroll clear of it:  contentContainerStyle={{ paddingBottom: useTabBarInset() + 16 }}
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sizes, space } from '@/theme/tokens';

export const TAB_BAR_MARGIN_BOTTOM = space.s2;
// Height the bar occupies above the safe-area bottom inset.
export const TAB_BAR_OVERFLOW = sizes.cameraButton + TAB_BAR_MARGIN_BOTTOM + space.s2;

export function useTabBarInset() {
  const { bottom } = useSafeAreaInsets();
  return bottom + TAB_BAR_OVERFLOW;
}

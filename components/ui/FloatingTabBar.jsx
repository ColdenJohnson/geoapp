// components/ui/FloatingTabBar.jsx
// v2 navigation shell: a blurred pill with 4 icon-only tabs + a separate round accent camera button on the
// right. Floats above content (absolute; content scrolls underneath, pad with useTabBarInset()).
// Used as the `tabBar` of app/(tabs)/_layout.jsx. The camera button navigates to the `quick_capture` tab
// route exactly like the old center tab did (that screen hides the bar while focused).
// Unread dots: Friends (AuthContext), Profile (lib/tabBadges) and Vote (lib/voteWallet) via the `badges` prop.
// true = hidden while that tab is focused; 'sticky' = shown even then (Quests: the new thing is in its Daily scope,
// not on the tab itself).
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BlurPill from '@/components/ui/BlurPill';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import UnreadDot from '@/components/ui/UnreadDot';
import { TAB_BAR_MARGIN_BOTTOM } from '@/components/ui/tabBarMetrics';
import { usePalette } from '@/hooks/usePalette';
import { shadows, sizes, space } from '@/theme/tokens';

export const CAMERA_ROUTE = 'quick_capture';

// route name -> [outline symbol, filled symbol]
const TAB_ICONS = {
  active_challenges: ['flame', 'flame.fill'],
  vote: ['square.split.2x1', 'square.split.2x1.fill'],
  friends_tab: ['person.2', 'person.2.fill'],
  profile: ['person.crop.circle', 'person.crop.circle.fill'],
};

export default function FloatingTabBar({ state, descriptors, navigation, badges = {} }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const focusedRoute = state.routes[state.index];

  // Quick capture is full screen: no bar while it's focused (same as before).
  if (focusedRoute?.name === CAMERA_ROUTE) return null;

  const press = (route) => {
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!event.defaultPrevented && focusedRoute.key !== route.key) {
      navigation.navigate(route.name, route.params);
    }
  };

  const cameraRoute = state.routes.find((r) => r.name === CAMERA_ROUTE);
  const tabRoutes = state.routes.filter((r) => TAB_ICONS[r.name]);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: insets.bottom + TAB_BAR_MARGIN_BOTTOM }]}
    >
      <View style={[styles.pillShadow, shadows.float]}>
        <BlurPill style={styles.pill}>
          {tabRoutes.map((route) => {
            const focused = focusedRoute.key === route.key;
            const [outline, filled] = TAB_ICONS[route.name];
            const label = descriptors[route.key]?.options?.title ?? route.name;
            return (
              <PressableScale
                key={route.key}
                haptic="tap"
                scaleTo={0.92}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: focused }}
                testID={`tab-${route.name}`}
                onPress={() => press(route)}
                style={[styles.tab, focused && { backgroundColor: colors.chip }]}
              >
                <IconSymbol
                  name={focused ? filled : outline}
                  size={26}
                  color={focused ? colors.text : colors.textMuted}
                />
                {badges[route.name] && (!focused || badges[route.name] === 'sticky') ? (
                  <View pointerEvents="none" style={styles.dot}>
                    <UnreadDot testID={`${route.name.replace('_tab', '')}-tab-dot`} />
                  </View>
                ) : null}
              </PressableScale>
            );
          })}
        </BlurPill>
      </View>
      {cameraRoute ? (
        <View style={[styles.cameraShadow, shadows.float]}>
          <PressableScale
            haptic="primary"
            scaleTo={0.92}
            accessibilityLabel="Quick capture"
            testID="tab-quick_capture"
            onPress={() => press(cameraRoute)}
            style={[styles.camera, { backgroundColor: colors.accent }]}
          >
            <IconSymbol name="camera.fill" size={28} color={colors.accentTextOn} />
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}

const TAB_HEIGHT = sizes.tabBarHeight - 12;

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.s4,
    gap: space.s3,
  },
  pillShadow: { flex: 1, borderRadius: 999 },
  pill: {
    height: sizes.tabBarHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  tab: {
    flex: 1,
    height: TAB_HEIGHT,
    marginHorizontal: 2,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { position: 'absolute', top: 10, right: '28%' },
  cameraShadow: { borderRadius: 999 },
  camera: {
    width: sizes.cameraButton,
    height: sizes.cameraButton,
    borderRadius: sizes.cameraButton / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

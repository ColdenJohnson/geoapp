/* eslint-env jest */
// Every button pinned to the top of a screen must sit below the status bar / Dynamic
// Island, which swallows taps (y < ~54pt on a 16 Pro, more on Pro Max).
// Jest has no layout engine, so instead of measuring pixels we render each screen with a
// huge sentinel insets.top and walk each pressable's ancestors. A pressable is "top-anchored"
// when nothing rendered sits above it in any column container; those must have
// SafeAreaView padding / top / paddingTop / marginTop adding up to >= the inset, i.e. their
// position follows insets.top instead of a hardcoded offset.
// ponytail: buttons pushed down by siblings (e.g. below a title) aren't checked; that
// needs real layout (device E2E).
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

const INSET_TOP = 1000;

// ponytail: API calls never settle, so screens are checked in their initial/loading state.
jest.mock('@/lib/api', () => new Proxy({}, {
  get: (_, key) => (key === '__esModule' ? false : () => new Promise(() => {})),
}));
jest.mock('@/lib/apiClient', () => ({
  PUBLIC_BASE_URL: 'https://example.com',
  PUBLIC_WEB_URL: 'https://example.com',
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-firebase/auth', () => () => ({
  currentUser: null,
  onAuthStateChanged: () => () => {},
  onIdTokenChanged: () => () => {},
}));
jest.mock('@react-native-firebase/storage', () => () => ({ ref: jest.fn() }));
jest.mock('@/components/ui/TabBarBackground', () => ({
  __esModule: true,
  default: () => null,
  useBottomTabOverflow: () => 0,
}));
jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(() => new Promise(() => {})),
  addEventListener: jest.fn(() => jest.fn()),
}));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    useFocusEffect: (cb) => React.useEffect(cb, []),
    useIsFocused: () => true,
    useNavigation: () => ({ setOptions: jest.fn(), addListener: jest.fn(() => jest.fn()) }),
  };
});
jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  const value = new Proxy({ 
    user: { uid: 'user-1', handle: 'tester' },
    friends: [],
    friendRequests: [],
    friendActivityItems: [],
    friendActivitySuggestions: [],
    friendActivityInteractionSuggestions: [],
    friendActivityPendingChallenges: [],
  }, {
    // Unknown fields: is*() checks are false, everything else is a never-settling async action.
    get: (target, key) => {
      if (key in target) return target[key];
      return String(key).startsWith('is') ? () => false : () => new Promise(() => {});
    },
  });
  return {
    APP_TUTORIAL_STEPS: {},
    AuthContext: React.createContext(value),
    useAuth: () => value,
  };
});

const SCREENS = {
  'app/(tabs)/active_challenges': () => require('@/app/(tabs)/active_challenges'),
  'app/(tabs)/vote': () => require('@/app/(tabs)/vote'),
  'app/(tabs)/friends_tab': () => require('@/app/(tabs)/friends_tab'),
  'app/(tabs)/profile': () => require('@/app/(tabs)/profile'),
  'app/(tabs)/quick_capture': () => require('@/app/(tabs)/quick_capture'),
  'app/friends': () => require('@/app/friends'),
  'app/edit_profile': () => require('@/app/edit_profile'),
  'app/quest_map': () => require('@/app/quest_map'),
  'app/daily_prompt_results': () => require('@/app/daily_prompt_results'),
  'app/daily_prompt_vote': () => require('@/app/daily_prompt_vote'),
  'app/suggest_prompt': () => require('@/app/suggest_prompt'),
  'app/gallery': () => require('@/app/gallery'),
  'app/view_photo': () => require('@/app/view_photo'),
  'app/view_photochallenge': () => require('@/app/view_photochallenge'),
  'app/enter_message': () => require('@/app/enter_message'),
  'app/upload': () => require('@/app/upload'),
  'app/user_profile/[uid]': () => require('@/app/user_profile/[uid]'),
};

const num = (v) => (typeof v === 'number' ? v : 0);

function describeNode(node) {
  const { testID, accessibilityLabel } = node.props;
  if (testID || accessibilityLabel) return testID || accessibilityLabel;
  const texts = [];
  const collect = (n) => (typeof n === 'string' ? texts.push(n) : n.children.forEach(collect));
  collect(node);
  return texts.join(' ').slice(0, 40) || `<${node.type}>`;
}

const flat = (n) => StyleSheet.flatten(n.props.style) || {};
const rendersSomething = (n) => typeof n === 'string' || (typeof n.type === 'string' && flat(n).position !== 'absolute')
  || (typeof n.type !== 'string' && n.children.some(rendersSomething));
const nearestHost = (n) => { while (n && typeof n.type !== 'string') n = n.parent; return n; };

// Returns the summed top offset, or null when the element isn't pinned to the screen top.
function topOffset(node) {
  let offset = 0;
  let prevAbsolute = false;
  for (let child = node, n = node; n; child = n, n = n.parent) {
    if (n !== node) {
      // Anything rendered before us in a column pushes us down by an unknown amount.
      const host = nearestHost(n);
      const hs = host ? flat(host) : {};
      const isColumn = !String(hs.flexDirection || 'column').startsWith('row');
      if (!prevAbsolute && isColumn) {
        if (n.children.slice(0, n.children.indexOf(child)).some(rendersSomething)) return null;
        if (n === host && ['flex-end', 'center', 'space-around', 'space-evenly'].includes(hs.justifyContent)) return null;
      }
    }
    if (n.type === 'RCTModalHostView') break; // modal content starts at the screen top
    if (typeof n.type !== 'string') continue; // composite style props reach a host below
    // The jest ScrollView mock keeps contentContainerStyle as a prop instead of a View.
    const s = StyleSheet.flatten([n.props.contentContainerStyle, n.props.style]) || {};
    if (s.position === 'absolute' && s.top == null && s.bottom != null) return null; // bottom-pinned
    // Padding (incl. RN SafeAreaView's) moves in-flow children only, not absolute ones.
    if (n !== node && !prevAbsolute) {
      offset += n.type === 'RCTSafeAreaView' ? INSET_TOP : num(s.paddingTop ?? s.paddingVertical ?? s.padding);
    }
    offset += num(s.marginTop ?? s.marginVertical ?? s.margin) + num(s.top);
    prevAbsolute = s.position === 'absolute';
  }
  return offset;
}

function buttonsUnderStatusBar(root) {
  const offenders = [];
  const visit = (node) => {
    if (typeof node === 'string') return;
    const { onClick, onPress, accessible } = node.props;
    // accessible={false} touchables are background tap-catchers (e.g. keyboard dismiss), not buttons.
    if (typeof node.type === 'string' && (onClick || onPress) && accessible !== false) {
      const offset = topOffset(node);
      if (offset !== null && offset < INSET_TOP) offenders.push(`${describeNode(node)} (top ${offset})`);
    }
    node.children.forEach(visit);
  };
  visit(root);
  return offenders;
}

describe('large-device top safe area', () => {
  beforeAll(() => {
    require('react-native-safe-area-context').__mockInsets.top = INSET_TOP;
  });

  it.each(Object.keys(SCREENS))('%s keeps every button below the status bar', (name) => {
    const Screen = SCREENS[name]().default;
    const { UNSAFE_root } = render(<Screen />);
    expect(buttonsUnderStatusBar(UNSAFE_root)).toEqual([]);
  });
});

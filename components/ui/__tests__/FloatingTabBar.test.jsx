/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import FloatingTabBar from '../FloatingTabBar';

const routes = [
  { key: 'a', name: 'active_challenges' },
  { key: 'v', name: 'vote' },
  { key: 'f', name: 'friends_tab' },
  { key: 'p', name: 'profile' },
  { key: 'q', name: 'quick_capture' },
];
const titles = { a: 'Quests', v: 'Vote', f: 'Friends', p: 'Profile', q: 'Photo' };
const descriptors = Object.fromEntries(routes.map((r) => [r.key, { options: { title: titles[r.key] } }]));

function setup({ index = 0, badges, prevented = false } = {}) {
  const navigation = {
    emit: jest.fn(() => ({ defaultPrevented: prevented })),
    navigate: jest.fn(),
  };
  const utils = render(
    <FloatingTabBar state={{ index, routes }} descriptors={descriptors} navigation={navigation} badges={badges} />,
  );
  return { navigation, ...utils };
}

describe('FloatingTabBar', () => {
  it('navigates when a tab is pressed', () => {
    const { navigation, getByLabelText } = setup();
    fireEvent.press(getByLabelText('Vote'));
    expect(navigation.navigate).toHaveBeenCalledWith('vote', undefined);
  });

  it('does not navigate to the tab that is already focused', () => {
    const { navigation, getByLabelText } = setup();
    fireEvent.press(getByLabelText('Quests'));
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('camera button opens quick_capture and keeps its accessibility label', () => {
    const { navigation, getByLabelText } = setup();
    fireEvent.press(getByLabelText('Quick capture'));
    expect(navigation.navigate).toHaveBeenCalledWith('quick_capture', undefined);
  });

  it('shows unread dots on unfocused tabs only when flagged', () => {
    const { queryByTestId } = setup({ badges: { friends_tab: true, profile: true } });
    expect(queryByTestId('friends-tab-dot')).toBeTruthy();
    expect(queryByTestId('profile-tab-dot')).toBeTruthy();
    const none = setup();
    expect(none.queryByTestId('profile-tab-dot')).toBeNull();
  });

  it('keeps a sticky dot on the focused tab', () => {
    expect(setup({ badges: { active_challenges: true } }).queryByTestId('active_challenges-tab-dot')).toBeNull();
    expect(setup({ badges: { active_challenges: 'sticky' } }).queryByTestId('active_challenges-tab-dot')).toBeTruthy();
  });

  it('hides itself while quick capture is focused', () => {
    const { queryByLabelText } = setup({ index: 4 });
    expect(queryByLabelText('Quick capture')).toBeNull();
  });
});

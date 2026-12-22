/* eslint-env jest */
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import PressableScale from '../PressableScale';
import { __resetHapticsForTests } from '@/lib/haptics';

describe('PressableScale', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetHapticsForTests();
  });

  it('calls onPress immediately with a selection haptic by default', () => {
    const onPress = jest.fn();
    const { getByText } = render(<PressableScale onPress={onPress}><Text>go</Text></PressableScale>);
    fireEvent.press(getByText('go'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('uses the requested haptic level and allows none', () => {
    const { getByText, rerender } = render(<PressableScale haptic="primary" onPress={() => {}}><Text>go</Text></PressableScale>);
    fireEvent.press(getByText('go'));
    expect(Haptics.impactAsync).toHaveBeenCalledWith('medium');

    jest.clearAllMocks();
    __resetHapticsForTests();
    rerender(<PressableScale haptic={null} onPress={() => {}}><Text>go</Text></PressableScale>);
    fireEvent.press(getByText('go'));
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it('does nothing when disabled', () => {
    const onPress = jest.fn();
    const { getByText } = render(<PressableScale disabled onPress={onPress}><Text>go</Text></PressableScale>);
    fireEvent.press(getByText('go'));
    expect(onPress).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });
});

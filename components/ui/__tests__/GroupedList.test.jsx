/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import { GroupedList, ListRow } from '../GroupedList';

describe('GroupedList', () => {
  it('puts a divider between rows but not after the last, skipping falsy children', () => {
    const { queryAllByTestId } = render(
      <GroupedList>
        <ListRow label="Name" value="Ada" />
        {false}
        <ListRow label="Username" value="@ada" />
        <ListRow label="Bio" />
      </GroupedList>,
    );
    expect(queryAllByTestId('list-row-divider')).toHaveLength(2);
  });

  it('only makes a row pressable when onPress is given, and shows its value', () => {
    const onPress = jest.fn();
    const { getByText, getByLabelText, queryByLabelText } = render(
      <GroupedList>
        <ListRow label="Name" value="Ada" onPress={onPress} />
        <ListRow label="Static" value="x" />
      </GroupedList>,
    );
    expect(getByText('Ada')).toBeTruthy();
    expect(queryByLabelText('Static')).toBeNull();
    fireEvent.press(getByLabelText('Name'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

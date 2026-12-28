/* eslint-env jest */
import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import useSeenItems from '@/hooks/useSeenItems';

let mockFocus;
let mockBlur;
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback) => {
    mockFocus = () => { mockBlur = callback(); };
  },
}));

describe('useSeenItems', () => {
  let onSeen;
  let setVisible;
  let changeAppState;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
      changeAppState = listener;
      return { remove: jest.fn() };
    });
    onSeen = jest.fn();
    setVisible = renderHook(() => useSeenItems(onSeen)).result.current;
    act(() => mockFocus());
  });
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

  it('counts an item after a full second on screen, once', () => {
    setVisible(['a', 'b']);
    jest.advanceTimersByTime(900);
    setVisible(['b']); // a scrolled away too early
    jest.advanceTimersByTime(100);
    expect(onSeen.mock.calls).toEqual([['b']]);
    setVisible(['b', 'a']);
    jest.advanceTimersByTime(5000);
    expect(onSeen.mock.calls).toEqual([['b'], ['a']]);
  });

  it('never counts while another tab is open; the second starts when the feed is shown', () => {
    mockBlur();
    setVisible(['a']); // the list updated in the background
    jest.advanceTimersByTime(5000);
    expect(onSeen).not.toHaveBeenCalled();
    mockFocus();
    jest.advanceTimersByTime(999);
    expect(onSeen).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(onSeen).toHaveBeenCalledWith('a');
  });

  it('pauses while the app is in the background', () => {
    setVisible(['a']);
    changeAppState('background');
    jest.advanceTimersByTime(5000);
    expect(onSeen).not.toHaveBeenCalled();
    changeAppState('active');
    jest.advanceTimersByTime(1000);
    expect(onSeen).toHaveBeenCalledTimes(1);
  });
});

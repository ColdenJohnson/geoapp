/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { View } from 'react-native';

import CapturePreview, { EXPAND_MS } from '@/components/camera/CapturePreview';

describe('CapturePreview tap to enlarge', () => {
  let measureSpy;

  beforeEach(() => {
    jest.useFakeTimers();
    measureSpy = jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((cb) => cb(20, 100, 225, 300));
  });

  afterEach(() => {
    measureSpy.mockRestore();
    jest.useRealTimers();
  });

  it('opens a full-screen overlay on tap and animates it away on a second tap', () => {
    const { getByTestId, queryByTestId } = render(<CapturePreview uri="file:///photo.jpg" onDiscard={jest.fn()} />);
    expect(queryByTestId('capture-preview-expanded')).toBeNull();

    fireEvent.press(getByTestId('capture-preview-image'));
    expect(getByTestId('capture-preview-expanded')).toBeTruthy();

    fireEvent.press(getByTestId('capture-preview-expanded'));
    // Still mounted while it shrinks back onto the card...
    expect(getByTestId('capture-preview-expanded')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(EXPAND_MS + 10); });
    expect(queryByTestId('capture-preview-expanded')).toBeNull();
  });

  it('keeps the discard button working', () => {
    const onDiscard = jest.fn();
    const { getByTestId } = render(<CapturePreview uri="file:///photo.jpg" onDiscard={onDiscard} discardTestID="discard" />);
    fireEvent.press(getByTestId('discard'));
    expect(onDiscard).toHaveBeenCalled();
  });
});

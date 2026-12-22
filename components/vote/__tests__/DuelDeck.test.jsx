/* eslint-env jest */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({
    canvas: '#000', surface: '#111', surfaceRaised: '#222', chip: '#333', text: '#fff', textMuted: '#aaa',
    accent: '#f00', overlay: '#0008', scrim: '#0008', accentTextOn: '#fff',
  }),
}));

const DuelDeck = require('../DuelDeck').default;

const photo = (id, message) => ({ _id: id, file_url: `f/${id}`, message });
const LONG = 'Photograph the most unexpectedly beautiful thing you can find on your way home, ideally something small that most people would walk right past without noticing';

describe('DuelDeck prompts', () => {
  it('shows one centered prompt chip when both photos share a quest', () => {
    const screen = render(<DuelDeck pair={[photo('a', 'Coffee art'), photo('b', 'coffee art')]} onVote={jest.fn()} />);
    expect(screen.getByTestId('duel-prompt-shared')).toBeTruthy();
    expect(screen.queryByTestId('duel-prompt-0')).toBeNull();
    expect(screen.queryByTestId('duel-prompt-1')).toBeNull();
  });

  it('shows each half its own prompt (truncated to 3 lines) when the quests differ, and opens the full text on tap', () => {
    const screen = render(<DuelDeck pair={[photo('a', LONG), photo('b', 'Short one')]} onVote={jest.fn()} />);
    expect(screen.queryByTestId('duel-prompt-shared')).toBeNull();
    const left = screen.getByTestId('duel-prompt-0');
    expect(screen.getByText(LONG).props.numberOfLines).toBe(3);
    expect(screen.getByText('Short one')).toBeTruthy();
    fireEvent.press(left);
    expect(screen.getByTestId('duel-preview-prompt').props.children).toBe(LONG);
  });

  it('has no corner labels and no tap preview on thumbs (hold-to-reveal only)', () => {
    const screen = render(<DuelDeck pair={[photo('a', 'One'), photo('b', 'Two')]} onVote={jest.fn()} />);
    expect(screen.queryByText('A')).toBeNull();
    expect(screen.queryByText('B')).toBeNull();
    fireEvent.press(screen.getByTestId('duel-thumb-1'));
    expect(screen.queryByTestId('duel-preview-prompt')).toBeNull();
  });

  it('renders nothing without two photos', () => {
    const screen = render(<DuelDeck pair={[photo('a', 'One')]} onVote={jest.fn()} />);
    expect(screen.queryByTestId('duel-deck')).toBeNull();
  });
});

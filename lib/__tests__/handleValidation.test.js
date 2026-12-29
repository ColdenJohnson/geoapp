/* eslint-env jest */
import {
  getHandleValidationMessage, handleFromName, isHandleUnfinished, normalizeHandleInput, suggestHandles,
} from '../handleValidation';

it('suggests only handles the server would accept, without the one that is taken', () => {
  for (const base of ['juno', '@Juno', 'ab', 'a_name_of_20_letters']) {
    const ideas = suggestHandles(base, 2027);
    expect(new Set(ideas).size).toBe(ideas.length);
    ideas.forEach((idea) => expect(getHandleValidationMessage(idea)).toBeNull());
    expect(ideas).not.toContain(normalizeHandleInput(base).toLowerCase());
  }
  expect(suggestHandles('juno', 2027)).toEqual(['juno_irl', 'junooutside', 'itsjuno', 'juno27', 'thejuno', 'juno_27']);
  expect(suggestHandles('')).toEqual([]);
});

it('makes a handle from a name', () => {
  expect(handleFromName('Zoë O’Neil-Vega')).toBe('zoeoneilvega');
  expect(handleFromName('李')).toBe('');
  expect(handleFromName(undefined)).toBe('');
});

it('tells "keep typing" from "not allowed"', () => {
  expect(isHandleUnfinished('ju')).toBe(true);
  expect(isHandleUnfinished('j!')).toBe(false);
  expect(isHandleUnfinished('juno')).toBe(false);
});

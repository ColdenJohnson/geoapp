/* eslint-env jest */
import { FIRST_QUEST_ID, firstQuestTiles, isFirstQuest, isFirstQuestRefusal } from '../quest';

const ids = ({ tiles }) => tiles.map((tile) => tile._id);
const mine = { _id: 'mine', created_by: 'me' };
const other = (id) => ({ _id: id, created_by: id });

describe('firstQuestTiles', () => {
  it('puts your photo first and fills up to six tiles', () => {
    const result = firstQuestTiles([other('a'), mine, other('b')], 'me');
    expect(ids(result)).toEqual(['mine', 'a', 'b', 'empty-0', 'empty-1', 'empty-2']);
    expect(result.isAlone).toBe(false);
  });

  it('knows a photo that is still uploading is yours', () => {
    const result = firstQuestTiles([{ _id: 'queued', optimistic: true }], 'me');
    expect(result.mine).toHaveLength(1);
    expect(result.isAlone).toBe(true);
  });

  it('has no empty tiles once six people posted', () => {
    expect(firstQuestTiles(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(other), 'me').tiles.some((tile) => tile.empty)).toBe(false);
  });

  it('never takes a photo without an owner for yours', () => {
    expect(firstQuestTiles([{ _id: 'x' }], undefined).mine).toEqual([]);
  });

  it('empty tiles carry nothing that could pass for a person', () => {
    const empty = firstQuestTiles([], 'me').tiles;
    expect(empty).toHaveLength(6);
    empty.forEach((tile) => expect(Object.keys(tile).sort()).toEqual(['_id', 'empty', 'index']));
  });
});

it('recognises the first quest, and only a final no for it', () => {
  expect(isFirstQuest(FIRST_QUEST_ID)).toBe(true);
  expect(isFirstQuest('pin-1')).toBe(false);
  expect(isFirstQuest(undefined)).toBe(false);
  const item = { type: 'add_photo', pinId: FIRST_QUEST_ID };
  const status = (code) => ({ response: { status: code } });
  expect(isFirstQuestRefusal(item, status(409))).toBe(true);
  expect(isFirstQuestRefusal(item, status(503))).toBe(false);
  expect(isFirstQuestRefusal(item, new Error('offline'))).toBe(false);
  expect(isFirstQuestRefusal({ ...item, pinId: 'pin-1' }, status(409))).toBe(false);
});

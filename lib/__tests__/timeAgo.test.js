/* eslint-env jest */
const { shortTimeAgo } = require('../timeAgo');

describe('shortTimeAgo', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  it('formats compactly', () => {
    expect(shortTimeAgo('2026-12-22T11:59:40Z', now)).toBe('now');
    expect(shortTimeAgo('2026-12-22T11:55:00Z', now)).toBe('5m');
    expect(shortTimeAgo('2026-12-22T09:00:00Z', now)).toBe('3h');
    expect(shortTimeAgo('2026-12-20T12:00:00Z', now)).toBe('2d');
    expect(shortTimeAgo('2026-11-24T12:00:00Z', now)).toBe('4w');
    expect(shortTimeAgo('nope', now)).toBe('');
  });
});

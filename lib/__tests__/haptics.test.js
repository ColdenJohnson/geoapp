/* eslint-env jest */
import * as Haptics from 'expo-haptics';
import { DEDUPE_MS, __resetHapticsForTests, primary, press, success, tap } from '../haptics';

describe('haptics', () => {
  let now;
  beforeEach(() => {
    jest.clearAllMocks();
    __resetHapticsForTests();
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => jest.restoreAllMocks());

  it('maps each level to the right expo-haptics call', () => {
    tap();
    now += DEDUPE_MS + 1;
    press();
    now += DEDUPE_MS + 1;
    primary();
    now += DEDUPE_MS + 1;
    success();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenNthCalledWith(1, 'light');
    expect(Haptics.impactAsync).toHaveBeenNthCalledWith(2, 'medium');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
  });

  it('drops a second haptic fired for the same gesture', () => {
    tap();
    now += 20;
    primary();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it('fires again once the window has passed', () => {
    tap();
    now += DEDUPE_MS + 1;
    tap();
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2);
  });

  it('swallows native errors', () => {
    Haptics.selectionAsync.mockImplementationOnce(() => { throw new Error('nope'); });
    expect(() => tap()).not.toThrow();
  });
});

/* eslint-env jest */
import { act, renderHook } from '@testing-library/react-native';

import {
  isPendingPinId,
  pendingPinIdFor,
  recordResolvedPin,
  resolvePinId,
  useResolvedPinId,
  waitForResolvedPinId,
} from '@/lib/optimisticPins';

describe('optimistic pins', () => {
  it('passes real ids through and recognises placeholders', () => {
    expect(isPendingPinId('abc123')).toBe(false);
    expect(isPendingPinId(pendingPinIdFor('q1'))).toBe(true);
    expect(resolvePinId('abc123')).toBe('abc123');
    expect(resolvePinId(pendingPinIdFor('unknown'))).toBe('pending-unknown');
  });

  it('swaps a placeholder for the real id in screens once the upload lands', () => {
    const pendingId = pendingPinIdFor('q2');
    const { result } = renderHook(() => useResolvedPinId(pendingId));
    expect(result.current).toBe(pendingId);
    act(() => { recordResolvedPin('q2', 'real-2'); });
    expect(result.current).toBe('real-2');
  });

  it('already-resolved placeholders resolve on first render', () => {
    recordResolvedPin('q3', 'real-3');
    const { result } = renderHook(() => useResolvedPinId(pendingPinIdFor('q3')));
    expect(result.current).toBe('real-3');
  });

  it('waits for the real id (immediately for real ids)', async () => {
    await expect(waitForResolvedPinId('real-x')).resolves.toBe('real-x');
    const waiting = waitForResolvedPinId(pendingPinIdFor('q4'));
    recordResolvedPin('q4', 'real-4');
    await expect(waiting).resolves.toBe('real-4');
  });

  it('gives up waiting after the timeout', async () => {
    jest.useFakeTimers();
    const waiting = waitForResolvedPinId(pendingPinIdFor('q5'), { timeoutMs: 1000 });
    const assertion = expect(waiting).rejects.toThrow('still being created');
    jest.advanceTimersByTime(1001);
    await assertion;
    jest.useRealTimers();
  });
});

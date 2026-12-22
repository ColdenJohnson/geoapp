/* eslint-env jest */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';

import ActivitySummary, { invalidateActivitySummary } from '@/components/activity/ActivitySummary';
import { fetchActivity } from '@/lib/activity';

jest.mock('@/lib/activity', () => ({ fetchActivity: jest.fn() }));

const page = { items: [{ id: 'a', type: 'comment', text: 'hi', actor: { uid: 'u1', handle: 'ava' }, created_at: new Date().toISOString() }] };

describe('ActivitySummary caching', () => {
  beforeEach(() => { jest.clearAllMocks(); fetchActivity.mockResolvedValue(page); });

  it('refetches only when stale, unread, or invalidated', async () => {
    invalidateActivitySummary();
    const view = render(<ActivitySummary refreshKey={0} />);
    await waitFor(() => expect(fetchActivity).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(view.getByTestId('activity-summary')).toBeTruthy());

    view.rerender(<ActivitySummary refreshKey={1} />); // tab focus again: cache is fresh
    expect(fetchActivity).toHaveBeenCalledTimes(1);

    view.rerender(<ActivitySummary refreshKey={2} unread />);
    await waitFor(() => expect(fetchActivity).toHaveBeenCalledTimes(2));

    invalidateActivitySummary(); // pull to refresh
    view.rerender(<ActivitySummary refreshKey={3} />);
    await waitFor(() => expect(fetchActivity).toHaveBeenCalledTimes(3));
  });
});

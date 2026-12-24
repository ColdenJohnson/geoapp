/* eslint-env jest */
import { Alert } from 'react-native';

import { removeFriend, reportContent } from '@/lib/api';
import { blockUser } from '@/lib/blockUser';
import { removeFeedUser } from '@/lib/feedStore';

jest.mock('@/lib/api', () => ({ reportContent: jest.fn(), removeFriend: jest.fn() }));
jest.mock('@/lib/feedStore', () => ({ removeFeedUser: jest.fn() }));

const confirmBlock = async (onDone) => {
  blockUser('bad', onDone);
  await Alert.alert.mock.calls.at(-1)[2].find((b) => b.text === 'Block').onPress();
};

describe('blockUser', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  it('reports the user to us, unfriends them and clears them from the feed', async () => {
    reportContent.mockResolvedValue(true);
    const onDone = jest.fn();
    await confirmBlock(onDone);
    expect(reportContent).toHaveBeenCalledWith('user', 'bad', 'Blocked');
    expect(removeFeedUser).toHaveBeenCalledWith('bad');
    expect(removeFriend).toHaveBeenCalledWith('bad');
    expect(onDone).toHaveBeenCalledWith(true);
  });

  it('leaves everything in place when the request fails', async () => {
    reportContent.mockResolvedValue(false);
    const onDone = jest.fn();
    await confirmBlock(onDone);
    expect(removeFeedUser).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith(false);
  });
});

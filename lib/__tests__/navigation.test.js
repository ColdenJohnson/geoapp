jest.mock('@/lib/pinChallengeCache', () => ({ primePinPhotoCache: jest.fn() }));

const {
  buildViewPhotoChallengePhotoRoute,
  buildViewPhotoChallengeRoute,
  claimNavigation,
  goBackOrHome,
  instantAnimationOptions,
  NAVIGATION_LOCK_MS,
  openPhotoInstant,
  stackScreenOptions,
} = require('../navigation');

// Each test starts outside the previous test's double-tap window.
let mockNow = 1_000_000;
beforeEach(() => {
  mockNow += 10_000;
  jest.spyOn(Date, 'now').mockImplementation(() => mockNow);
});
afterEach(() => jest.restoreAllMocks());

describe('buildViewPhotoChallengeRoute', () => {
  it('builds the expected route params for a challenge detail screen', () => {
    expect(buildViewPhotoChallengeRoute({
      pinId: 'pin-123',
      message: 'Hello world',
      createdByHandle: 'colden',
    })).toEqual({
      pathname: '/view_photochallenge',
      params: {
        pinId: 'pin-123',
        message: 'Hello world',
        created_by_handle: 'colden',
      },
    });
  });

  it('normalizes challenge detail params to strings', () => {
    expect(buildViewPhotoChallengeRoute({
      pinId: 42,
      message: null,
      createdByHandle: undefined,
    })).toEqual({
      pathname: '/view_photochallenge',
      params: {
        pinId: '42',
        message: '',
        created_by_handle: '',
      },
    });
  });
});

describe('buildViewPhotoChallengePhotoRoute', () => {
  it('builds the expected nested route params for a challenge photo detail screen', () => {
    expect(buildViewPhotoChallengePhotoRoute({
      pinId: 'pin-123',
      photoId: 'photo-456',
    })).toEqual({
      pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
      params: {
        pinId: 'pin-123',
        photoId: 'photo-456',
      },
    });
  });

  it('normalizes challenge photo params to strings', () => {
    expect(buildViewPhotoChallengePhotoRoute({
      pinId: 42,
      photoId: 99,
    })).toEqual({
      pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
      params: {
        pinId: '42',
        photoId: '99',
      },
    });
  });
});

describe('goBackOrHome', () => {
  it('goes back when router history is available', () => {
    const router = {
      canGoBack: jest.fn(() => true),
      back: jest.fn(),
      replace: jest.fn(),
    };

    goBackOrHome(router);

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('replaces with fallback when router history is unavailable', () => {
    const router = {
      canGoBack: jest.fn(() => false),
      back: jest.fn(),
      replace: jest.fn(),
    };

    goBackOrHome(router, '/fallback');

    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/fallback');
  });
});

describe('openPhotoInstant', () => {
  it('pushes the quest then the photo flagged as instant', () => {
    const router = { push: jest.fn() };

    openPhotoInstant(router, { pinId: 'pin-1', photoId: 'photo-2', message: 'Find a red door', createdByHandle: 'ana' });

    expect(router.push).toHaveBeenCalledTimes(2);
    expect(router.push.mock.calls[0][0]).toEqual({
      pathname: '/view_photochallenge',
      params: { pinId: 'pin-1', message: 'Find a red door', created_by_handle: 'ana' },
    });
    expect(router.push.mock.calls[1][0]).toEqual({
      pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
      params: { pinId: 'pin-1', photoId: 'photo-2', instant: '1' },
    });
  });

  it('opens only the quest when there is no photo', () => {
    const router = { push: jest.fn() };
    openPhotoInstant(router, { pinId: 'pin-1' });
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push.mock.calls[0][0].pathname).toBe('/view_photochallenge');
  });

  it('does nothing without a quest id', () => {
    const router = { push: jest.fn() };
    openPhotoInstant(router, { photoId: 'photo-2' });
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('double-tap guard', () => {
  it('ignores a rapid second openPhotoInstant and allows taps after the window', () => {
    const router = { push: jest.fn() };
    const args = { pinId: 'pin-1', photoId: 'photo-2' };

    openPhotoInstant(router, args);
    mockNow += 120;
    openPhotoInstant(router, args);
    expect(router.push).toHaveBeenCalledTimes(2); // one quest + one photo, not four

    mockNow += NAVIGATION_LOCK_MS;
    openPhotoInstant(router, args);
    expect(router.push).toHaveBeenCalledTimes(4);
  });

  it('claimNavigation grants one claim per window', () => {
    expect(claimNavigation()).toBe(true);
    expect(claimNavigation()).toBe(false);
    mockNow += NAVIGATION_LOCK_MS - 1;
    expect(claimNavigation()).toBe(false);
    mockNow += 1;
    expect(claimNavigation()).toBe(true);
  });

  it('does not claim the window for calls that navigate nowhere', () => {
    const router = { push: jest.fn() };
    openPhotoInstant(router, { photoId: 'photo-2' });
    openPhotoInstant(router, { pinId: 'pin-1', photoId: 'photo-2' });
    expect(router.push).toHaveBeenCalledTimes(2);
  });
});

describe('openPhotoInstant cache priming', () => {
  it('seeds the pin photo cache with the photo before navigating', () => {
    const { primePinPhotoCache } = require('@/lib/pinChallengeCache');
    const router = { push: jest.fn() };
    const photo = { _id: 'photo-2', file_url: 'https://img/2.jpg' };
    openPhotoInstant(router, { pinId: 'pin-1', photoId: 'photo-2', photo });
    expect(primePinPhotoCache).toHaveBeenCalledWith('pin-1', { pin_id: 'pin-1', ...photo });
    expect(primePinPhotoCache.mock.invocationCallOrder[0]).toBeLessThan(router.push.mock.invocationCallOrder[0]);
  });
});

describe('instantAnimationOptions', () => {
  it('disables the stack animation only for instant routes', () => {
    expect(instantAnimationOptions({ route: { params: { instant: '1' } } })).toEqual({ animation: 'none' });
    expect(instantAnimationOptions({ route: { params: {} } })).toEqual({});
    expect(instantAnimationOptions({ route: {} })).toEqual({});
  });
});

describe('stackScreenOptions', () => {
  // Regression: friends feed -> photo (quest beneath) -> two very fast swipe-backs re-pushed the
  // quest with a forward slide. A covered screen must not be swipeable until JS made it the top.
  it('only enables the swipe-back gesture on the focused screen', () => {
    expect(stackScreenOptions({ navigation: { isFocused: () => true } })).toEqual({ headerShown: false, gestureEnabled: true });
    expect(stackScreenOptions({ navigation: { isFocused: () => false } })).toEqual({ headerShown: false, gestureEnabled: false });
  });

  it('keeps the gesture on when focus is unknown', () => {
    expect(stackScreenOptions()).toEqual({ headerShown: false, gestureEnabled: true });
  });
});

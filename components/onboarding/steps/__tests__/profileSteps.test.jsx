/* eslint-env jest */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import HandleStep from '../HandleStep';
import RingButton from '../../RingButton';
import HowStep from '../HowStep';
import NameStep from '../NameStep';
import PhotoStep from '../PhotoStep';
import { AuthContext } from '@/hooks/AuthContext';

jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext(null) }));
jest.mock('@/lib/onboarding/api', () => ({ checkHandle: jest.fn(), claimHandle: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ setItem: jest.fn(async () => {}), removeItem: jest.fn(async () => {}) }));
jest.mock('@react-native-firebase/auth', () => () => ({ currentUser: { uid: 'u1' } }));
jest.mock('@/lib/api', () => ({ updateUserProfile: jest.fn(async () => ({})) }));
jest.mock('@/lib/profilePhoto', () => ({ pickPhoto: jest.fn(), cropPhoto: jest.fn(async () => 'file:///small.jpg'), sendProfilePhoto: jest.fn(async () => true) }));

const mockBake = jest.fn(async () => 'BAKED');
jest.mock('@/components/onboarding/photo/EffectBaker', () => {
  const React = require('react');
  return React.forwardRef(function EffectBaker(props, ref) {
    React.useImperativeHandle(ref, () => ({ bake: mockBake }));
    return null;
  });
});

const { checkHandle, claimHandle } = require('@/lib/onboarding/api');
const { updateUserProfile } = require('@/lib/api');
const { cropPhoto, pickPhoto, sendProfilePhoto } = require('@/lib/profilePhoto');

const wait = (ms) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const press = (id) => act(async () => { fireEvent.press(screen.getByTestId(id)); });
const patchProfile = jest.fn();

function setup(Step, { values = {}, ...props } = {}) {
  const flowValues = { ...values };
  const flow = { get: (key) => flowValues[key], set: jest.fn((key, value) => { flowValues[key] = value; }) };
  const calls = { onNext: jest.fn(), onSkip: jest.fn(), onBack: jest.fn() };
  render(
    <AuthContext.Provider value={{ user: { uid: 'u1' }, profile: {}, patchProfile }}>
      <Step active flow={flow} reduceMotion={false} {...calls} {...props} />
    </AuthContext.Provider>,
  );
  return { flow, ...calls };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  checkHandle.mockImplementation(async (handle) => ({ ok: true, data: { available: handle !== 'juno' } }));
  claimHandle.mockImplementation(async (handle) => ({ ok: true, data: { handle } }));
});
afterEach(() => jest.useRealTimers());

describe('HandleStep', () => {
  const typeIn = (text) => act(async () => { fireEvent.changeText(screen.getByTestId('handle-input'), text); });

  it('checks once typing pauses, then claims once', async () => {
    const { flow, onNext } = setup(HandleStep);
    await typeIn('jun');
    await wait(100);
    await typeIn('juno_v');
    await wait(300);
    expect(checkHandle.mock.calls).toEqual([['juno_v']]);
    expect(screen.getByText('It’s yours if you want it.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('handle-next'));
    fireEvent(screen.getByTestId('handle-input'), 'submitEditing');
    await wait(400);
    expect(claimHandle.mock.calls).toEqual([['juno_v']]);
    expect(flow.set).toHaveBeenCalledWith('handle', 'juno_v');
    expect(onNext.mock.calls).toEqual([['claimed']]);
  });

  it('offers free handles when one is taken, and a tap fills it in', async () => {
    setup(HandleStep);
    await typeIn('juno');
    await wait(300);
    expect(screen.getByText('Taken. Someone was quicker.')).toBeTruthy();
    await press('handle-next');
    expect(claimHandle).not.toHaveBeenCalled();
    await press('handle-idea-0');
    await wait(300);
    expect(screen.getByTestId('handle-input').props.value).toBe('juno_irl');
    expect(screen.getByText('It’s yours if you want it.')).toBeTruthy();
  });

  it('keeps the text when someone else was quicker', async () => {
    claimHandle.mockResolvedValueOnce({ ok: false, status: 409, error: 'Handle taken' });
    const { onNext } = setup(HandleStep);
    await typeIn('fresh');
    await wait(300);
    await press('handle-next');
    await wait(500);
    expect(screen.getByTestId('handle-input').props.value).toBe('fresh');
    expect(screen.getByText('Taken. Someone was quicker.')).toBeTruthy();
    expect(onNext).not.toHaveBeenCalled();
  });

  it('can still claim when the check fails, and checks again on a tap', async () => {
    checkHandle.mockResolvedValueOnce({ ok: false, status: 0 });
    const { onNext } = setup(HandleStep);
    await typeIn('fresh');
    await wait(300);
    expect(screen.getByText('Couldn’t check that. Try again.')).toBeTruthy();
    await press('handle-status');
    await wait(300);
    expect(screen.getByText('It’s yours if you want it.')).toBeTruthy();
    await press('handle-next');
    await wait(400);
    expect(onNext).toHaveBeenCalledWith('claimed');
  });

  it('never asks the server about a badly formed handle', async () => {
    setup(HandleStep);
    await typeIn('no spaces');
    await wait(500);
    expect(checkHandle).not.toHaveBeenCalled();
    expect(screen.getByText('3 to 20 letters, numbers or underscores.')).toBeTruthy();
  });

  it('starts with ideas from the name Apple gave', async () => {
    setup(HandleStep, { values: { appleName: 'Juno Vega' } });
    await wait(50);
    expect(screen.getByText('@junovega_irl')).toBeTruthy();
  });

  it('asks before logging out', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { onBack } = setup(HandleStep);
    await press('onb-back');
    expect(onBack).not.toHaveBeenCalled();
    alert.mock.calls[0][2].find((button) => button.text === 'Log out').onPress();
    expect(onBack).toHaveBeenCalled();
  });
});

describe('NameStep', () => {
  it('fills in the handle, and one tap saves it, also before it has typed itself out', async () => {
    const { flow, onNext } = setup(NameStep, { values: { handle: 'juno_v' } });
    fireEvent.press(screen.getByTestId('name-next'));
    fireEvent.press(screen.getByTestId('name-next'));
    await wait(0);
    expect(updateUserProfile.mock.calls).toEqual([['u1', { display_name: 'juno_v' }]]);
    expect(flow.set).toHaveBeenCalledWith('name', 'juno_v');
    expect(onNext.mock.calls).toEqual([['saved']]);
  });

  it('prefers Apple’s name, stops typing when the user does, and needs some text', async () => {
    const { onNext } = setup(NameStep, { values: { handle: 'juno_v', appleName: 'Juno Vega' } });
    await wait(560);
    fireEvent.changeText(screen.getByTestId('name-input'), '  ');
    await wait(1000);
    expect(screen.getByTestId('name-input').props.value).toBe('  ');
    await press('name-next');
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByTestId('name-input'), ' June ');
    await press('name-next');
    expect(updateUserProfile).toHaveBeenCalledWith('u1', { display_name: 'June' });
  });

  it('tries again in the background when saving fails', async () => {
    updateUserProfile.mockResolvedValueOnce(null);
    const { onNext } = setup(NameStep, { values: { handle: 'juno_v' } });
    await press('name-next');
    expect(onNext).toHaveBeenCalledTimes(1);
    await wait(2100);
    expect(updateUserProfile).toHaveBeenCalledTimes(2);
  });
});

describe('PhotoStep', () => {
  const picked = { status: 'picked', photo: { uri: 'file:///big.jpg', width: 3000, height: 4000 } };
  const layout = async () => {
    await act(async () => { fireEvent(screen.getByTestId('photo-stage'), 'layout', { nativeEvent: { layout: { width: 390, height: 400 } } }); });
  };
  const open = async () => { await layout(); await press('photo-add'); };

  it('picks, fits and uploads in the background', async () => {
    pickPhoto.mockResolvedValue(picked);
    const { flow, onNext } = setup(PhotoStep);
    await open();
    fireEvent.press(screen.getByTestId('photo-library'));
    await press('photo-library');
    expect(pickPhoto.mock.calls).toEqual([['library']]);
    await press('photo-confirm');
    await wait(300);
    expect(cropPhoto).toHaveBeenCalledWith('u1', picked.photo, { originX: 0, originY: 500, width: 3000, height: 3000 }, null);
    expect(flow.set).toHaveBeenCalledWith('photoUri', 'file:///small.jpg');
    expect(sendProfilePhoto).toHaveBeenCalledWith('u1', 'file:///small.jpg', patchProfile);
    await press('photo-next');
    expect(onNext).toHaveBeenCalledWith('added');
  });

  it('turns one effect on at a time, and off with a second tap', async () => {
    pickPhoto.mockResolvedValue(picked);
    setup(PhotoStep);
    await open();
    await press('photo-library');
    const on = () => ['warm', 'cold', 'bw'].filter((id) => screen.getByTestId(`photo-effect-${id}`).props.accessibilityState?.selected);
    expect(on()).toEqual([]);
    await press('photo-effect-warm');
    expect(on()).toEqual(['warm']);
    await press('photo-effect-bw');
    expect(on()).toEqual(['bw']);
    await press('photo-effect-bw');
    expect(on()).toEqual([]);
    await press('photo-confirm');
    expect(cropPhoto.mock.calls[0][3]).toBeNull();
  });

  it('saves with the effect, and waits for that before the next step', async () => {
    pickPhoto.mockResolvedValue(picked);
    let finish;
    cropPhoto.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const { onNext } = setup(PhotoStep);
    await open();
    await press('photo-library');
    await press('photo-effect-cold');
    await press('photo-confirm');
    await cropPhoto.mock.calls[0][3]('PLAIN', 0.85);
    expect(mockBake).toHaveBeenCalledWith('PLAIN', [['multiply', '#D2E8FF'], ['screen', '#000A20']], 0.85);
    await press('photo-next');
    expect(onNext).not.toHaveBeenCalled();
    await act(async () => { finish('file:///small.jpg'); });
    expect(onNext.mock.calls).toEqual([['added']]);
  });

  it('keeps the photo when only the effect failed, and can go back to adjust it', async () => {
    pickPhoto.mockResolvedValue(picked);
    cropPhoto.mockRejectedValueOnce(new Error('no web view'));
    setup(PhotoStep);
    await open();
    await press('photo-library');
    await press('photo-effect-warm');
    await press('photo-confirm');
    expect(screen.getByText('The effect didn’t work. Try again, or turn it off.')).toBeTruthy();
    await press('photo-confirm');
    expect(screen.getByTestId('photo-next')).toBeTruthy();
    await press('onb-back');
    expect(screen.getByTestId('photo-effect-warm')).toBeSelected();
  });

  it('goes back to choosing when the picture can’t be read', async () => {
    pickPhoto.mockResolvedValue(picked);
    cropPhoto.mockRejectedValueOnce(new Error('corrupt'));
    setup(PhotoStep);
    await open();
    await press('photo-library');
    await press('photo-confirm');
    await wait(300);
    expect(screen.getByText('That picture didn’t work. Try another one.')).toBeTruthy();
    expect(sendProfilePhoto).not.toHaveBeenCalled();
  });

  it('stays put on a cancel, explains a refused camera, and can be left for later', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const { onSkip } = setup(PhotoStep);
    await open();
    pickPhoto.mockResolvedValueOnce({ status: 'canceled' }).mockResolvedValueOnce({ status: 'denied' });
    await press('photo-library');
    await press('photo-camera');
    expect(alert).toHaveBeenCalledTimes(1);
    await press('photo-skip');
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('opens on the finished photo after a restart', () => {
    setup(PhotoStep, { values: { photoUri: 'file:///small.jpg', name: 'Juno', handle: 'juno_v' } });
    expect(screen.getByTestId('photo-next')).toBeTruthy();
    fireEvent(screen.getByTestId('photo-stage'), 'layout', { nativeEvent: { layout: { width: 390, height: 420 } } });
    expect(screen.getByText('@juno_v')).toBeTruthy();
  });

  it('can still change that photo, also after coming back from a later step', async () => {
    pickPhoto.mockResolvedValue(picked);
    const { flow } = setup(PhotoStep, { values: { photoUri: 'file:///old.jpg', name: 'Juno', handle: 'juno_v' } });
    fireEvent(screen.getByTestId('photo-stage'), 'layout', { nativeEvent: { layout: { width: 390, height: 420 } } });
    await press('photo-another');
    await press('photo-confirm');
    expect(flow.get('photoUri')).toBe('file:///small.jpg');
  });
});

describe('HowStep', () => {
  it('lets anyone pass after a moment, card by card, and finishes once', async () => {
    const { onNext, onSkip } = setup(HowStep);
    expect(screen.queryByTestId('how-next')).toBeNull();
    expect(screen.queryByTestId('how-skip')).toBeNull();
    for (const prompt of ['Swipe right', 'Tap to send', 'Swipe to make the best one bigger']) {
      expect(screen.getByText(prompt)).toBeTruthy();
      expect(onNext).not.toHaveBeenCalled();
      await wait(2600);
      await press('how-next');
      await wait(300);
    }
    await press('how-next');
    expect(onNext.mock.calls).toEqual([['finished']]);
    expect(onSkip).not.toHaveBeenCalled();
  });

  const layOut = () => act(async () => {
    fireEvent(screen.getByTestId('how-stage'), 'layout', { nativeEvent: { layout: { width: 340, height: 400 } } });
  });

  it('joins the mountain, sends it to a friend and votes, with the owner’s words and no glow', async () => {
    const { onNext } = setup(HowStep);
    await layOut();
    expect(screen.getByLabelText('Quest: Walk to the top of a mountain. Join')).toBeTruthy();
    ['Land a bottle flip', 'Touch grass'].forEach((quest) => expect(screen.getByText(quest)).toBeTruthy());
    await act(async () => { fireEvent(screen.getByTestId('how-join'), 'accessibilityTap'); });
    expect(screen.getByText('You’re on it.')).toBeTruthy();
    await press('how-next');
    await press('how-send');
    await wait(1500);
    expect(screen.getByText('Now it’s their problem.')).toBeTruthy();
    await press('how-next');
    expect(screen.getByText('Swipe to make the best one bigger')).toBeTruthy();
    await press('how-vote-0');
    expect(screen.getByText('Every photo has a score. Win votes to climb!')).toBeTruthy();
    expect(screen.UNSAFE_queryAllByType(RingButton)).toHaveLength(0);
    await press('how-next');
    expect(onNext.mock.calls).toEqual([['finished']]);
  });

  it('keeps nothing plain over the friend’s photo in the vote', async () => {
    setup(HowStep);
    await layOut();
    await wait(2600);
    await press('how-next');
    expect(screen.getAllByText('Your friend')).toHaveLength(2); // on the back of the card, and on the photo
    await wait(2600);
    await press('how-next');
    expect(screen.getAllByText('Your friend')).toHaveLength(1);
  });

  it('goes back one card at a time, and starts that card over', async () => {
    setup(HowStep);
    await layOut();
    await wait(2600);
    expect(screen.queryByTestId('onb-back')).toBeNull(); // the step before is the flow's business
    await press('how-next');
    await wait(2600);
    await press('how-next');
    await wait(300);
    expect(screen.getByText('Swipe to make the best one bigger')).toBeTruthy();
    await press('onb-back');
    expect(screen.getByText('Tap to send')).toBeTruthy();
    expect(screen.getByTestId('how-send')).toBeTruthy();
    expect(screen.queryByTestId('how-next')).toBeNull();
    await press('onb-back');
    await wait(300);
    expect(screen.getByText('Swipe right')).toBeTruthy();
    expect(screen.queryByTestId('onb-back')).toBeNull();
  });

  it('can be skipped after two seconds', async () => {
    const { onSkip } = setup(HowStep);
    await wait(2100);
    await press('how-skip');
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});

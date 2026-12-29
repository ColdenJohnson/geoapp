import AddFriendsStep from './AddFriendsStep';
import CodeStep from './CodeStep';
import ContactsStep from './ContactsStep';
import HandleStep from './HandleStep';
import HowStep from './HowStep';
import InviteStep from './InviteStep';
import LoginStep from './LoginStep';
import NameStep from './NameStep';
import NotifStep from './NotifStep';
import NumberStep from './NumberStep';
import PhoneLinkStep from './PhoneLinkStep';
import PhotoStep from './PhotoStep';
import VideoStep from './VideoStep';
import WhoElseStep from './WhoElseStep';

// Step id -> component. Props: see StepSlot in ../OnboardingHost.jsx.
export default {
  notif: NotifStep,
  video: VideoStep,
  login: LoginStep,
  number: NumberStep,
  code: CodeStep,
  phone_link: PhoneLinkStep,
  handle: HandleStep,
  name: NameStep,
  photo: PhotoStep,
  how: HowStep,
  contacts: ContactsStep,
  add_friends: AddFriendsStep,
  who_else: WhoElseStep,
  invite: InviteStep,
};

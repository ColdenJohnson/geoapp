// The achievement catalog (server) names MaterialIcons; the v2 badges are drawn with SF symbols.
const SYMBOLS = {
  'camera-alt': 'camera.fill',
  'photo-camera': 'camera',
  collections: 'photo.stack.fill',
  'emoji-events': 'trophy.fill',
  chat: 'bubble.left.fill',
  people: 'person.2.fill',
  today: 'calendar',
  flag: 'flag.fill',
};

export function achievementSymbol(icon) {
  return SYMBOLS[icon] || 'star.fill';
}

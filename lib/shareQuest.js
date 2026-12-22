// lib/shareQuest.js
// Opens the system share sheet with a link to a quest.
import { Share } from 'react-native';

export async function shareQuest(pinId, prompt) {
  if (!pinId) return false;
  try {
    // Loaded on demand: apiClient pulls in Firebase, which the feed card shouldn't need just to render.
    const { PUBLIC_WEB_URL } = require('@/lib/apiClient');
    await Share.share({
      title: 'View this quest on SideQuest',
      message: prompt ? `Check out this SideQuest quest: "${prompt}"` : 'Check out this SideQuest quest.',
      url: `${PUBLIC_WEB_URL}/view_photochallenge/${encodeURIComponent(pinId)}`,
    });
    return true;
  } catch (error) {
    console.warn('Failed to share quest', error);
    return false;
  }
}

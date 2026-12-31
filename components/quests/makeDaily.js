// Admin only: one tap puts an existing quest at the back of the daily queue. The answer shows as a toast.
import { success } from '@/lib/haptics';
import { makeQuestDaily } from '@/lib/api';

export async function makeDailyWithToast(pinId, showToast) {
  const result = await makeQuestDaily(pinId);
  if (result.success) success();
  showToast(result.success ? `In the daily queue${result.position ? `, number ${result.position}` : ''}` : result.error, 2500);
}

import { Capacitor, registerPlugin } from '@capacitor/core';
import { installOfflineHealthBootstrap } from './health-bootstrap.js';
import { createHealthJournalSaver } from './health-journal-import.js';

// Only imported into the account-OFF candidate when --offline-health-preview is explicit.
export async function installNativeJournal(env, journal) {
  if (!Capacitor.isNativePlatform()) return null;
  const platform = Capacitor.getPlatform();
  if (platform !== 'ios' && platform !== 'android') return null;
  const native = platform === 'ios' ? registerPlugin('NativeHealth') : null;
  const {saveRow} = createHealthJournalSaver({journal, platform, stableNewIds: true});
  // installOfflineHealthBootstrap verifies local top frame + foreground. Reading and
  // saving are separate user gestures, and neither occurs during installation.
  return installOfflineHealthBootstrap(env, {enabled: true, platform, native, saveRow});
}

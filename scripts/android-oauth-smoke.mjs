import { OAUTH_RETURN_URL } from '../web-adapter/native-oauth.js';

// This function runs inside the attached WebView. Keep both URL comparisons
// there so a callback's contents never enter the runner's diagnostic output.
async function observeWarmReturn(expected) {
  let armed = false, exactUrl = false, resumed = false;
  const listener = await window.Capacitor.Plugins.App.addListener('appUrlOpen', data => {
    if (armed && data?.url === expected) exactUrl = true;
  });
  const onResume = event => { if (event.detail === undefined) resumed = true; };
  window.addEventListener('trainoracle:oauth-resume', onResume);
  armed = true;
  return {
    ready: () => exactUrl && resumed,
    async remove() {
      window.removeEventListener('trainoracle:oauth-resume', onResume);
      await listener.remove();
    },
  };
}

export async function verifyAndroidOAuth({ page, wake, coldPid, sendWarmIntent, currentPid }) {
  if (wake !== OAUTH_RETURN_URL) throw Error('Unexpected Android OAuth test target');
  await page.waitForFunction(() => Boolean(window.trainOracleOAuth && window.Capacitor?.Plugins.App), null, { timeout: 30_000 });
  const cold = await page.evaluate(async expected => (await window.Capacitor.Plugins.App.getLaunchUrl())?.url === expected, wake);
  if (!cold) throw Error('Unexpected cold launch URL');
  const observer = await page.evaluateHandle(observeWarmReturn, wake);
  try {
    try {
      sendWarmIntent();
    } catch {
      // The default child process error includes its full command line.
      throw Error('Warm Android intent failed');
    }
    if (currentPid() !== coldPid) throw Error('Warm OAuth intent replaced app process');
    await page.waitForFunction(state => state.ready(), observer, { timeout: 15_000 });
    return { coldIntentResolved: true, coldLaunchUrlObserved: true, warmIntentResolved: true,
      warmAppURLOpenObserved: true, warmResumeEventObserved: true, physicalDeviceVerified: false };
  } finally {
    await observer.evaluate(state => state.remove());
    await observer.dispose();
  }
}

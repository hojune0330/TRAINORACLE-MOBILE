const AUTHORIZATION_ENDPOINTS = new Set([
  'https://connect.garmin.com/oauth2Confirm',
  'https://open.coros.com/oauth2/authorize',
  'https://mcpus.coros.com/oauth2/authorize',
  'https://mcpeu.coros.com/oauth2/authorize',
  'https://mcpcn.coros.com/oauth2/authorize',
]);
export const OAUTH_RETURN_URL = 'io.trainoracle.app://oauth/return';

export function validateAuthorizationUrl(value) {
  if (typeof value !== 'string' || /[\u0000-\u0020\u007f\\]|%0[ad]/i.test(value)) return null;
  try {
    const url = new URL(value);
    const endpoint = url.origin + url.pathname;
    if (!AUTHORIZATION_ENDPOINTS.has(endpoint) || !value.startsWith(endpoint + '?') ||
        url.username || url.password || value.includes('#') || url.searchParams.getAll('state').length !== 1 ||
        !url.searchParams.get('state') || url.searchParams.getAll('response_type').length !== 1 ||
        url.searchParams.get('response_type') !== 'code') return null;
    return url.href;
  } catch {
    return null;
  }
}

export function installNativeOAuth(env, app, browser) {
  const notifyResume = () => env.dispatchEvent(new env.Event('trainoracle:oauth-resume'));
  const handleUrl = launch => {
    if (launch?.url === OAUTH_RETURN_URL) notifyResume();
  };

  env.trainOracleOAuth = Object.freeze({
    async openAuthorization(rawUrl) {
      const url = validateAuthorizationUrl(rawUrl);
      if (!url) throw new Error('INVALID_OAUTH_AUTHORIZATION_URL');
      await browser.openExternal({ url });
    },
  });

  void app.addListener('appUrlOpen', handleUrl).catch(() => {});
  void app.addListener('resume', notifyResume).catch(() => {});
  // The first app mount also checks the persisted pending transaction.
  void app.getLaunchUrl().then(handleUrl).catch(() => {});
}

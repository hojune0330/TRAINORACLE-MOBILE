import test from 'node:test';
import assert from 'node:assert/strict';
import { OAUTH_RETURN_URL, installNativeOAuth, validateAuthorizationUrl } from '../web-adapter/native-oauth.js';
import { registerAndroidOAuthReturn, registerIosOAuthReturn } from '../scripts/generate-native.mjs';

const garmin = 'https://connect.garmin.com/oauth2Confirm?response_type=code&state=pending';
const coros = 'https://open.coros.com/oauth2/authorize?response_type=code&state=pending';

test('only the exact Garmin and COROS authorization endpoints can leave the WebView', () => {
  assert.equal(validateAuthorizationUrl(garmin), garmin);
  assert.equal(validateAuthorizationUrl(coros), coros);
  for (const region of ['us', 'eu', 'cn']) {
    const regional = coros.replace('open.coros.com', 'mcp' + region + '.coros.com');
    assert.equal(validateAuthorizationUrl(regional), regional);
  }
  for (const invalid of [
    garmin.replace('https:', 'http:'), garmin.replace('garmin.com', 'garmin.com.example'),
    garmin.replace('garmin.com', 'garmin.com:443'), garmin.replace('connect', 'user@connect'),
    garmin.replace('oauth2Confirm', 'modern'), garmin + '#callback', garmin + '&state=other',
    garmin.replace('state=pending', 'state='), coros.replace('response_type=code', 'response_type=token'),
    coros.replace('open.coros.com', 'mcpunknown.coros.com'),
    OAUTH_RETURN_URL,
  ]) assert.equal(validateAuthorizationUrl(invalid), null);
});

test('the static wake link, cold launch, and native resume emit a payload-free event', async () => {
  const listeners = new Map();
  const env = new EventTarget();
  env.Event = Event;
  const opened = [];
  const seen = [];
  env.addEventListener('trainoracle:oauth-resume', event => seen.push(event.detail));
  installNativeOAuth(env, {
    async addListener(name, callback) { listeners.set(name, callback); },
    async getLaunchUrl() { return { url: OAUTH_RETURN_URL }; },
  }, { async openExternal(request) { opened.push(request); } });
  await env.trainOracleOAuth.openAuthorization(garmin);
  await assert.rejects(env.trainOracleOAuth.openAuthorization('https://example.org/'), /INVALID_OAUTH/);
  assert.deepEqual(opened, [{ url: garmin }]);
  for (const suffix of ['?code=x', '?state=x', '#error', '/extra']) {
    listeners.get('appUrlOpen')({ url: OAUTH_RETURN_URL + suffix });
  }
  assert.deepEqual(seen, [undefined]);
  listeners.get('appUrlOpen')({ url: OAUTH_RETURN_URL });
  listeners.get('resume')();
  assert.deepEqual(seen, [undefined, undefined, undefined]);
});

test('native generation registers the same static return scheme on both platforms', () => {
  const android = registerAndroidOAuthReturn('<activity android:name=".MainActivity"></activity>');
  assert.match(android, /android:scheme="io\.trainoracle\.app" android:host="oauth" android:path="\/return"/);
  assert.match(android, /android\.intent\.category\.BROWSABLE/);
  const ios = {};
  registerIosOAuthReturn(ios);
  assert.equal(ios.CFBundleURLTypes[0].CFBundleTypeRole, 'Editor');
  assert.deepEqual(ios.CFBundleURLTypes[0].CFBundleURLSchemes, ['io.trainoracle.app']);
});

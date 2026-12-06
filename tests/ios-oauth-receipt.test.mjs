import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { OAUTH_RETURN_URL } from '../web-adapter/native-oauth.js';

const swift = await readFile(new URL('../native-probe/NativeReleaseProbe.swift', import.meta.url), 'utf8');
const observer = swift.match(/let oauthObserver = """\s*([\s\S]*?)\s*"""/)[1];

test('iOS receipt requires real launch URL, a payload-free cold event, and both warm signals', async () => {
  let poll;
  let nativeOpen;
  const receipts = [];
  const events = new Map();
  const window = {
    trainOracleOAuth: {},
    Capacitor: { Plugins: { App: {
      async getLaunchUrl() { return { url: OAUTH_RETURN_URL }; },
      async addListener(event, callback) {
        assert.equal(event, 'appUrlOpen');
        nativeOpen = callback;
      },
    } } },
    webkit: { messageHandlers: { trainoracleOAuthProbe: { postMessage: value => receipts.push(value) } } },
    addEventListener: (name, callback) => events.set(name, callback),
  };
  runInNewContext(observer, {
    window,
    location: { protocol: 'capacitor:', hostname: 'localhost' },
    setInterval: callback => { poll = callback; },
    clearInterval() {},
  });
  const resume = events.get('trainoracle:oauth-resume');
  resume({ detail: { unexpected: true } });
  await poll();
  assert.deepEqual(receipts, []);
  resume({});
  await poll();
  assert.deepEqual(receipts, ['cold']);
  nativeOpen({ url: OAUTH_RETURN_URL + '?code=ignored' });
  resume({});
  assert.deepEqual(receipts, ['cold']);
  nativeOpen({ url: OAUTH_RETURN_URL });
  assert.deepEqual(receipts, ['cold', 'warm']);
  resume({});
  assert.deepEqual(receipts, ['cold', 'warm']);
});

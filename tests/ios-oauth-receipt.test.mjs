import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { OAUTH_RETURN_URL } from '../web-adapter/native-oauth.js';

const swift = await readFile(new URL('../native-probe/NativeReleaseProbe.swift', import.meta.url), 'utf8');
const observer = swift.match(/let oauthObserver = """\s*([\s\S]*?)\s*"""/)[1];

test('iOS simulator opens the static URI, scopes confirmation to TrainOracle, and waits for both receipts', async () => {
  const harness = await readFile(new URL('../native-ui-tests/ios/NativeJSONSaveUITests.swift', import.meta.url), 'utf8');
  const runner = await readFile(new URL('../scripts/run-ios-oauth-smoke.sh', import.meta.url), 'utf8');
  assert.match(harness, /XCUIApplication\(bundleIdentifier: "com\.apple\.springboard"\)/);
  assert.match(harness, /Open in “TrainOracle Test”\?/);
  assert.match(harness, /alert\.buttons.*"Open"/);
  assert.match(harness, /alert\.buttons.*"Cancel"/);
  assert.match(harness, /open\.firstMatch\.tap\(\)[\s\S]*trainOracle\.wait\(for: \.runningForeground, timeout: 90\)/);
  assert.match(harness, /TrainOracle-OAuth-foreground-state[\s\S]*break[\s\S]*XCTFail\(/);
  assert.match(runner, /local timeout=\$\{3:-90\}/);
  assert.match(runner, /NativeJSONSaveUITests\/NativeOAuthReturnUITests\/testApproveTrainOracleSystemOpenPrompt/);
  assert.match(runner, /openurl "\$device" "\$wake"\s+confirm_system_open_if_needed cold\s+wait_for_receipt cold/);
  assert.match(runner, /openurl "\$device" "\$wake"\s+confirm_system_open_if_needed warm "\$cold_pid"\s+wait_for_receipt warm "\$cold_pid"/);
});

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

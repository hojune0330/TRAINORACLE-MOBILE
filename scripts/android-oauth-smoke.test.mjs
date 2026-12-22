import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { verifyAndroidOAuth } from './android-oauth-smoke.mjs';
import { OAUTH_RETURN_URL as wake } from '../web-adapter/native-oauth.js';

// Execute the real Playwright callbacks in a separate synthetic WebView realm.
function fixture({ coldUrl = wake, warmPid = '123', retained = false } = {}) {
  const window = new EventTarget();
  let open, disposed = false;
  window.trainOracleOAuth = {};
  window.Capacitor = { Plugins: { App: {
    async getLaunchUrl() { return { url: coldUrl }; },
    async addListener(name, callback) {
      assert.equal(name, 'appUrlOpen');
      open = url => callback({ url });
      if (retained) open(wake);
      return { async remove() { open = undefined; } };
    },
  } } };
  const resume = (detail = undefined) => window.dispatchEvent(Object.assign(new Event('trainoracle:oauth-resume'), { detail }));
  const evaluate = (fn, arg) => runInNewContext('(' + fn.toString() + ')(arg)', { window, arg });
  const page = {
    evaluate,
    async evaluateHandle(fn, expected) {
      const value = await evaluate(fn, expected);
      return { value, evaluate: cb => evaluate(cb, value), dispose() { disposed = true; } };
    },
    async waitForFunction(fn, handle) {
      if (!evaluate(fn, handle?.value)) throw Error('Receipt timed out');
    },
  };
  return {
    run: send => verifyAndroidOAuth({ page, wake, coldPid: '123', currentPid: () => warmPid,
      sendWarmIntent: () => send(open, resume) }),
    cleaned() {
      assert.equal(disposed, true);
      assert.equal(open, undefined);
      assert.equal(getEventListeners(window, 'trainoracle:oauth-resume').length, 0);
    },
  };
}

test('Android accepts the exact warm URL and payload-free resume in either order', async () => {
  for (const resumeFirst of [true, false]) {
    const probe = fixture();
    const receipt = await probe.run((open, resume) => {
      if (resumeFirst) resume();
      open(wake);
      if (!resumeFirst) resume();
    });
    assert.equal(receipt.warmAppURLOpenObserved, true);
    assert.equal(receipt.warmResumeEventObserved, true);
    assert.equal(receipt.coldLaunchUrlObserved, true);
    assert.equal(receipt.physicalDeviceVerified, false);
    assert.ok(Object.values(receipt).every(value => typeof value === 'boolean'));
    probe.cleaned();
  }
});

test('Android rejects generic resume, retained cold URLs, missing resume, payloads and nonexact warm URLs', async () => {
  for (const send of [
    (_open, resume) => resume(),
    open => open(wake),
    (open, resume) => { open(wake); resume({ unexpected: true }); },
    ...['?code=hidden', '#fragment', '/extra'].map(suffix => (open, resume) => { open(wake + suffix); resume(); }),
  ]) {
    const probe = fixture({ retained: true });
    await assert.rejects(probe.run(send), /Receipt timed out/);
    probe.cleaned();
  }
});

test('Android enforces the cold URL and process identity without exposing intent command lines', async () => {
  await assert.rejects(fixture({ coldUrl: wake + '?state=hidden' }).run(() => assert.fail()), /Unexpected cold launch URL/);
  await assert.rejects(fixture({ warmPid: '124' }).run((open, resume) => { open(wake); resume(); }), /replaced app process/);
  await assert.rejects(fixture().run(() => { throw Error('adb -d ' + wake); }), { message: 'Warm Android intent failed' });
  const shell = await readFile(new URL('./run-android-runtime.sh', import.meta.url), 'utf8');
  assert.match(shell, /await verifyAndroidOAuth\(/);
  assert.match(shell, /grep -F "Activity: \$PACKAGE\/" >\/dev\/null/);
  assert.doesNotMatch(shell, /android-oauth-.*-resolver\.txt/);
});

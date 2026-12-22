import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plist from 'plist';
import { storeConfig } from '../scripts/store-config.mjs';
import { onlinePrivacyManifest, parseArgs, transformAndroidGradle } from '../scripts/generate-native.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8').replaceAll('\r', '');
const release = JSON.parse(read('release-config.json'));
const android = read('.github/workflows/android-internal.yml');
const ios = read('.github/workflows/ios-testflight.yml');
const env = {
  STORE_BUILD_NUMBER: '11',
  VITE_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_00000000000000000000',
  VITE_ACCOUNT_PUBLIC_ENABLED: 'true', VITE_KILL_ACCOUNT: 'false',
  VITE_ACCOUNT_STORAGE_PRIVACY_RELEASE_APPROVED: 'true',
  VITE_ACCOUNT_STORAGE_PRIVACY_MIGRATION: '0058_storage_withdrawal_erasure',
  VITE_PASSWORD_AUTH_ENABLED: 'true', VITE_PASSWORD_AUTH_OPERATIONS_APPROVED: 'true',
  VITE_KILL_PASSWORD_AUTH: 'false',
  VITE_FEATURE_ACCOUNT_JOURNAL: 'true', VITE_KILL_ACCOUNT_JOURNAL: 'false',
  VITE_FEATURE_GARMIN_INTEGRATION: 'true', VITE_KILL_GARMIN_INTEGRATION: 'false',
};

test('store builds require the online pin, explicit gates and a fresh numeric build', () => {
  assert.deepEqual(storeConfig(release, env), { sha: release.onlineOAuthSourceSha, build: 11 });
  for (const key of Object.keys(env)) {
    assert.throws(() => storeConfig(release, { ...env, [key]: '' }));
  }
  for (const sha of ['main', release.sourceSha, undefined]) {
    assert.throws(() => storeConfig({ ...release, onlineOAuthSourceSha: sha }, env));
  }
  for (const value of ['4', '0', '005', '-1', '6.1', '1234567890', '5\nbuild=7']) {
    assert.throws(() => storeConfig(release, { ...env, STORE_BUILD_NUMBER: value }));
    assert.throws(() => parseArgs(['--platform', 'ios', '--online-oauth', '--store-build', value]));
  }
  for (const delta of [
    { VITE_SUPABASE_URL: 'https://zzzzzzzzzzzzzzzzzzzz.supabase.co' },
    { VITE_SUPABASE_ANON_KEY: 'sb_publishable_trainoracle_candidate_fixture_only' },
  ]) assert.throws(() => storeConfig(release, { ...env, ...delta }), /Synthetic/);
});

test('only online projects can override build numbers, preserving candidate defaults', () => {
  assert.throws(() => parseArgs(['--platform', 'android', '--store-build', '11']));
  for (const platform of ['ios', 'android']) {
    assert.deepEqual(parseArgs(['--platform', platform, '--online-oauth', '--store-build', '11']),
      { platform, onlineOAuth: true, storeBuild: '11' });
    assert.deepEqual(parseArgs(['--platform', platform, '--online-oauth']), { platform, onlineOAuth: true });
  }
  const gradle = 'applicationId "test"\nversionName "0"\nversionCode 1\nbuildTypes {}';
  assert.match(transformAndroidGradle(gradle, { ...release, versionCode: storeConfig(release, env).build }), /versionCode 11/);
  assert.match(transformAndroidGradle(gradle, release), /versionCode 4/);
});

test('online privacy disclosures survive plist serialization without changing the offline manifest', () => {
  const base = plist.parse(read('resources/ios/PrivacyInfo.xcprivacy'));
  const online = plist.parse(plist.build(onlinePrivacyManifest(base)));
  assert.deepEqual(base.NSPrivacyCollectedDataTypes, []);
  assert.equal(online.NSPrivacyTracking, false);
  const types = online.NSPrivacyCollectedDataTypes;
  for (const suffix of ['UserID', 'EmailAddress', 'Health', 'Fitness', 'PreciseLocation', 'OtherUserContent', 'OtherDataTypes']) {
    const item = types.find(x => x.NSPrivacyCollectedDataType === 'NSPrivacyCollectedDataType' + suffix);
    assert.equal(item.NSPrivacyCollectedDataTypeTracking, false);
    assert.equal(item.NSPrivacyCollectedDataTypeLinked, true);
    assert.deepEqual(item.NSPrivacyCollectedDataTypePurposes, ['NSPrivacyCollectedDataTypePurposeAppFunctionality']);
  }
  assert.throws(() => onlinePrivacyManifest(online));
});

test('manual store jobs validate configuration, restrict the source branch and check the embedded wrapper', () => {
  for (const workflow of [android, ios]) {
    assert.match(workflow, /workflow_dispatch:/);
    assert.match(workflow, /github.ref == 'refs\/heads\/main'/);
    assert.match(workflow, /node scripts\/store-config\.mjs/);
    assert.match(workflow, /--online-oauth --store-build "\$STORE_BUILD_NUMBER"/);
    assert.match(workflow, /www\/trainoracle-mobile-receipt.json/);
    assert.match(workflow, /www\/native\/bootstrap.js/);
    for (const key of Object.keys(env)) assert.ok(workflow.includes(key + ':'), key);
  }
  const [build, sign] = android.split('\n  sign:\n');
  assert.doesNotMatch(build, /secrets\.ANDROID/);
  assert.doesNotMatch(sign, /actions\/checkout|npm ci|gradlew|keytool.*-genkey|play\.google|bundletool/);
  assert.match(sign, /environment: android-internal/);
  assert.match(build, /artifact: \$\{\{ steps\.bundle\.outputs\.artifact \}\}/);
  assert.match(build, /name: \$\{\{ steps\.bundle\.outputs\.artifact \}\}/);
  assert.match(sign, /name: \$\{\{ needs\.build\.outputs\.artifact \}\}/);
  assert.doesNotMatch(sign, /name: unsigned-.*run_attempt/);
  assert.match(sign, /jarsigner" -verify -strict/);
  assert.match(sign, /sha256sum "\$work\/cert.der"/);
  assert.match(sign, /--decrypt delivery\/TrainOracle.aab.gpg \| cmp/);
  assert.match(sign, /path: delivery\//);
  assert.match(ios, /if: inputs.online_oauth && !inputs.issue_online_certificate/);
  assert.match(ios, /online_oauth:\s+description: [^\n]+\s+type: boolean\s+default: true/);
  assert.match(ios, /issue_online_certificate:\s+description: [^\n]+\s+type: boolean\s+default: false/);
  assert.match(ios, /Create App Store distribution certificate and profile\s+if: inputs.issue_online_certificate\s/);
  assert.match(ios, /process.env.ONLINE_OAUTH !== 'true' && process.env.ISSUE_CERTIFICATE !== 'true'/);
  assert.match(ios, /codesign --verify --deep --strict/);
  assert.match(ios, /CFBundleURLSchemes:0/);
  assert.doesNotMatch(ios, /path: publisher\/output\/\n/);
});

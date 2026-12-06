import test from 'node:test';
import assert from 'node:assert/strict';
import { documentCsp, prepareOutput, verifyOutput, snapshotSource, ONLINE_SOURCE_SHA, SOURCE_SHA } from '../scripts/prepare-web.mjs';
import { onlineEnvironmentOverrides, ONLINE_OAUTH } from '../scripts/online-oauth-config.mjs';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const project = 'https://abcdefghijklmnopqrst.supabase.co';
const key = 'sb_publishable_00000000000000000000';
const environment = {
  VITE_ACCOUNT_PUBLIC_ENABLED: 'true',
  VITE_KILL_ACCOUNT: 'false',
  VITE_ACCOUNT_STORAGE_PRIVACY_RELEASE_APPROVED: 'true',
  VITE_ACCOUNT_STORAGE_PRIVACY_MIGRATION: '0058_storage_withdrawal_erasure',
  VITE_PASSWORD_AUTH_ENABLED: 'true',
  VITE_PASSWORD_AUTH_OPERATIONS_APPROVED: 'true',
  VITE_KILL_PASSWORD_AUTH: 'false',
  VITE_FEATURE_ACCOUNT_JOURNAL: 'true',
  VITE_KILL_ACCOUNT_JOURNAL: 'false',
  VITE_FEATURE_GARMIN_INTEGRATION: 'true',
  VITE_KILL_GARMIN_INTEGRATION: 'false',
  VITE_SUPABASE_URL: project,
  VITE_SUPABASE_ANON_KEY: key,
};

test('online profile requires explicit release gates and adds only the Supabase project to connect-src', () => {
  const overrides = onlineEnvironmentOverrides({ ...environment, VITE_FEATURE_SHARING: 'true', TOKEN: 'ignored' });
  assert.equal(overrides.VITE_GARMIN_INTEGRATION_URL, project + '/functions/v1/garmin-integration');
  assert.equal(overrides.VITE_FEATURE_SHARING, undefined);
  assert.equal(overrides.TOKEN, undefined);
  assert.throws(() => onlineEnvironmentOverrides({ ...environment, VITE_PASSWORD_AUTH_OPERATIONS_APPROVED: '' }), /explicit configuration/);
  assert.throws(() => onlineEnvironmentOverrides({ ...environment, VITE_SUPABASE_ANON_KEY: 'sb_secret_00000000000000000000' }), /publishable/);
  const legacyKey = role => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ role })).toString('base64url'), 'fixture-signature-value'].join('.');
  assert.equal(onlineEnvironmentOverrides({ ...environment, VITE_SUPABASE_ANON_KEY: legacyKey('anon') }).VITE_SUPABASE_ANON_KEY, legacyKey('anon'));
  assert.throws(() => onlineEnvironmentOverrides({ ...environment, VITE_SUPABASE_ANON_KEY: legacyKey('service_role') }), /publishable/);
  assert.throws(() => onlineEnvironmentOverrides({ ...environment, VITE_SUPABASE_URL: project + '; img-src *' }), /origin/);
  assert.equal(documentCsp('', project).split('; ')[1], "connect-src 'self' blob: " + project);
  assert.equal(documentCsp('').split('; ')[1], "connect-src 'self' blob:");
});

test('online output requires the separate pin and keeps its client key out of the receipt', async t => {
  const root = await mkdtemp(join(tmpdir(), 'trainoracle-online-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'source');
  const output = join(root, 'www');
  await mkdir(source);
  await mkdir(join(output, 'assets'), { recursive: true });
  await writeFile(join(output, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
  await writeFile(join(output, 'assets', 'app.js'), JSON.stringify(key));
  const snapshot = await snapshotSource(source);
  const base = { sourceBefore: snapshot, sourceAfter: snapshot, onlineEnvironment: environment };
  await assert.rejects(prepareOutput(output, { ...base, sourceSha: SOURCE_SHA }), /credential/);
  assert.match(ONLINE_SOURCE_SHA, /^[a-f0-9]{40}$/);
  const onlineOptions = { ...base, sourceSha: ONLINE_SOURCE_SHA, accountMode: ONLINE_OAUTH };
  const verificationFile = join(output, 'googlea1ade395a6706542.html');
  await writeFile(verificationFile, 'unexpected contents');
  await assert.rejects(prepareOutput(output, onlineOptions), /website ownership verification contents/);
  await writeFile(verificationFile, 'google-site-verification: googlea1ade395a6706542.html\n');
  const receipt = await prepareOutput(output, onlineOptions);
  await assert.rejects(readFile(verificationFile), { code: 'ENOENT' });
  assert.equal(receipt.accountMode, ONLINE_OAUTH);
  assert.equal(receipt.environment.VITE_SUPABASE_ANON_KEY, '[public client key]');
  assert.ok(!JSON.stringify(receipt).includes(key));
  await assert.rejects(verifyOutput(output), /receipt contract/);
});

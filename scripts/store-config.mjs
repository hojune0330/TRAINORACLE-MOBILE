import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { onlineEnvironmentOverrides } from './online-oauth-config.mjs';

export function storeBuildNumber(build, minimum = 4) {
  if (typeof build !== 'string' || !/^[1-9][0-9]{0,8}$/.test(build) || Number(build) <= minimum) {
    throw Error('Select an unused store build number greater than ' + minimum);
  }
  return Number(build);
}

// Candidate builds may exercise synthetic credentials. Store builds may not.
export function storeConfig(release, env) {
  const sha = release.onlineOAuthSourceSha;
  if (release.sourceRepository !== 'hojune0330/TRAINORACLE' ||
      !/^[a-f0-9]{40}$/.test(sha ?? '') || sha === release.sourceSha ||
      release.appId !== 'io.trainoracle.app' || release.versionName !== '1.0.0' ||
      release.versionCode !== 4 || release.accountMode !== 'off' ||
      release.signingConfigured !== false || release.storeUploadEnabled !== false) {
    throw Error('Unexpected store source or release configuration');
  }
  const build = storeBuildNumber(env.STORE_BUILD_NUMBER, release.versionCode);
  const config = onlineEnvironmentOverrides(env);
  if (config.VITE_SUPABASE_URL === 'https://zzzzzzzzzzzzzzzzzzzz.supabase.co' ||
      config.VITE_SUPABASE_ANON_KEY === 'sb_publishable_trainoracle_candidate_fixture_only') {
    throw Error('Synthetic OAuth smoke configuration cannot be submitted');
  }
  return { sha, build };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const release = JSON.parse(readFileSync(new URL('../release-config.json', import.meta.url)));
  const { sha, build } = storeConfig(release, process.env);
  appendFileSync(process.env.GITHUB_OUTPUT, 'sha=' + sha + '\nbuild=' + build + '\n');
}

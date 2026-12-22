export const ONLINE_OAUTH = 'online-oauth';
export const PUBLIC_KEY_RECEIPT = '[public client key]';

const APPROVALS = {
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
};

export function onlineProjectOrigin(value) {
  if (typeof value !== 'string' || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(value)) {
    throw new Error('Expected the HTTPS Supabase project origin');
  }
  return value;
}

export function isSupabasePublicClientKey(value) {
  if (typeof value !== 'string') return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(value)) return true;
  if (!/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) return false;
  try {
    return JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString('utf8')).role === 'anon';
  } catch {
    return false;
  }
}

export function onlineEnvironmentOverrides(environment = {}, { receipt = false } = {}) {
  for (const [key, expected] of Object.entries(APPROVALS)) {
    if (environment[key] !== expected) throw new Error('Online OAuth profile requires explicit configuration: ' + key);
  }
  const origin = onlineProjectOrigin(environment.VITE_SUPABASE_URL);
  const key = environment.VITE_SUPABASE_ANON_KEY;
  if (receipt ? key !== PUBLIC_KEY_RECEIPT : !isSupabasePublicClientKey(key)) {
    throw new Error('Expected a Supabase publishable or legacy anon client key');
  }
  const includeCoros = environment.VITE_FEATURE_COROS_MCP === 'true';
  if (includeCoros && environment.VITE_KILL_COROS_MCP !== 'false') throw Error('Explicit COROS release settings required');
  return {
    ...APPROVALS,
    ...(includeCoros ? { VITE_FEATURE_COROS_MCP: 'true', VITE_KILL_COROS_MCP: 'false' } : {}),
    VITE_SUPABASE_URL: origin,
    VITE_SUPABASE_ANON_KEY: key,
    VITE_GARMIN_INTEGRATION_URL: origin + '/functions/v1/garmin-integration',
    VITE_GARMIN_AUTHORIZATION_ORIGIN: 'https://connect.garmin.com',
  };
}

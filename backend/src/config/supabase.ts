const ADMIN_SANDBOX_PROJECT_REF = 'yehwlrlbtcxtlogenahw';

/**
 * In the explicitly opted-in Admin QA mode, pin Supabase to the isolated
 * Admin Sandbox. Other deployments continue to use their configured URL.
 */
export function validateSupabaseConfiguration(env: NodeJS.ProcessEnv = process.env): void {
  const localQa = env.P1_LOCAL_QA;
  if (localQa !== undefined && localQa !== 'true' && localQa !== 'false') throw new Error('P1_LOCAL_QA must be true or false');
  if (localQa === 'true') {
    if (env.ADMIN_SANDBOX_QA === 'true') throw new Error('P1 local QA and Admin Sandbox QA cannot be combined');
    if (!['http://127.0.0.1:54321', 'http://127.0.0.1:54321/'].includes(env.SUPABASE_URL ?? '')) throw new Error('P1 local QA requires loopback Supabase at port 54321');
    const key = env.SUPABASE_PUBLISHABLE_KEY ?? '';
    let valid = key.startsWith('sb_publishable_') && !/replace|placeholder|secret/i.test(key);
    if (!valid) {
      try { const parts = key.split('.'); valid = parts.length === 3 && JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role === 'anon'; }
      catch { valid = false; }
    }
    if (!valid) throw new Error('P1 local QA requires a local publishable/anon key');
    if (env.PORT !== '5001') throw new Error('P1 local QA requires backend port 5001');
    return;
  }
  const qaMode = env.ADMIN_SANDBOX_QA;
  if (qaMode !== undefined && qaMode !== 'true' && qaMode !== 'false') {
    throw new Error('ADMIN_SANDBOX_QA must be either "true" or "false"');
  }
  if (qaMode !== 'true') return;

  const configuredUrl = env.SUPABASE_URL;
  if (!configuredUrl) {
    throw new Error('Admin Sandbox QA requires SUPABASE_URL for project yehwlrlbtcxtlogenahw');
  }

  let parsed: URL;
  try {
    parsed = new URL(configuredUrl);
  } catch {
    throw new Error('Admin Sandbox QA requires the exact Jala-Mutu-Admin-Sandbox Supabase URL');
  }

  const expectedHost = `${ADMIN_SANDBOX_PROJECT_REF}.supabase.co`;
  if (parsed.protocol !== 'https:' || parsed.hostname !== expectedHost || parsed.port || parsed.pathname !== '/' || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Admin Sandbox QA only allows the Jala-Mutu-Admin-Sandbox Supabase project');
  }
}

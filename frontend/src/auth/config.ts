export const JALA_MUTU_SUPABASE_URL = 'https://vnvknmwcidberkjwtqjx.supabase.co';

/** Local QA is explicit and cannot point to a cloud Supabase project. */
export const P1_LOCAL_SUPABASE_URL = 'http://127.0.0.1:54321';
export function isP1LocalPublishableKey(key: string): boolean {
  if (key.startsWith('sb_publishable_') && !/replace|placeholder|secret/i.test(key)) return true;
  try {
    const parts = key.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.role === 'anon';
  } catch { return false; }
}
/** Login normal retains the existing project restriction. Local QA is opt-in. */
export function authConfigurationIssue(url: string | undefined, key: string | undefined, localQa = false) {
  if (!url || !key) return 'Konfigurasi login belum lengkap. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY pada frontend/.env.';
  let parsed: URL;
  try { parsed = new URL(url); } catch { return 'Konfigurasi Supabase tidak valid.'; }
  if (localQa) return parsed.href === `${P1_LOCAL_SUPABASE_URL}/` && isP1LocalPublishableKey(key) ? '' : 'Pengujian lokal P1 hanya boleh menggunakan Supabase lokal dan publishable/anon key.';
  if (parsed.href !== `${JALA_MUTU_SUPABASE_URL}/` || key.startsWith('sb_secret_') || /service_role|secret|replace|placeholder/i.test(key)) {
    return 'Konfigurasi login harus menggunakan URL proyek Jala-Mutu dan publishable key.';
  }
  return '';
}

/** API: /api (proxy Vite ke :5000), backend lokal port 5000, atau backend deploy https di path /api. */
export function apiConfigurationIssue(value: string | undefined, localQa = false) {
  if (localQa && value && value !== '/api') return 'Pengujian lokal P1 hanya boleh melalui proxy /api lokal.';
  if (!value || value === '/api') return '';
  let parsed: URL;
  try { parsed = new URL(value); } catch { return 'API frontend harus menggunakan /api, backend lokal port 5000, atau https://<host>/api.'; }
  const local = parsed.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(parsed.hostname) && parsed.port === '5000';
  const deployed = parsed.protocol === 'https:';
  if ((!local && !deployed) || parsed.pathname !== '/api' || parsed.username || parsed.password || parsed.search || parsed.hash) {
    return 'API frontend hanya boleh mengarah ke backend lokal port 5000 atau https://<host>/api.';
  }
  return '';
}

export const JALA_MUTU_SUPABASE_URL = 'https://vnvknmwcidberkjwtqjx.supabase.co';

/** Login hanya ke proyek Jala-Mutu (data uji), dengan publishable key. */
export function authConfigurationIssue(url: string | undefined, key: string | undefined) {
  if (!url || !key) return 'Konfigurasi login belum lengkap. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY pada frontend/.env.';
  let parsed: URL;
  try { parsed = new URL(url); } catch { return 'Konfigurasi Supabase tidak valid.'; }
  if (parsed.href !== `${JALA_MUTU_SUPABASE_URL}/` || key.startsWith('sb_secret_') || /service_role|secret|replace|placeholder/i.test(key)) {
    return 'Konfigurasi login harus menggunakan URL proyek Jala-Mutu dan publishable key.';
  }
  return '';
}

/** API: /api (proxy Vite ke :5000), backend lokal port 5000, atau backend deploy https di path /api. */
export function apiConfigurationIssue(value: string | undefined) {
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

import { createClient } from '@supabase/supabase-js';
import { apiConfigurationIssue, authConfigurationIssue } from './config';

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {} as Record<string, string | undefined>;
const url = env.VITE_SUPABASE_URL?.trim();
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const localQa = import.meta.env?.DEV === true && env.VITE_P1_LOCAL_QA === 'true';
export const authConfigurationError = authConfigurationIssue(url, key, localQa) || apiConfigurationIssue(env.VITE_API_BASE_URL, localQa);
export const supabase = authConfigurationError ? null : createClient(url!, key!, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

export class ApiError extends Error {
  constructor(public status: number, message: string, public responseData?: unknown) { super(message); }
}
export class MutationOutcomeUnknown extends Error {
  constructor() { super('Belum pasti tersimpan. Periksa data terbaru sebelum mencoba lagi.'); }
}

const isMutation = (method?: string) => !['GET','HEAD','OPTIONS'].includes((method ?? 'GET').toUpperCase());

export async function fetchApiResponse(url:string, init:RequestInit, timeoutMs=15000):Promise<Response> {
  const timeout=AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(url,{...init,signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout});
  } catch(error) {
    if(isMutation(init.method))throw new MutationOutcomeUnknown();
    if(init.signal?.aborted)throw error;
    throw new Error('Backend tidak dapat dihubungi. Pastikan backend berjalan dan alamat API benar.');
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  if (authConfigurationError) throw new Error(authConfigurationError);
  if (!token) {
    if (!supabase) throw new Error(authConfigurationError);
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new ApiError(401, 'Sesi telah berakhir. Silakan masuk kembali.');
    token = data.session.access_token;
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const base = (env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
  const mutating = isMutation(init.method);
  const response = await fetchApiResponse(base + path, { ...init, headers });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('jala-session-invalid'));
    throw new ApiError(response.status, body?.error || `Permintaan gagal (${response.status}).`, body?.data);
  }
  if (!body && mutating) throw new MutationOutcomeUnknown();
  if (!body) throw new Error('Respons backend bukan JSON. Periksa alamat API/proxy frontend.');
  return body as T;
}

/** Authenticated binary GET (e.g. a PDF from /paket/:id/dokumen/:dokumenId/download). */
export async function apiBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  if (authConfigurationError || !supabase) throw new Error(authConfigurationError || 'Konfigurasi autentikasi belum lengkap.');
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new ApiError(401, 'Sesi telah berakhir. Silakan masuk kembali.');
  const base = (env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
  const response = await fetch(base + path, { headers: { Authorization: `Bearer ${data.session.access_token}` }, signal: signal ?? AbortSignal.timeout(30000) });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error || `Dokumen gagal dibuka (${response.status}).`);
  }
  return response.blob();
}

import { ApiError } from '../auth/client';

// Display helpers for the server package workspace.
export function display(value: unknown): string {
  return value === null || value === undefined || value === '' ? 'Belum diisi' : String(value);
}

export function date(value: string | null): string {
  if (!value) return 'Belum diisi';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('id-ID', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
      }).format(parsed);
}

export function dateTime(value: string | null | undefined): string {
  if (!value) return 'Belum tersedia';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('id-ID', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
      }).format(parsed);
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 409) {
    return `${error.message} Data mungkin telah berubah. Muat ulang sebelum mencoba lagi.`;
  }
  return error instanceof Error ? error.message : fallback;
}

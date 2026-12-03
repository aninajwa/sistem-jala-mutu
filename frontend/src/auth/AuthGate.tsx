import { lazy, Suspense, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isRoleTestMode } from '../workflow/access/packageAccess';
import { apiRequest, authConfigurationError, supabase } from './client';
import { assignedRoles, roleForSession, type Identity } from './identity';
import { preserveSessionForSameUser } from './sessionStability';
import type { WorkflowRole } from '../workflow/model';
import type { AuthAdapter } from './adapter';
import { RoleEntryScreen } from '../components/app/RoleEntryScreen';
import './auth.css';
import '../design/paket-a.css';

// The app is most of the bundle; the login form and session check must not wait for it.
const LazyApp = lazy(() => import('../App'));
function App(props: ComponentProps<typeof LazyApp>) {
  return <Suspense fallback={<Frame><p role="status">Memuat aplikasi…</p></Frame>}><LazyApp {...props} /></Suspense>;
}

/** Server mode by default. Demo (local data) only with VITE_ENABLE_ROLE_TESTING=true in dev. */
export default function AuthGate() {
  if (isRoleTestMode()) return <App />;
  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [roles, setRoles] = useState<Array<WorkflowRole | 'Pimpinan'>>([]);
  const [role, setRole] = useState<WorkflowRole | 'Pimpinan' | null>(null);
  const [loading, setLoading] = useState(!!supabase);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(current => preserveSessionForSameUser(current, next));
    });
    const invalid = () => { setIdentity(null); setSession(null); setError('Sesi telah berakhir. Silakan masuk kembali.'); void supabase!.auth.signOut({ scope: 'local' }); };
    window.addEventListener('jala-session-invalid', invalid);
    return () => { data.subscription.unsubscribe(); window.removeEventListener('jala-session-invalid', invalid); };
  }, []);
  useEffect(() => {
    if (!session) { setIdentity(null); setRole(null); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiRequest<{ data: Identity }>('/me', { signal: controller.signal })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const allowed = assignedRoles(data, session.user.id);
        setIdentity(data); setRoles(allowed);
        setRole(current => roleForSession(current, allowed));
      })
      .catch(e => { if (!controller.signal.aborted) { setIdentity(null); setError(e.message); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [session, retry]);
  async function signOut() {
    setIdentity(null); setRole(null); setSession(null); setError('');
    const result = await supabase?.auth.signOut({ scope: 'local' });
    if (result?.error) setError('Gagal mengakhiri sesi. Coba keluar sekali lagi.');
  }
  if (loading) return <Frame><p role="status">Memeriksa sesi dan peran akun…</p></Frame>;
  if (!session) return <RoleEntryScreen adapter={supabaseAuth} notice={authConfigurationError || error} />;
  if (!identity) return <Frame><p role="alert">{error || 'Profil belum dapat dimuat.'}</p><button onClick={() => setRetry(x => x + 1)}>Coba lagi</button><button onClick={() => void signOut()}>Keluar</button></Frame>;
  if (!role) return <Frame><h1>Pilih peran akun</h1><p>{identity.email}</p>{roles.map(value => <button key={value} onClick={() => setRole(value)}>{value}</button>)}<button onClick={() => void signOut()}>Keluar</button></Frame>;
  // shortcut: Dira UI has no Pimpinan workspace yet.
  if (role === 'Pimpinan') return <Frame><h1>Pimpinan · {identity.username}</h1><p>Tampilan Pimpinan belum tersedia.</p><button onClick={() => void signOut()}>Keluar</button></Frame>;
  return <App key={`${identity.auth_user_id}:${role}`} authenticatedRole={role} onSignOut={() => void signOut()} />;
}

function Frame({ children }: { children: ReactNode }) {
  return <main className="auth-screen"><section className="auth-card"><div className="auth-brand">JALA <b>MUTU</b></div>{children}</section></main>;
}

// Dira's login form signs in through Supabase Auth; /api/me then sets the role.
const supabaseAuth: AuthAdapter = {
  available: !!supabase && !authConfigurationError,
  async signIn({ username, password }) {
    let result;
    try { result = await supabase!.auth.signInWithPassword({ email: username, password }); }
    catch { throw new Error('Layanan login tidak dapat dihubungi. Coba lagi.'); }
    const { error } = result;
    if (error) throw new Error(error.code === 'invalid_credentials' ? 'Email atau password salah.' : error.code === 'email_not_confirmed' ? 'Email akun belum dikonfirmasi.' : 'Login gagal. Periksa koneksi dan data akun, lalu coba lagi.');
  },
  async signOut() { await supabase?.auth.signOut({ scope: 'local' }); },
};

// Who is signed in. Replaces boot() in index.html: restores a saved session, handles preview mode, and drops back to sign-in on sign-out.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { errorText, loadMe, signIn as doSignIn } from '@/auth/auth';
import { asFromLocation, clearHash, previewFromLocation, sampleRequestsFromLocation } from '@/lib/links';
import { log } from '@/lib/log';
import { createMockClient, type PreviewRole } from '@/lib/mockClient';
import { getClient, setClient } from '@/lib/supabase';
import type { Gym, Me } from '@/data/types';

type Status = 'loading' | 'out' | 'in';
interface SessionApi {
  status: Status; me: Me | null; preview: PreviewRole | null;
  signIn: (phone: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  startPreview: (role: PreviewRole) => Promise<void>;
  updateGym: (patch: Partial<Gym>) => void;   // after the owner saves the gym's details, so every screen shows them without a reload
  bootError: string | null;
}
const Ctx = createContext<SessionApi | null>(null);
export const useSession = (): SessionApi => { const c = useContext(Ctx); if (!c) throw new Error('useSession needs a SessionProvider'); return c; };

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [preview, setPreview] = useState<PreviewRole | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  /**
   * @step Load who signed in  @layer client
   * Asks the server who this is and which gym they belong to. If that fails the app stays signed out and shows why; the reason is returned (null when it worked).
   */
  const boot = useCallback(async (): Promise<string | null> => {
    try {
      const m = await loadMe();
      setMe(m); setStatus(m ? 'in' : 'out'); setBootError(null);   // @calls Gate
      return null;
    } catch (e) { const why = errorText(e); setMe(null); setStatus('out'); setBootError(why); qc.clear(); log.clearUser(); return why; }   // @outcome error Stay signed out and show the problem  @when the server could not be reached or refused
  }, [qc]);

  const startPreview = useCallback(async (role: PreviewRole) => {
    log.event('preview.started', { role });
    setClient(createMockClient(role, { requests: sampleRequestsFromLocation() })); setPreview(role); await boot();
  }, [boot]);

  useEffect(() => {
    let off = false;
    (async () => {
      const role = previewFromLocation();
      if (role) { if (!off) await startPreview(role); return; }
      // a "sign in as ..." link starts a fresh sign-in, even if someone else was signed in on this device
      if (asFromLocation()) { const { data: { session } } = await getClient().auth.getSession(); if (session) await getClient().auth.signOut({ scope: 'local' }); }
      if (!off) await boot();
    })();
    const { data: { subscription } } = getClient().auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { setMe(null); setStatus('out'); qc.clear(); log.event('session.signed_out'); log.clearUser(); } });
    return () => { off = true; subscription.unsubscribe(); };
  }, [boot, startPreview, qc]);

  /**
   * @step Start the sign-in  @layer client
   * Signs in with the server, then loads who the person is (their profile and gym) so the app can open. If loading fails (for example the owner switched the login off) it throws the reason, so the sign-in screen shows it and lets them try again.
   */
  const signIn = useCallback(async (phone: string, password: string) => {
    await doSignIn(phone, password);
    const why = await boot();
    if (why) throw new Error(why);   // @outcome error Show why and let them try again  @when loading who they are failed
  }, [boot]);

  const signOut = useCallback(async () => {
    if (preview) { setClient(null); setPreview(null); clearHash(); setMe(null); setStatus('out'); qc.clear(); return; }
    await getClient().auth.signOut(); // the SIGNED_OUT event above resets the screen
  }, [preview, qc]);

  const updateGym = useCallback((patch: Partial<Gym>) => setMe((m) => (m ? { ...m, gym: { ...m.gym, ...patch } } : m)), []);

  const api = useMemo(() => ({ status, me, preview, signIn, signOut, startPreview, updateGym, bootError }), [status, me, preview, signIn, signOut, startPreview, updateGym, bootError]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

import type { Session } from '@supabase/supabase-js';
import { makeRedirectUri } from 'expo-auth-session';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { configured, supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

/**
 * Where Supabase sends the user back to after sign-in.
 *
 * Supabase refuses to redirect to home-network addresses (192.168.x.x, 10.x.x.x), so in Expo Go we use a fixed
 * exp://localhost address instead. The sign-in browser on iPhone captures the return by its exp:// scheme and
 * never loads the host, so it still lands back in the app. In a real build it is direk://auth-callback.
 */
export const redirectUri = () =>
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient
    ? 'exp://localhost:8081/--/auth-callback'
    : makeRedirectUri({ scheme: 'direk', path: 'auth-callback' });

type Auth = {
  session: Session | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const Ctx = createContext<Auth | null>(null);

function params(url: string): Record<string, string> {
  // Supabase puts the result in the query (?code=...) for PKCE, or the fragment (#access_token=...).
  const out: Record<string, string> = {};
  const [beforeHash, hash = ''] = url.split('#');
  const query = beforeHash.split('?')[1] ?? '';
  for (const part of [query, hash]) {
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const [k, v = ''] = pair.split('=');
      out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    }
  }
  return out;
}

let lastHandled = '';

/** Turns a sign-in redirect URL into a session. Safe to call twice with the same URL. */
export async function handleAuthUrl(url: string | null | undefined) {
  if (!url || url === lastHandled) return;
  const p = params(url);
  if (!p.code && !p.access_token && !p.error && !p.error_description) return;
  lastHandled = url;
  if (p.error || p.error_description) throw new Error(p.error_description || p.error);
  if (p.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(p.code);
    if (error) throw error;
  } else if (p.access_token && p.refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
    if (error) throw error;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(configured);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive.current) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    // Magic links open the app with a URL: pick it up whether the app was closed or already running.
    Linking.getInitialURL().then(u => handleAuthUrl(u).catch(() => {}));
    const link = Linking.addEventListener('url', e => { handleAuthUrl(e.url).catch(() => {}); });
    return () => { alive.current = false; sub.subscription.unsubscribe(); link.remove(); };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const redirectTo = redirectUri();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data.url) throw error ?? new Error('Could not start Google sign-in.');
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (res.type === 'success') await handleAuthUrl(res.url);
    else if (res.type === 'cancel' || res.type === 'dismiss') return;
  }, []);

  const signInWithEmail = useCallback(async (email: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(), options: { emailRedirectTo: redirectUri(), shouldCreateUser: true },
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => { await supabase.auth.signOut(); }, []);

  const value = useMemo(() => ({ session, loading, signInWithGoogle, signInWithEmail, signOut }),
    [session, loading, signInWithGoogle, signInWithEmail, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

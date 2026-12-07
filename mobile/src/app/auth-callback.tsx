import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { C } from '../lib/theme';
import { useAuth } from '../lib/auth';

/** Landing route for magic links and OAuth redirects. The URL itself is handled in lib/auth.tsx. */
export default function AuthCallback() {
  const { session, loading } = useAuth();
  useEffect(() => {
    if (!loading) router.replace(session ? '/' : '/sign-in');
  }, [session, loading]);
  return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={C.acc} /></View>;
}

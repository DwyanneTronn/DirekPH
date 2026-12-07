import { Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import { InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold } from '@expo-google-fonts/instrument-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SetupNeeded } from '../components/SetupNeeded';
import { AuthProvider, useAuth } from '../lib/auth';
import { configured } from '../lib/supabase';
import { C } from '../lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Routes() {
  const { session, loading } = useAuth();
  useEffect(() => { if (!loading) SplashScreen.hideAsync().catch(() => {}); }, [loading]);
  if (loading) return null;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right' }}>
      {/* Signed out: only onboarding and sign-in exist. Signed in: only the app. */}
      <Stack.Protected guard={!session}>
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="index" />
        <Stack.Screen name="new" options={{ gestureEnabled: false }} />
        <Stack.Screen name="processing/[id]" options={{ gestureEnabled: false }} />
        <Stack.Screen name="result/[id]" />
        <Stack.Screen name="profile" />
      </Stack.Protected>
      <Stack.Screen name="auth-callback" />
    </Stack>
  );
}

export default function Root() {
  const [fontsReady] = useFonts({
    Fraunces_600SemiBold, Fraunces_700Bold,
    InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, InstrumentSans_700Bold,
  });
  if (!fontsReady) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {configured ? <AuthProvider><Routes /></AuthProvider> : <SetupNeeded />}
    </SafeAreaProvider>
  );
}

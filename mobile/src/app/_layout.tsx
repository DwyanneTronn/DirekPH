import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { C } from '../components/ui';
import { StoreProvider } from '../lib/store';

export default function Root() {
  return (
    <StoreProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" options={{ presentation: 'modal', headerShown: true, title: 'Settings',
          headerStyle: { backgroundColor: C.card }, headerTintColor: C.ink }} />
      </Stack>
    </StoreProvider>
  );
}

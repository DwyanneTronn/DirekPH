import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useStore } from '../lib/store';
import { C } from './ui';

/** Top-of-screen strip: connection problems, demo mode, reels left, and a way to Settings. */
export function Conn() {
  const { status, error } = useStore();
  const bad = !!error;
  const text = bad ? error
    : !status ? 'Connecting…'
    : `${status.mock ? 'Demo answers' : 'Live Grok'} · ${status.reels_limit - status.reels_used} reels left this month`;
  return (
    <Pressable onPress={() => router.push('/settings')} accessibilityRole="button"
      style={{ backgroundColor: bad ? '#3a1d22' : C.deep, borderColor: bad ? C.hot : C.line, borderWidth: 1, borderRadius: 12,
        padding: 10, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: bad ? C.hot : status?.mock ? C.acc : C.ok }} />
      <Text style={{ color: bad ? '#ffd0d2' : C.dim, fontSize: 13, flex: 1 }}>{text}</Text>
      <Text style={{ color: C.acc, fontSize: 13, fontWeight: '700' }}>Settings</Text>
    </Pressable>
  );
}

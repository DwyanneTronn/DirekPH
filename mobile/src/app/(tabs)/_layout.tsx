import Ionicons from '@expo/vector-icons/Ionicons';
import { ColorValue } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { C } from '../../components/ui';

const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: ColorValue; size: number }) =>
  <Ionicons name={name} color={color as string} size={size} />;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: C.acc,
      tabBarInactiveTintColor: C.dim,
      tabBarStyle: { backgroundColor: C.card, borderTopColor: C.ink, borderTopWidth: 1.5 },
      sceneStyle: { backgroundColor: C.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Style', tabBarIcon: icon('color-palette-outline') }} />
      <Tabs.Screen name="trends" options={{ title: 'Uso', tabBarIcon: icon('trending-up-outline') }} />
      <Tabs.Screen name="sponsor" options={{ title: 'Sponsor', tabBarIcon: icon('briefcase-outline') }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan', tabBarIcon: icon('chatbubbles-outline') }} />
      <Tabs.Screen name="edit" options={{ title: 'Edit', tabBarIcon: icon('film-outline') }} />
    </Tabs>
  );
}

import { Text, View } from 'react-native';
import { C, Card, F, H, P, RecDot, Screen } from './ui';

/** Shown instead of the app when the Supabase keys are missing, so it never crashes with a red screen. */
export function SetupNeeded() {
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <RecDot /><Text style={{ fontFamily: F.display, fontSize: 28, color: C.ink }}>Direk</Text>
      </View>
      <Card>
        <H>Almost there: connect Supabase</H>
        <P>This build doesn't have its Supabase keys yet, so sign-in can't start.</P>
        <P dim>1. Copy <Text style={{ fontFamily: F.sansBold }}>mobile/.env.example</Text> to <Text style={{ fontFamily: F.sansBold }}>mobile/.env</Text></P>
        <P dim>2. Fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY</P>
        <P dim>3. Restart with <Text style={{ fontFamily: F.sansBold }}>npx expo start -c</Text></P>
        <P dim>The full steps, including Google sign-in, are in SETUP.md.</P>
      </Card>
    </Screen>
  );
}

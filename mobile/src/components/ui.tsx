import { ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Brand kit "Kape't Gatas" (same colours as the website): cream paper, walnut ink, terracotta actions.
export const C = {
  bg: '#f3ecdf', card: '#fbf7ef', deep: '#efe5d3', line: '#ddd0b9', ink: '#2a241d', dim: '#6f6455',
  acc: '#b04c2f', hot: '#9c3f25', ok: '#4f6b3a',
  amber: '#e3b04b', sky: '#a9c6dd', sage: '#a3b18a', paper: '#fbf7ef',
};
const SERIF = Platform.select({ ios: 'Georgia-Bold', default: 'serif' });
const HARD = { shadowColor: C.ink, shadowOffset: { width: 3, height: 3 }, shadowOpacity: 1, shadowRadius: 0, elevation: 3 } as const;

export function Screen({ children, title, sub }: { children: ReactNode; title: string; sub?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: 48 }}>
      <Text style={s.title}>{title}</Text>
      {sub ? <Text style={s.lead}>{sub}</Text> : null}
      {children}
    </ScrollView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H({ children }: { children: ReactNode }) {
  return <Text style={s.h}>{children}</Text>;
}

export function P({ children, dim, style }: { children: ReactNode; dim?: boolean; style?: any }) {
  return <Text style={[s.p, dim && { color: C.dim, fontSize: 14 }, style]}>{children}</Text>;
}

export function Button({ title, onPress, busy, ghost, disabled }: { title: string; onPress: () => void; busy?: boolean | string; ghost?: boolean; disabled?: boolean }) {
  const off = !!busy || disabled;
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button"
      style={({ pressed }) => [s.btn, ghost && s.ghost, (pressed || off) && { opacity: 0.6 }]}>
      {busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator color={ghost ? C.ink : C.paper} />
          {typeof busy === 'string' ? <Text style={[s.btnT, ghost && { color: C.ink }]}>{busy}</Text> : null}
        </View>
      ) : <Text style={[s.btnT, ghost && { color: C.ink, fontWeight: '600' }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  return (
    <View style={{ marginTop: 10 }}>
      {props.label ? <Text style={s.label}>{props.label}</Text> : null}
      <TextInput placeholderTextColor="#9a8f7d" {...props} style={[s.input, props.multiline && { minHeight: 110, textAlignVertical: 'top' }, props.style]} />
    </View>
  );
}

export function Chip({ children, onPress, on }: { children: ReactNode; onPress?: () => void; on?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected: !!on } : undefined} style={[s.chip, on && { backgroundColor: C.amber, borderColor: C.ink }]}>
      <Text style={{ color: C.ink, fontSize: 13, fontWeight: on ? '700' : '400' }}>{children}</Text>
    </Pressable>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }, style]}>{children}</View>;
}

export function Err({ text }: { text?: string | null }) {
  return text ? <Text style={s.err}>{text}</Text> : null;
}

export function Bullets({ items }: { items?: string[] }) {
  return <View style={{ marginBottom: 8 }}>{(items || []).map((x, i) => <P key={i}>{'•  ' + x}</P>)}</View>;
}

export const s = StyleSheet.create({
  title: { color: C.ink, fontFamily: SERIF, fontSize: 32, fontWeight: '700', letterSpacing: -0.5, marginBottom: 4 },
  lead: { color: C.dim, fontSize: 15, marginBottom: 14, lineHeight: 21 },
  card: { backgroundColor: C.card, borderColor: C.ink, borderWidth: 1.5, borderRadius: 16, padding: 16, marginBottom: 14, ...HARD },
  h: { color: C.ink, fontFamily: SERIF, fontSize: 18, fontWeight: '700', marginBottom: 6 },
  p: { color: C.ink, fontSize: 15, lineHeight: 21, marginBottom: 4 },
  btn: { backgroundColor: C.acc, borderColor: C.ink, borderWidth: 1.5, minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 12, paddingHorizontal: 16, ...HARD },
  ghost: { backgroundColor: C.card, shadowOpacity: 0, elevation: 0 },
  btnT: { color: C.paper, fontSize: 16, fontWeight: '800' },
  label: { color: C.dim, fontSize: 13, marginBottom: 4 },
  input: { backgroundColor: C.paper, color: C.ink, borderColor: C.ink, borderWidth: 1.5, borderRadius: 12, padding: 12, fontSize: 16 },
  chip: { backgroundColor: C.deep, borderColor: C.line, borderWidth: 1.5, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6 },
  err: { color: C.hot, marginTop: 10, fontSize: 14 },
  score: { color: C.acc, fontWeight: '800' },
});

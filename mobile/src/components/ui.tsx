import * as Haptics from 'expo-haptics';
import { ReactNode, useEffect } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, HARD, RADIUS } from '../lib/theme';

export { C, F };

export function Screen({ children, title, sub, scroll = true, right }: { children: ReactNode; title?: string; sub?: string; scroll?: boolean; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const head = title ? (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{title}</Text>
        {sub ? <Text style={s.lead}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  ) : null;
  if (!scroll) {
    return <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 12, paddingHorizontal: 16 }}>{head}{children}</View>;
  }
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40 }}>
      {head}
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

export const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
export const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

type BtnProps = { title: string; onPress: () => void; busy?: boolean | string; ghost?: boolean; amber?: boolean; disabled?: boolean; style?: ViewStyle };

export function Button({ title, onPress, busy, ghost, amber, disabled, style }: BtnProps) {
  const off = !!busy || disabled;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} disabled={off} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [s.btn, ghost && s.ghost, amber && s.amber, off && { opacity: 0.55 },
        pressed && { transform: [{ translateX: 2 }, { translateY: 2 }], shadowOpacity: 0 }, style]}>
      {busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator color={ghost || amber ? C.ink : C.paper} />
          {typeof busy === 'string' ? <Text style={[s.btnT, (ghost || amber) && { color: C.ink }]}>{busy}</Text> : null}
        </View>
      ) : <Text style={[s.btnT, (ghost || amber) && { color: C.ink }]}>{title}</Text>}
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

export function Chip({ children, onPress, on, tone }: { children: ReactNode; onPress?: () => void; on?: boolean; tone?: 'ok' | 'warn' | 'bad' | 'info' }) {
  const bg = on ? C.amber : tone === 'ok' ? C.sage : tone === 'warn' ? C.amber : tone === 'bad' ? '#f6dcd3' : tone === 'info' ? C.sky : C.deep;
  return (
    <Pressable onPress={onPress ? () => { tap(); onPress(); } : undefined} disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined} accessibilityState={onPress ? { selected: !!on } : undefined}
      style={[s.chip, { backgroundColor: bg, borderColor: on || tone ? C.ink : C.line }]}>
      <Text style={{ color: tone === 'bad' ? C.hot : C.ink, fontSize: 13, fontFamily: on ? F.sansBold : F.sansMed }}>{children}</Text>
    </Pressable>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }, style]}>{children}</View>;
}

export function Err({ text }: { text?: string | null }) {
  return text ? <Text style={s.err} accessibilityRole="alert">{text}</Text> : null;
}

export function Bullets({ items }: { items?: string[] }) {
  return <View style={{ marginBottom: 8 }}>{(items || []).map((x, i) => <P key={i}>{'•  ' + x}</P>)}</View>;
}

/** Blinking REC dot, the brand's recording light. */
export function RecDot({ size = 10 }: { size?: number }) {
  const o = useSharedValue(1);
  useEffect(() => { o.value = withRepeat(withSequence(withTiming(0.2, { duration: 600 }), withTiming(1, { duration: 600 })), -1); }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width: size, height: size, borderRadius: size, backgroundColor: C.acc }, st]} />;
}

/** Placeholder block while data loads. */
export function Skeleton({ style }: { style?: ViewStyle }) {
  const o = useSharedValue(0.5);
  useEffect(() => { o.value = withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.5, { duration: 700 })), -1); }, [o]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ backgroundColor: C.deep, borderRadius: 14 }, style, st]} />;
}

/** Four-step film strip: sprocket holes top and bottom, current frame filled. */
export function FilmStrip({ steps, index }: { steps: string[]; index: number }) {
  return (
    <View style={s.strip} accessibilityLabel={`Step ${index + 1} of ${steps.length}: ${steps[index]}`}>
      <View style={s.holes}>{Array.from({ length: 24 }, (_, i) => <View key={i} style={s.hole} />)}</View>
      <View style={{ flexDirection: 'row', gap: 4, paddingVertical: 4 }}>
        {steps.map((t, i) => (
          <View key={t} style={[s.frame, i < index && { backgroundColor: C.sage }, i === index && { backgroundColor: C.amber }]}>
            <Text style={[s.frameT, i === index && { fontFamily: F.sansBold }]}>{i + 1}  {t}</Text>
          </View>
        ))}
      </View>
      <View style={s.holes}>{Array.from({ length: 24 }, (_, i) => <View key={i} style={s.hole} />)}</View>
    </View>
  );
}

/** Rotating film reel for the processing screen. */
export function FilmReel({ size = 96 }: { size?: number }) {
  const r = useSharedValue(0);
  useEffect(() => { r.value = withRepeat(withTiming(360, { duration: 3200, easing: Easing.linear }), -1); }, [r]);
  const st = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value}deg` }] }));
  const hole = size * 0.2;
  return (
    <Animated.View style={[{ width: size, height: size, borderRadius: size, borderWidth: 3, borderColor: C.ink, backgroundColor: C.amber, alignItems: 'center', justifyContent: 'center' }, st]}>
      {[0, 60, 120, 180, 240, 300].map(a => (
        <View key={a} style={{ position: 'absolute', width: hole, height: hole, borderRadius: hole, backgroundColor: C.bg, borderWidth: 2, borderColor: C.ink,
          transform: [{ rotate: `${a}deg` }, { translateY: -size * 0.28 }] }} />
      ))}
      <View style={{ width: hole * 0.9, height: hole * 0.9, borderRadius: hole, backgroundColor: C.ink }} />
    </Animated.View>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const w = useSharedValue(0);
  useEffect(() => { w.value = withTiming(Math.max(0, Math.min(100, value)), { duration: 500 }); }, [value, w]);
  const st = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return (
    <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }}>
      <Animated.View style={[{ height: '100%', backgroundColor: C.acc }, st]} />
    </View>
  );
}

export const s = StyleSheet.create({
  title: { color: C.ink, fontFamily: F.display, fontSize: 32, letterSpacing: -0.5, marginBottom: 4 },
  lead: { color: C.dim, fontFamily: F.sans, fontSize: 15, marginBottom: 14, lineHeight: 21 },
  card: { backgroundColor: C.card, borderColor: C.ink, borderWidth: 1.5, borderRadius: RADIUS, padding: 16, marginBottom: 14, ...HARD },
  h: { color: C.ink, fontFamily: F.displaySemi, fontSize: 18, marginBottom: 6 },
  p: { color: C.ink, fontFamily: F.sans, fontSize: 15, lineHeight: 21, marginBottom: 4 },
  btn: { backgroundColor: C.acc, borderColor: C.ink, borderWidth: 1.5, minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 12, paddingHorizontal: 18, ...HARD },
  ghost: { backgroundColor: C.card },
  amber: { backgroundColor: C.amber },
  btnT: { color: C.paper, fontFamily: F.sansBold, fontSize: 16 },
  label: { color: C.dim, fontFamily: F.sansMed, fontSize: 13, marginBottom: 4 },
  input: { backgroundColor: C.paper, color: C.ink, borderColor: C.ink, borderWidth: 1.5, borderRadius: 14, padding: 12, fontSize: 16, fontFamily: F.sans },
  chip: { borderWidth: 1.5, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7 },
  err: { color: C.hot, fontFamily: F.sansMed, marginTop: 10, fontSize: 14 },
  strip: { backgroundColor: C.ink, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 3, marginBottom: 16 },
  holes: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
  hole: { width: 7, height: 4, borderRadius: 1.5, backgroundColor: C.bg },
  frame: { flex: 1, backgroundColor: C.deep, borderRadius: 4, paddingVertical: 7, alignItems: 'center' },
  frameT: { color: C.ink, fontFamily: F.sansMed, fontSize: 11 },
  bar: { height: 12, borderRadius: 8, backgroundColor: C.deep, borderWidth: 1.5, borderColor: C.ink, overflow: 'hidden' },
});

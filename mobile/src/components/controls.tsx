import Slider from '@react-native-community/slider';
import { ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { applyCasing, BrandCfg, isHex, needsCheck } from '../lib/brandLogic';
import { FONT_NAME } from '../lib/fonts';
import { C, F } from '../lib/theme';
import { Chip, Field, Row, tap } from './ui';
import { PhoneFrame } from './PhoneFrame';

export const SWATCHES = ['#FFFFFF', '#FFE14D', '#FFB703', '#FF5D5D', '#FF8FB1', '#6EE7A8', '#5CC8FF', '#111111'];

/** A labelled setting. Low-confidence AI guesses get a "Check this" tag; tapping it shows why the AI chose that. */
export function Setting({ label, path, cfg, children }: { label: string; path?: string; cfg?: BrandCfg; children: ReactNode }) {
  const [why, setWhy] = useState(false);
  const flagged = !!(path && cfg && needsCheck(cfg, path));
  const evidence = path && cfg ? cfg.evidence[path] : undefined;
  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontFamily: F.sansBold, fontSize: 13, color: C.ink, letterSpacing: 0.3 }}>{label}</Text>
        {flagged ? (
          <Pressable onPress={() => { tap(); setWhy(w => !w); }} accessibilityRole="button" accessibilityLabel={`Check ${label}`}
            style={{ backgroundColor: '#f6dcd3', borderColor: C.hot, borderWidth: 1, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ fontFamily: F.sansBold, fontSize: 11, color: C.hot }}>Check this</Text>
          </Pressable>
        ) : null}
        {!flagged && evidence && path && (cfg?.confidence[path] ?? 0) >= 0.9 && evidence.startsWith('Measured') ? (
          <Pressable onPress={() => { tap(); setWhy(w => !w); }} accessibilityLabel={`Why ${label}`}>
            <Text style={{ fontFamily: F.sansMed, fontSize: 11, color: C.ok }}>✓ measured</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ marginTop: 6 }}>{children}</View>
      {why && evidence ? <Text style={{ fontFamily: F.sans, fontSize: 12, color: C.dim, marginTop: 6 }}>{evidence}</Text> : null}
    </View>
  );
}

export function Choice<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return <Row>{options.map(o => <Chip key={o} on={value === o} onPress={() => onChange(o)}>{o}</Chip>)}</Row>;
}

export function Slide({ value, min, max, step, onChange, format }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Slider style={{ flex: 1, height: 36 }} value={value} minimumValue={min} maximumValue={max} step={step} onValueChange={onChange}
        minimumTrackTintColor={C.acc} maximumTrackTintColor={C.line} thumbTintColor={C.ink} />
      <Text style={{ fontFamily: F.sansBold, color: C.ink, minWidth: 54, textAlign: 'right' }}>{format ? format(value) : String(value)}</Text>
    </View>
  );
}

export function Stepper({ value, min, max, onChange }: { value: number; min: number; max: number; onChange: (v: number) => void }) {
  const btn = (label: string, d: number, off: boolean) => (
    <Pressable onPress={() => { tap(); onChange(Math.min(max, Math.max(min, value + d))); }} disabled={off} accessibilityLabel={label}
      style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, opacity: off ? 0.4 : 1 }}>
      <Text style={{ fontSize: 22, color: C.ink, fontFamily: F.sansBold }}>{d > 0 ? '+' : '–'}</Text>
    </Pressable>
  );
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>{btn('Less', -1, value <= min)}<Text style={{ fontFamily: F.sansBold, fontSize: 18, color: C.ink, minWidth: 24, textAlign: 'center' }}>{value}</Text>{btn('More', 1, value >= max)}</View>;
}

export function ColorPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [text, setText] = useState('');
  return (
    <View>
      <Row>
        {SWATCHES.map(c => (
          <Pressable key={c} onPress={() => { tap(); onChange(c); }} accessibilityLabel={`Colour ${c}`} accessibilityState={{ selected: value.toUpperCase() === c }}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: value.toUpperCase() === c ? 4 : 1.5, borderColor: value.toUpperCase() === c ? C.acc : C.ink }} />
        ))}
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: value, borderWidth: 1.5, borderColor: C.ink }} accessibilityLabel="Current colour" />
      </Row>
      <Field value={text} onChangeText={t => { setText(t); const v = t.startsWith('#') ? t : `#${t}`; if (isHex(v)) onChange(v.toUpperCase()); }}
        placeholder={`Hex, now ${value}`} autoCapitalize="characters" maxLength={7} />
    </View>
  );
}

/** Font picker: every name is drawn in its own font. */
export function FontPick({ value, options, onChange }: { value: string; options: readonly string[]; onChange: (f: any) => void }) {
  return (
    <Row>
      {options.map(f => (
        <Pressable key={f} onPress={() => { tap(); onChange(f); }} accessibilityState={{ selected: value === f }} accessibilityLabel={`Font ${f}`}
          style={{ borderWidth: value === f ? 2.5 : 1.5, borderColor: value === f ? C.acc : C.ink, backgroundColor: value === f ? C.amber : C.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text style={{ fontFamily: (FONT_NAME as any)[f], fontSize: 18, color: C.ink }}>{f}</Text>
        </Pressable>
      ))}
    </Row>
  );
}

/** A caption drawn like the final render: chosen font, casing, colours, outline, position. */
export function CaptionText({ text, cfg, hook, scale = 0.2 }: { text: string; cfg: BrandCfg; hook?: boolean; scale?: number }) {
  const c = cfg.captions;
  const size = c.size * (hook ? 1.25 : 1) * scale;
  const color = hook ? c.highlight_color : c.color;
  const shadow = c.outline ? { textShadowColor: '#000', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: Math.max(2, size * 0.12) } :
    c.shadow ? { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 1, height: 2 }, textShadowRadius: 2 } : {};
  return (
    <Text style={[{ fontFamily: FONT_NAME[c.font_family], fontSize: size, color, textAlign: 'center', paddingHorizontal: 6, lineHeight: size * 1.18 },
      c.box ? { backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: size * 0.3, overflow: 'hidden' } : null, shadow]}>
      {applyCasing(text, c.casing)}
    </Text>
  );
}

/** Live caption sample over a sample frame, at the profile's position. */
export function SampleFrame({ cfg, width = 150 }: { cfg: BrandCfg; width?: number }) {
  const justify = cfg.captions.position === 'top' ? 'flex-start' : cfg.captions.position === 'lower-third' ? 'flex-end' : 'center';
  const sc = width / 1080;
  return (
    <PhoneFrame width={width}>
      <View style={{ flex: 1, backgroundColor: C.sky, justifyContent: justify, alignItems: 'center', paddingTop: width * 0.2, paddingBottom: width * 0.3 }}>
        <CaptionText text={cfg.captions.emoji_use === 'none' ? 'Nice drive' : 'Nice drive ⛳'} cfg={cfg} scale={sc * 1.0} />
        <View style={{ height: width * 0.06 }} />
        <CaptionText text="Opening line" cfg={cfg} hook scale={sc * 0.8} />
      </View>
    </PhoneFrame>
  );
}

/** Pacing meter: 0.5s (frantic) to 5s+ (slow). */
export function PacingMeter({ sec }: { sec: number }) {
  const pct = Math.max(0.04, Math.min(1, 1 - (Math.min(sec, 5) - 0.5) / 4.5));
  const label = sec < 1.2 ? 'Very fast' : sec < 2 ? 'Fast' : sec < 3 ? 'Medium' : 'Slow';
  return (
    <View>
      <View style={{ height: 14, borderRadius: 7, backgroundColor: C.deep, borderWidth: 1.5, borderColor: C.ink, overflow: 'hidden' }}>
        <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: C.acc }} />
      </View>
      <Text style={{ fontFamily: F.sansMed, color: C.dim, fontSize: 12, marginTop: 4 }}>{label} · a new shot every {sec.toFixed(1)}s</Text>
    </View>
  );
}

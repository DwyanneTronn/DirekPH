import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SampleFrame } from '../../components/controls';
import { Button, C, Card, Chip, Err, F, P, Row, Screen, Skeleton, tap } from '../../components/ui';
import { BrandProfile, listProfiles } from '../../lib/brand';
import { friendlyError } from '../../lib/data';

const SOURCE: Record<string, string> = { preset: 'Preset', videos: 'From my videos', words: 'From my words', social: 'From my account', manual: 'Made by hand' };

export default function Styles() {
  const [items, setItems] = useState<BrandProfile[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useFocusEffect(useCallback(() => { listProfiles().then(setItems).catch(e => setErr(friendlyError(e))); }, []));
  const mine = (items ?? []).filter(p => p.user_id);
  const presets = (items ?? []).filter(p => !p.user_id);

  const card = (p: BrandProfile) => (
    <Pressable key={p.id} onPress={() => { tap(); router.push(`/styles/${p.id}`); }} accessibilityRole="button" accessibilityLabel={`Open ${p.name}`}
      style={{ flexDirection: 'row', gap: 14, backgroundColor: C.card, borderColor: C.ink, borderWidth: 1.5, borderRadius: 18, padding: 12, marginBottom: 12 }}>
      <SampleFrame cfg={p.config} width={74} />
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text style={{ fontFamily: F.displaySemi, fontSize: 19, color: C.ink }}>{p.name}</Text>
        <Text style={{ fontFamily: F.sans, color: C.dim, fontSize: 13, marginTop: 2 }}>
          {p.config.captions.font_family}, {p.config.pacing.avg_shot_sec.toFixed(1)}s shots, {p.config.music.mood} music
        </Text>
        <Row style={{ marginTop: 8 }}>
          <Chip>{SOURCE[p.source]}</Chip>
          {p.is_default ? <Chip tone="ok">Default</Chip> : null}
        </Row>
      </View>
    </Pressable>
  );

  return (
    <Screen title="Your style" sub="How Direk should caption, pace and color your videos."
      right={<Button title="Home" ghost onPress={() => router.replace('/')} style={{ marginTop: 0, minHeight: 40, paddingHorizontal: 14 }} />}>
      <Button title="Create a new style" onPress={() => router.push('/styles/new')} />
      <Err text={err} />
      {items === null ? <Skeleton style={{ height: 120, marginTop: 14 }} /> : (
        <View style={{ marginTop: 18 }}>
          {mine.length ? <><Text style={{ fontFamily: F.displaySemi, fontSize: 20, color: C.ink, marginBottom: 10 }}>My styles</Text>{mine.map(card)}</> : (
            <Card><P>You have no styles of your own yet. Upload a few of your videos and Direk will learn your look, or pick a preset below to start.</P></Card>
          )}
          {presets.length ? <><Text style={{ fontFamily: F.displaySemi, fontSize: 20, color: C.ink, marginVertical: 10 }}>Presets</Text>{presets.map(card)}</> : null}
        </View>
      )}
    </Screen>
  );
}

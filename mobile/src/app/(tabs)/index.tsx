import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Conn } from '../../components/Conn';
import { Button, C, Card, Chip, Err, H, P, Row, Screen, s } from '../../components/ui';
import { api, CaptionStyle, PickedVideo, Profile, upload } from '../../lib/api';
import { pickVideos } from '../../lib/pick';
import { useStore } from '../../lib/store';

const OPTIONS: { key: keyof CaptionStyle; label: string; values: string[] }[] = [
  { key: 'position', label: 'Position', values: ['top', 'center', 'bottom'] },
  { key: 'casing', label: 'Casing', values: ['lower', 'upper', 'sentence'] },
  { key: 'size', label: 'Size', values: ['small', 'medium', 'large'] },
  { key: 'highlight_color', label: 'Highlight', values: ['#FFD23F', '#00E0FF', '#FF5A5F', '#B6FF5C'] },
];

export default function StyleScreen() {
  const { status, refresh } = useStore();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [videos, setVideos] = useState<PickedVideo[]>([]);
  const [busy, setBusy] = useState<string | false>(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (status?.profile) setProfile(status.profile); }, [status?.profile]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setErr(null);
    try { await fn(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const analyse = () => run('Watching your videos…', async () => {
    if (!videos.length) throw new Error('Pick 3–5 of your past videos first, or use the sample style.');
    setProfile(await upload<Profile>('/api/style', videos, {}, f => setBusy(f < 1 ? `Uploading ${Math.round(f * 100)}%` : 'Watching your videos…')));
    await refresh();
  });

  const sample = () => run('Loading…', async () => { setProfile(await api<Profile>('/api/style/demo', { method: 'POST' })); await refresh(); });

  async function tweak(key: keyof CaptionStyle, value: string) {
    if (!profile) return;
    const next = { ...profile, caption_style: { ...profile.caption_style, [key]: value } };
    setProfile(next);
    try { await api('/api/style', { method: 'PUT', body: next }); refresh(); } catch (e: any) { setErr(e.message); }
  }

  const cs = profile?.caption_style || {};
  return (
    <Screen title="Direk" sub="ipa-Direk mo na. First, Direk learns your style from 3–5 of your past videos.">
      <Conn />
      <Card>
        <H>Learn your style</H>
        <Button ghost title={videos.length ? `${videos.length} video${videos.length > 1 ? 's' : ''} picked · change` : 'Pick past videos'}
          onPress={async () => setVideos(await pickVideos(6))} />
        <Button title="Analyse my style" onPress={analyse} busy={busy} />
        <Button ghost title="Skip: use a sample style" onPress={sample} disabled={!!busy} />
        <Err text={err} />
      </Card>
      {profile ? (
        <>
          <Card>
            <H>Your style</H>
            <P>{profile.summary}</P>
            {[
              ['Shot length', `~${profile.avg_shot_seconds}s per shot`],
              ['Hook', profile.hook_pattern],
              ['Music', profile.music_mood],
              ['Voice', profile.tone_of_voice],
              ['Language', `${Math.round((profile.language_mix?.english || 0) * 100)}% English · ${Math.round((profile.language_mix?.tagalog || 0) * 100)}% Tagalog`],
            ].map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <Text style={{ color: C.dim, width: 92, fontSize: 14 }}>{k}</Text>
                <Text style={{ color: C.ink, flex: 1, fontSize: 14 }}>{v}</Text>
              </View>
            ))}
            <Text style={[s.label, { marginTop: 12 }]}>Signature moves</Text>
            <Row>{(profile.signature_moves || []).map(x => <Chip key={x}>{x}</Chip>)}</Row>
            <Text style={[s.label, { marginTop: 10 }]}>Never</Text>
            <Row>{(profile.never_do || []).map(x => <Chip key={x}>{x}</Chip>)}</Row>
          </Card>
          <Card>
            <H>Tweak your captions</H>
            {OPTIONS.map(o => (
              <View key={o.key} style={{ marginTop: 8 }}>
                <Text style={s.label}>{o.label}</Text>
                <Row>{o.values.map(v => (
                  <Chip key={v} on={(cs[o.key] || '').toLowerCase() === v.toLowerCase()} onPress={() => tweak(o.key, v)}>
                    {v.startsWith('#') ? ({ '#FFD23F': 'yellow', '#00E0FF': 'cyan', '#FF5A5F': 'coral', '#B6FF5C': 'lime' } as any)[v] : v}
                  </Chip>
                ))}</Row>
              </View>
            ))}
            <P dim style={{ marginTop: 10 }}>Applies to your next reel.</P>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

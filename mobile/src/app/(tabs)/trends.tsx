import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Text } from 'react-native';
import { Conn } from '../../components/Conn';
import { Button, C, Card, Chip, Err, Field, H, P, Row, Screen, s } from '../../components/ui';
import { api, Trend } from '../../lib/api';
import { useStore } from '../../lib/store';

const SOURCE: Record<string, string> = {
  grok_live_search: 'Live from X and the web via Grok', grok_knowledge: "From Grok (live search didn't work this time)",
  pasted: 'From the trends you pasted', demo: 'Sample trends (demo answers)',
};

export default function Trends() {
  const { refresh } = useStore();
  const [niche, setNiche] = useState('food + day-in-the-life, Metro Manila');
  const [pasted, setPasted] = useState('');
  const [res, setRes] = useState<{ trends: Trend[]; source: string; citations: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function find() {
    setBusy(true); setErr(null);
    try { setRes(await api('/api/trends', { body: { niche, pasted } })); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function use(t: Trend) {
    try {
      await api('/api/context', { body: { trend: { title: t.remix_title, hook: t.remix_hook, how: t.how_to_make_it_yours } } });
      await refresh();
      router.push({ pathname: '/plan', params: { fresh: String(Date.now()) } });
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <Screen title="Uso ngayon" sub="Don't reinvent the wheel. See what's trending now, and how to do it your way.">
      <Conn />
      <Card>
        <Field label="Your niche" value={niche} onChangeText={setNiche} />
        <Field label="Or paste trends you saw (optional)" value={pasted} onChangeText={setPasted} multiline
          placeholder="that 'pov: main character' sound; ₱100 food challenges…" />
        <Button title="Find trends for me" onPress={find} busy={busy ? "Checking what's trending…" : false} />
        <Err text={err} />
      </Card>
      {res ? <P dim>{SOURCE[res.source] || res.source}</P> : null}
      {res?.trends?.map((t, i) => (
        <Card key={i}>
          <P dim>{t.name} · lasts {t.lifespan}</P>
          <H>{t.remix_title}</H>
          <P><Text style={{ fontWeight: '700' }}>Hook: </Text>“{t.remix_hook}”</P>
          <P>{t.how_to_make_it_yours}</P>
          <P dim>Why it's working: {t.why_its_working}</P>
          <Row style={{ marginTop: 6 }}>
            <Chip>relevance <Text style={s.score}>{t.relevance_score}/10</Text></Chip>
            <Chip>uniquely you <Text style={s.score}>{t.difference_score}/10</Text></Chip>
          </Row>
          <Button ghost title="Plan a video with this" onPress={() => use(t)} />
        </Card>
      ))}
      {res?.citations?.length ? (
        <Card>
          <H>Sources</H>
          {res.citations.slice(0, 8).map(c => (
            <Text key={c} style={{ color: C.acc, marginBottom: 6 }} onPress={() => Linking.openURL(c)} numberOfLines={1}>{c}</Text>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

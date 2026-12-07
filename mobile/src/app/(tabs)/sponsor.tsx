import { router } from 'expo-router';
import { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { Conn } from '../../components/Conn';
import { Bullets, Button, C, Card, Err, Field, H, P, Screen, s } from '../../components/ui';
import { api, Sponsor } from '../../lib/api';
import { useStore } from '../../lib/store';

export default function SponsorScreen() {
  const { refresh } = useStore();
  const [brief, setBrief] = useState('');
  const [res, setRes] = useState<Sponsor | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true); setErr(null);
    try { const r = await api<Sponsor>('/api/sponsor', { body: { brief } }); setRes(r); setReply(r.reply_to_brand); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  async function plan() {
    if (!res) return;
    try {
      await api('/api/context', { body: { sponsor: res.brand, sponsor_must_say: res.must_say, sponsor_idea: res.integration_ideas?.[0]?.idea } });
      await refresh();
      router.push({ pathname: '/plan', params: { fresh: String(Date.now()) } });
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <Screen title="Sponsor" sub="Paste a brand's brief or DM. Direk shows what they want, what's missing, and how to feature them without it feeling like an ad.">
      <Conn />
      <Card>
        <Field label="Brand message" value={brief} onChangeText={setBrief} multiline
          placeholder="Hi! We're Kape Kalye and we'd love you to try our new Ube Cold Foam. 1 TikTok + 3 IG stories, mention #KapeKalyePH…" />
        <Button title="Break it down" onPress={go} busy={busy ? 'Reading the brief…' : false} />
        <Err text={err} />
      </Card>
      {res ? (
        <>
          <Card>
            <H>{res.brand}  <Text style={s.score}>fit {res.fit_score}/10</Text></H>
            <P dim>{res.fit_reason}</P>
          </Card>
          <Card>
            <H>They want</H><Bullets items={res.deliverables} />
            <H>You must say</H><Bullets items={res.must_say} />
            <P dim>Disclosure: {res.disclosure_line}</P>
          </Card>
          <Card>
            <H>Before you say yes</H><Bullets items={res.red_flags} />
            <H>Ask them</H><Bullets items={res.questions_to_ask_brand} />
          </Card>
          <Card>
            <H>Ways to feature them that still feel like you</H>
            {res.integration_ideas?.map((x, i) => (
              <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: C.acc, paddingLeft: 10, marginVertical: 6 }}>
                <P style={{ fontWeight: '700' }}>{x.idea}</P>
                <P dim>{x.where_in_video} · feels like an ad: {x.feels_like_ad}/10</P>
              </View>
            ))}
          </Card>
          <Card>
            <H>Reply to the brand</H>
            <Field value={reply} onChangeText={setReply} multiline />
            <Button ghost title="Send or copy reply" onPress={() => Share.share({ message: reply })} />
            <Button title="Plan the sponsored video" onPress={plan} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

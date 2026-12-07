import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Conn } from '../../components/Conn';
import { Button, C, Card, Err, H, P, Screen, s } from '../../components/ui';
import { api, Plan } from '../../lib/api';
import { useStore } from '../../lib/store';

type Msg = { role: 'user' | 'assistant'; content: string };

export default function PlanScreen() {
  const { status, refresh } = useStore();
  const { fresh } = useLocalSearchParams<{ fresh?: string }>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [done, setDone] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const turn = useCallback(async (history: Msg[]) => {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ reply?: string; plan?: Plan }>('/api/interview', { body: { messages: history } });
      if (r.plan) {
        setPlan(r.plan); setDone({});
        setMsgs([...history, { role: 'assistant', content: 'Ayan na! Your plan is below.' }]);
        refresh();
      } else setMsgs([...history, { role: 'assistant', content: r.reply || '…' }]);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }, [refresh]);

  const start = useCallback(() => { setMsgs([]); turn([]); }, [turn]);

  useEffect(() => { if (status?.plan && !plan) setPlan(status.plan); }, [status?.plan]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { start(); }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps

  function send() {
    const v = text.trim();
    if (!v || busy) return;
    setText('');
    turn([...msgs, { role: 'user', content: v }]);
  }

  async function over() {
    try { await api('/api/context', { body: { trend: null, sponsor: null, sponsor_must_say: null, sponsor_idea: null } }); await refresh(); } catch {}
    setPlan(null); start();
  }

  const ctx = status?.context || {};
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen title="Plan the shoot" sub="A quick interview in English or Taglish. You get a shot list, a hook and a script.">
        <Conn />
        <Card>
          {ctx.trend ? <P style={pin}>Trend remix: <Text style={{ fontWeight: '700' }}>{ctx.trend.title}</Text></P> : null}
          {ctx.sponsor ? <P style={pin}>Sponsor: <Text style={{ fontWeight: '700' }}>{ctx.sponsor}</Text></P> : null}
          <View style={{ gap: 8, marginTop: 4 }}>
            {msgs.map((m, i) => (
              <View key={i} style={[bubble, m.role === 'user' ? { alignSelf: 'flex-end', backgroundColor: C.acc, borderBottomRightRadius: 4 }
                : { alignSelf: 'flex-start', backgroundColor: '#27242f', borderBottomLeftRadius: 4 }]}>
                <Text style={{ color: m.role === 'user' ? '#111' : C.ink, fontSize: 15 }}>{m.content}</Text>
              </View>
            ))}
            {busy ? <Text style={{ color: C.dim }}>Direk is typing…</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <TextInput value={text} onChangeText={setText} onSubmitEditing={send} placeholder="Type your answer…" returnKeyType="send"
              placeholderTextColor="#6f6b78" style={[s.input, { flex: 1 }]} />
            <Pressable onPress={send} style={[s.btn, { marginTop: 0, paddingHorizontal: 18 }]}><Text style={s.btnT}>Send</Text></Pressable>
          </View>
          <Button ghost title="Start over" onPress={over} />
          <Err text={err} />
        </Card>
        {plan ? (
          <Card>
            <Text style={[s.title, { color: C.ink, fontSize: 24 }]}>{plan.title}</Text>
            <P dim>{plan.length_seconds}s reel</P>
            <P><Text style={{ fontWeight: '700' }}>Hook (first 2s): </Text>“{plan.hook}”</P>
            {plan.sponsor_moment ? <P><Text style={{ fontWeight: '700' }}>Sponsor moment: </Text>{plan.sponsor_moment}</P> : null}
            <H>Shot list</H>
            {plan.shot_list?.map((x, i) => (
              <Pressable key={i} onPress={() => setDone(d => ({ ...d, [i]: !d[i] }))} accessibilityRole="checkbox" accessibilityState={{ checked: !!done[i] }}
                style={{ flexDirection: 'row', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.acc, backgroundColor: done[i] ? C.acc : 'transparent', marginTop: 1 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.ink, fontWeight: '700', textDecorationLine: done[i] ? 'line-through' : 'none' }}>{x.shot} · {x.seconds}s</Text>
                  <Text style={{ color: C.dim, fontSize: 13 }}>{x.tip}</Text>
                </View>
              </Pressable>
            ))}
            <H>{'\n'}Script</H>
            <P>{plan.script}</P>
            <Button title="I shot it: edit" onPress={() => router.push('/edit')} />
          </Card>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const pin = { borderLeftWidth: 3, borderLeftColor: C.acc, paddingLeft: 10, marginBottom: 6 } as const;
const bubble = { maxWidth: '85%', paddingVertical: 9, paddingHorizontal: 13, borderRadius: 16 } as const;

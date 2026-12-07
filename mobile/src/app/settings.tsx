import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, Card, Err, Field, H, P, Screen } from '../components/ui';
import { api, getSettings, saveSettings } from '../lib/api';
import { useStore } from '../lib/store';

export default function Settings() {
  const { refresh } = useStore();
  const [server, setServer] = useState('');
  const [invite, setInvite] = useState('');
  const [userId, setUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { getSettings().then(s => { setServer(s.server); setInvite(s.invite); setUserId(s.userId); }); }, []);

  async function save() {
    setBusy(true); setErr(null); setMsg(null);
    try {
      await saveSettings({ server, invite: invite.trim() });
      const h = await api<{ mock: boolean; invite_required: boolean }>('/api/health');
      await api('/api/status');
      await refresh();
      setMsg(`Connected${h.mock ? ' (demo answers, no Grok key on the server)' : ' to live Grok'}.`);
      setTimeout(() => router.back(), 900);
    } catch (e: any) {
      setErr(e.message);
    } finally { setBusy(false); }
  }

  async function resetMine() {
    setBusy(true); setErr(null);
    try { await api('/api/reset', { method: 'POST' }); await refresh(); setMsg('Your style, plan and pins were cleared.'); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const [confirm, setConfirm] = useState(false);
  async function deleteAll() {
    if (!confirm) { setConfirm(true); return; }
    setBusy(true); setErr(null);
    try { await api('/api/me', { method: 'DELETE' }); await refresh(); setConfirm(false); setMsg('Everything Direk stored for you, reels included, was deleted.'); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <Screen title="Settings" sub="Which Direk server this phone talks to.">
      <Card>
        <Field label="Server address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false}
          keyboardType="url" placeholder="https://your-direk-server.example.com" />
        <Field label="Invite code" value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false}
          placeholder="from Dwyanne" />
        <Button title="Save and test connection" onPress={save} busy={busy} />
        {msg ? <P style={{ color: '#4ade80', marginTop: 10 }}>{msg}</P> : null}
        <Err text={err} />
      </Card>
      <Card>
        <H>Testing on your own phone?</H>
        <P dim>Run the server on your laptop with --host 0.0.0.0, keep both on the same Wi-Fi, and use http://LAPTOP-IP:8000. For friends, use the https address of your hosted server or tunnel.</P>
      </Card>
      <Card>
        <H>Start over</H>
        <P dim>Clears your style profile, plan, pinned trend and sponsor on the server. Your reels stay.</P>
        <Button ghost title="Clear my Direk data" onPress={resetMine} busy={busy} />
        <Button ghost title={confirm ? 'Tap again to delete everything' : 'Delete everything, reels too'} onPress={deleteAll} busy={busy} />
        <P dim style={{ marginTop: 12 }}>Tester id {userId} · app {Constants.expoConfig?.version}</P>
      </Card>
    </Screen>
  );
}

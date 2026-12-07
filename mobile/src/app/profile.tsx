import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { Button, C, Card, Err, F, P, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { countEdits, deleteAccount, friendlyError } from '../lib/data';
import { supabase } from '../lib/supabase';

export default function Profile() {
  const { session, signOut } = useAuth();
  const [profile, setProfile] = useState<{ display_name: string | null; avatar_url: string | null } | null>(null);
  const [edits, setEdits] = useState<number | null>(null);
  const [busy, setBusy] = useState<'out' | 'delete' | false>(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('profiles').select('display_name, avatar_url').maybeSingle().then(({ data }) => setProfile(data));
    countEdits().then(setEdits).catch(() => {});
  }, []);

  const name = profile?.display_name || session?.user.email?.split('@')[0] || 'You';

  function confirmDelete() {
    Alert.alert('Delete your account?', 'This removes your profile, every edit, and all uploaded clips and reels. It cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete everything', style: 'destructive', onPress: async () => {
        setBusy('delete'); setErr(null);
        try { await deleteAccount(); } catch (e) { setErr(friendlyError(e)); setBusy(false); }
      } },
    ]);
  }

  return (
    <Screen title="Profile" right={<Button title="Back" ghost onPress={() => router.back()} style={{ marginTop: 0, minHeight: 40, paddingHorizontal: 14 }} />}>
      <Card style={{ alignItems: 'center' }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 2.5, borderColor: C.ink, overflow: 'hidden', backgroundColor: C.amber, alignItems: 'center', justifyContent: 'center' }}>
          {profile?.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={{ width: 84, height: 84 }} />
            : <Text style={{ fontFamily: F.display, fontSize: 36, color: C.ink }}>{name.slice(0, 1).toUpperCase()}</Text>}
        </View>
        <Text style={{ fontFamily: F.display, fontSize: 24, color: C.ink, marginTop: 12 }}>{name}</Text>
        <P dim>{session?.user.email}</P>
        <Text style={{ fontFamily: F.sansBold, color: C.ink, marginTop: 10 }}>{edits === null ? '…' : edits} finished edit{edits === 1 ? '' : 's'}</Text>
      </Card>
      <Button title="Sign out" ghost onPress={async () => { setBusy('out'); await signOut(); }} busy={busy === 'out' ? 'Signing out…' : false} disabled={!!busy} />
      <Button title="Delete account" ghost onPress={confirmDelete} busy={busy === 'delete' ? 'Deleting everything…' : false} disabled={!!busy} />
      <Err text={err} />
      <P dim style={{ marginTop: 14 }}>Deleting your account removes all your clips, reels and profile data from Direk.</P>
    </Screen>
  );
}

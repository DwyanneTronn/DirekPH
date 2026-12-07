import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, C, Card, Err, F, Field, P, RecDot, Screen } from '../components/ui';
import { redirectUri, useAuth } from '../lib/auth';
import { friendlyError } from '../lib/data';

export default function SignIn() {
  const { signInWithGoogle, signInWithEmail } = useAuth();
  const [busy, setBusy] = useState<'google' | 'email' | false>(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function google() {
    setErr(null); setBusy('google');
    try { await signInWithGoogle(); } catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); }
  }

  async function sendLink() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErr('Enter a valid email address.'); return; }
    setErr(null); setBusy('email');
    try { await signInWithEmail(email); setSent(true); } catch (e) { setErr(friendlyError(e)); } finally { setBusy(false); }
  }

  return (
    <Screen>
      <View style={{ minHeight: 120, justifyContent: 'center', marginTop: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <RecDot size={14} /><Text style={{ fontFamily: F.display, fontSize: 44, color: C.ink, letterSpacing: -1 }}>Direk</Text>
        </View>
        <Text style={{ fontFamily: F.sans, fontSize: 18, color: C.dim, marginTop: 8, lineHeight: 26 }}>
          Your AI editor. Shoot your clips, pick a style, get a reel.
        </Text>
      </View>

      <Card style={{ marginTop: 24 }}>
        <Button title="Continue with Google" onPress={google} busy={busy === 'google' ? 'Opening Google…' : false} disabled={!!busy} style={{ marginTop: 0 }} />
        {!emailOpen ? (
          <Button title="Use email instead" ghost onPress={() => setEmailOpen(true)} disabled={!!busy} />
        ) : sent ? (
          <View style={{ marginTop: 14 }}>
            <P>Check your inbox.</P>
            <P dim>We sent a sign-in link to {email.trim()}. Open it on this phone.</P>
            <Button title="Use a different email" ghost onPress={() => { setSent(false); }} />
          </View>
        ) : (
          <>
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
              keyboardType="email-address" textContentType="emailAddress" placeholder="you@example.com" />
            <Button title="Email me a sign-in link" onPress={sendLink} busy={busy === 'email' ? 'Sending…' : false} disabled={!!busy} />
          </>
        )}
        <Err text={err} />
      </Card>

      <Text style={{ fontFamily: F.sans, fontSize: 12, color: C.dim, lineHeight: 18, marginTop: 4 }}>
        By continuing you agree to the Terms and Privacy Policy. Your raw clips are used only to make your edits, and you can delete everything from your profile.
      </Text>

      {__DEV__ ? (
        <Card style={{ marginTop: 20, backgroundColor: C.deep }}>
          <Text style={{ fontFamily: F.sansBold, fontSize: 12, color: C.dim }}>DEV: add this to Supabase → Auth → URL Configuration → Redirect URLs</Text>
          <Text selectable style={{ fontFamily: F.sansMed, fontSize: 13, color: C.ink, marginTop: 6 }}>{redirectUri()}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}

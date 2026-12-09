import * as FileSystem from 'expo-file-system/legacy';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { ColorPick, Choice, FontPick, PacingMeter, SampleFrame, Setting, Slide, Stepper } from '../../components/controls';
import { Button, C, Card, Chip, Err, F, Field, H, P, Row, Screen, Skeleton, tap } from '../../components/ui';
import { BrandProfile, deleteProfile, duplicateProfile, getProfile, saveProfile, setDefaultProfile } from '../../lib/brand';
import { BrandCfg, CHOICES, FONT_FAMILIES, lowFields, parseList, setField, skillMd, themeJson } from '../../lib/brandLogic';
import { friendlyError } from '../../lib/data';
import { MOODS } from '../../lib/presets';

export default function StyleEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [profile, setProfile] = useState<BrandProfile | null>(null);
  const [cfg, setCfg] = useState<BrandCfg | null>(null);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<'saved' | 'saving' | 'error'>('saved');
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ cfg?: BrandCfg; name?: string }>({});

  useEffect(() => { getProfile(id).then(p => { setProfile(p); setCfg(p.config); setName(p.name); }).catch(e => setErr(friendlyError(e))); }, [id]);

  const flush = useCallback(async () => {
    if (!profile?.user_id || (!pending.current.cfg && pending.current.name === undefined)) return;
    const patch = pending.current; pending.current = {};
    setSaved('saving');
    try { await saveProfile(profile.id, patch); setSaved('saved'); } catch (e) { setSaved('error'); setErr(friendlyError(e)); }
  }, [profile]);
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); flush(); } }, [flush]);

  const edit = (path: string, value: unknown) => {
    if (!cfg || !profile?.user_id) return;
    const next = setField(cfg, path, value);
    setCfg(next); pending.current.cfg = next; setSaved('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };
  const rename = (n: string) => {
    setName(n); pending.current.name = n.trim() || 'My style'; setSaved('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };

  async function exportSkill(which: 'md' | 'json') {
    if (!cfg) return;
    try {
      const dir = `${FileSystem.cacheDirectory}direk-style/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const file = which === 'md' ? 'SKILL.md' : 'theme.json';
      await FileSystem.writeAsStringAsync(dir + file, which === 'md' ? skillMd(name, cfg) : themeJson(name, cfg));
      if (!(await Sharing.isAvailableAsync())) { setNote(`Saved ${file}, but sharing is not available on this device.`); return; }
      await Sharing.shareAsync(dir + file, { mimeType: which === 'md' ? 'text/markdown' : 'application/json', dialogTitle: `Export ${file}` });
    } catch (e) { setErr(`Could not export: ${friendlyError(e)}`); }
  }

  if (err && !profile) return <Screen title="Your style"><Err text={err} /><Button title="Back" ghost onPress={() => router.back()} /></Screen>;
  if (!profile || !cfg) return <Screen title="Your style"><Skeleton style={{ height: 300, marginTop: 14 }} /></Screen>;

  const mine = !!profile.user_id;
  const c = cfg.captions;
  const low = lowFields(cfg);

  return (
    <Screen title={mine ? 'Your style' : profile.name} right={<Button title="Done" ghost onPress={() => router.back()} style={{ marginTop: 0, minHeight: 40, paddingHorizontal: 14 }} />}>
      <Card style={{ marginTop: 12, alignItems: 'center' }}>
        <SampleFrame cfg={cfg} width={170} />
        <View style={{ width: '100%', marginTop: 14 }}>
          {mine ? <Field value={name} onChangeText={rename} placeholder="Style name" maxLength={60} /> : <Text style={{ fontFamily: F.displaySemi, fontSize: 20, color: C.ink }}>{profile.name}</Text>}
          <Row style={{ marginTop: 10 }}>
            <Chip tone="info">{cfg.music.mood} music</Chip><Chip>{cfg.color.grade} grade</Chip><Chip>{c.font_family}</Chip>
            {profile.is_default ? <Chip tone="ok">Default</Chip> : null}
          </Row>
          <View style={{ marginTop: 12 }}><PacingMeter sec={cfg.pacing.avg_shot_sec} /></View>
          <Row style={{ marginTop: 12 }}>
            {[c.color, c.highlight_color, cfg.brand.primary_color, cfg.brand.secondary_color].map((h, i) => <View key={i} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: h, borderWidth: 1.5, borderColor: C.ink }} />)}
          </Row>
          {cfg.hook.examples.length ? <P dim style={{ marginTop: 10 }}>Hooks like: “{cfg.hook.examples[0]}”</P> : null}
          {mine ? <P dim style={{ marginTop: 8 }}>{saved === 'saving' ? 'Saving…' : saved === 'error' ? 'Could not save. Check your connection.' : 'All changes saved.'}</P> : null}
        </View>
      </Card>

      {!mine ? (
        <Card><P>This is a built-in preset. Make your own copy to change it.</P>
          <Button title="Edit a copy" onPress={async () => { try { const cp = await duplicateProfile(profile); router.replace(`/styles/${cp.id}`); } catch (e) { setErr(friendlyError(e)); } }} /></Card>
      ) : null}
      {mine && low.length ? <Card style={{ backgroundColor: '#f6dcd3' }}><P>{low.length} setting{low.length === 1 ? ' is' : 's are'} a guess. Look for the "Check this" tags and tap them to see why.</P></Card> : null}

      <View pointerEvents={mine ? 'auto' : 'none'} style={{ opacity: mine ? 1 : 0.55 }}>
        <Card>
          <H>Captions</H>
          <Setting label="Font" path="captions.font_family" cfg={cfg}><FontPick value={c.font_family} options={FONT_FAMILIES} onChange={f => edit('captions.font_family', f)} /></Setting>
          <Setting label="Size" path="captions.size" cfg={cfg}><Slide value={c.size} min={40} max={140} step={2} onChange={v => edit('captions.size', Math.round(v))} format={v => `${Math.round(v)}px`} /></Setting>
          <Setting label="Weight" path="captions.weight" cfg={cfg}><Slide value={c.weight} min={300} max={900} step={100} onChange={v => edit('captions.weight', Math.round(v))} /></Setting>
          <Setting label="Casing" path="captions.casing" cfg={cfg}><Choice options={CHOICES.casing} value={c.casing} onChange={v => edit('captions.casing', v)} /></Setting>
          <Setting label="Position" path="captions.position" cfg={cfg}><Choice options={CHOICES.position} value={c.position} onChange={v => edit('captions.position', v)} /></Setting>
          <Setting label="Text colour" path="captions.color" cfg={cfg}><ColorPick value={c.color} onChange={v => edit('captions.color', v)} /></Setting>
          <Setting label="Highlight colour" path="captions.highlight_color" cfg={cfg}><ColorPick value={c.highlight_color} onChange={v => edit('captions.highlight_color', v)} /></Setting>
          <Setting label="Animation" path="captions.animation" cfg={cfg}><Choice options={CHOICES.animation} value={c.animation} onChange={v => edit('captions.animation', v)} /></Setting>
          <Setting label="Words per line" path="captions.max_words_per_line" cfg={cfg}><Stepper value={c.max_words_per_line} min={1} max={8} onChange={v => edit('captions.max_words_per_line', v)} /></Setting>
          <Setting label="Emoji" path="captions.emoji_use" cfg={cfg}><Choice options={CHOICES.emoji} value={c.emoji_use} onChange={v => edit('captions.emoji_use', v)} /></Setting>
          {([['Dark box behind text', 'box'], ['Outline', 'outline'], ['Shadow', 'shadow'], ['Keep Taglish spelling as spoken', 'keep_taglish_spelling']] as const).map(([label, key]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
              <Text style={{ fontFamily: F.sansMed, color: C.ink, flex: 1 }}>{label}</Text>
              <Switch value={c[key]} onValueChange={v => { tap(); edit(`captions.${key}`, v); }} trackColor={{ true: C.acc, false: C.line }} thumbColor={C.paper} />
            </View>
          ))}
        </Card>

        <Card>
          <H>Pacing</H>
          <Setting label="Average shot" path="pacing.avg_shot_sec" cfg={cfg}><Slide value={cfg.pacing.avg_shot_sec} min={0.5} max={6} step={0.1} onChange={v => edit('pacing.avg_shot_sec', Math.round(v * 10) / 10)} format={v => `${v.toFixed(1)}s`} /></Setting>
          <Setting label="Hook length" path="pacing.hook_sec" cfg={cfg}><Slide value={cfg.pacing.hook_sec} min={0.5} max={6} step={0.1} onChange={v => edit('pacing.hook_sec', Math.round(v * 10) / 10)} format={v => `${v.toFixed(1)}s`} /></Setting>
          <Setting label="Cut pauses longer than" path="pacing.remove_pauses_over_sec" cfg={cfg}><Slide value={cfg.pacing.remove_pauses_over_sec} min={0.2} max={3} step={0.1} onChange={v => edit('pacing.remove_pauses_over_sec', Math.round(v * 10) / 10)} format={v => `${v.toFixed(1)}s`} /></Setting>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
            <Text style={{ fontFamily: F.sansMed, color: C.ink, flex: 1 }}>Cut on the beat</Text>
            <Switch value={cfg.pacing.cut_on_beat} onValueChange={v => { tap(); edit('pacing.cut_on_beat', v); }} trackColor={{ true: C.acc, false: C.line }} thumbColor={C.paper} />
          </View>
        </Card>

        <Card>
          <H>Hook</H>
          <Setting label="Pattern" path="hook.pattern" cfg={cfg}><Choice options={CHOICES.hook} value={cfg.hook.pattern} onChange={v => edit('hook.pattern', v)} /></Setting>
          <Setting label="Example lines (one per line)" path="hook.examples" cfg={cfg}>
            <Field value={cfg.hook.examples.join('\n')} onChangeText={t => edit('hook.examples', t.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 6))} multiline placeholder="wait for the end" />
          </Setting>
        </Card>

        <Card>
          <H>Music and colour</H>
          <Setting label="Music mood" path="music.mood" cfg={cfg}><Row>{MOODS.map(m => <Chip key={m.id} on={cfg.music.mood === m.id} onPress={() => edit('music.mood', m.id)}>{m.label}</Chip>)}</Row></Setting>
          <Setting label="Energy" path="music.energy" cfg={cfg}><Stepper value={cfg.music.energy} min={1} max={5} onChange={v => edit('music.energy', v)} /></Setting>
          <Setting label="Music volume" path="music.volume_db" cfg={cfg}><Slide value={cfg.music.volume_db} min={-40} max={0} step={1} onChange={v => edit('music.volume_db', Math.round(v))} format={v => `${Math.round(v)} dB`} /></Setting>
          <Setting label="Colour grade" path="color.grade" cfg={cfg}><Choice options={CHOICES.grade} value={cfg.color.grade as any} onChange={v => edit('color.grade', v)} /></Setting>
          <Setting label="Saturation" path="color.saturation" cfg={cfg}><Slide value={cfg.color.saturation} min={-0.5} max={0.5} step={0.05} onChange={v => edit('color.saturation', Math.round(v * 100) / 100)} format={v => (v >= 0 ? '+' : '') + v.toFixed(2)} /></Setting>
          <Setting label="Contrast" path="color.contrast" cfg={cfg}><Slide value={cfg.color.contrast} min={-0.5} max={0.5} step={0.05} onChange={v => edit('color.contrast', Math.round(v * 100) / 100)} format={v => (v >= 0 ? '+' : '') + v.toFixed(2)} /></Setting>
        </Card>

        <Card>
          <H>Voice and brand</H>
          <Setting label="Tone words (comma separated)" path="voice.tone_words" cfg={cfg}><Field value={cfg.voice.tone_words.join(', ')} onChangeText={t => edit('voice.tone_words', parseList(t))} placeholder="chill, funny, Taglish" /></Setting>
          <Setting label="Words Direk must never use" path="voice.banned_words" cfg={cfg}><Field value={cfg.voice.banned_words.join(', ')} onChangeText={t => edit('voice.banned_words', parseList(t))} placeholder="cringe, grabe" /></Setting>
          <Setting label="Brand colour 1" path="brand.primary_color" cfg={cfg}><ColorPick value={cfg.brand.primary_color} onChange={v => edit('brand.primary_color', v)} /></Setting>
          <Setting label="Brand colour 2" path="brand.secondary_color" cfg={cfg}><ColorPick value={cfg.brand.secondary_color} onChange={v => edit('brand.secondary_color', v)} /></Setting>
          <Setting label="End card text" path="brand.end_card_text" cfg={cfg}><Field value={cfg.brand.end_card_text} onChangeText={t => edit('brand.end_card_text', t.slice(0, 80))} placeholder="Follow for more" maxLength={80} /></Setting>
        </Card>
      </View>

      {mine ? (
        <Card>
          <H>This style</H>
          <Button title={profile.is_default ? 'This is your default style' : 'Make this my default'} amber disabled={profile.is_default}
            onPress={async () => { try { await flush(); await setDefaultProfile(profile.id); setProfile({ ...profile, is_default: true }); setNote('Now your default.'); } catch (e) { setErr(friendlyError(e)); } }} />
          <Button title="Save a copy" ghost onPress={async () => { try { await flush(); const cp = await duplicateProfile({ ...profile, config: cfg, name }); router.replace(`/styles/${cp.id}`); } catch (e) { setErr(friendlyError(e)); } }} />
          <Button title="Export SKILL.md" ghost onPress={() => exportSkill('md')} />
          <Button title="Export theme.json" ghost onPress={() => exportSkill('json')} />
          <Button title="Delete this style" ghost onPress={() => Alert.alert('Delete this style?', 'Edits that used it keep working. This cannot be undone.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: async () => { try { await deleteProfile(profile.id); router.replace('/styles'); } catch (e) { setErr(friendlyError(e)); } } }])} />
        </Card>
      ) : null}
      {note ? <P dim style={{ marginTop: 8 }}>{note}</P> : null}
      <Err text={err} />
    </Screen>
  );
}

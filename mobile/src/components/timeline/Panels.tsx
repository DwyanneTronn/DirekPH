import { ReactNode } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Choice, ColorPick, FontPick, Slide } from '../controls';
import { Button, C, Chip, F, P, Row, tap } from '../ui';
import { FONT_FAMILIES } from '../../lib/brandLogic';
import * as E from '../../lib/edl';
import { TRACKS } from '../../lib/music';

export type Tool = 'edit' | 'audio' | 'text' | 'sticker' | 'filter' | 'ai';
export type Commit = (e: E.Edl, key?: string | null) => void;
type Base = { edl: E.Edl; commit: Commit };

const label = { fontFamily: F.sansBold, fontSize: 12, color: C.dim, marginTop: 12, marginBottom: 6, letterSpacing: 0.4 } as const;
const title = { fontFamily: F.sansBold, fontSize: 13, color: C.ink, marginBottom: 8 } as const;
const small = { marginTop: 0, minHeight: 40, paddingHorizontal: 12 } as const;
const input = { borderWidth: 1.5, borderColor: C.ink, borderRadius: 12, backgroundColor: C.card, padding: 10, fontFamily: F.sansMed, fontSize: 16, color: C.ink, minHeight: 48 } as const;
export const T = { label, title, small, input };

const Section = ({ children }: { children: ReactNode }) => <View style={{ marginBottom: 6 }}>{children}</View>;

// ------------------------------------------------------------------------------------------------ shots
export function EditPanel({ edl, commit, seg, t, onDelete }: Base & { seg?: E.Segment; t: number; onDelete: () => void }) {
  if (!seg) return <P dim>Tap a shot on the timeline to change its speed, volume, motion, transition and filter.</P>;
  const idx = edl.segments.indexOf(seg);
  return (
    <Section>
      <Text style={title}>Shot {idx + 1}{idx === 0 ? ' (hook)' : ''} · {E.segDur(seg).toFixed(1)}s · drag the red handles to trim</Text>
      <Row>
        <Button title="Split here" ghost style={small} onPress={() => commit(E.splitAt(edl, t))} />
        <Button title="Duplicate" ghost style={small} onPress={() => commit(E.duplicateSegment(edl, seg.id))} />
        <Button title="Delete" ghost style={small} disabled={edl.segments.length <= 1} onPress={onDelete} />
      </Row>
      <Text style={label}>Speed</Text>
      <Row>{E.SPEEDS.map(s => <Chip key={s} on={E.speedOf(seg) === s} onPress={() => commit(E.setSpeed(edl, seg.id, s))}>{s}x</Chip>)}</Row>
      <Text style={label}>Volume of this shot</Text>
      <Slide value={seg.volume ?? 1} min={0} max={2} step={0.05} onChange={v => commit(E.setSegmentVolume(edl, seg.id, v), `vol-${seg.id}`)} format={v => (v < 0.02 ? 'Muted' : `${Math.round(v * 100)}%`)} />
      <Text style={label}>Motion (keyframes: start to end of the shot)</Text>
      <Row>{E.MOTIONS.map(m => <Chip key={m} on={E.motionOf(seg) === m} onPress={() => commit(E.setMotion(edl, seg.id, m))}>{m}</Chip>)}</Row>
      <Text style={label}>Transition in</Text>
      <Row>{E.TRANSITIONS.map(x => <Chip key={x} on={(seg.transition_in ?? 'cut') === x} onPress={() => commit(E.setTransition(edl, seg.id, x))}>{x}</Chip>)}</Row>
      <Text style={label}>Filter for this shot</Text>
      <Row>
        <Chip on={!seg.grade} onPress={() => commit(E.setSegmentGrade(edl, seg.id, null))}>same as video</Chip>
        {E.GRADES.filter(g => g !== 'none').map(g => <Chip key={g} on={seg.grade === g} onPress={() => commit(E.setSegmentGrade(edl, seg.id, g))}>{g}</Chip>)}
      </Row>
      <P dim style={{ marginTop: 8 }}>Hold a shot, then drag sideways to reorder.</P>
    </Section>
  );
}

// ------------------------------------------------------------------------------------------------ audio
export type Rec = { recording: boolean; busy: boolean; onStart: () => void; onStop: () => void };
export function AudioPanel({ edl, commit, selected, rec }: Base & { selected: { kind: string; id: string } | null; rec: Rec }) {
  const vo = selected?.kind === 'vo' ? (edl.voiceovers ?? []).find(v => v.id === selected.id) : undefined;
  return (
    <Section>
      <Text style={title}>Voice-over</Text>
      <Row>
        <Button title={rec.recording ? 'Stop recording' : 'Record from playhead'} onPress={rec.recording ? rec.onStop : rec.onStart} busy={rec.busy ? 'Saving…' : false} style={small} />
      </Row>
      <P dim style={{ marginTop: 6 }}>{rec.recording ? 'Recording. Watch the preview and talk. It stops at the end or when you tap Stop.' : 'Plays your edit silently while you talk. Headphones give the cleanest sound.'}</P>
      {(edl.voiceovers ?? []).length ? (
        <View style={{ marginTop: 6 }}>
          <Text style={label}>Your voice-overs (tap one on the timeline to edit)</Text>
          <Row>{(edl.voiceovers ?? []).map((v, i) => <Chip key={v.id} on={vo?.id === v.id} tone={undefined}>{`Voice ${i + 1} · ${v.duration_sec.toFixed(1)}s`}</Chip>)}</Row>
        </View>
      ) : null}
      {vo ? (
        <View>
          <Text style={label}>Voice volume</Text>
          <Slide value={vo.volume_db ?? 0} min={-30} max={12} step={1} onChange={v => commit(E.updateVoiceover(edl, vo.id, { volume_db: v }), `vov-${vo.id}`)} format={v => `${v > 0 ? '+' : ''}${Math.round(v)} dB`} />
          <P dim style={{ marginTop: 6 }}>Drag the red edge on the timeline to slide it earlier or later.</P>
          <Button title="Delete this voice-over" ghost style={{ ...small, marginTop: 8 }} onPress={() => commit(E.deleteVoiceover(edl, vo.id))} />
        </View>
      ) : null}

      <Text style={{ ...title, marginTop: 18 }}>Music</Text>
      <Row>
        <Chip on={!edl.music} onPress={() => commit(E.setMusic(edl, null))}>No music</Chip>
        {TRACKS.map(tr => <Chip key={tr.id} on={edl.music?.track_id === tr.id} onPress={() => commit(E.setMusic(edl, tr.id))}>{tr.title} · {tr.mood}</Chip>)}
      </Row>
      {edl.music ? (
        <View>
          <Text style={label}>Music volume</Text>
          <Slide value={edl.music.volume_db ?? -18} min={-40} max={0} step={1} onChange={v => commit(E.setMusicVolume(edl, v), 'music-vol')} format={v => `${Math.round(v)} dB`} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
            <Text style={{ fontFamily: F.sansMed, color: C.ink, flex: 1 }}>Lower the music when someone talks</Text>
            <Switch value={edl.music.duck_under_speech !== false} onValueChange={v => { tap(); commit(E.setDuck(edl, v)); }} trackColor={{ true: C.acc, false: C.line }} thumbColor={C.paper} />
          </View>
        </View>
      ) : null}
    </Section>
  );
}

// ------------------------------------------------------------------------------------------------ text
export function TextPanel({ edl, commit, cap, ov, t, onDeleteCap, onDeleteOv }: Base & { cap?: E.Caption; ov?: E.Overlay; t: number; onDeleteCap: () => void; onDeleteOv: () => void }) {
  return (
    <Section>
      <Row>
        <Button title="Add text on video" style={small} onPress={() => commit(E.addOverlay(edl, t, 'Your text', 'text'))} />
        <Button title="Add caption" ghost style={small} onPress={() => commit(E.addCaption(edl, t))} />
      </Row>

      {cap ? (
        <View>
          <Text style={{ ...title, marginTop: 14 }}>Caption · {cap.start_sec.toFixed(1)}s to {cap.end_sec.toFixed(1)}s · drag the red edges to retime</Text>
          <TextInput value={cap.text} onChangeText={x => commit(E.setCaptionText(edl, cap.id, x), `text-${cap.id}`)} multiline maxLength={200} style={input} placeholder="Caption text" placeholderTextColor="#9a8f7d" />
          <Text style={label}>Tap a word to highlight it</Text>
          <Row>{E.words(cap.text).map((w, i) => (
            <Chip key={`${w}${i}`} on={(cap.emphasis_words ?? []).some(x => x.toLowerCase() === w.toLowerCase())} onPress={() => commit(E.toggleEmphasis(edl, cap.id, w))}>{w}</Chip>
          ))}</Row>
          <Text style={label}>Font</Text>
          <FontPick value={cap.font_family ?? ''} options={FONT_FAMILIES} onChange={f => commit(E.setCaptionStyle(edl, cap.id, { font_family: f }))} />
          <Text style={label}>Colour</Text>
          <ColorPick value={cap.color ?? '#FFFFFF'} onChange={c => commit(E.setCaptionStyle(edl, cap.id, { color: c }))} />
          <Text style={label}>Size</Text>
          <Slide value={cap.size_scale ?? 1} min={0.4} max={3} step={0.05} onChange={v => commit(E.setCaptionStyle(edl, cap.id, { size_scale: v }), `size-${cap.id}`)} format={v => `${Math.round(v * 100)}%`} />
          <Text style={label}>Position</Text>
          <Choice options={['top', 'middle', 'lower-third'] as const} value={(cap.position ?? 'lower-third') as E.Place} onChange={v => commit(E.setCaptionStyle(edl, cap.id, { position: v }))} />
          <Row style={{ marginTop: 12 }}>
            <Button title="Apply look to all captions" ghost style={small} onPress={() => commit(E.copyCaptionStyleToAll(edl, cap.id))} />
            <Button title="Reset look" ghost style={small} onPress={() => commit(E.setCaptionStyle(edl, cap.id, { font_family: null, color: null, size_scale: null, position: null }))} />
            <Button title="Delete caption" ghost style={small} onPress={onDeleteCap} />
          </Row>
        </View>
      ) : null}

      {ov && ov.type === 'text' ? <OverlayEditor edl={edl} commit={commit} ov={ov} onDelete={onDeleteOv} /> : null}
      {!cap && !(ov && ov.type === 'text') ? <P dim style={{ marginTop: 10 }}>Tap a caption or a text on the timeline to restyle it. You can change the font, colour, size and where it sits.</P> : null}
    </Section>
  );
}

export function OverlayEditor({ edl, commit, ov, onDelete }: Base & { ov: E.Overlay; onDelete: () => void }) {
  const id = ov.id!;
  return (
    <View>
      <Text style={{ ...title, marginTop: 14 }}>{ov.type === 'sticker' ? 'Sticker' : 'Text'} · {ov.start_sec.toFixed(1)}s to {ov.end_sec.toFixed(1)}s · drag it on the video to move, drag the red edges to retime</Text>
      <TextInput value={ov.content} onChangeText={x => commit(E.updateOverlay(edl, id, { content: x }), `oc-${id}`)} maxLength={80} style={input} placeholder={ov.type === 'sticker' ? 'Emoji' : 'Your text'} placeholderTextColor="#9a8f7d" />
      {ov.type === 'text' ? (
        <View>
          <Text style={label}>Font</Text>
          <FontPick value={ov.font_family ?? ''} options={FONT_FAMILIES} onChange={f => commit(E.updateOverlay(edl, id, { font_family: f }))} />
          <Text style={label}>Colour</Text>
          <ColorPick value={ov.color ?? '#FFFFFF'} onChange={c => commit(E.updateOverlay(edl, id, { color: c }))} />
        </View>
      ) : null}
      <Text style={label}>Size</Text>
      <Slide value={ov.size_scale ?? 1} min={0.3} max={4} step={0.05} onChange={v => commit(E.updateOverlay(edl, id, { size_scale: v }), `os-${id}`)} format={v => `${Math.round(v * 100)}%`} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
        <Text style={{ fontFamily: F.sansMed, color: C.ink, flex: 1 }}>Pop in</Text>
        <Switch value={ov.animation === 'pop'} onValueChange={v => { tap(); commit(E.updateOverlay(edl, id, { animation: v ? 'pop' : 'none' })); }} trackColor={{ true: C.acc, false: C.line }} thumbColor={C.paper} />
      </View>
      <Row style={{ marginTop: 10 }}>
        <Button title="Centre it" ghost style={small} onPress={() => commit(E.updateOverlay(edl, id, { x: 0.5, y: 0.5 }))} />
        <Button title="Delete" ghost style={small} onPress={onDelete} />
      </Row>
    </View>
  );
}

// ------------------------------------------------------------------------------------------------ stickers
const EMOJI = ['⛳', '🏌️', '🔥', '😂', '😍', '🤯', '👏', '💯', '✨', '🎉', '❤️', '👀', '🙌', '😎', '🤩', '😱', '🥹', '😭', '🍔', '🍜', '🍣', '🍕', '☕', '🍰',
  '🏝️', '🌅', '🎬', '📸', '🎵', '💥', '⚡', '👑', '🏆', '💪', '🙏', '🇵🇭', '😋', '🤤', '👍', '🫶', '🚀', '💫', '🌈', '😅', '🤝', '🎯', '📍', '🛍️'];
export function StickerPanel({ edl, commit, ov, t, onDeleteOv }: Base & { ov?: E.Overlay; t: number; onDeleteOv: () => void }) {
  return (
    <Section>
      <Text style={title}>Tap an emoji to put it on the video at the playhead</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {EMOJI.map(e => (
          <Pressable key={e} onPress={() => { tap(); commit(E.addOverlay(edl, t, e, 'sticker')); }} accessibilityLabel={`Add ${e}`}
            style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 26 }}>{e}</Text>
          </Pressable>
        ))}
      </View>
      {ov && ov.type === 'sticker' ? <OverlayEditor edl={edl} commit={commit} ov={ov} onDelete={onDeleteOv} /> : null}
    </Section>
  );
}

// ------------------------------------------------------------------------------------------------ filters
export function FilterPanel({ edl, commit }: Base) {
  return (
    <Section>
      <Text style={title}>Filter for the whole video (change a single shot in Edit)</Text>
      <Row>{E.GRADES.map(g => <Chip key={g} on={edl.grade === g} onPress={() => commit(E.setGrade(edl, g))}>{g === 'none' ? 'original' : g}</Chip>)}</Row>
    </Section>
  );
}

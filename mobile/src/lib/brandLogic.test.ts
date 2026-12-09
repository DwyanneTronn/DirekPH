import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as B from './brandLogic.ts';

test('normalise fills gaps and survives junk', () => {
  const c = B.normaliseCfg({ captions: { color: '#00FF00', font_family: 'Comic Sans' }, pacing: null, junk: 1 });
  assert.equal(c.captions.color, '#00FF00');
  assert.equal(c.captions.font_family, 'Inter');                 // unknown font -> default
  assert.deepEqual(c.pacing, B.DEFAULT_CFG.pacing);
  assert.equal((c as any).junk, undefined);
  assert.deepEqual(B.normaliseCfg(undefined), B.DEFAULT_CFG);
  assert.deepEqual(B.normaliseCfg(null).hook.examples, []);
});

test('confidence: low fields are flagged until the user edits them', () => {
  let c = B.normaliseCfg({ confidence: { 'captions.font_family': 0.2, 'pacing.avg_shot_sec': 0.95 }, evidence: {} });
  assert.deepEqual(B.lowFields(c), ['captions.font_family']);
  assert.equal(B.needsCheck(c, 'captions.font_family'), true);
  assert.equal(B.needsCheck(c, 'pacing.avg_shot_sec'), false);
  assert.equal(B.needsCheck(c, 'never.set'), false);
  c = B.setField(c, 'captions.font_family', 'Anton');
  assert.equal(c.captions.font_family, 'Anton'); assert.equal(B.needsCheck(c, 'captions.font_family'), false);
  assert.equal(c.evidence['captions.font_family'], 'You set this yourself.');
});

test('casing + list parsing', () => {
  assert.equal(B.applyCasing('Nice Drive', 'UPPERCASE'), 'NICE DRIVE');
  assert.equal(B.applyCasing('Nice Drive', 'lowercase'), 'nice drive');
  assert.equal(B.applyCasing('Nice Drive', 'normal'), 'Nice Drive');
  assert.deepEqual(B.parseList('chill, funny,\n Taglish ,,'), ['chill', 'funny', 'Taglish']);
  assert.ok(B.isHex('#aBc123') && !B.isHex('red') && !B.isHex('#abc'));
});

test('skill export contains every field and valid theme.json', () => {
  const cfg = B.setField(B.setField(B.DEFAULT_CFG, 'captions.font_family', 'Anton'), 'captions.casing', 'UPPERCASE');
  const md = B.skillMd('My Golf Look!', cfg), theme = JSON.parse(B.themeJson('My Golf Look!', cfg));
  assert.match(md, /^---\nname: my-golf-look-video-style\ndescription: .+\n---/);
  assert.match(md, /Font: Anton/); assert.match(md, /Case: UPPERCASE/); assert.match(md, /Average shot 2s/);
  assert.equal(theme.captions.font_family, 'Anton'); assert.equal(theme.name, 'My Golf Look!');
  assert.equal(theme.confidence, undefined);                      // internal fields are not exported
  assert.equal(theme.direk_brand_profile, 1);
});

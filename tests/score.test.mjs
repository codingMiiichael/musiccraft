import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { readFile, writeFile } from 'node:fs/promises';
import { Midi, readMidi, writeMidi, measureCells } from '../tools/browser/music-tools.js';
import * as tools from '../tools/browser/music-tools.js';
const catalogScope = { window: {} };
vm.runInNewContext(
  await readFile(new URL('../web/music-catalog.js', import.meta.url), 'utf8'),
  catalogScope,
);
const catalog = catalogScope.window.MusicCatalog.instruments;
function source() {
  const midi = new Midi();
  midi.header.setTempo(100);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [3, 4] });
  const piano = midi.addTrack();
  piano.instrument.number = 0;
  piano.addNote({ midi: 60, time: 0, duration: 0.6, velocity: 0.8 });
  piano.addNote({ midi: 64, time: 1.2, duration: 0.3, velocity: 0.6 });
  const guitar = midi.addTrack();
  guitar.instrument.number = 24;
  guitar.addNote({ midi: 48, time: 0.3, duration: 1.2, velocity: 0.7 });
  const drums = midi.addTrack();
  drums.channel = 9;
  drums.addNote({ midi: 36, time: 0, duration: 0.1, velocity: 0.8 });
  return midi.toArray().buffer;
}
test('MIDI import and export preserve tracks, percussion, meter, note timing and pitch', () => {
  const parsed = readMidi(source(), catalog);
  assert.equal(parsed.parts.length, 3);
  assert.equal(parsed.parts[2], 'drums');
  assert.deepEqual(parsed.meter, [3, 4]);
  assert.equal(parsed.notes.length, 4);
  assert.equal(parsed.notes[0].time, 0);
  assert.ok(Math.abs((parsed.notes[1].time * 108) / 100 - 1.2) < 0.002);
  const out = writeMidi(
    parsed.notes,
    parsed.parts,
    catalog,
    parsed.bpm,
    0,
    [1, 1, 1],
    [false, false, false],
    [false, false, false],
    parsed.meter,
  );
  const again = readMidi(out.buffer, catalog);
  assert.equal(again.notes.length, 4);
  assert.equal(again.parts[2], 'drums');
  for (let index = 0; index < 4; index++) {
    assert.equal(again.notes[index].pitch, parsed.notes[index].pitch);
    assert.ok(Math.abs(again.notes[index].time - parsed.notes[index].time) < 0.003);
  }
});
test('variable-tempo MIDI keeps actual event times through fixed-tempo export', () => {
  const midi = new Midi();
  midi.header.tempos = [
    { ticks: 0, bpm: 120 },
    { ticks: 480, bpm: 60 },
  ];
  midi.header.update();
  const track = midi.addTrack();
  track.addNote({ midi: 72, ticks: 960, durationTicks: 480, velocity: 0.8 });
  const parsed = readMidi(midi.toArray().buffer, catalog);
  assert.equal(parsed.variableTempo, true);
  assert.ok(Math.abs((parsed.notes[0].time * 108) / parsed.bpm - 1.5) < 0.01);
  const out = writeMidi(parsed.notes, parsed.parts, catalog, parsed.bpm, 0, [1], [false], [false]);
  assert.ok(Math.abs(new Midi(out).tracks[0].notes[0].time - 1.5) < 0.01);
});
test('invalid or unsupported MIDI fails explicitly, and repeated notes remain separate in staff preview', () => {
  assert.throws(() => readMidi(new ArrayBuffer(6), catalog));
  const midi = new Midi();
  for (let i = 0; i < 9; i++) midi.addTrack().addNote({ midi: 60 + i, time: 0, duration: 1 });
  assert.throws(() => readMidi(midi.toArray().buffer, catalog), /8/);
  const cells = measureCells(
    [
      { track: 0, pitch: 60, time: 0, duration: 60 / 108 },
      { track: 0, pitch: 60, time: 60 / 108, duration: 60 / 108 },
    ],
    0,
    0,
    [4, 4],
  );
  assert.equal(cells[0][0].duration, 'q');
  assert.equal(cells[0][1].duration, 'q');
});
async function studio() {
  const listeners = {};
  const scope = {
    MusicCatalog: catalogScope.window.MusicCatalog,
    MusicCraftTools: tools,
    studioNotes: null,
    studioName: 'demo',
    studioPosition: 0,
    studioPlaying: false,
    studioNodes: [],
    studioGains: [],
    studioMaster: null,
    studioTimer: null,
    clearInterval() {},
    state: null,
    bpm: 108,
    transpose: 0,
    mutes: [],
    solos: [],
    volumes: [],
    audio: { pause() {} },
    render() {},
    icons() {},
    toast() {},
    setView() {},
    icon: () => '',
    time: () => '',
    ensureScore: async () => {},
    document: {
      addEventListener(name, fn) {
        (listeners[name] ||= []).push(fn);
      },
      querySelector: () => null,
      getElementById: () => null,
    },
    FormData: class {
      constructor(form) {
        this.fields = form.fields;
      }
      get(key) {
        return this.fields[key];
      }
    },
  };
  scope.window = scope;
  vm.runInNewContext(await readFile(new URL('../web/studio.js', import.meta.url), 'utf8'), scope);
  const click = async (data) => {
    const button = { dataset: data, hasAttribute: () => false };
    for (const fn of listeners.click) await fn({ target: { closest: () => button } });
  };
  return { scope, listeners, click };
}
test('studio imports real parts without generating template accompaniment, edits notes and restores the original', async () => {
  const h = await studio();
  await h.scope.CoStudio.importMidi({ name: 'my-score.mid', arrayBuffer: async () => source() });
  assert.equal(h.scope.studioNotes.length, 4);
  assert.equal(h.scope.bpm, 100);
  await h.click({ editNote: '0' });
  const form = {
    id: 'note-editor',
    fields: { pitch: '67', start: '1.25', duration: '2.5', velocity: '100' },
  };
  h.listeners.submit[0]({ target: form, preventDefault() {} });
  assert.equal(h.scope.studioNotes[0].pitch, 67);
  assert.equal(h.scope.studioNotes[0].track, 0);
  assert.ok(Math.abs(h.scope.studioNotes[0].time - (1.25 * 60) / 108) < 0.00001);
  await h.click({ scoreAction: 'restore' });
  assert.equal(h.scope.studioNotes[0].pitch, 60);
  assert.equal(h.scope.studioNotes.length, 4);
});
test('scroll navigation distinguishes Library and Favorites and selects the final section at page bottom', async () => {
  const selected = new Set(),
    attributes = new Map();
  const ids = ['workspace', 'arrange', 'examples', 'library', 'favorites'];
  const buttons = ids.map((id) => ({
    dataset: { view: id },
    classList: {
      toggle(_name, on) {
        if (on) selected.add(id);
        else selected.delete(id);
      },
    },
    setAttribute(name, value) {
      attributes.set(id + name, value);
    },
    removeAttribute(name) {
      attributes.delete(id + name);
    },
  }));
  let offset = 0;
  const elements = ['workspace', 'arrange', 'examples', 'library', 'favorites'].map(
    (id, index) => ({
      id,
      getBoundingClientRect: () => ({
        top: index * 500 - offset,
        bottom: (index + 1) * 500 - offset,
      }),
    }),
  );
  const scope = {
    innerHeight: 800,
    requestAnimationFrame(fn) {
      fn();
    },
    addEventListener() {},
    document: {
      addEventListener() {},
      getElementById: (id) => elements.find((el) => el.id === id),
      querySelectorAll: () => buttons,
    },
  };
  scope.window = scope;
  vm.runInNewContext(
    await readFile(new URL('../web/navigation.js', import.meta.url), 'utf8'),
    scope,
  );
  scope.MusicCraftNavigation.start();
  assert.deepEqual([...selected], ['workspace']);
  offset = 900;
  scope.MusicCraftNavigation.update();
  assert.deepEqual([...selected], ['examples']);
  offset = 1450;
  scope.MusicCraftNavigation.update();
  assert.deepEqual([...selected], ['library']);
  offset = 1950;
  scope.MusicCraftNavigation.update();
  assert.deepEqual([...selected], ['favorites']);
  offset = 1700;
  scope.document.documentElement = { scrollTop: 1700, scrollHeight: 2500 };
  scope.MusicCraftNavigation.update();
  assert.deepEqual([...selected], ['favorites']);
  assert.equal(attributes.get('favoritesaria-current'), 'location');
});

test('explicit Remix uses imported melody and keeps the original available for restoration', async () => {
  const h = await studio();
  vm.runInNewContext(
    await readFile(new URL('../web/studio-score.js', import.meta.url), 'utf8'),
    h.scope,
  );
  await h.scope.CoStudio.importMidi({ name: 'my-score.mid', arrayBuffer: async () => source() });
  await h.scope.CoStudio.preset('folk');
  assert.ok(h.scope.studioNotes.length > 4);
  assert.deepEqual(
    [...h.scope.studioNotes.filter((note) => note.track === 0).map((note) => note.pitch)],
    [60, 64],
  );
  assert.match(h.scope.studioName, /my-score/);
  await h.click({ scoreAction: 'restore' });
  assert.equal(h.scope.studioNotes.length, 4);
  assert.equal(h.scope.bpm, 100);
});

test('audio clip preparation crops and resamples locally, WAV encoding preserves channel data', async () => {
  const calls = [];
  const scope = {
    document: { addEventListener() {}, querySelector: () => null },
    addEventListener() {},
    AudioContext: class {
      async decodeAudioData() {
        return { duration: 30, numberOfChannels: 2 };
      }
      async close() {}
    },
    OfflineAudioContext: class {
      constructor(...args) {
        calls.push(args);
      }
      createBufferSource() {
        return {
          connect() {},
          start(...args) {
            calls.push(args);
          },
        };
      }
      async startRendering() {
        return { duration: 10 };
      }
    },
  };
  scope.window = scope;
  vm.runInNewContext(
    await readFile(new URL('../web/song-import.js', import.meta.url), 'utf8'),
    scope,
  );
  await scope.MusicCraftSongImport.clip(
    { arrayBuffer: async () => new ArrayBuffer(0) },
    5,
    10,
    44100,
    false,
  );
  assert.deepEqual(calls, [
    [2, 441000, 44100],
    [0, 5, 10],
  ]);
  const bytes = scope.MusicCraftSongImport.wav({
    numberOfChannels: 2,
    length: 2,
    sampleRate: 22050,
    getChannelData: (index) => Float32Array.from(index ? [1, -1] : [0.5, -0.5]),
  });
  const data = new DataView(bytes);
  assert.equal(data.getUint16(22, true), 2);
  assert.equal(data.getUint32(24, true), 22050);
  assert.equal(data.getInt16(46, true), 32767);
  assert.equal(data.getInt16(50, true), -32768);
});

test('notation renderer creates actual SVG staves and note glyphs for the score', () => {
  const previousDocument = globalThis.document,
    previousWindow = globalThis.window;
  const { document, window } = parseHTML('<html><body><div id="score"></div></body></html>');
  globalThis.document = document;
  globalThis.window = window;
  const create = document.createElement.bind(document);
  document.createElement = (name) => {
    const element = create(name);
    if (name === 'canvas')
      element.getContext = () => ({
        measureText: (text) => ({ width: String(text).length * 7 }),
        save() {},
        restore() {},
        font: '',
      });
    return element;
  };
  try {
    const element = document.getElementById('score');
    tools.renderStaff(
      element,
      [
        { track: 0, pitch: 60, time: 0, duration: 60 / 108 },
        { track: 0, pitch: 64, time: 60 / 108, duration: 60 / 108 },
      ],
      0,
      0,
      [4, 4],
    );
    assert.ok(element.querySelector('svg'));
    assert.ok(element.querySelectorAll('path').length > 10);
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

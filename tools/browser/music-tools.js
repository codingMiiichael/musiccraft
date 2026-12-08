import ToneMidi from '@tonejs/midi/build/Midi.js';
const { Midi } = ToneMidi;
import Vex from 'vexflow';
export { Midi };
export const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
export function readMidi(buffer, catalog) {
  if (buffer.byteLength < 14 || buffer.byteLength > 2 * 1024 * 1024)
    throw Error('请选择小于 2 MB 的标准 MIDI 文件');
  const view = new DataView(buffer);
  if (view.getUint16(8) > 1 || !view.getUint16(12) || view.getUint16(12) & 0x8000)
    throw Error('暂支持 PPQ 格式的 Type 0/1 MIDI');
  const midi = new Midi(buffer),
    tracks = midi.tracks.filter((track) => track.notes.length);
  if (!tracks.length) throw Error('MIDI 中没有音符');
  if (tracks.length > 8) throw Error('当前最多支持 8 个有音符的声部，请先精简 MIDI');
  if (tracks.reduce((sum, track) => sum + track.notes.length, 0) > 20000)
    throw Error('音符超过 20000 个，请先截取 MIDI 片段');
  const tempo = midi.header.tempos[0]?.bpm || 120;
  const meter = midi.header.timeSignatures[0]?.timeSignature || [4, 4];
  if (!Number.isFinite(tempo) || tempo < 20 || tempo > 300)
    throw Error('MIDI 速度需要在 20–300 BPM 范围内');
  if (
    !Number.isInteger(meter[0]) ||
    meter[0] < 1 ||
    meter[0] > 32 ||
    ![1, 2, 4, 8, 16, 32].includes(meter[1])
  )
    throw Error('MIDI 拍号暂不支持');
  const notes = tracks.flatMap((track, index) =>
    track.notes.map((note) => ({
      track: index,
      pitch: note.midi,
      time: (note.time * tempo) / 108,
      duration: Math.max(0.001, (note.duration * tempo) / 108),
      velocity: Math.round(note.velocity * 127),
    })),
  );
  return {
    notes,
    bpm: tempo,
    meter,
    variableTempo: midi.header.tempos.length > 1,
    parts: tracks.map((track) =>
      track.instrument.percussion
        ? 'drums'
        : catalog.find(
            (instrument) =>
              instrument.program === track.instrument.number && instrument.id !== 'drums',
          )?.id || 'piano',
    ),
    trackNames: tracks.map((track, index) => track.name || `Track ${index + 1}`),
  };
}
export function melody(notes) {
  const groups = new Map();
  for (const note of notes.filter((item) => item.pitch >= 0 && item.pitch <= 127)) {
    const key = Math.round(((note.time * 108) / 60) * 4);
    if (!groups.has(key) || groups.get(key).pitch < note.pitch)
      groups.set(key, { ...note, track: 0 });
  }
  return [...groups.values()].sort((a, b) => a.time - b.time);
}
export function writeMidi(
  notes,
  parts,
  catalog,
  tempo,
  transpose,
  volumes,
  mutes,
  solos,
  meter = [4, 4],
) {
  const midi = new Midi();
  midi.header.setTempo(tempo);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: meter });
  parts.forEach((id, index) => {
    const track = midi.addTrack();
    const instrument = catalog.find((item) => item.id === id);
    track.name = instrument.en;
    track.channel = id === 'drums' ? 9 : index;
    track.instrument.number = instrument.program;
    if (volumes[index] <= 0 || mutes[index] || (solos.some(Boolean) && !solos[index])) return;
    notes
      .filter((note) => note.track === index)
      .forEach((note) =>
        track.addNote({
          midi: Math.max(0, Math.min(127, note.pitch + (id === 'drums' ? 0 : transpose))),
          time: (note.time * 108) / tempo,
          duration: (note.duration * 108) / tempo,
          velocity: Math.max(0.01, Math.min(1, (note.velocity / 127) * volumes[index])),
        }),
      );
  });
  return midi.toArray();
}
export function measureCells(notes, track, page, meter, transpose = 0) {
  const slots = Math.max(1, Math.round((meter[0] * 8) / meter[1]));
  return Array.from({ length: 4 }, (_, bar) => {
    const start = (page * 4 + bar) * slots;
    const cells = Array.from({ length: slots }, (_, offset) => {
      const at = start + offset;
      return [
        ...new Set(
          notes
            .filter(
              (note) =>
                note.track === track &&
                Math.round(((note.time * 108) / 60) * 2) <= at &&
                Math.max(
                  Math.round(((note.time * 108) / 60) * 2) + 1,
                  Math.round((((note.time + note.duration) * 108) / 60) * 2),
                ) > at,
            )
            .map((note) => Math.max(0, Math.min(127, note.pitch + transpose))),
        ),
      ]
        .sort((a, b) => a - b)
        .slice(-5);
    });
    const events = [];
    for (let at = 0; at < slots; ) {
      let run = 1;
      while (
        at + run < slots &&
        String(cells[at + run]) === String(cells[at]) &&
        !notes.some(
          (note) =>
            note.track === track && Math.round(((note.time * 108) / 60) * 2) === start + at + run,
        )
      )
        run++;
      let remaining = run;
      while (remaining) {
        const size = [8, 4, 2, 1].find((length) => length <= remaining);
        events.push({ pitches: cells[at], duration: { 8: 'w', 4: 'h', 2: 'q', 1: '8' }[size] });
        remaining -= size;
      }
      at += run;
    }
    return events;
  });
}
export function renderStaff(element, notes, track, page, meter = [4, 4], transpose = 0) {
  element.replaceChildren();
  const { Renderer, Stave, StaveNote, Voice, Formatter, Accidental } = Vex.Flow || Vex;
  const renderer = new Renderer(element, Renderer.Backends.SVG);
  renderer.resize(1200, 240);
  const context = renderer.getContext();
  const selected = notes.filter((note) => note.track === track);
  const clef =
    selected.length && selected.reduce((sum, note) => sum + note.pitch, 0) / selected.length < 60
      ? 'bass'
      : 'treble';
  const names = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
  measureCells(notes, track, page, meter, transpose).forEach((events, bar) => {
    const stave = new Stave(5 + bar * 295, 75, 290);
    if (!bar) stave.addClef(clef).addTimeSignature(meter.join('/'));
    stave.setContext(context).draw();
    const tickables = events.map((event) => {
      const keys = event.pitches.length
        ? event.pitches.map((pitch) => `${names[pitch % 12]}/${Math.floor(pitch / 12) - 1}`)
        : [clef === 'bass' ? 'd/3' : 'b/4'];
      const note = new StaveNote({
        clef,
        keys,
        duration: event.duration + (event.pitches.length ? '' : 'r'),
        auto_stem: true,
      });
      keys.forEach((key, i) => {
        if (key.includes('#')) note.addModifier(new Accidental('#'), i);
      });
      return note;
    });
    const voice = new Voice({ num_beats: meter[0], beat_value: meter[1] })
      .setStrict(false)
      .addTickables(tickables);
    new Formatter().joinVoices([voice]).format([voice], bar ? 265 : 205);
    voice.draw(context, stave);
  });
  element.querySelector('svg')?.setAttribute('aria-label', '量化五线谱预览');
}

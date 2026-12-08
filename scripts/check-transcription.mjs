import * as tf from '@tensorflow/tfjs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { transcribe } from '../tools/browser/pitch-core.js';
const root = new URL('../node_modules/@spotify/basic-pitch/model/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('model.json', root), 'utf8'));
const bytes = await readFile(new URL('group1-shard1of1.bin', root));
const model = tf.loadGraphModel(
  tf.io.fromMemory({
    modelTopology: manifest.modelTopology,
    weightSpecs: manifest.weightsManifest.flatMap((group) => group.weights),
    weightData: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }),
);
const samples = Float32Array.from({ length: 22050 * 3 }, (_, index) => {
  const time = index / 22050,
    envelope = Math.min(1, time * 30) * Math.min(1, (3 - time) * 15);
  return (
    0.3 * envelope * (Math.sin(2 * Math.PI * 440 * time) + 0.3 * Math.sin(2 * Math.PI * 880 * time))
  );
});
const notes = await transcribe(samples, model);
assert.ok(
  notes.some((note) => note.pitch === 69),
  'A4 was not recognized',
);
console.log(
  JSON.stringify({
    realModel: 'Spotify Basic Pitch 1.0.1',
    noteCount: notes.length,
    pitches: [...new Set(notes.map((note) => note.pitch))],
  }),
);
(await model).dispose();

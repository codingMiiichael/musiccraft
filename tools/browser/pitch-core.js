import * as tf from '@tensorflow/tfjs';
import { BasicPitch, outputToNotesPoly, noteFramesToTime } from '@spotify/basic-pitch';
export async function transcribe(samples, model, progress = () => {}) {
  await tf.setBackend('cpu');
  await tf.ready();
  const predictor = new BasicPitch(model);
  await predictor.model;
  const frames = [],
    onsets = [];
  tf.engine().startScope();
  try {
    await predictor.evaluateModel(
      samples,
      (frame, onset) => {
        frames.push(...frame);
        onsets.push(...onset);
      },
      progress,
    );
    return noteFramesToTime(outputToNotesPoly(frames, onsets, 0.35, 0.3, 8))
      .filter((note) => note.durationSeconds >= 0.08 && note.amplitude >= 0.15)
      .map((note) => ({
        pitch: note.pitchMidi,
        time: Math.max(0, note.startTimeSeconds),
        duration: note.durationSeconds,
        velocity: Math.max(20, Math.min(127, Math.round(note.amplitude * 127))),
        track: 0,
      }));
  } finally {
    tf.engine().endScope();
  }
}

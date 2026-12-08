import { build } from 'esbuild';
import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
await mkdir('web/vendor', { recursive: true });
await mkdir('web/assets/basic-pitch', { recursive: true });
await build({
  entryPoints: ['tools/browser/music-tools.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  globalName: 'MusicCraftTools',
  outfile: 'web/vendor/music-tools.js',
  legalComments: 'linked',
});
await build({
  entryPoints: ['tools/browser/pitch-worker.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  outfile: 'web/vendor/pitch-worker.js',
  legalComments: 'linked',
});
for (const name of ['model.json', 'group1-shard1of1.bin'])
  await copyFile(
    'node_modules/@spotify/basic-pitch/model/' + name,
    'web/assets/basic-pitch/' + name,
  );
const licenses = [];
for (const name of ['@spotify/basic-pitch', '@tonejs/midi', '@tensorflow/tfjs', 'vexflow']) {
  for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
    try {
      licenses.push(`\n## ${name}\n\n` + (await readFile(`node_modules/${name}/${file}`, 'utf8')));
      break;
    } catch {}
  }
}
await writeFile('web/vendor/THIRD-PARTY-LICENSES.txt', licenses.join('\n'));
console.log('Built local MIDI, notation and audio-transcription browser tools.');

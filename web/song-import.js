'use strict';
window.MusicCraftSongImport = (() => {
  let file = null,
    sourceURL = null,
    worker = null,
    task = null;
  const root = () => document.querySelector('[data-song-import]');
  function view() {
    return `<section class="song-import" data-song-import aria-label="加入我的音乐"><div class="section-head"><div><h3>加入你自己的音乐</h3><p>上传歌曲后，可以先转成音符草稿继续编曲，也可以交给音乐模型重新改编。</p></div></div><label class="field-label">选择音频<input id="song-import-file" type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"></label><p class="helper" data-song-filename>支持浏览器可解码的音频，最大 30 MB。</p><audio controls preload="metadata" data-song-preview hidden></audio><div class="song-import-controls"><label>片段起点（秒）<input id="song-import-start" type="number" min="0" step="0.1" value="0"></label><label>处理长度（秒）<input id="song-import-duration" type="number" min="3" max="40" step="1" value="20"></label><label>谱面参考速度 BPM<input id="song-import-bpm" type="number" min="20" max="300" value="108"></label></div><div class="song-import-actions"><button class="btn btn-primary" data-song-action="transcribe">转为可编辑曲谱</button><button class="btn btn-outline" data-song-action="remix">用音乐模型改编</button><button class="text-btn" data-song-action="cancel" hidden>取消处理</button></div><p class="helper" data-song-progress role="status">尚未选择音频。</p><p class="helper">音频转谱为实验功能，在本机浏览器运行。清唱、钢琴或单一乐器更可靠；完整歌曲可能混入伴奏音符，不能保证还原原曲总谱。转谱后请校对，再选择旋律声部进行 Remix。</p></section>`;
  }
  function status(message) {
    const node = root()?.querySelector('[data-song-progress]');
    if (node) node.textContent = CoLocale.text(message);
  }
  function busy(value) {
    root()
      ?.querySelectorAll('input,[data-song-action]')
      .forEach((node) => {
        node.disabled = value && node.dataset.songAction !== 'cancel';
      });
    const cancel = root()?.querySelector('[data-song-action="cancel"]');
    if (cancel) cancel.hidden = !value;
  }
  function params() {
    if (!file) throw Error('请先选择自己的音频文件');
    const start = Number(document.getElementById('song-import-start').value),
      duration = Number(document.getElementById('song-import-duration').value),
      tempo = Number(document.getElementById('song-import-bpm').value);
    if (
      ![start, duration, tempo].every(Number.isFinite) ||
      start < 0 ||
      duration < 3 ||
      duration > 40 ||
      tempo < 20 ||
      tempo > 300
    )
      throw Error('请检查片段起点、处理长度和参考速度');
    return { start, duration, tempo };
  }
  async function clip(input, start, duration, sampleRate = 22050, mono = true, signal) {
    const ctx = new AudioContext();
    try {
      const decoded = await ctx.decodeAudioData(await input.arrayBuffer());
      signal?.throwIfAborted();
      if (start >= decoded.duration) throw Error('片段起点超过音频长度');
      const length = Math.min(duration, decoded.duration - start);
      if (length < 3) throw Error('所选音频片段需要至少 3 秒');
      const target = new OfflineAudioContext(
        mono ? 1 : Math.min(2, decoded.numberOfChannels),
        Math.round(length * sampleRate),
        sampleRate,
      );
      const source = target.createBufferSource();
      source.buffer = decoded;
      source.connect(target.destination);
      source.start(0, start, length);
      const buffer = await target.startRendering();
      signal?.throwIfAborted();
      return buffer;
    } finally {
      await ctx.close();
    }
  }
  function wav(buffer) {
    const channels = buffer.numberOfChannels,
      bytes = new ArrayBuffer(44 + buffer.length * channels * 2),
      view = new DataView(bytes);
    const word = (offset, text) =>
      [...text].forEach((letter, i) => view.setUint8(offset + i, letter.charCodeAt(0)));
    word(0, 'RIFF');
    view.setUint32(4, bytes.byteLength - 8, true);
    word(8, 'WAVE');
    word(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    word(36, 'data');
    view.setUint32(40, bytes.byteLength - 44, true);
    const data = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i));
    for (let i = 0; i < buffer.length; i++)
      for (let ch = 0; ch < channels; ch++) {
        const n = Math.max(-1, Math.min(1, data[ch][i]));
        view.setInt16(44 + (i * channels + ch) * 2, Math.round(n * (n < 0 ? 32768 : 32767)), true);
      }
    return bytes;
  }
  document.addEventListener('change', (event) => {
    if (event.target.id !== 'song-import-file') return;
    const selected = event.target.files?.[0];
    if (!selected) return;
    if (selected.size > 30 * 1024 * 1024) {
      status('音频不能超过 30 MB。');
      event.target.value = '';
      return;
    }
    file = selected;
    if (sourceURL) URL.revokeObjectURL(sourceURL);
    sourceURL = URL.createObjectURL(file);
    const player = root().querySelector('[data-song-preview]');
    player.src = sourceURL;
    player.hidden = false;
    root().querySelector('[data-song-filename]').textContent = file.name;
    status('音频已就绪，选择转谱或模型改编。');
  });
  document.addEventListener(
    'play',
    (event) => {
      if (!event.target.matches?.('[data-song-preview]')) return;
      audio.pause();
      CoRemix.stop();
      if (studioPlaying) stopStudio();
      document.querySelectorAll('[data-agent-output] audio').forEach((node) => node.pause());
    },
    true,
  );
  document.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-song-action]')?.dataset.songAction;
    if (!action) return;
    if (action === 'cancel') {
      task?.abort();
      worker?.terminate();
      worker = null;
      return;
    }
    if (task) return;
    let controller;
    try {
      const { start, duration, tempo } = params();
      controller = new AbortController();
      task = controller;
      busy(true);
      status('正在解码所选音频片段…');
      const buffer = await clip(
        file,
        start,
        duration,
        action === 'remix' ? 44100 : 22050,
        action !== 'remix',
        controller.signal,
      );
      root().querySelector('[data-song-preview]').pause();
      if (action === 'remix') {
        if (buffer.duration < 10)
          throw Error('模型改编需要至少 10 秒片段；转谱可以使用 3 秒片段。');
        const selected = new File([wav(buffer)], file.name.replace(/\.[^.]+$/, '') + '-clip.wav', {
          type: 'audio/wav',
        });
        controller.signal.throwIfAborted();
        MusicCraftAgent.useSource(selected, buffer.duration);
        status('已送入改编工作区，确认要求后点击生成。');
      } else {
        if (location.protocol === 'file:')
          throw Error('音频转谱需要通过 HTTP 打开网站，请使用 npm start。');
        const samples = buffer.getChannelData(0).slice();
        const notes = await new Promise((resolve, reject) => {
          worker = new Worker('vendor/pitch-worker.js');
          const abort = () => reject(new DOMException('Cancelled', 'AbortError'));
          controller.signal.addEventListener('abort', abort, { once: true });
          worker.onmessage = ({ data }) => {
            if (data.error) reject(Error(data.error));
            else if (data.notes) resolve(data.notes);
            else
              status(
                CoLocale.language === 'en'
                  ? `Transcribing audio: ${Math.round(data.progress * 100)}%`
                  : `正在识别音符：${Math.round(data.progress * 100)}%`,
              );
          };
          worker.onerror = () =>
            reject(Error('转谱模型加载或推理失败，请确认使用新版网页并重试。'));
          worker.postMessage({ samples }, [samples.buffer]);
        });
        controller.signal.throwIfAborted();
        if (notes.length > 20000) throw Error('识别的音符过多，请缩短片段或换用单一乐器录音');
        CoStudio.importNotes(notes, file.name.replace(/\.[^.]+$/, '') + ' · 音符草稿', tempo);
        status('转谱完成，请在编曲区校对音符后进行 Remix。');
      }
    } catch (error) {
      status(error.name === 'AbortError' ? '已取消处理' : error.message);
    } finally {
      worker?.terminate();
      worker = null;
      task = null;
      busy(false);
    }
  });
  return { view, clip, wav };
})();

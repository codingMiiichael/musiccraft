'use strict';
window.CoStudio = (() => {
  const catalog = MusicCatalog.instruments,
    styles = MusicCatalog.styles;
  const find = (id) => catalog.find((i) => i.id === id);
  const state = {
    style: 'classical',
    parts: ['piano', 'strings', 'cello', 'harp'],
    pans: [-0.15, 0.25, -0.2, 0.15],
    melody: null,
    target: null,
    category: '全部',
    request: 0,
    preview: [],
    trackNames: null,
    sourceName: '晴日来信',
    original: null,
    imported: false,
    meter: [4, 4],
    page: 0,
    previewTrack: 0,
    editing: null,
  };
  let initializing;
  async function initialize() {
    if (state.melody) return;
    initializing ||= ensureScore().then(() => {
      if (state.melody) return;
      state.melody = score.notes
        .filter((n) => n.track === 0 && n.pitch >= 65)
        .map((n) => ({ ...n }));
      studioNotes = CoScore.arrange(state.melody, state.style, state.parts);
    });
    await initializing;
  }
  function view() {
    const preset = styles.find((s) => s.id === state.style);
    return `<div class="view-title studio-header"><section><p class="eyebrow">BUILD YOUR OWN UNEXPECTED SOUND.</p><h1>编曲，放开玩。</h1><p>让二胡领唱，让贝斯蹦迪。换乐器、加声部，亲手听见反差。</p></section><div><label class="btn btn-outline midi-upload-label" for="midi-upload">${icon('upload')}导入 MIDI<input type="file" id="midi-upload" class="file-input" accept=".mid,.midi"></label><button class="btn btn-primary" data-action="export-midi">${icon('download')}导出 MIDI</button></div></div>
    <section class="instrument-intro"><div><span class="card-icon">${icon('music-2')}</span><div><h2>你的乐器架，今天想加谁？</h2><p>31 种音色 · 二胡真实采样 · 最多 8 个声部</p></div></div><button class="btn btn-primary" data-add-instrument ${state.parts.length >= 8 ? 'disabled' : ''}>${icon('plus')}添加乐器</button></section>
    <div class="studio-toolbar"><strong id="studio-name">${MusicCraftTools.escape(studioName)}</strong><span class="spacer"></span><label>配器起点<select id="studio-preset" aria-label="选择编曲风格">${styles.map((s) => `<option value="${s.id}" ${s.id === state.style ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label><label>速度 <input type="number" id="studio-bpm" aria-label="编曲速度 BPM" min="20" max="300" value="${bpm}"> BPM</label><label>移调 <select id="studio-key" aria-label="移调半音">${[-2, -1, 0, 1, 2].map((v) => `<option value="${v}" ${v === transpose ? 'selected' : ''}>${v === 0 ? '原调' : (v > 0 ? '＋' : '−') + Math.abs(v) + ' 半音'}</option>`).join('')}</select></label><button class="text-btn" data-action="reset-studio">重置</button></div>
    ${scorePanel()}<div class="studio-layout"><section class="studio-main"><div class="bar-ruler"><span>声部 / 钢琴卷帘</span><div>${Array.from({ length: 4 }, (_, i) => `<span>${state.page * 4 + i + 1}</span>`).join('')}</div></div>${state.parts
      .map((id, k) => {
        const ins = find(id);
        return `<div class="studio-track ${mutes[k] ? 'muted' : ''}" data-track="${k}"><div class="track-controls"><button class="instrument-name" data-change-instrument="${k}" title="更换乐器">${icon(ins.icon)}<span>${ins.name}</span>${icon('chevrons-up-down')}</button><div class="track-mix"><button class="mix-btn ${mutes[k] ? 'active' : ''}" data-mute="${k}" aria-label="静音${ins.name}" aria-pressed="${mutes[k]}">M</button><button class="mix-btn ${solos[k] ? 'active' : ''}" data-solo="${k}" aria-label="独奏${ins.name}" aria-pressed="${solos[k]}">S</button><input type="range" min="0" max="1" step=".01" value="${volumes[k]}" data-mix="${k}" aria-label="${ins.name}音量"><button class="track-remove" data-remove-part="${k}" aria-label="移除${ins.name}" ${state.parts.length <= 1 ? 'disabled' : ''}>${icon('x')}</button></div></div><div class="piano-roll" id="roll-${k}" aria-label="${ins.name}当前谱页音符"></div></div>`;
      })
      .join(
        '',
      )}<div class="studio-bottom"><button class="btn btn-primary" data-action="studio-play" id="studio-play">${icon(studioPlaying ? 'pause' : 'play')}${studioPlaying ? '暂停编曲' : '播放编曲'}</button><span>M 静音 · S 独奏 · 滑杆调整音量</span><span id="studio-time">${time(studioPosition)}</span></div></section>
    <aside class="studio-side"><section class="panel studio-palette"><h3>试点不按常理的</h3><p>这些组合会真正改变音符、节奏和乐器。</p>${[
      'erhu',
      'circus',
      'chiptune',
      'rock',
      'folk',
      'jazz',
    ]
      .map((id) => {
        const s = styles.find((s) => s.id === id);
        return `<button class="suggestion ${id === state.style ? 'selected' : ''}" data-studio-preset="${id}">${icon(s.icon)}${s.name}</button>`;
      })
      .join(
        '',
      )}<div class="tip-box"><strong>一个小提示</strong><p>点击乐器名称就能替换音色。先按 S 单独听，再把其他乐器加回来。</p></div><button class="text-btn" data-action="soften">${icon('feather')}整体柔和一点</button></section></aside></div>
    <p class="helper model-usage-note">本区为本地 MIDI 与采样乐器编曲，不调用大模型。</p><p class="studio-info">导入 MIDI 会保留最多 8 个声部的音符与时序；选择配器起点会用所选旋律重新生成模板伴奏。五线谱仅是量化预览，编辑和导出使用实际音符。</p>`;
  }
  async function preset(id) {
    await initialize();
    stop();
    if (!state.melody?.length) {
      toast('请选择有旋律音符的声部');
      return;
    }
    const style = styles.find((s) => s.id === id) || styles[1];
    state.style = style.id;
    state.trackNames = null;
    state.parts = [...style.parts];
    state.pans = state.parts.map((_, i) => ((i % 3) - 1) * 0.2);
    mutes = state.parts.map(() => false);
    solos = state.parts.map(() => false);
    volumes = state.parts.map((_, i) => (i === 0 ? 0.75 : 0.5));
    studioNotes = CoScore.arrange(state.melody, state.style, state.parts, {
      inferHarmony: state.imported,
      leadIn: state.imported ? 0 : 1,
    });
    studioName = state.sourceName + ' · ' + style.name;
    state.meter = [4, 4];
    state.previewTrack = 0;
    state.page = 0;
    state.editing = null;
    studioPosition = 0;
    if (!state.imported) bpm = 108;
    transpose = 0;
    render();
  }
  async function paint() {
    await initialize();
    const notes = studioNotes || [];
    const startBeat = state.page * pageBeats(),
      endBeat = startBeat + pageBeats();
    state.parts.forEach((_, k) => {
      const el = document.querySelector(`#roll-${k}`);
      if (!el) return;
      const part = notes
        .map((note, index) => ({ ...note, index }))
        .filter(
          (note) =>
            note.track === k &&
            note.time < (endBeat * 60) / 108 &&
            note.time + note.duration > (startBeat * 60) / 108,
        );
      if (!part.length) {
        el.innerHTML = '';
        return;
      }
      const low = Math.min(...part.map((n) => n.pitch)),
        high = Math.max(...part.map((n) => n.pitch));
      el.innerHTML = part
        .map((note) => {
          const begin = Math.max(startBeat, (note.time * 108) / 60),
            end = Math.min(endBeat, ((note.time + note.duration) * 108) / 60);
          return `<button type="button" class="note" data-edit-note="${note.index}" style="left:${((begin - startBeat) / pageBeats()) * 100}%;width:${Math.max(0.4, ((end - begin) / pageBeats()) * 100)}%;top:${8 + ((high - note.pitch) / Math.max(1, high - low)) * 65}%" aria-label="编辑音符 MIDI ${note.pitch}" title="MIDI ${note.pitch}"></button>`;
        })
        .join('');
    });
    const staff = document.getElementById('notation-preview');
    if (staff) {
      if (state.meter[1] > 8)
        staff.innerHTML = '<p class="helper">该拍号暂不支持五线谱预览，可在钢琴卷帘中编辑。</p>';
      else if (state.parts[state.previewTrack] === 'drums')
        staff.innerHTML = '<p class="helper">鼓声部请使用下方钢琴卷帘编辑。</p>';
      else
        try {
          MusicCraftTools.renderStaff(
            staff,
            notes,
            state.previewTrack,
            state.page,
            state.meter,
            transpose,
          );
        } catch {
          staff.innerHTML =
            '<p class="helper">这一页暂时无法排版，仍可在钢琴卷帘编辑和导出 MIDI。</p>';
        }
    }
  }

  async function play() {
    await initialize();
    if (studioPlaying) return;
    if (!studioNotes?.length) {
      toast('没有可播放的音符');
      return;
    }
    audio.pause();
    document.querySelectorAll('audio').forEach((player) => player.pause());
    updatePlayer();
    studioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    await studioContext.resume();
    const token = ++state.request;
    studioPlaying = true;
    const button = document.querySelector('#studio-play');
    if (button) {
      button.disabled = true;
      button.textContent = CoLocale.text('正在加载音色…');
    }
    try {
      await Promise.all([...new Set(state.parts)].map((id) => CoSampler.load(studioContext, id)));
      if (token !== state.request) return;
      state.preview.forEach((n) => {
        try {
          n.stop();
        } catch {}
      });
      state.preview = [];
      studioMaster = studioContext.createGain();
      studioMaster.gain.value = 0.34 * Number(document.querySelector('#volume').value);
      const compressor = studioContext.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.ratio.value = 6;
      studioMaster.connect(compressor);
      compressor.connect(studioContext.destination);
      studioGains = state.parts.map((_, i) => {
        const g = studioContext.createGain(),
          pan = studioContext.createStereoPanner();
        g.gain.value = volumes[i];
        pan.pan.value = state.pans[i] || 0;
        g.connect(pan);
        pan.connect(studioMaster);
        return g;
      });
      mix();
      const ratio = bpm / 108,
        base = studioContext.currentTime + 0.08;
      const end = Math.max(...studioNotes.map((n) => (n.time + n.duration) / ratio)) + 1;
      if (studioPosition >= end - 0.1) studioPosition = 0;
      studioStarted = base - studioPosition;
      const jobs = studioNotes.map(async (n) => {
        const start = n.time / ratio - studioPosition,
          dur = n.duration / ratio;
        if (start + dur < 0) return;
        const nodes = await CoSampler.schedule(
          studioContext,
          state.parts[n.track],
          state.parts[n.track] === 'drums'
            ? n.pitch
            : Math.min(127, Math.max(0, n.pitch + transpose)),
          base + Math.max(0, start),
          Math.max(0.03, dur + Math.min(0, start)),
          n.velocity / 127,
          studioGains[n.track],
        );
        studioNodes.push(...nodes);
      });
      await Promise.all(jobs);
      studioTimer = setInterval(() => {
        studioPosition = Math.max(0, studioContext.currentTime - studioStarted);
        const el = document.querySelector('#studio-time');
        if (el) el.textContent = time(studioPosition);
        if (studioPosition > end) {
          stop();
          studioPosition = 0;
        }
      }, 100);
      if (button) {
        button.disabled = false;
        button.innerHTML = icon('pause') + '暂停编曲';
      }
      icons();
    } catch (error) {
      stop();
      toast('音色加载失败，请重试。');
      throw error;
    }
  }
  function stop() {
    state.request++;
    if (studioPlaying && studioContext)
      studioPosition = Math.max(0, studioContext.currentTime - studioStarted);
    studioNodes.forEach((n) => {
      try {
        n.stop();
      } catch {}
    });
    studioNodes = [];
    studioMaster?.disconnect();
    clearInterval(studioTimer);
    studioPlaying = false;
    const b = document.querySelector('#studio-play');
    if (b) {
      b.disabled = false;
      b.innerHTML = icon('play') + '播放编曲';
      icons();
    }
  }
  function mix() {
    const solo = solos.some(Boolean);
    studioGains.forEach((g, i) =>
      g.gain.setTargetAtTime(
        mutes[i] || (solo && !solos[i]) ? 0 : (volumes[i] ?? 0.5),
        studioContext.currentTime,
        0.025,
      ),
    );
  }
  function mixUI() {
    state.parts.forEach((_, i) => {
      const row = document.querySelector(`[data-track="${i}"]`);
      if (!row) return;
      row.classList.toggle('muted', mutes[i]);
      for (const key of ['mute', 'solo']) {
        const b = row.querySelector(`[data-${key}]`),
          active = (key === 'mute' ? mutes : solos)[i];
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      row.querySelector('[data-mix]').value = volumes[i];
    });
    mix();
  }
  async function restart() {
    const was = studioPlaying;
    stop();
    studioPosition = 0;
    if (was) await play();
  }
  async function audition(id) {
    studioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    await studioContext.resume();
    await CoSampler.load(studioContext, id);
    state.preview.forEach((n) => {
      try {
        n.stop();
      } catch {}
    });
    state.preview = [];
    const gain = studioContext.createGain();
    gain.gain.value = 0.3;
    gain.connect(studioContext.destination);
    for (const [i, p] of (id === 'drums' ? [36, 42, 38, 42] : [69, 72, 76]).entries())
      state.preview.push(
        ...(await CoSampler.schedule(
          studioContext,
          id,
          p,
          studioContext.currentTime + 0.05 + i * 0.3,
          0.35,
          0.7,
          gain,
        )),
      );
  }
  function chooser(target) {
    state.target = target;
    state.category = '全部';
    document.querySelector('#modal-root').innerHTML =
      `<div class="modal-overlay"><section class="modal instrument-modal" role="dialog" aria-modal="true" aria-label="乐器架"><div class="modal-head"><div><p class="eyebrow">A NEW VOICE IN YOUR ARRANGEMENT</p><h2>${target === 'add' ? '给编曲加一位新成员' : '换一种音色，听听看。'}</h2></div><button class="icon-btn" data-action="close-modal" aria-label="关闭">${icon('x')}</button></div><label class="search instrument-search">${icon('search')}<input id="instrument-search" aria-label="搜索乐器" placeholder="搜索二胡、吉他、萨克斯…"></label><div class="instrument-categories">${['全部', ...new Set(catalog.map((i) => i.group))].map((g) => `<button class="suggestion ${g === '全部' ? 'active' : ''}" data-instrument-category="${g}">${g}</button>`).join('')}</div><div class="instrument-library">${catalog.map((i) => `<article class="instrument-option" data-instrument-id="${i.id}" data-instrument-group="${i.group}" data-search="${i.name} ${i.en.toLowerCase()}"><button class="instrument-choose" data-instrument-choice="${i.id}"><span class="instrument-symbol">${icon(i.icon)}</span><strong>${i.name}</strong><small>${i.id === 'erhu' ? '伯克利 BISA · 真实录音' : i.id === 'drums' ? '鼓组合成' : i.group}</small></button><button class="icon-btn" data-audition="${i.id}" aria-label="试听${i.name}">${icon('volume-2')}</button></article>`).join('')}</div><p class="helper">先点喇叭试听，再点乐器名称加入。二胡录音来自伯克利 BISA；通用音色使用 FluidR3 音源。<a href="assets/instrument-credits.html" target="_blank" rel="noopener">音源署名与授权</a></p></section></div>`;
    icons();
    document.querySelector('#instrument-search').focus();
  }
  function filter() {
    const query = document.querySelector('#instrument-search').value.toLowerCase();
    document
      .querySelectorAll('.instrument-option')
      .forEach(
        (el) =>
          (el.hidden =
            !(state.category === '全部' || el.dataset.instrumentGroup === state.category) ||
            !el.dataset.search.toLowerCase().includes(query)),
      );
  }
  async function choose(id) {
    await initialize();
    stop();
    const target = state.target;
    if (target === 'add') {
      if (state.parts.length >= 8) return;
      const index = state.parts.length;
      state.parts.push(id);
      state.pans.push(index % 2 ? 0.2 : -0.2);
      volumes.push(0.45);
      mutes.push(false);
      solos.push(false);
      studioNotes.push(
        ...CoScore.additional(state.melody, index, id, {
          inferHarmony: state.imported,
          leadIn: state.imported ? 0 : 1,
        }),
      );
    } else {
      const wasDrum = state.parts[target] === 'drums';
      state.parts[target] = id;
      if (wasDrum !== (id === 'drums')) {
        studioNotes = studioNotes.filter((n) => n.track !== target);
        studioNotes.push(
          ...CoScore.additional(state.melody, target, id, {
            inferHarmony: state.imported,
            leadIn: state.imported ? 0 : 1,
          }),
        );
      }
    }
    studioPosition = 0;
    document.querySelector('#modal-root').innerHTML = '';
    render();
    toast('已更新乐器，点播放听听变化。');
  }
  function remove(index) {
    stop();
    if (state.parts.length <= 1) return;
    state.parts.splice(index, 1);
    state.pans.splice(index, 1);
    mutes.splice(index, 1);
    solos.splice(index, 1);
    volumes.splice(index, 1);
    studioNotes = studioNotes
      .filter((n) => n.track !== index)
      .map((n) => ({ ...n, track: n.track > index ? n.track - 1 : n.track }));
    state.previewTrack = Math.min(state.previewTrack, state.parts.length - 1);
    state.editing = null;
    studioPosition = 0;
    render();
  }
  function pageBeats() {
    return (4 * state.meter[0] * 4) / state.meter[1];
  }
  function pageCount() {
    return Math.max(
      1,
      Math.ceil(
        Math.max(
          0,
          ...(studioNotes || []).map((note) => ((note.time + note.duration) * 108) / 60),
        ) / pageBeats(),
      ),
    );
  }
  function scorePanel() {
    const note =
      state.editing === 'new'
        ? {
            pitch: 60,
            time: (state.page * pageBeats() * 60) / 108,
            duration: 60 / 108,
            velocity: 90,
          }
        : studioNotes?.[state.editing];
    return `<section class="score-panel"><div class="score-heading"><h3>可编辑曲谱</h3><label>预览声部<select id="score-track">${state.parts.map((id, index) => `<option value="${index}" ${index === state.previewTrack ? 'selected' : ''}>${index + 1} · ${state.trackNames?.[index] ? MusicCraftTools.escape(state.trackNames[index]) + ' · ' : ''}${find(id).name}</option>`).join('')}</select></label><button class="btn btn-outline" data-score-action="add">添加音符</button>${state.original ? '<button class="text-btn" data-score-action="restore">还原导入的 MIDI</button>' : ''}</div><p class="helper">五线谱按八分音符量化，显示当前四小节；点击下方音符可修改音高、起点、时长或删除。导出保留实际时值。编辑后请导出 MIDI 保存。</p><div class="score-pagination"><button class="icon-btn" data-score-action="previous" ${!state.page ? 'disabled' : ''} aria-label="上一谱页">${icon('chevron-left')}</button><span>${state.page + 1} / ${pageCount()}</span><button class="icon-btn" data-score-action="next" ${state.page >= pageCount() - 1 ? 'disabled' : ''} aria-label="下一谱页">${icon('chevron-right')}</button><button class="text-btn" data-score-action="remix">以此声部生成 Remix</button></div><div id="notation-preview" class="notation-preview"></div>${state.editing !== null && note ? `<form id="note-editor" class="note-editor"><label>MIDI 音高<input name="pitch" type="number" min="0" max="127" value="${note.pitch}" required></label><label>起点（拍）<input name="start" type="number" min="0" step="any" value="${((note.time * 108) / 60).toFixed(4)}" required></label><label>时长（拍）<input name="duration" type="number" min="0.01" step="any" value="${((note.duration * 108) / 60).toFixed(4)}" required></label><label>力度<input name="velocity" type="number" min="1" max="127" value="${note.velocity}" required></label><button class="btn btn-primary" type="submit">保存音符</button>${state.editing === 'new' ? '' : '<button class="btn btn-outline" type="button" data-score-action="delete">删除音符</button>'}<button class="text-btn" type="button" data-score-action="cancel">取消</button></form>` : ''}</section>`;
  }
  function applyImport(parsed, name) {
    stop();
    state.imported = true;
    state.sourceName = name;
    state.original = { ...parsed, name, notes: parsed.notes.map((note) => ({ ...note })) };
    restoreImport();
  }
  function restoreImport() {
    const parsed = state.original;
    if (!parsed) return;
    stop();
    state.parts = [...parsed.parts];
    state.meter = [...parsed.meter];
    state.sourceName = parsed.name;
    const lead = Math.max(
      0,
      parsed.parts.findIndex((id) => id !== 'drums'),
    );
    state.melody = MusicCraftTools.melody(
      parsed.notes.filter((note) => note.track === lead && parsed.parts[note.track] !== 'drums'),
    );
    state.trackNames = parsed.trackNames || null;
    studioNotes = parsed.notes.map((note) => ({ ...note }));
    bpm = parsed.bpm;
    transpose = 0;
    mutes = state.parts.map(() => false);
    solos = state.parts.map(() => false);
    volumes = state.parts.map(() => 0.75);
    state.pans = state.parts.map(() => 0);
    state.page = 0;
    state.previewTrack = lead;
    state.editing = null;
    studioPosition = 0;
    studioName = state.sourceName + ' · MIDI';
    render();
  }
  async function importMidi(file) {
    if (!file) return;
    try {
      const parsed = MusicCraftTools.readMidi(await file.arrayBuffer(), catalog);
      applyImport(parsed, file.name.replace(/\.midi?$/i, ''));
      toast(
        parsed.variableTempo
          ? '已保留原始时间映射；变速 MIDI 导出时使用当前固定速度。'
          : '已导入各声部，可查看曲谱并编辑音符。',
      );
    } catch (error) {
      toast('无法读取：' + error.message);
      return false;
    }
  }
  function importNotes(notes, name, tempo = 108) {
    if (!notes.length) throw Error('没有识别到音符，请换用清唱或单一乐器录音');
    applyImport(
      {
        notes: notes.map((note) => ({
          ...note,
          time: (note.time * tempo) / 108,
          duration: (note.duration * tempo) / 108,
        })),
        parts: ['piano'],
        meter: [4, 4],
        bpm: tempo,
      },
      name,
    );
    setView('arrange');
  }
  async function exportMidi() {
    await initialize();
    const bytes = MusicCraftTools.writeMidi(
      studioNotes,
      state.parts,
      catalog,
      bpm,
      transpose,
      volumes,
      mutes,
      solos,
      state.meter,
    );
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
    download(url, 'MusicCraft-' + state.sourceName + '.mid');
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('已导出当前乐器、音符与速度。');
  }
  document.addEventListener('submit', (event) => {
    if (event.target.id !== 'note-editor') return;
    event.preventDefault();
    const data = new FormData(event.target);
    const pitch = Number(data.get('pitch')),
      start = Number(data.get('start')),
      duration = Number(data.get('duration')),
      velocity = Number(data.get('velocity'));
    if (
      ![pitch, start, duration, velocity].every(Number.isFinite) ||
      !Number.isInteger(pitch) ||
      pitch < 0 ||
      pitch > 127 ||
      start < 0 ||
      duration < 0.01 ||
      start + duration > 200000 ||
      velocity < 1 ||
      velocity > 127
    ) {
      toast('请填写有效的音符参数');
      return;
    }
    stop();
    const old =
      state.editing === 'new' ? { track: state.previewTrack } : studioNotes[state.editing];
    const note = {
      ...old,
      pitch,
      time: (start * 60) / 108,
      duration: (duration * 60) / 108,
      velocity: Math.round(velocity),
    };
    if (state.editing === 'new') studioNotes.push(note);
    else studioNotes[state.editing] = note;
    state.melody = MusicCraftTools.melody(
      studioNotes.filter(
        (item) => item.track === state.previewTrack && state.parts[item.track] !== 'drums',
      ),
    );
    state.editing = null;
    studioPosition = 0;
    render();
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.editNote !== undefined) {
      state.editing = Number(button.dataset.editNote);
      state.previewTrack = studioNotes[state.editing].track;
      render();
      document.getElementById('note-editor')?.scrollIntoView({ block: 'nearest' });
    }
    const action = button.dataset.scoreAction;
    if (!action) return;
    if (action === 'previous') state.page = Math.max(0, state.page - 1);
    if (action === 'next') state.page = Math.min(pageCount() - 1, state.page + 1);
    if (action === 'add') state.editing = 'new';
    if (action === 'cancel') state.editing = null;
    if (action === 'delete') {
      stop();
      studioNotes.splice(state.editing, 1);
      state.editing = null;
      studioPosition = 0;
      state.melody = MusicCraftTools.melody(
        studioNotes.filter(
          (item) => item.track === state.previewTrack && state.parts[item.track] !== 'drums',
        ),
      );
    }
    if (action === 'restore') {
      restoreImport();
      return;
    }
    if (action === 'remix') {
      const selected = studioNotes.filter(
        (note) => note.track === state.previewTrack && state.parts[note.track] !== 'drums',
      );
      if (!selected.length) {
        toast('请选择有旋律音符的声部');
        return;
      }
      state.melody = MusicCraftTools.melody(selected);
      preset(state.style);
      return;
    }
    state.page = Math.min(state.page, pageCount() - 1);
    render();
  });
  document.addEventListener('change', (event) => {
    if (event.target.id === 'score-track') {
      state.previewTrack = Number(event.target.value);
      state.melody = MusicCraftTools.melody(
        studioNotes.filter(
          (note) => note.track === state.previewTrack && state.parts[note.track] !== 'drums',
        ),
      );
      state.editing = null;
      render();
    }
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.hasAttribute('data-add-instrument')) chooser('add');
      if (b.dataset.changeInstrument !== undefined) chooser(+b.dataset.changeInstrument);
      if (b.dataset.instrumentCategory) {
        state.category = b.dataset.instrumentCategory;
        document
          .querySelectorAll('[data-instrument-category]')
          .forEach((x) => x.classList.toggle('active', x === b));
        filter();
      }
      if (b.dataset.audition) await audition(b.dataset.audition);
      if (b.dataset.instrumentChoice) await choose(b.dataset.instrumentChoice);
      if (b.dataset.removePart !== undefined) remove(+b.dataset.removePart);
      if (b.dataset.studioPreset) await preset(b.dataset.studioPreset);
      if (b.dataset.openStudioPreset) {
        await preset(b.dataset.openStudioPreset);
        setView('arrange');
      }
    } catch (error) {
      toast('音色加载失败，请重试。');
    }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'instrument-search') filter();
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'studio-preset') preset(e.target.value);
  });
  return {
    view,
    paint,
    play,
    stop,
    mix,
    mixUI,
    restart,
    exportMidi,
    importMidi,
    importNotes,
    preset,
    reset: () => preset('classical'),
    focus: () => {
      volumes = state.parts.map((_, i) => (i === 0 ? 0.9 : 0.25));
      mixUI();
    },
    get parts() {
      return state.parts;
    },
  };
})();

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

test('the complete page boots with a rendered score and the user-audio import controls', async () => {
  const web = resolve(import.meta.dirname, '../web');
  const { document, window } = parseHTML(await readFile(join(web, 'index.html'), 'utf8'));
  const create = document.createElement.bind(document);
  const context = new Proxy(
    { measureText: (text) => ({ width: String(text).length * 7 }) },
    {
      get: (obj, key) => obj[key] || (() => {}),
      set: (obj, key, value) => ((obj[key] = value), true),
    },
  );
  document.createElement = (tag) => {
    const element = create(tag);
    if (tag === 'canvas') element.getContext = () => context;
    return element;
  };
  window.HTMLCanvasElement.prototype.getContext = () => context;
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.HTMLElement.prototype.focus = function () {};
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { top: 0, bottom: 500, height: 500, width: 1000 };
  };
  const events = {};
  const store = () => ({ getItem: () => null, setItem() {} });
  const scope = {
    document,
    console,
    localStorage: store(),
    sessionStorage: store(),
    location: { hash: '#arrange', protocol: 'http:' },
    NodeFilter: { SHOW_TEXT: 4 },
    Node: window.Node,
    Event: window.Event,
    URL,
    Blob,
    FormData: class extends FormData {
      constructor(form) {
        super();
        for (const input of form?.querySelectorAll('input[name]') || [])
          this.set(input.name, input.value);
      }
    },
    devicePixelRatio: 1,
    innerHeight: 900,
    Audio: class {
      constructor() {
        this.paused = true;
        this.volume = 0.7;
      }
      pause() {}
      addEventListener() {}
    },
    addEventListener: (name, fn) => (events[name] ||= []).push(fn),
    dispatchEvent: (event) => (events[event.type] || []).forEach((fn) => fn(event)),
    getComputedStyle: () => ({ color: '#333', getPropertyValue: () => '#333' }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    requestAnimationFrame: (fn) => queueMicrotask(fn),
    ResizeObserver: class {
      observe() {}
    },
    setTimeout: (fn, time) => {
      const timer = setTimeout(fn, time);
      timer.unref();
      return timer;
    },
    clearTimeout,
    clearInterval,
    fetch: async (path) => {
      if (String(path).startsWith('/api/'))
        return {
          ok: true,
          json: async () =>
            path === '/api/library' ? { items: [] } : { engines: [], planners: [] },
        };
      const data = await readFile(join(web, String(path).replace(/^\//, '')));
      return {
        ok: true,
        json: async () => JSON.parse(data.toString()),
        arrayBuffer: async () =>
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      };
    },
  };
  scope.window = scope;
  const sandbox = vm.createContext(scope);
  const scripts = [...document.querySelectorAll('script[defer][src]')]
    .map((script) => script.getAttribute('src'))
    .filter((path) => path !== 'assets/lucide.min.js');
  for (const path of scripts)
    vm.runInContext(await readFile(join(web, path), 'utf8'), sandbox, { filename: path });
  await new Promise((done) => setTimeout(done, 50));
  assert.ok(
    document.querySelector('#notation-preview svg'),
    document.querySelector('#notation-preview')?.textContent,
  );
  assert.ok(document.querySelector('#song-import-file'));
  assert.ok(document.querySelector('[data-song-action="transcribe"]'));
  assert.ok(document.querySelector('#score-track'));
  assert.ok(document.querySelectorAll('[data-edit-note]').length > 0);
  assert.equal(document.querySelectorAll('.nav-item[aria-current="location"]').length, 1);
  assert.equal(document.getElementById('favorites').previousElementSibling.id, 'library');
  document.querySelector('#library [data-fav="pop"]').click();
  assert.ok(document.querySelector('#favorites [data-play="pop"]'));
  assert.ok(document.querySelector('#library [data-play="pop"]'));
  document.querySelector('.nav-item[data-view="favorites"]').click();
  assert.equal(scope.location.hash, 'favorites');
  assert.match(document.getElementById('library').textContent, /每个版本，都值得听见/);
  const filter = document.getElementById('library-filter');
  filter
    .querySelectorAll('option')
    .forEach((option) => option.toggleAttribute('selected', option.value === 'trash'));
  filter.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.ok(document.querySelector('#favorites [data-play="pop"]'));
  document.querySelector('#favorites [data-fav="pop"]').click();
  assert.equal(document.querySelector('#favorites [data-play="pop"]'), null);
  assert.equal(document.getElementById('library-filter').value, 'trash');

  document.querySelector('[data-edit-note="0"]').click();
  const editor = document.getElementById('note-editor');
  assert.ok(editor);
  editor.querySelector('[name="pitch"]').value = '72';
  editor.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(document.querySelector('[data-edit-note="0"]').getAttribute('title'), 'MIDI 72');
});

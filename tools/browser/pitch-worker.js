import { transcribe } from './pitch-core.js';
self.onmessage = async (event) => {
  try {
    const notes = await transcribe(
      event.data.samples,
      new URL('../assets/basic-pitch/model.json', self.location.href).href,
      (progress) => self.postMessage({ progress }),
    );
    self.postMessage({ notes });
  } catch (error) {
    self.postMessage({ error: error.message || '音频转谱失败' });
  }
};

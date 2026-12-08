'use strict';
window.MusicCraftNavigation = (() => {
  const ids = ['workspace', 'arrange', 'examples', 'library', 'favorites'];
  let queued = false;
  function choose(rectangles, marker) {
    return (
      rectangles.find((item) => item.top <= marker && item.bottom > marker)?.id ||
      [...rectangles].reverse().find((item) => item.top <= marker)?.id ||
      rectangles[0]?.id
    );
  }
  function update() {
    queued = false;
    const positions = ids
      .map((id) => {
        const el = document.getElementById(id);
        return el
          ? { id, top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom }
          : null;
      })
      .filter(Boolean);
    const scrolling = document.scrollingElement || document.documentElement;
    const atBottom =
      Number.isFinite(scrolling?.scrollHeight) &&
      scrolling.scrollHeight > window.innerHeight &&
      (scrolling.scrollTop ?? window.scrollY ?? 0) + window.innerHeight >=
        scrolling.scrollHeight - 4;
    const id = atBottom
      ? positions.at(-1)?.id
      : choose(positions, Math.min(180, window.innerHeight * 0.25));
    document.querySelectorAll('.nav-item[data-view]').forEach((button) => {
      const active = button.dataset.view === id;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'location');
      else button.removeAttribute('aria-current');
    });
  }
  function schedule() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  }
  function start() {
    document.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    if (typeof ResizeObserver !== 'undefined')
      new ResizeObserver(schedule).observe(document.getElementById('main'));
    schedule();
  }
  return { start, update: schedule, choose };
})();

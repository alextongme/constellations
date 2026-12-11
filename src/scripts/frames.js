// Calls fn(now) once a frame, and keeps calling it when the page is out of
// sight. requestAnimationFrame stops dead in a hidden tab (another desktop, a
// minimised window, a tab behind this one), so there a timer takes over: the
// sky keeps turning and YOLO mode keeps talking and flying, and the picture is
// where it should be on the way back. Browsers slow a hidden page's timers,
// to once a second at most, unless it is playing sound, as the show is.
// Returns a function that stops it.
const HIDDEN_MS = 50;

export function everyFrame(fn) {
  let raf = 0;
  let timer = 0;
  const tick = (now) => {
    schedule();
    fn(now);
  };
  function schedule() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    if (document.hidden) timer = setTimeout(() => tick(performance.now()), HIDDEN_MS);
    else raf = requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', schedule);
  schedule();
  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
  };
}

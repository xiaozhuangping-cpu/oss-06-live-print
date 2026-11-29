// 离线录制用虚拟时钟（只在 URL 带 ?offline 时生效，必须在 main.js 之前加载）。
// 接管 performance.now / Date.now / requestAnimationFrame / setTimeout / setInterval 和 CSS 动画，
// 由 window.__step(ms) 推进时间：不管电脑实际多快，录出来都是严格 30fps、不掉帧。
(function () {
  if (!/[?&]offline\b/.test(location.search)) return;
  const perf0 = performance.now(), date0 = Date.now();
  let vt = perf0;
  performance.now = () => vt;
  Date.now = () => date0 + (vt - perf0);

  let rafQ = [], rafId = 0;
  window.requestAnimationFrame = (cb) => { rafQ.push({ id: ++rafId, cb }); return rafId; };
  window.cancelAnimationFrame = (id) => { rafQ = rafQ.filter((r) => r.id !== id); };

  const timers = new Map();
  let tid = 0;
  window.setTimeout = (fn, ms = 0, ...a) => { timers.set(++tid, { t: vt + Math.max(0, ms), fn: () => fn(...a) }); return tid; };
  window.clearTimeout = (id) => timers.delete(id);
  window.setInterval = (fn, ms = 0, ...a) => {
    const id = ++tid;
    const tick = () => { fn(...a); if (timers.has(id)) timers.set(id, { t: vt + ms, fn: tick }); };
    timers.set(id, { t: vt + ms, fn: tick });
    return id;
  };
  window.clearInterval = window.clearTimeout;

  window.__vt = () => vt;
  window.__step = (ms) => {
    vt += ms;
    // 到期的定时器（按时间顺序，可能触发新的定时器）
    for (let guard = 0; guard < 1000; guard++) {
      let due = null, dueId = 0;
      for (const [id, t] of timers) if (t.t <= vt && (!due || t.t < due.t)) { due = t; dueId = id; }
      if (!due) break;
      timers.delete(dueId);
      try { due.fn(); } catch (e) { console.error(e); }
    }
    // CSS 动画 / 过渡跟着虚拟时间走
    for (const a of document.getAnimations()) {
      a.pause();
      a.currentTime = (a.currentTime || 0) + ms;
    }
    const q = rafQ;
    rafQ = [];
    for (const r of q) { try { r.cb(vt); } catch (e) { console.error(e); } }
  };
})();

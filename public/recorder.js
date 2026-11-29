// demo 录制工具（只在 URL 带 ?record 时加载）：
// 把 3D 画面和 HTML 叠加层（规则面板、能量条、飘字、感谢横幅）逐帧合成到一块 2D 画布上，用 MediaRecorder 录成 webm，
// 录完 POST 到本机服务 /dev/recording 保存到 dist/。
export function createRecorder(stageEl) {
  const gl = stageEl.querySelector('canvas');
  const out = document.createElement('canvas');
  const ctx = out.getContext('2d');
  let raf = 0, rec = null, chunks = [];

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawOverlay(sx, sy, origin) {
    const els = stageEl.querySelectorAll('#hud .rules section, #hud .rules h4, #hud .rules li, #energy b, #energy i, #energy span, #energy em, #hud .float-text, #hud .thanks');
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      let op = parseFloat(cs.opacity);
      for (let p = el.parentElement; p && p !== stageEl; p = p.parentElement) op *= parseFloat(getComputedStyle(p).opacity);
      if (op < 0.02) continue;
      const r = el.getBoundingClientRect();
      const x = (r.left - origin.left) * sx, y = (r.top - origin.top) * sy, w = r.width * sx, h = r.height * sy;
      ctx.globalAlpha = op;
      const bg = cs.backgroundImage !== 'none' && el.classList.contains('thanks') ? 'grad' : cs.backgroundColor;
      if (bg === 'grad') {
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, '#ff8a00'); g.addColorStop(0.5, '#ff2e7e'); g.addColorStop(1, '#ffcf4a');
        ctx.fillStyle = el.classList.contains('tier3') ? '#6b72ff' : g;
        rr(x, y, w, h, h / 2); ctx.fill();
      } else if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        ctx.fillStyle = bg;
        rr(x, y, w, h, parseFloat(cs.borderTopLeftRadius) * sx || 0); ctx.fill();
      }
      if (el.matches('#energy i')) {
        const g = ctx.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, '#ff8fb3'); g.addColorStop(1, '#ff3d7f');
        ctx.fillStyle = g; rr(x, y, w, h, w / 2); ctx.fill();
      }
      // 只画「自己直接包含的文字」，子元素各自再画
      const lines = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).filter(Boolean);
      if (el.matches('#hud .rules li')) lines.unshift(el.querySelector('span')?.textContent || '');
      if (!lines.length && !el.matches('.thanks')) continue;
      ctx.fillStyle = cs.color;
      const fs = parseFloat(cs.fontSize) * sy;
      ctx.font = `${cs.fontWeight} ${fs}px "PingFang SC","Microsoft YaHei",sans-serif`;
      ctx.textBaseline = 'middle';
      if (el.matches('.thanks')) {
        ctx.textAlign = 'center';
        const b = el.querySelector('b'), s = el.querySelector('span');
        if (b) { ctx.font = `800 ${parseFloat(getComputedStyle(b).fontSize) * sy}px "PingFang SC",sans-serif`; ctx.fillText(b.textContent, x + w / 2, y + h * 0.36); }
        if (s) { ctx.font = `600 ${parseFloat(getComputedStyle(s).fontSize) * sy}px "PingFang SC",sans-serif`; ctx.fillText(s.textContent, x + w / 2, y + h * 0.7); }
      } else if (el.matches('#hud .rules li')) {
        ctx.textAlign = 'left';
        ctx.fillText(lines.join(' '), x, y + h / 2);
      } else {
        ctx.textAlign = cs.textAlign === 'center' || el.matches('h4, #energy span, #energy em') ? 'center' : 'left';
        if (el.matches('.float-text')) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6; }
        const lh = h / lines.length;
        lines.forEach((t, i) => ctx.fillText(t, ctx.textAlign === 'center' ? x + w / 2 : x, y + lh * (i + 0.5)));
        ctx.shadowBlur = 0;
      }
    }
    ctx.globalAlpha = 1;
  }

  function frame() {
    out.width = gl.width;
    out.height = gl.height;
    ctx.drawImage(gl, 0, 0);
    const origin = stageEl.getBoundingClientRect();
    drawOverlay(gl.width / origin.width, gl.height / origin.height, origin);
    raf = requestAnimationFrame(frame);
  }

  return {
    /** 离线录制：合成当前一帧，返回 JPEG Blob */
    async snapshot(quality = 0.92) {
      out.width = gl.width;
      out.height = gl.height;
      ctx.drawImage(gl, 0, 0);
      const origin = stageEl.getBoundingClientRect();
      drawOverlay(gl.width / origin.width, gl.height / origin.height, origin);
      return new Promise((r) => out.toBlob(r, 'image/jpeg', quality));
    },
    start(fps = 30) {
      out.width = gl.width;
      out.height = gl.height;
      frame();
      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
      rec = new MediaRecorder(out.captureStream(fps), { mimeType: mime, videoBitsPerSecond: 12e6 });
      chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.start(1000);
      return mime;
    },
    async stop() {
      await new Promise((r) => { rec.onstop = r; rec.stop(); });
      cancelAnimationFrame(raf);
      const blob = new Blob(chunks, { type: 'video/webm' });
      const res = await fetch('/dev/recording', { method: 'POST', body: blob });
      return res.json();
    },
  };
}

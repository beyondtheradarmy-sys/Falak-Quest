/* Shared AR runner: camera + overlay canvas + sensors loop. Owner: Person 1.
 * AR.open({ screen, draw, onReady, onTap }) ; AR.close()
 *   draw(ctx, w, h, st): st = { view:{heading,pitch}, rawHeading, loc, now, hfov, live }
 * Orientation: real gyro/compass when available, otherwise drag the screen to look around.
 * Without a camera (demo, laptop, permission denied) a simulated sky is drawn from the real star catalogue.
 * Everything acquired here (camera, sensors, listeners, animation frame) is released by AR.close().
 */
(function (root) {
  const AR = { hfov: 60, running: false, hasCamera: false };
  let cyCur = 0.42, stream = null, stopOri = null, raf = 0, loc = null, sensorRaw = { heading: 0, pitch: 0 }, cleanup = [], timers = [];

  const FALLBACK_STARS = (() => {
    let s = 12345; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    return Array.from({ length: 220 }, () => ({ az: r() * 360, alt: Math.asin(r()) * 57.3, m: 2 + r() * 2.3 }));
  })();
  const CARD = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];

  function notice(box, key, text) {
    if (!box || box.querySelector('[data-k="' + key + '"]')) return;
    const d = document.createElement('div');
    d.className = 'notice'; d.dataset.k = key;
    const s = document.createElement('span'); s.textContent = text;
    const b = document.createElement('button'); b.setAttribute('aria-label', 'Dismiss'); b.textContent = '×';
    b.onclick = () => d.remove();
    d.append(s, b); box.appendChild(d);
  }

  function backdrop(ctx, w, h, view, hfov, day, now, cy) {
    const P = (az, alt) => Sky.project({ az, alt }, view, w, h, hfov, cy);
    const hz = P(view.heading, 0).y;
    if (!AR.hasCamera) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      const top = day ? '#2f7fd6' : '#050b22', low = day ? '#a9d6ff' : '#17356a';
      g.addColorStop(0, top); g.addColorStop(Math.min(Math.max(hz / h, 0.05), 0.95), low); g.addColorStop(1, low);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      if (!day) {
        const stars = StarField.ready() ? StarField.update(now, loc).field : FALLBACK_STARS;
        ctx.fillStyle = '#fff';
        for (const st of stars) {
          const p = P(st.az, st.alt);
          if (p.visible) { const r = Math.max(0.6, Math.min(2.6, 2.7 - st.m * 0.45)); ctx.globalAlpha = Math.min(1, 0.45 + r / 3); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
      }
      if (hz < h) {
        const y0 = Math.max(hz, 0), gg = ctx.createLinearGradient(0, y0, 0, h);
        gg.addColorStop(0, 'rgba(14,26,44,.96)'); gg.addColorStop(1, 'rgba(3,6,13,.98)');
        ctx.fillStyle = gg; ctx.fillRect(0, y0, w, h - y0);
        ctx.strokeStyle = 'rgba(216,180,92,.12)'; ctx.lineWidth = 1;
        for (let az = 0; az < 360; az += 15) {
          const p = P(az, 0);
          if (p.dx > -hfov && p.dx < hfov) { ctx.beginPath(); ctx.moveTo(p.x, hz); ctx.lineTo(w / 2 + (p.x - w / 2) * 3.2, h); ctx.stroke(); }
        }
      }
    }
    if (hz > -20 && hz < h + 20) {
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.moveTo(0, hz); ctx.lineTo(w, hz); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.font = '700 13px system-ui'; ctx.textAlign = 'center';
    for (const [n, az] of CARD) {
      const p = P(az, 0);
      if (Math.abs(p.dx) < hfov / 2 + 4) {
        ctx.fillStyle = n.length === 1 ? '#e8c978' : 'rgba(255,255,255,.65)';
        ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
        ctx.strokeText(n, p.x, hz + 18); ctx.fillText(n, p.x, hz + 18);
        ctx.fillRect(p.x - 1, hz - 6, 2, 12);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = '11px system-ui'; ctx.textAlign = 'left';
    for (const alt of [30, 60]) {
      const y = P(view.heading, alt).y;
      if (y > 0 && y < h) { ctx.fillRect(0, y, 14, 1); ctx.fillText(alt + '°', 18, y + 4); }
    }
  }

  AR.open = async function (c) {
    const screen = c.screen;
    const video = screen.querySelector('video');
    const canvas = screen.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const badge = screen.querySelector('.badge');
    const box = screen.querySelector('.ar-notices');
    box.innerHTML = '';
    badge.textContent = 'STARTING'; badge.dataset.m = 'wait'; badge.hidden = true;

    const motionOK = await Sensors.askMotionPermission();
    if (!Demo.on && !motionOK) notice(box, 'motion', 'Motion sensors are blocked, so drag the screen to look around. You can allow them in your browser settings.');
    loc = await Sensors.getLocation();
    if (loc.fallback) notice(box, 'loc', 'Location unavailable, so Kuala Lumpur is used. Qibla and sky positions will be for there.');
    stream = await Sensors.startCamera(video);
    AR.hasCamera = !!stream; video.style.display = stream ? 'block' : 'none';
    if (!Demo.on && !stream) {
      notice(box, 'cam', Sensors.cameraState === 'denied'
        ? 'Camera access was denied, so a simulated sky is shown instead.'
        : 'Camera is not available here, so a simulated sky is shown instead.');
    }
    try { await StarField.load(); } catch (e) { /* offline fallback stars are used */ }
    stopOri = Sensors.watchOrientation((o) => { sensorRaw = o; });
    AR.running = true;
    if (!Demo.on && motionOK) {
      timers.push(setTimeout(() => { if (AR.running && !Sensors.isLive()) notice(box, 'nosensor', 'No compass data yet. Move your phone in a figure 8, or drag the screen to look around.'); }, 3500));
    }
    if (c.onReady) c.onReady(loc);

    // drag-to-look (virtual gyro) and tap detection
    let drag = null;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY }; };
    const move = (e) => {
      if (!drag || Sensors.isLive()) return;
      const w = canvas.clientWidth, h = canvas.clientHeight, vfov = AR.hfov * h / w;
      Demo.heading = Sky.norm360(Demo.heading - ((e.clientX - drag.x) / w) * AR.hfov);
      Demo.pitch = Math.max(-30, Math.min(85, Demo.pitch + ((e.clientY - drag.y) / h) * vfov));
      drag = { x: e.clientX, y: e.clientY, sx: drag.sx, sy: drag.sy };
    };
    const up = (e) => {
      if (drag && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8 && c.onTap) {
        const r = canvas.getBoundingClientRect(); c.onTap(e.clientX - r.left, e.clientY - r.top);
      }
      drag = null;
    };
    const cancel = () => { drag = null; };
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', cancel);
    cleanup.push(() => { canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', cancel); });

    // release the camera while the page is hidden, restore it afterwards
    const vis = async () => {
      if (!AR.running) return;
      if (document.hidden) { Sensors.stopCamera(stream); stream = null; video.srcObject = null; AR.hasCamera = false; video.style.display = 'none'; }
      else if (!Demo.on && !stream) { stream = await Sensors.startCamera(video); AR.hasCamera = !!stream; video.style.display = stream ? 'block' : 'none'; }
    };
    document.addEventListener('visibilitychange', vis);
    cleanup.push(() => document.removeEventListener('visibilitychange', vis));

    let lastBadge = 0;
    const loop = (t) => {
      if (!AR.running) return;
      const w = (canvas.width = canvas.clientWidth);
      const h = (canvas.height = canvas.clientHeight);
      const live = Sensors.isLive();
      const raw = live ? sensorRaw : { heading: Demo.heading, pitch: Demo.pitch };
      const view = { heading: Sky.norm360(raw.heading), pitch: raw.pitch };
      if (t - lastBadge > 400) {
        lastBadge = t;
        const m = Demo.on ? 'demo' : live ? 'live' : 'manual';
        badge.dataset.m = m; badge.textContent = m === 'demo' ? 'DEMO' : 'LIVE'; badge.hidden = m !== 'demo' && m !== 'live';   // no label for the plain drag-to-look mode
      }
      const now = Sensors.now();
      const open = screen.querySelector('.ar-bottom').classList.contains('open');
      cyCur += ((open ? 0.22 : 0.42) - cyCur) * 0.15;                 // keep the view centre clear of the bottom sheet
      ctx.clearRect(0, 0, w, h);
      backdrop(ctx, w, h, view, AR.hfov, Sky.sunAltAz(now, loc.lat, loc.lon).alt > -2, now, cyCur);
      c.draw(ctx, w, h, { view, rawHeading: raw.heading, loc, now, hfov: AR.hfov, live, cy: cyCur });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  };

  AR.close = function () {
    AR.running = false;
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout); timers = [];
    if (stopOri) stopOri();
    cleanup.forEach((f) => f()); cleanup = [];
    Sensors.stopCamera(stream);
    document.querySelectorAll('.screen.ar video').forEach((v) => { v.srcObject = null; });
    stream = stopOri = null; AR.hasCamera = false; Sensors.cameraState = 'off';
  };

  /* drawing helpers shared by features */
  AR.marker = function (ctx, x, y, label, color, r) {
    r = r || 11;
    ctx.fillStyle = color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    AR.text(ctx, label, x, y - r - 9, '600 14px system-ui');
  };
  AR.sun = function (ctx, x, y, r, label) {          // a sun: soft halo, rays and a shaded disc
    const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.4);
    g.addColorStop(0, 'rgba(255,196,64,.45)'); g.addColorStop(1, 'rgba(255,196,64,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = '#ffd25e'; ctx.lineWidth = Math.max(2, r * 0.14); ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2, long = i % 2 === 0, r0 = r * 1.28, r1 = r * (long ? 1.78 : 1.58);
      ctx.beginPath(); ctx.moveTo(Math.cos(t) * r0, Math.sin(t) * r0); ctx.lineTo(Math.cos(t) * r1, Math.sin(t) * r1); ctx.stroke();
    }
    ctx.restore();
    const d = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    d.addColorStop(0, '#fff3b0'); d.addColorStop(0.55, '#ffc83d'); d.addColorStop(1, '#f08a1c');
    ctx.fillStyle = d; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    if (label) AR.text(ctx, label, x, y - r * 1.78 - 10, '600 14px system-ui');
  };
  AR.text = function (ctx, s, x, y, font, color, align) {
    ctx.font = font || '600 13px system-ui'; ctx.textAlign = align || 'center';
    ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.strokeText(s, x, y); ctx.fillStyle = color || '#fff'; ctx.fillText(s, x, y);
  };
  AR.edgeArrow = function (ctx, w, h, dx, dy, label, color, sunIcon) {
    const a = Math.atan2(-dy, dx);
    const cx = w / 2 + Math.cos(a) * (w / 2 - 34), cy = h * 0.4 + Math.sin(a) * (h * 0.4 - 130);
    if (sunIcon) { AR.sun(ctx, cx, cy, 15); AR.text(ctx, label, cx, cy + 34, '600 13px system-ui'); return; }
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
    ctx.fillStyle = color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-12, -14); ctx.lineTo(-12, 14); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
    AR.text(ctx, label, cx, cy + 30, '600 13px system-ui');
  };

  root.AR = AR;
})(window);

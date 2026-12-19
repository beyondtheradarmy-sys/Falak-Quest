/* Qibla Explorer. Owner: Person 3.
 * Modes: 'compass' (arrow + horizon marker) and 'sun' (sun marker + your shadow's direction vs the qibla).
 * The sun mode never asks the user to look at the sun: it uses their shadow.
 * Confirm Qibla: reports how many degrees the phone is off the qibla (+/-10 degrees counts as aligned).
 */
window.Qibla = (function () {
  const TOL = 10;
  let mode = 'compass', last = null, panelT = 0;
  const el = () => document.getElementById('screen-qibla');

  const fmtDate = (d) => d.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const side = (deg) => (deg >= 0 ? 'right' : 'left');

  // The qibla itself is never shown while looking around: the user aims, then presses Confirm.
  function panel(st) {
    const sun = Sky.sunAltAz(st.now, st.loc.lat, st.loc.lon);
    let html = `Your phone faces <b>${st.view.heading.toFixed(0)}° ${Sky.compassName(st.view.heading)}</b>. ` +
      'Turn until you think it points toward the qibla, then press <b>Confirm Qibla</b>.';
    if (mode === 'sun') {
      if (sun.alt > 3) {
        const shadow = Sky.norm360(sun.az + 180);
        html += `<br><b>Sun method:</b> the sun is toward ${sun.az.toFixed(0)}° (${Sky.compassName(sun.az)}), so your shadow points to ${shadow.toFixed(0)}° (${Sky.compassName(shadow)}). ` +
          'Use it as a reference to work out your directions.';
      } else html += '<br>The sun method needs the sun well above the horizon. Use compass mode now.';
    }
    const rq = Sky.nextRashdulQibla(st.now, 1)[0];
    if (rq) html += `<br><small>Next Rashdul Qibla (sun above the Kaaba): ${fmtDate(rq.date)}</small>`;
    el().querySelector('.ar-panel').innerHTML = html;
  }

  function draw(ctx, w, h, st) {
    last = st;
    const sun = Sky.sunAltAz(st.now, st.loc.lat, st.loc.lon);
    const GOLD = '#e8c978';

    if (mode === 'sun' && sun.alt > 3) {
      const sp = Sky.project(sun, st.view, w, h, st.hfov, st.cy);
      if (sp.visible) AR.sun(ctx, sp.x, sp.y, 20, 'Sun direction');
      else AR.edgeArrow(ctx, w, h, sp.dx, sp.dy, 'Sun direction', '#ffb300', true);
      const shp = Sky.project({ az: sun.az + 180, alt: 0 }, st.view, w, h, st.hfov, st.cy);
      if (shp.visible) AR.marker(ctx, shp.x, shp.y, 'Your shadow', '#9aa7c7', 8);
    }

    // heading dial: shows where north is and what the phone faces, but not the qibla
    const cx = w / 2, cy = 150, R = 48, hd = st.view.heading;
    ctx.fillStyle = 'rgba(7,13,34,.62)'; ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, 7); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillRect(cx - 1, cy - R - 3, 2, 8);        // "ahead" tick
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((-hd * Math.PI) / 180);
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 2); ctx.translate(0, -R + 14);
      ctx.rotate((hd * Math.PI) / 180 - (i * Math.PI) / 2);
      ctx.fillStyle = i === 0 ? '#ff6b5e' : '#fff'; ctx.font = '700 14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('NESW'[i], 0, 0); ctx.restore();
    }
    ctx.restore(); ctx.textBaseline = 'alphabetic';
    AR.text(ctx, `${hd.toFixed(0)}° ${Sky.compassName(hd)}`, cx, cy + R + 32, '700 16px system-ui', '#fff');

    if (performance.now() - panelT > 400) { panelT = performance.now(); panel(st); }
  }

  function confirm() {
    if (!last) return;
    const q = Sky.qiblaBearing(last.loc.lat, last.loc.lon);
    const turn = Sky.angleDiff(q, last.view.heading), off = Math.abs(turn);
    const ok = off <= TOL;
    const r = el().querySelector('.result');
    r.className = 'result ' + (ok ? 'ok' : 'bad');
    r.querySelector('h3').textContent = ok ? 'Aligned with the qibla' : 'Not yet aligned';
    r.querySelector('p').textContent = ok
      ? `You are about ${off.toFixed(0)}° from the calculated qibla (${q.toFixed(1)}°).`
      : `You are ${off.toFixed(0)}° off. Turn ${side(turn)} by about ${off.toFixed(0)}° and confirm again.`;
    r.querySelector('small').textContent = Demo.on
      ? 'Demo mode: the compass is simulated by dragging.'
      : 'Phone compasses can be off by 10° or more. Check with a trusted source before praying.';
    r.hidden = false;
  }

  function setMode(m) {
    mode = m;
    el().querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-pressed', b.dataset.mode === m); });
  }

  return {
    start() { setMode('compass'); el().querySelector('.result').hidden = true; AR.open({ screen: el(), draw }); },
    stop() { AR.close(); last = null; },
    setMode, confirm,
  };
})();

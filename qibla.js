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

  function panel(st) {
    const q = Sky.qiblaBearing(st.loc.lat, st.loc.lon);
    const turn = Sky.angleDiff(q, st.view.heading);
    const sun = Sky.sunAltAz(st.now, st.loc.lat, st.loc.lon);
    let html = `<b>Qibla ${q.toFixed(1)}°</b> (${Sky.compassName(q)}). You face ${st.view.heading.toFixed(0)}°, ` +
      (Math.abs(turn) <= TOL ? '<b class="ok">aligned</b>.' : `turn <b>${Math.abs(turn).toFixed(0)}° ${side(turn)}</b>.`);
    if (mode === 'sun') {
      if (sun.alt > 3) {
        const shadow = Sky.norm360(sun.az + 180);
        const rel = Sky.angleDiff(q, shadow);
        html += `<br><b>Sun method:</b> the sun is toward ${sun.az.toFixed(0)}° (${Sky.compassName(sun.az)}), so your shadow points to ${shadow.toFixed(0)}°. ` +
          `Stand with the sun behind you: the qibla is <b>${Math.abs(rel).toFixed(0)}° to the ${side(rel)}</b> of your shadow.`;
      } else html += '<br>The sun method needs the sun well above the horizon. Use compass mode now.';
    }
    const rq = Sky.nextRashdulQibla(st.now, 1)[0];
    if (rq) html += `<br><small>Next Rashdul Qibla (sun above the Kaaba): ${fmtDate(rq.date)}</small>`;
    el().querySelector('.ar-panel').innerHTML = html;
  }

  function draw(ctx, w, h, st) {
    last = st;
    const q = Sky.qiblaBearing(st.loc.lat, st.loc.lon);
    const sun = Sky.sunAltAz(st.now, st.loc.lat, st.loc.lon);
    const turn = Sky.angleDiff(q, st.view.heading);
    const aligned = Math.abs(turn) <= TOL;
    const GOLD = '#e8c978', GREEN = '#3fcf8e';

    // qibla marker on the horizon
    const qp = Sky.project({ az: q, alt: 0 }, st.view, w, h, st.hfov, st.cy);
    if (qp.visible) AR.marker(ctx, qp.x, qp.y, 'Qibla', GREEN, 13);
    else AR.edgeArrow(ctx, w, h, qp.dx, 0, `Qibla ${Math.abs(qp.dx).toFixed(0)}°`, GREEN);

    if (mode === 'sun' && sun.alt > 3) {
      const sp = Sky.project(sun, st.view, w, h, st.hfov, st.cy);
      if (sp.visible) AR.marker(ctx, sp.x, sp.y, 'Sun direction', '#ffb300');
      else AR.edgeArrow(ctx, w, h, sp.dx, sp.dy, 'Sun direction', '#ffb300');
      const shp = Sky.project({ az: sun.az + 180, alt: 0 }, st.view, w, h, st.hfov, st.cy);
      if (shp.visible) AR.marker(ctx, shp.x, shp.y, 'Your shadow', '#9aa7c7', 8);
    }

    // direction dial
    const cx = w / 2, cy = 150, R = 48;
    ctx.fillStyle = 'rgba(7,13,34,.62)'; ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, 7); ctx.fill();
    ctx.strokeStyle = aligned ? GREEN : GOLD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(cx - 1, cy - R - 3, 2, 8);        // "ahead" tick
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((turn * Math.PI) / 180);
    ctx.fillStyle = aligned ? GREEN : GOLD; ctx.strokeStyle = '#0a1330'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -R + 6); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    AR.text(ctx, aligned ? 'Facing the qibla' : `Turn ${Math.abs(turn).toFixed(0)}° ${side(turn)}`, cx, cy + R + 32, '700 16px system-ui', aligned ? GREEN : '#fff');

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

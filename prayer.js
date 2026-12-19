/* Sun & Prayer Explorer: an interactive 2D educational simulator (NOT AR). Owner: Person 4.
 * Sun position, twilight and shadow length come from real solar calculations for the chosen place and day
 * (Sky.sunAltAz / Sky.prayerTimes). The drawing itself is simplified and illustrative.
 * Official Malaysian prayer times are published by JAKIM e-Solat and can differ by a few minutes.
 */
window.Prayer = (function () {
  const KEYS = ['subuh', 'syuruk', 'zohor', 'asar', 'maghrib', 'isyak'];
  const el = () => document.getElementById('screen-prayer');
  const q = (s) => el().querySelector(s);
  let content = null, loc = null, day = null, times = null, selected = null;
  let pmode = 'explore', G = null;                    // G = game state {order, i, score, answered, hinted, key}
  let cv, ctx, W = 0, H = 0, dpr = 1, ro = null, raf = 0, sunImg = null, anim = null, minute = 720, gpsMsg = '';

  const STARS = (() => { let s = 777; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    return Array.from({ length: 70 }, () => ({ x: r(), y: r() * 0.6, m: 0.7 + r() * 1.3 })); })();

  const hhmm = (d) => (d ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--');
  const minOf = (d) => d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`; };

  // sky colours (top, middle, horizon) by sun altitude
  const KEYF = [
    [-20, '#03071a', '#060d28', '#0a1638'], [-18, '#04091f', '#0b1a44', '#2a4a8f'], [-12, '#071033', '#1b3573', '#4a62a3'], [-6, '#16336f', '#5a5f9f', '#e48a64'],
    [0, '#2f6fb8', '#8fb2d8', '#ffbe7a'], [8, '#3b86d6', '#82bdf0', '#d9ecff'], [30, '#2f7fd6', '#6fb2f0', '#bfe0ff'], [90, '#2a74cf', '#5fa8ee', '#b4d9ff'],
  ];
  function skyColors(alt) {
    if (alt <= KEYF[0][0]) return KEYF[0].slice(1);
    for (let i = 1; i < KEYF.length; i++) if (alt <= KEYF[i][0]) {
      const a = KEYF[i - 1], b = KEYF[i], t = (alt - a[0]) / (b[0] - a[0]);
      return [1, 2, 3].map((k) => mix(a[k], b[k], t));
    }
    return KEYF[KEYF.length - 1].slice(1);
  }

  function sunAt(min) {
    const d = new Date(day); d.setHours(0, 0, 0, 0); d.setTime(d.getTime() + min * 60000);
    return Sky.sunAltAz(d, loc.lat, loc.lon);
  }

  function readLoc() {
    if (Demo.on) return { lat: Demo.lat, lon: Demo.lon, name: 'Kuala Lumpur (demo)' };
    try { const s = JSON.parse(localStorage.getItem('fq-loc')); if (s) return { lat: s.lat, lon: s.lon, name: 'your last location' }; } catch (e) {}
    return { lat: 3.139, lon: 101.687, name: 'Kuala Lumpur (default)' };
  }

  function compute() {
    loc = readLoc(); day = Sensors.now();
    times = Sky.prayerTimes(day, loc.lat, loc.lon);
    q('#p-loc').textContent = `${loc.name} · ${day.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}`;
    q('#p-gps-msg').textContent = gpsMsg;
    q('#p-mode').hidden = !Demo.on;
    if (G) G = null;
    KEYS.forEach((k) => { const b = q(`[data-p="${k}"]`); b.querySelector('small').textContent = hhmm(times[k]); b.disabled = !times[k]; });
  }

  /* ---------- drawing ---------- */
  function sizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = cv.getBoundingClientRect(); W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function pos(sun, horizonY) {                       // illustrative mapping of real altitude/azimuth to the scene
    const e = Math.sin((sun.az * Math.PI) / 180) * Math.cos((sun.alt * Math.PI) / 180);   // + = east
    return { x: W * (0.5 - 0.44 * e), y: horizonY - (sun.alt / 90) * horizonY * 0.86 };
  }

  function draw() {
    if (!W) return;
    const horizonY = H * 0.62, sun = sunAt(minute), alt = sun.alt;
    const [c1, c2, c3] = skyColors(alt);
    const g = ctx.createLinearGradient(0, 0, 0, horizonY); g.addColorStop(0, c1); g.addColorStop(0.55, c2); g.addColorStop(1, c3);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // stars fade in at night
    const sa = clamp((-alt - 4) / 10, 0, 0.95);
    if (sa > 0) { ctx.fillStyle = '#fff'; for (const s of STARS) { ctx.globalAlpha = sa * (0.5 + s.m / 3); ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.m, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; }

    const sp = pos(sun, horizonY);
    // twilight glow on the horizon, on the side of the sun
    const glow = alt < -20 ? 0 : alt < 0 ? 0.3 + 0.35 * clamp((alt + 18) / 18, 0, 1) : clamp(1 - alt / 28, 0, 1) * 0.5;
    if (glow > 0.01) {
      const gx = clamp(sp.x, W * 0.05, W * 0.95), gr = ctx.createRadialGradient(gx, horizonY, 4, gx, horizonY, W * 0.75);
      const warm = alt > -9 ? '255,150,80' : '120,160,255';
      gr.addColorStop(0, `rgba(${warm},${glow})`); gr.addColorStop(0.5, `rgba(${warm},${glow * 0.35})`); gr.addColorStop(1, 'rgba(240,110,90,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, W, horizonY);
    }

    // sun's path for the day (above the horizon)
    ctx.fillStyle = 'rgba(255,200,90,.8)';
    for (let m = 0; m < 1440; m += 20) { const s = sunAt(m); if (s.alt > 0) { const p = pos(s, horizonY); ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, 7); ctx.fill(); } }

    // sun sprite
    if (alt > -3 && sunImg && sunImg.complete) {
      const r = 64, a = clamp((alt + 3) / 4, 0, 1);
      ctx.globalAlpha = a; ctx.drawImage(sunImg, sp.x - r, sp.y - r, r * 2, r * 2); ctx.globalAlpha = 1;
    }

    // landscape
    const light = clamp((alt + 10) / 25, 0, 1);
    const hill = (base, amp, f, ph, col) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 6) ctx.lineTo(x, base - amp * (Math.sin(x * f + ph) * 0.6 + Math.sin(x * f * 2.3 + ph * 1.7) * 0.4 + 0.6));
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    };
    hill(horizonY + 6, H * 0.07, 0.011, 1.0, mix('#0a1228', '#5d7f86', light));
    hill(horizonY + H * 0.05, H * 0.06, 0.016, 3.1, mix('#080f22', '#3c6a52', light));
    const groundTop = horizonY + H * 0.1;
    const gg = ctx.createLinearGradient(0, groundTop, 0, H); gg.addColorStop(0, mix('#070d1c', '#4d8a45', light)); gg.addColorStop(1, mix('#050a16', '#2f6a36', light));
    ctx.fillStyle = gg; ctx.fillRect(0, groundTop, W, H - groundTop);

    // below-horizon sun (twilight lessons)
    if (alt < -1) {
      ctx.strokeStyle = 'rgba(255,224,150,.85)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
      const gy = clamp(sp.y, horizonY + 18, H - 20);
      ctx.beginPath(); ctx.arc(sp.x, gy, 20, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,224,150,.95)'; ctx.font = '600 12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(`sun ${Math.abs(alt).toFixed(0)}° below`, sp.x, gy + 36);
    }

    // stick and shadow
    const bx = W * 0.5, by = H * 0.8, hs = H * 0.14;
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(0, by + 4, W, 1);
    if (alt > 1.5) {
      let L = hs / Math.tan((alt * Math.PI) / 180); const cap = W * 0.46; const fade = L > cap ? 0.5 : 1; L = Math.min(L, cap);
      const dir = sp.x < W * 0.5 - 2 ? 1 : sp.x > W * 0.5 + 2 ? -1 : 1;
      ctx.strokeStyle = `rgba(0,0,0,${0.42 * fade})`; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + dir * L, by); ctx.stroke();
      if (selected === 'asar' || selected === 'zohor') {
        const noonR = times.noonShadow, unit = hs;
        const seg = (from, len, col, label, row) => {
          ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'butt';
          const a = bx + dir * from, b = bx + dir * (from + len);
          ctx.beginPath(); ctx.moveTo(a, by + 16); ctx.lineTo(b, by + 16); ctx.moveTo(a, by + 11); ctx.lineTo(a, by + 21); ctx.moveTo(b, by + 11); ctx.lineTo(b, by + 21); ctx.stroke();
          ctx.fillStyle = col; ctx.font = '600 11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(label, (a + b) / 2, by + 36 + row * 15);
        };
        if (selected === 'asar' && L < cap - 1) { seg(0, unit * noonR, '#e8c978', 'noon shadow', 0); seg(unit * noonR, unit, '#7fd4ff', 'stick length', 1); }
      }
    }
    ctx.strokeStyle = '#d8c9a0'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by - hs); ctx.stroke();
    ctx.fillStyle = '#e8c978'; ctx.beginPath(); ctx.arc(bx, by - hs, 5, 0, 7); ctx.fill();

    // Zohor: highest point marker
    if (selected === 'zohor' && alt > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sp.x, sp.y + 70); ctx.lineTo(sp.x, horizonY); ctx.stroke(); ctx.setLineDash([]);
    }
    // horizon label
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '600 11px system-ui'; ctx.textAlign = 'left'; ctx.fillText('E', 10, horizonY - 8); ctx.textAlign = 'right'; ctx.fillText('W', W - 10, horizonY - 8);
    updateReadouts(sun);
  }

  function phaseName(min, alt) {
    if (alt > 0) return 'Daytime';
    if (alt > -18) return min < 720 ? 'Morning twilight' : 'Evening twilight';
    return 'Night';
  }

  function updateReadouts(sun) {
    const alt = sun.alt;
    q('#r-time').textContent = hhmm(new Date(new Date(day).setHours(0, 0, 0, 0) + minute * 60000));
    q('#r-alt').textContent = `${alt.toFixed(1)}° ${alt >= 0 ? 'above' : 'below'}`;
    q('#r-shadow').textContent = alt > 1.5 ? `${(1 / Math.tan((alt * Math.PI) / 180)).toFixed(2)} × stick` : alt > -0.5 ? 'very long' : 'none (night)';
    q('#p-tag').textContent = selected ? content.prayers[selected].short : phaseName(minute, alt);
    q('#p-scrub').value = Math.round(minute);
  }

  /* ---------- interaction ---------- */
  function frame(t) {
    if (anim) {
      const k = clamp((t - anim.t0) / anim.dur, 0, 1);
      minute = lerp(anim.from, anim.to, ease(k));
      if (k >= 1) anim = null;
    }
    draw();
    raf = anim ? requestAnimationFrame(frame) : 0;
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  function select(key) {
    selected = key;
    q('#p-chips').querySelectorAll('button').forEach((b) => { const on = b.dataset.p === key; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const info = content.prayers[key], when = times[key];
    q('#p-name').textContent = info.name;
    q('#p-clock').textContent = hhmm(when);
    q('#p-text').textContent = info.text;
    const extra = key === 'asar' ? ` At Asar the sun is about ${times.asrAlt.toFixed(0)}° high, and the noon shadow is ${times.noonShadow.toFixed(2)} × the stick.`
      : key === 'zohor' ? ` Today the sun peaks at about ${times.noonAlt.toFixed(0)}° above the horizon here.` : '';
    q('#p-extra').textContent = extra.trim();
    if (when) { anim = { from: minute, to: minOf(when), t0: performance.now(), dur: 950 }; kick(); }
  }

  function scrub(v) {
    anim = null; minute = +v; selected = null;
    q('#p-chips').querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
    const sun = sunAt(minute);
    q('#p-name').textContent = 'Free time'; q('#p-clock').textContent = '';
    q('#p-text').textContent = `${phaseName(minute, sun.alt)}. Drag the slider, or pick a prayer above to jump to it.`;
    q('#p-extra').textContent = '';
    kick();
  }

  /* ---------- guessing game ---------- */
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const chipsOf = () => q('#p-chips').querySelectorAll('button');

  function setMode(m) {
    pmode = m;
    q('#p-modes').querySelectorAll('button').forEach((b) => { const on = b.dataset.pm === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    el().classList.toggle('game', m === 'game'); el().classList.remove('revealed');
    q('#p-game').hidden = m !== 'game';
    chipsOf().forEach((b) => b.classList.remove('right', 'wrong', 'on'));
    if (m === 'game') newGame();
    else { G = null; const nowMin = minOf(Sensors.now()); select(KEYS.find((k) => times[k] && minOf(times[k]) > nowMin) || 'subuh'); }
  }

  function newGame() {
    const avail = KEYS.filter((k) => times[k]);
    G = { order: shuffle(avail).slice(0, 5), i: 0, score: 0, answered: false, hinted: false, key: null };
    selected = null; nextRound();
  }

  function nextRound() {
    G.key = G.order[G.i]; G.answered = false; G.hinted = false; selected = null;
    el().classList.remove('revealed'); chipsOf().forEach((b) => b.classList.remove('right', 'wrong', 'on'));
    q('#g-title').textContent = 'Which prayer is this?';
    q('#g-score').textContent = `Round ${G.i + 1} of ${G.order.length} · Score ${G.score}`;
    q('#g-prompt').textContent = 'Look at where the sun is (east is on the left), the colour of the sky and the length of the shadow, then tap a prayer above.';
    q('#g-hint').hidden = true; q('#g-hintbtn').hidden = false; q('#g-hintbtn').disabled = false; q('#g-next').hidden = true;
    anim = { from: minute, to: minOf(times[G.key]), t0: performance.now(), dur: 1100 }; kick();
  }

  function hintText(key) {
    const t = minOf(times[key]), s = sunAt(t), alt = s.alt, a = Math.abs(alt).toFixed(0);
    const where = alt > 50 ? 'high overhead' : Math.abs(alt) < 0.7 ? `right at the horizon in the ${s.az < 180 ? 'east (morning side)' : 'west (evening side)'}` : `${a}° ${alt >= 0 ? 'above' : 'below'} the horizon in the ${s.az < 180 ? 'east (morning side)' : 'west (evening side)'}`;
    const sh = alt > 1.5 ? ` A stick's shadow is ${(1 / Math.tan((alt * Math.PI) / 180)).toFixed(2)} times its height.` : '';
    return `The sun is ${where}.${sh}`;
  }

  function answer(key) {
    if (!G || G.answered) return;
    G.answered = true; const ok = key === G.key; if (ok) G.score++;
    chipsOf().forEach((b) => { if (b.dataset.p === G.key) b.classList.add('right'); else if (b.dataset.p === key) b.classList.add('wrong'); });
    selected = G.key; el().classList.add('revealed');
    const info = content.prayers[G.key], sun = sunAt(minOf(times[G.key]));
    q('#g-title').innerHTML = `<span class="verdict ${ok ? 'ok' : 'no'}">${ok ? 'Correct!' : 'Not quite'}</span> It is ${info.name}`;
    q('#g-score').textContent = `Score ${G.score} of ${G.order.length}`;
    q('#g-prompt').textContent = info.text;
    const extra = G.key === 'asar' ? `At Asar the sun is about ${times.asrAlt.toFixed(0)}° high and the noon shadow is ${times.noonShadow.toFixed(2)} × the stick.`
      : G.key === 'zohor' ? `Today the sun peaks at about ${times.noonAlt.toFixed(0)}° above the horizon here.` : `Sun height now: ${sun.alt.toFixed(1)}°.`;
    const eh = q('#g-hint'); eh.hidden = false; eh.textContent = extra;
    q('#g-hintbtn').hidden = true;
    const last = G.i === G.order.length - 1, nx = q('#g-next'); nx.hidden = false; nx.textContent = last ? 'See result' : 'Next';
    if (last) nx.dataset.last = '1'; else delete nx.dataset.last;
    kick();
  }

  function finish() {
    const n = G.order.length, s = G.score;
    q('#g-title').textContent = `You got ${s} of ${n}`;
    q('#g-score').textContent = '';
    q('#g-prompt').textContent = s === n ? 'Perfect. You can read the sun like a falak scholar.' : s >= Math.ceil(n * 0.6) ? 'Good work. Try again and aim for a perfect round.' : 'Switch to Explore, scrub the day, and look at how the sun and shadow change. Then play again.';
    q('#g-hint').hidden = true; q('#g-hintbtn').hidden = true;
    const nx = q('#g-next'); nx.hidden = false; nx.textContent = 'Play again'; nx.dataset.last = 'again';
    chipsOf().forEach((b) => b.classList.remove('right', 'wrong'));
  }

  function useGPS() {
    const msg = q('#p-gps-msg');
    if (Demo.on) { gpsMsg = 'Demo mode uses Kuala Lumpur.'; msg.textContent = gpsMsg; return; }
    if (!navigator.geolocation) { gpsMsg = 'Location is not available on this device.'; msg.textContent = gpsMsg; return; }
    msg.textContent = 'Finding your location…';
    navigator.geolocation.getCurrentPosition((p) => {
      try { localStorage.setItem('fq-loc', JSON.stringify({ lat: p.coords.latitude, lon: p.coords.longitude })); } catch (e) {}
      gpsMsg = ''; compute(); if (selected) select(selected); else kick();
    }, () => { gpsMsg = 'Location blocked or unavailable. Still using ' + loc.name + '.'; msg.textContent = gpsMsg; }, { timeout: 8000 });
  }

  return {
    async start() {
      if (!content) content = await (await fetch('content.json')).json();
      if (!sunImg) { sunImg = new Image(); sunImg.src = 'assets/sun.webp'; sunImg.onload = kick; }
      cv = q('#scene'); ctx = cv.getContext('2d'); gpsMsg = ''; pmode = 'explore'; G = null;
      el().classList.remove('game', 'revealed'); q('#p-game').hidden = true;
      q('#p-modes').querySelectorAll('button').forEach((b) => { const on = b.dataset.pm === 'explore'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      compute(); sizeCanvas();
      ro = new ResizeObserver(() => { sizeCanvas(); kick(); }); ro.observe(cv);
      q('#p-chips').onclick = (e) => { const b = e.target.closest('button[data-p]'); if (!b || b.disabled) return; if (pmode === 'game') answer(b.dataset.p); else select(b.dataset.p); };
      q('#p-modes').onclick = (e) => { const b = e.target.closest('button[data-pm]'); if (b && b.dataset.pm !== pmode) setMode(b.dataset.pm); };
      q('#g-hintbtn').onclick = () => { if (!G || G.answered) return; G.hinted = true; const eh = q('#g-hint'); eh.hidden = false; eh.textContent = 'Hint: ' + hintText(G.key); q('#g-hintbtn').disabled = true; };
      q('#g-next').onclick = (e) => { const d = e.currentTarget.dataset.last; if (d === 'again') newGame(); else if (d === '1') { G.i++; finish(); } else { G.i++; nextRound(); } };
      q('#p-scrub').oninput = (e) => scrub(e.target.value);
      q('#p-gps').onclick = useGPS;
      // open on the next prayer after "now", animating from the current time of day
      const nowMin = minOf(Sensors.now());
      minute = nowMin;
      const next = KEYS.find((k) => times[k] && minOf(times[k]) > nowMin) || 'subuh';
      select(next);
    },
    stop() { if (ro) ro.disconnect(); ro = null; cancelAnimationFrame(raf); raf = 0; anim = null; },
  };
})();

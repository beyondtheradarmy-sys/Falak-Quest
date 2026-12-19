/* Night Sky Explorer. Owner: Person 5.
 * Real star positions and constellation lines (stars.json) for your place and time, drawn over the camera.
 * Chips at the bottom pick a constellation: details open in the sheet and an arrow guides you to it.
 */
window.NightSky = (function () {
  const ORDER = ['Ori', 'CMa', 'Tau', 'Cas', 'UMa', 'Sco', 'Cru'];
  const THUMB = { Ori: 1, Sco: 1, Cru: 1, Cas: 1, UMa: 1 };      // illustrations supplied by the design team
  const NAMES = { Ori: 'Orion', CMa: 'Canis Major', Tau: 'Taurus', Cas: 'Cassiopeia', UMa: 'Big Dipper', Sco: 'Scorpius', Cru: 'Southern Cross' };
  // Arabic names of a few well-known stars (traditional names; listed in content.json "review" for human checking)
  const AR_STAR = { Rigel: 'رجل الجبار', Betelgeuse: 'يد الجوزاء', Aldebaran: 'الدبران', Sirius: 'الشعرى اليمانية', Antares: 'قلب العقرب' };
  const AR_FONT = '"Geeza Pro","Noto Naskh Arabic","Segoe UI",serif';
  const arName = (code) => StarField.meta().constellations[code].ar;
  const el = () => document.getElementById('screen-sky');
  let content = null, selected = null, curLoc = null, tagPos = [], chipTimer = null;

  const hhmm = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const title = (code) => NAMES[code] || StarField.meta().constellations[code].en;
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  function miniSvg(code) {                               // tiny drawing from the real constellation lines
    const segs = StarField.meta().constellations[code].lines, pts = segs.flat();
    const rm = pts.reduce((s, p) => s + p[0], 0) / pts.length, dm = pts.reduce((s, p) => s + p[1], 0) / pts.length, k = Math.cos((dm * Math.PI) / 180);
    const xy = (p) => [-(p[0] - rm) * 15 * k, -(p[1] - dm)];
    const all = pts.map(xy), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const sc = 28 / Math.max(maxx - minx, maxy - miny, 1), ox = 19 - ((minx + maxx) / 2) * sc, oy = 19 - ((miny + maxy) / 2) * sc;
    const f = (p) => { const q = xy(p); return (q[0] * sc + ox).toFixed(1) + ',' + (q[1] * sc + oy).toFixed(1); };
    return '<svg viewBox="0 0 38 38" width="38" height="38">' + segs.map((s) => `<polyline points="${s.map(f).join(' ')}" fill="none" stroke="#aac6ff" stroke-width="1.2"/>`).join('') +
      pts.map((p) => { const [x, y] = f(p).split(','); return `<circle cx="${x}" cy="${y}" r="1.5" fill="#fff"/>`; }).join('') + '</svg>';
  }

  function stateText(code, st) {
    const c = StarField.update(st.now, st.loc).cons[code];
    if (c.up) return `Up now, ${c.center.alt.toFixed(0)}° high toward ${Sky.compassName(c.center.az)} (${c.center.az.toFixed(0)}°)`;
    const nx = StarField.nextUp(code, st.now, st.loc);
    return nx ? `Below the horizon now. Rises above 10° around ${hhmm(nx)}.` : 'Not visible from here in the next 24 hours.';
  }

  function buildChips() {
    if (!curLoc || !StarField.ready()) return;
    const now = Sensors.now(), box = el().querySelector('.chips');
    const cons = StarField.update(now, curLoc).cons;
    const items = ORDER.filter((k) => cons[k]).map((k) => ({ k, up: cons[k].up, alt: cons[k].center.alt }));
    items.sort((a, b) => (b.up - a.up) || (ORDER.indexOf(a.k) - ORDER.indexOf(b.k)));
    box.innerHTML = '';
    items.forEach(({ k, up }) => {
      const b = document.createElement('button');
      b.className = 'chip sky-chip' + (k === selected ? ' on' : ''); b.dataset.key = k;
      const sub = up ? `Up · ${Sky.compassName(cons[k].center.az)}` : (() => { const nx = StarField.nextUp(k, now, curLoc); if (!nx) return 'Not visible'; return Sky.sunAltAz(nx, curLoc.lat, curLoc.lon).alt > -6 ? 'Not visible tonight' : `Rises ${hhmm(nx)}`; })();
      b.innerHTML = `<span class="thumb">${THUMB[k] ? `<img src="assets/c-${k}.webp" alt="">` : miniSvg(k)}</span>` +
        `<span class="t"><span class="ar-name" lang="ar" dir="rtl">${esc(arName(k))}</span><b>${esc(title(k))}</b><small>${esc(sub)}</small></span>`;
      b.onclick = () => select(k);
      box.appendChild(b);
    });
  }

  function select(code) {
    selected = code; showPanel(code);
    el().querySelectorAll('.sky-chip').forEach((b) => b.classList.toggle('on', b.dataset.key === code));
    el().querySelector('.ar-bottom').classList.add('open');
  }

  function showPanel(code) {
    const meta = StarField.meta().constellations[code], c = content.constellations[code];
    const st = { now: Sensors.now(), loc: curLoc };
    const bright = meta.named.slice(0, 4).map((s) => { const n = s.n || s[0]; return AR_STAR[n] ? `${esc(n)} <span class="ar-inline" lang="ar" dir="rtl">${AR_STAR[n]}</span>` : esc(n); }).join(' · ');
    el().querySelector('.ar-panel').innerHTML =
      `<div class="sd-head"><div><span class="sd-ar" lang="ar" dir="rtl">${esc(meta.ar)}</span><h3>${esc(title(code))}</h3></div>` +
      `${THUMB[code] ? `<img src="assets/c-${code}.webp" alt="">` : ''}</div>` +
      `<p class="sd-state">${esc(stateText(code, st))}</p>` +
      `<h4>How to find it</h4><p>${esc(c.find)}</p>` +
      `<h4>Brightest stars</h4><p class="bright">${bright}</p>` +
      `<h4>Falak connection</h4><p>${esc(c.falak)}</p>` +
      `<h4>About</h4><p>${esc(c.story)}</p>`;
  }

  function dotR(m) { return Math.max(1.8, Math.min(5, 5.4 - m * 1.1)); }

  function draw(ctx, w, h, st) {
    const cons = StarField.update(st.now, st.loc).cons;
    tagPos = [];
    const GOLD = '#e8c978';
    for (const code in cons) {
      const c = cons[code], sel = code === selected;
      if (!c.up && !c.lines.some((seg) => seg.some((p) => p.alt > 0))) continue;
      const proj = (p) => Sky.project(p, st.view, w, h, st.hfov, st.cy);
      ctx.strokeStyle = sel ? GOLD : 'rgba(170,198,255,.75)'; ctx.lineWidth = sel ? 2.6 : 1.6;
      let any = false;
      for (const seg of c.lines) {
        ctx.beginPath(); let pen = false;
        for (const p of seg) {
          const q = proj(p);
          if (p.alt < -2) { pen = false; continue; }
          if (!pen) { ctx.moveTo(q.x, q.y); pen = true; } else ctx.lineTo(q.x, q.y);
          if (q.visible) any = true;
        }
        ctx.stroke();
      }
      for (const s of c.named) {
        if (s.alt < 0) continue;
        const q = proj(s); if (!q.visible) continue;
        ctx.fillStyle = sel ? GOLD : '#fff'; ctx.beginPath(); ctx.arc(q.x, q.y, dotR(s.m), 0, 7); ctx.fill();
        if (s.m <= 2.3 || (sel && s.m <= 3.2)) {
          if (AR_STAR[s.n]) { AR.text(ctx, AR_STAR[s.n], q.x + 9, q.y - 8, `700 17px ${AR_FONT}`, GOLD, 'left'); AR.text(ctx, s.n, q.x + 9, q.y + 8, '11px system-ui', '#c9d6f5', 'left'); }
          else AR.text(ctx, s.n, q.x + 8, q.y - 7, '12px system-ui', '#d7e4ff', 'left');
        }
      }
      const cp = proj(c.center);
      if (cp.visible && c.up) {
        AR.text(ctx, arName(code), cp.x, cp.y + 2, `700 ${sel ? 26 : 22}px ${AR_FONT}`, GOLD);
        AR.text(ctx, title(code), cp.x, cp.y + 19, `600 ${sel ? 13 : 11}px system-ui`, sel ? GOLD : '#d7e4ff');
        tagPos.push({ code, x: cp.x, y: cp.y });
      }
      if (sel && !cp.visible) {
        if (c.up) AR.edgeArrow(ctx, w, h, cp.dx, cp.dy, `${arName(code)}  ${title(code)}`, GOLD);
        else AR.text(ctx, `${title(code)} is below the horizon`, w / 2, h - 300, '600 14px system-ui', GOLD);
      }
    }
  }

  function onTap(x, y) {
    let best = null;
    for (const t of tagPos) { const d = Math.hypot(t.x - x, t.y - y); if (d < 60 && (!best || d < best.d)) best = { d, code: t.code }; }
    if (best) select(best.code);
  }

  return {
    async start() {
      if (!content) content = await (await fetch('content.json')).json();
      await StarField.load();
      selected = null;
      el().querySelector('.ar-panel').textContent = 'Tap a constellation below to learn about it and get an arrow that guides you to it.';
      AR.open({ screen: el(), draw, onTap, onReady(loc) {
        curLoc = loc; buildChips();
        chipTimer = setInterval(buildChips, 20000);
      } });
    },
    stop() { AR.close(); clearInterval(chipTimer); chipTimer = null; },
  };
})();

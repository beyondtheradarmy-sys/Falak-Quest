/* App shell: home screen, routing, help and demo dialogs. Owner: Person 1. */
(function () {
  const ICON = {
    qibla: '<g fill="none" stroke="#e8c978" stroke-width="2.4"><circle cx="32" cy="34" r="24"/></g><polygon points="32,14 38,36 32,32 26,36" fill="#3fcf8e"/><polygon points="32,54 36,38 32,40 28,38" fill="#e8c978" fill-opacity=".5"/><rect x="27" y="3" width="10" height="10" rx="1" fill="#0a1330" stroke="#e8c978" stroke-width="2"/>',
    sky: '<g stroke="#aac6ff" stroke-opacity=".8" stroke-width="2" fill="none"><path d="M12 14l14 9 8 20M26 23l26-5M34 43l-5 15M34 43l14 12"/></g><g fill="#fff"><circle cx="12" cy="14" r="3.4"/><circle cx="26" cy="23" r="2.6"/><circle cx="52" cy="18" r="3"/><circle cx="34" cy="43" r="3.2"/><circle cx="29" cy="58" r="3.6"/><circle cx="48" cy="55" r="2.6"/></g>',
  };
  const AR_SCREENS = {
    qibla: { el: 'screen-qibla', mod: window.Qibla, help: 'qibla', title: 'Qibla Explorer',
      text: 'Find the direction of the Kaaba through your camera, then check it with the sun using your shadow.',
      actions: '<div class="seg" role="group" aria-label="Mode"><button data-mode="compass" class="on" aria-pressed="true">Compass</button><button data-mode="sun" aria-pressed="false">Sun method</button></div><button class="confirm" id="confirm-qibla">Confirm Qibla</button>' },
    sky: { el: 'screen-sky', mod: window.NightSky, help: 'sky', title: 'Night Sky Explorer',
      text: 'Point at the sky to see real constellations placed where they are right now, and tap one to learn about it.', actions: '' },
  };
  const SCREENS = Object.assign({}, AR_SCREENS, { prayer: { el: 'screen-prayer', mod: window.Prayer, help: 'prayer' } });
  let content = null, current = 'home', navDepth = 0;
  const $ = (id) => document.getElementById(id);

  /* ---------- build AR screens from the shared template ---------- */
  const tpl = $('ar-layout');
  for (const key in AR_SCREENS) {
    const f = AR_SCREENS[key], s = $(f.el);
    s.appendChild(tpl.content.cloneNode(true));
    s.querySelector('.actions').innerHTML = f.actions;
    s.querySelector('.s-ico').innerHTML = ICON[key];
    s.querySelector('.start-card h2').textContent = f.title;
    s.querySelector('.start-card p').textContent = f.text;
    s.querySelector('.start').onclick = () => { s.querySelector('.ar-start').hidden = true; f.mod.start(); };
    s.querySelector('.sheet').onclick = () => s.querySelector('.ar-bottom').classList.toggle('open');
    s.querySelector('.close-result').onclick = () => { s.querySelector('.result').hidden = true; };
    s.querySelector('.help').dataset.help = f.help;
  }
  document.querySelectorAll('#screen-qibla [data-mode]').forEach((b) => (b.onclick = () => Qibla.setMode(b.dataset.mode)));
  $('confirm-qibla').onclick = () => Qibla.confirm();

  /* ---------- routing (hash based, so the phone's back button works) ---------- */
  function go(name) {
    if (current !== 'home' && SCREENS[current]) SCREENS[current].mod.stop();
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('on'));
    closeModals();
    if (name === 'home' || !SCREENS[name]) { name = 'home'; $('screen-home').classList.add('on'); updateToday(); }
    else {
      const f = SCREENS[name], s = $(f.el);
      s.classList.add('on');
      if (AR_SCREENS[name]) { s.querySelector('.ar-start').hidden = false; s.querySelector('.ar-bottom').classList.remove('open'); s.querySelector('.result').hidden = true; }
      else f.mod.start();
    }
    current = name;
  }
  function nav(name) { navDepth++; location.hash = name === 'home' ? '' : name; }
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));
  document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => nav(b.dataset.go)));
  document.addEventListener('click', (e) => {
    if (e.target.closest('.back')) { if (navDepth > 0) { navDepth--; history.back(); } else { location.hash = ''; } }
    const h = e.target.closest('[data-help]'); if (h) openHelp(h.dataset.help);
  });

  /* ---------- dialogs ---------- */
  function closeModals() { document.querySelectorAll('.modal').forEach((m) => (m.hidden = true)); }
  function openHelp(key) {
    if (!content) return;
    const h = content.help[key];
    $('m-title').textContent = h.title;
    $('m-steps').innerHTML = ''; h.steps.forEach((t) => { const li = document.createElement('li'); li.textContent = t; $('m-steps').appendChild(li); });
    $('m-note').textContent = h.note;
    $('modal').hidden = false; $('m-ok').focus();
  }
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('.close')) m.hidden = true; });
  });
  $('m-ok').onclick = () => ($('modal').hidden = true);
  $('d-ok').onclick = () => ($('demo-modal').hidden = true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });

  /* ---------- demo mode ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const d0 = new Date();
  $('demo-time').value = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}T20:30`;
  function applyDemo() {
    Demo.date = Demo.on ? new Date($('demo-time').value || Date.now()) : null;
    $('demo-time-row').hidden = !Demo.on;
    $('demo-label').textContent = Demo.on ? 'Demo' : 'Live';
    document.body.classList.toggle('demo-on', Demo.on);
    updateToday();
  }
  $('demo-open').onclick = () => ($('demo-modal').hidden = false);
  $('demo-toggle').onchange = (e) => { Demo.toggle(e.target.checked); applyDemo(); };
  $('demo-time').onchange = applyDemo;

  /* ---------- home content ---------- */
  fetch('content.json').then((r) => r.json()).then((c) => {
    content = c;
    $('intro-title').textContent = c.intro.title;
    $('intro-body').textContent = c.intro.body;
    c.intro.terms.forEach((t) => { const s = document.createElement('span'); const b = document.createElement('b'); b.textContent = t.t; s.append(b, ' ' + t.d); $('terms').appendChild(s); });
    const rq = Sky.nextRashdulQibla(new Date(), 1)[0];
    c.facts.forEach((f, i) => {
      const d = document.createElement('div'); d.className = 'fact';
      const k = document.createElement('small'); k.textContent = f.k;
      const p = document.createElement('p'); p.textContent = f.text + (i === 0 && rq ? ` Next one: ${rq.date.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}.` : '');
      d.append(k, p); $('facts').appendChild(d);
      const dot = document.createElement('i'); if (!i) dot.className = 'on'; $('fact-dots').appendChild(dot);
    });
    const dots = $('fact-dots').children;
    $('facts').addEventListener('scroll', () => {
      const f = $('facts'), i = Math.round(f.scrollLeft / (f.firstChild.offsetWidth + 12));
      [...dots].forEach((d, n) => d.classList.toggle('on', n === i));
    }, { passive: true });
  }).catch(() => { $('intro-body').textContent = 'Ilmu Falak is the study of the sun, moon and stars in service of worship.'; });

  function updateToday() {
    const now = Sensors.now();
    try {
      $('hijri').textContent = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(now).replace(' AH', ' H');
    } catch (e) { $('hijri').textContent = now.toLocaleDateString(); }
    $('hijri').title = 'Approximate. The official Malaysian date can differ by a day.';
    const deg = Astronomy.MoonPhase(now), icons = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
    $('moon').textContent = icons[Math.round(deg / 45) % 8];
    $('moontxt').textContent = `Moon ${Math.round(Astronomy.Illumination(Astronomy.Body.Moon, now).phase_fraction * 100)}% lit · date approximate`;
  }
  updateToday();
  go(location.hash.slice(1));
})();

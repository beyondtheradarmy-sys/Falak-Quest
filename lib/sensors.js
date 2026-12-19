/* Phone sensors + demo-mode overrides. Owner: Person 1.
 * Every feature screen gets location / time / orientation ONLY through here.
 * Orientation comes from the browser's fused gyroscope + accelerometer + compass
 * (DeviceOrientation events), smoothed with a shortest-arc low-pass filter.
 * Exposes window.Sensors and window.Demo.
 */
(function (root) {
  const Demo = {
    on: false,
    lat: 3.139, lon: 101.687,            // Kuala Lumpur
    date: null,                          // fixed Date, or null = real now
    heading: 0, pitch: 20,               // virtual orientation (used in demo mode and by drag-to-look)
    toggle(v) { this.on = v === undefined ? !this.on : v; },
  };

  const norm360 = (a) => ((a % 360) + 360) % 360;
  const diff = (a, b) => { const d = norm360(a - b); return d > 180 ? d - 360 : d; };

  const Sensors = {
    lastEvent: 0,                        // performance.now() of the last real orientation event
    now() { return Demo.on && Demo.date ? new Date(Demo.date) : new Date(); },

    /** True when a real gyro/compass is delivering data right now (and demo mode is off). */
    isLive() { return !Demo.on && performance.now() - Sensors.lastEvent < 1200; },

    getLocation() {
      if (Demo.on) return Promise.resolve({ lat: Demo.lat, lon: Demo.lon });
      return new Promise((resolve) => {
        if (!navigator.geolocation) return resolve({ lat: 3.139, lon: 101.687, fallback: true });
        navigator.geolocation.getCurrentPosition(
          (p) => {
            const l = { lat: p.coords.latitude, lon: p.coords.longitude };
            try { localStorage.setItem('fq-loc', JSON.stringify(l)); } catch (e) {}
            resolve(l);
          },
          () => resolve({ lat: 3.139, lon: 101.687, fallback: true }),
          { enableHighAccuracy: true, timeout: 8000 });
      });
    },

    /** Call from a tap (iOS asks permission for motion sensors). */
    async askMotionPermission() {
      const D = root.DeviceOrientationEvent;
      if (D && typeof D.requestPermission === 'function') {
        try { return (await D.requestPermission()) === 'granted'; } catch (e) { return false; }
      }
      return true;
    },

    /** cb({heading, pitch}) with smoothed values. Returns a stop() function.
     *  heading = compass direction the back camera faces; pitch = tilt above horizon (deg). */
    watchOrientation(cb) {
      let sh = null, sp = 0;
      const K = 0.25;                    // smoothing: lower = steadier but slower
      const handler = (e) => {
        let heading;
        if (typeof e.webkitCompassHeading === 'number') heading = e.webkitCompassHeading; // iOS: already camera-facing for upright phone
        else if (e.alpha != null) heading = norm360(360 - e.alpha);                          // Android
        else return;
        const pitch = e.beta != null ? e.beta - 90 : 0;      // beta 90 = phone upright
        if (sh === null) { sh = heading; sp = pitch; }
        sh = norm360(sh + K * diff(heading, sh));
        sp = sp + K * (pitch - sp);
        Sensors.lastEvent = performance.now();
        cb({ heading: sh, pitch: sp });
      };
      const ev = 'ondeviceorientationabsolute' in root ? 'deviceorientationabsolute' : 'deviceorientation';
      root.addEventListener(ev, handler, true);
      return () => root.removeEventListener(ev, handler, true);
    },

    cameraState: 'off',                  // 'ok' | 'denied' | 'unsupported' | 'error' | 'demo' | 'off'
    async startCamera(video) {
      if (Demo.on) { Sensors.cameraState = 'demo'; return null; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { Sensors.cameraState = 'unsupported'; return null; }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        video.srcObject = s; await video.play(); Sensors.cameraState = 'ok'; return s;
      } catch (e) {
        Sensors.cameraState = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'error';
        return null;
      }
    },
    stopCamera(stream) { if (stream) stream.getTracks().forEach((t) => t.stop()); },
  };

  root.Demo = Demo; root.Sensors = Sensors;
})(window);

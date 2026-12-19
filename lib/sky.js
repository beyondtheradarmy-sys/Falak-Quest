/* Shared sky maths for Falak Quest. Owner: Person 4 (with Person 3).
 * Plain script: exposes window.Sky. Needs the global `Astronomy` (astronomy-engine).
 * All angles in degrees. Azimuth: 0 = North, 90 = East. Altitude: 0 = horizon, 90 = overhead.
 */
(function (root) {
  const A = root.Astronomy;
  const KAABA = { lat: 21.4225, lon: 39.8262 };
  const rad = (d) => (d * Math.PI) / 180;
  const deg = (r) => (r * 180) / Math.PI;
  const norm360 = (a) => ((a % 360) + 360) % 360;

  /** Signed smallest difference a - b in (-180, 180]. Positive = a is to the right of b. */
  function angleDiff(a, b) {
    const d = norm360(a - b);
    return d > 180 ? d - 360 : d;
  }

  /** Great-circle bearing from (lat, lon) to the Kaaba, 0-360 from North. */
  function qiblaBearing(lat, lon) {
    const p1 = rad(lat), p2 = rad(KAABA.lat), dl = rad(KAABA.lon - lon);
    const y = Math.sin(dl);
    const x = Math.cos(p1) * Math.tan(p2) - Math.sin(p1) * Math.cos(dl);
    return norm360(deg(Math.atan2(y, x)));
  }

  function observer(lat, lon) { return new A.Observer(lat, lon, 0); }

  /** Sun or Moon (or planet) -> {az, alt}. body: 'Sun' | 'Moon' | 'Venus' ... */
  function bodyAltAz(body, date, lat, lon) {
    const o = observer(lat, lon);
    const eq = A.Equator(A.Body[body], date, o, true, true);
    const h = A.Horizon(date, o, eq.ra, eq.dec, 'normal');
    return { az: h.azimuth, alt: h.altitude };
  }
  const sunAltAz = (date, lat, lon) => bodyAltAz('Sun', date, lat, lon);

  /** Fixed star by catalogue coordinates (RA hours, Dec degrees, J2000) -> {az, alt}.
   *  J2000 vs of-date differs by <0.4 deg: fine for AR labels. */
  function starAltAz(raHours, decDeg, date, lat, lon) {
    const h = A.Horizon(date, observer(lat, lon), raHours, decDeg, 'normal');
    return { az: h.azimuth, alt: h.altitude };
  }

  /** Where does a sky point land on the camera image?
   *  heading/pitch = where the phone camera points (deg), hfov = horizontal field of view (deg).
   *  Returns {x, y, visible, dx, dy}; dx/dy = angular offset (dx>0: target is to the right). */
  function project(target, view, w, h, hfov, cy) {
    hfov = hfov || 60; cy = cy == null ? 0.5 : cy;
    const vfov = (hfov * h) / w;
    const dx = angleDiff(target.az, view.heading);
    const dy = target.alt - view.pitch;
    const x = w / 2 + (dx / hfov) * w, y = h * cy - (dy / vfov) * h;
    return { x, y, dx, dy, visible: Math.abs(dx) <= hfov / 2 && y >= 0 && y <= h };
  }

  /** Sunrise, solar noon, sunset (Date or null) for the local day of `date`. */
  function sunTimes(date, lat, lon) {
    const o = observer(lat, lon);
    const start = new Date(date); start.setHours(0, 0, 0, 0);
    const rise = A.SearchRiseSet(A.Body.Sun, o, +1, start, 1);
    const set = A.SearchRiseSet(A.Body.Sun, o, -1, start, 1);
    const noon = A.SearchHourAngle(A.Body.Sun, o, 0, start, +1);
    return {
      sunrise: rise ? rise.date : null,
      noon: noon ? noon.time.date : null,
      sunset: set ? set.date : null,
    };
  }

  /** Next "Rashdul Qibla" moments: sun almost straight above the Kaaba.
   *  Scans up to a year of Mecca solar noons, keeps the best day of each run with
   *  altitude > 89 deg. Returns [{date, alt}] (UTC Date). VERIFY against JAKIM times. */
  function nextRashdulQibla(from, count) {
    count = count || 2;
    const o = observer(KAABA.lat, KAABA.lon);
    const found = [];
    let run = null;
    let t = new Date(from);
    t.setUTCHours(0, 0, 0, 0);
    for (let i = 0; i < 400 && found.length < count; i++) {
      const hit = A.SearchHourAngle(A.Body.Sun, o, 0, t, +1);
      const when = hit.time.date;
      const alt = hit.hor.altitude;
      if (alt > 89) {
        if (!run || alt > run.alt) run = { date: when, alt };
      } else if (run) {
        if (run.date > from) found.push(run);
        run = null;
      }
      t = new Date(t.getTime() + 86400000);
    }
    if (run && found.length < count && run.date > from) found.push(run);
    return found;
  }

  /** 'N', 'NE', ... for an azimuth. */
  function compassName(az) {
    return ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(norm360(az) / 22.5) % 16];
  }

  /** Prayer-related solar times for the local day of `date`.
   *  Fajr/Isha use the sun `twilight` degrees below the horizon (default 18).
   *  Asr: shadow = object + noon shadow (one common method). Returns Dates (or null) and noon altitude.
   *  EDUCATIONAL: official Malaysian times come from JAKIM e-Solat and may differ by minutes. */
  function prayerTimes(date, lat, lon, twilight) {
    twilight = twilight == null ? 18 : twilight;
    const o = observer(lat, lon);
    const start = new Date(date); start.setHours(0, 0, 0, 0);
    const rise = A.SearchRiseSet(A.Body.Sun, o, +1, start, 1);
    const noon = A.SearchHourAngle(A.Body.Sun, o, 0, start, +1);
    const noonDate = noon.time.date;
    const dec = A.Equator(A.Body.Sun, noonDate, o, true, true).dec;
    const set = A.SearchRiseSet(A.Body.Sun, o, -1, noonDate, 1);
    const fajr = A.SearchAltitude(A.Body.Sun, o, +1, start, 1, -twilight);
    const isha = A.SearchAltitude(A.Body.Sun, o, -1, noonDate, 1, -twilight);
    const zenithNoon = Math.abs(lat - dec);                       // degrees
    const noonShadow = Math.tan(rad(zenithNoon));                 // shadow / object height at noon
    const asrAlt = deg(Math.atan(1 / (1 + noonShadow)));
    const asr = A.SearchAltitude(A.Body.Sun, o, -1, noonDate, 1, asrAlt);
    const t = (x) => (x ? (x.date || x) : null);
    return { subuh: t(fajr), syuruk: t(rise), zohor: noonDate, asar: t(asr), maghrib: t(set), isyak: t(isha),
             noonAlt: 90 - zenithNoon, noonShadow, asrAlt, twilight };
  }

  root.Sky = { KAABA, norm360, angleDiff, qiblaBearing, bodyAltAz, sunAltAz,
               starAltAz, project, sunTimes, nextRashdulQibla, compassName, prayerTimes };
  if (typeof module !== 'undefined') module.exports = root.Sky;
})(typeof window !== 'undefined' ? window : globalThis);

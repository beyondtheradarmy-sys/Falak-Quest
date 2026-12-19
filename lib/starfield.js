/* Real star positions for the current time and place. Owner: Person 5.
 * Data: stars.json (star catalogue + constellation lines from the d3-celestial open dataset).
 * StarField.load() once, then StarField.update(now, loc) -> {field, cons} (cached ~1.5 s).
 *   field: [{az, alt, m}]                     background stars
 *   cons[code]: {lines:[[{az,alt}...]], named:[{n,m,az,alt}], center:{az,alt}, up:boolean}
 */
(function (root) {
  let data = null;
  let cache = { t: -1, lat: 0, lon: 0, field: [], cons: {} };

  async function load() {
    if (!data) {
      data = await (await fetch('stars.json')).json();
      for (const k in data.constellations) {         // static centre (mean of line vertices) for rise-time and guidance
        const c = data.constellations[k];
        let x = 0, y = 0, z = 0, n = 0;
        for (const seg of c.lines) for (const [ra, dec] of seg) {
          const a = (ra * 15 * Math.PI) / 180, d = (dec * Math.PI) / 180;
          x += Math.cos(d) * Math.cos(a); y += Math.cos(d) * Math.sin(a); z += Math.sin(d); n++;
        }
        c.center = { ra: ((Math.atan2(y / n, x / n) * 180) / Math.PI + 360) % 360 / 15,
                     dec: (Math.atan2(z / n, Math.hypot(x / n, y / n)) * 180) / Math.PI };
      }
    }
    return data;
  }

  function meanDir(points) {                          // vector mean of {az, alt}
    let x = 0, y = 0, z = 0;
    for (const p of points) {
      const a = (p.az * Math.PI) / 180, e = (p.alt * Math.PI) / 180;
      x += Math.cos(e) * Math.sin(a); y += Math.cos(e) * Math.cos(a); z += Math.sin(e);
    }
    const n = points.length || 1;
    return { az: (((Math.atan2(x / n, y / n) * 180) / Math.PI) + 360) % 360,
             alt: (Math.atan2(z / n, Math.hypot(x / n, y / n)) * 180) / Math.PI };
  }

  function update(now, loc) {
    if (!data) return cache;
    const t = Math.floor(now.getTime() / 1500);
    if (t === cache.t && loc.lat === cache.lat && loc.lon === cache.lon) return cache;
    const field = [];
    for (const [ra, dec, m] of data.field) {
      const p = Sky.starAltAz(ra, dec, now, loc.lat, loc.lon);
      if (p.alt > -3) field.push({ az: p.az, alt: p.alt, m });
    }
    const cons = {};
    for (const k in data.constellations) {
      const c = data.constellations[k];
      const lines = c.lines.map((seg) => seg.map(([ra, dec]) => Sky.starAltAz(ra, dec, now, loc.lat, loc.lon)));
      const named = c.named.map(([n, ra, dec, m]) => Object.assign({ n, m }, Sky.starAltAz(ra, dec, now, loc.lat, loc.lon)));
      const center = Sky.starAltAz(c.center.ra, c.center.dec, now, loc.lat, loc.lon);
      cons[k] = { lines, named, center, up: center.alt > 0 };
    }
    cache = { t, lat: loc.lat, lon: loc.lon, field, cons };
    return cache;
  }

  /** First time in the next 24 h (10-minute steps) that the constellation centre is above 10 degrees, or null. */
  function nextUp(code, now, loc) {
    const c = data.constellations[code];
    for (let m = 0; m <= 1440; m += 10) {
      const d = new Date(now.getTime() + m * 60000);
      if (Sky.starAltAz(c.center.ra, c.center.dec, d, loc.lat, loc.lon).alt > 10) return d;
    }
    return null;
  }

  root.StarField = { load, update, nextUp, meta: () => data, ready: () => !!data };
})(window);

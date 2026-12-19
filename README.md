# Falak Quest

Mobile-first ilmu falak (Islamic astronomy) explorer. Static HTML/CSS/JS, no build step, no backend.

| Screen | What it does |
|---|---|
| Home | Short ilmu falak intro, facts, today's Hijri date and moon (approximate), entry to the three tools |
| Qibla Explorer | Great-circle bearing to the Kaaba, camera overlay or compass fallback, sun-relative direction using your own shadow, next Rashdul Qibla date |
| Sun & Prayer Explorer | 2D simulator (not AR): pick Subuh, Syuruk, Zohor, Asar, Maghrib or Isyak and see sun height, sky, twilight and shadow |
| Night Sky Explorer | Camera overlay of constellations computed from the clock, your location and phone orientation, with an info sheet per constellation |

## Run locally
```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
Camera, GPS and motion sensors need HTTPS (or localhost).

## Deploy
Any static host. Vercel: import the repo, framework "Other", no build command, output directory `.`.
GitHub Pages: Settings > Pages > deploy from branch, root.

## How it works
- Positions come from `astronomy-engine` (vendored in `lib/`), not from analysing the camera image.
- "AR" is sensor-based: camera video + canvas overlay driven by DeviceOrientation, geolocation and the clock.
- Without camera, GPS or sensors the app falls back to a labelled simulated sky you can drag. Badges show LIVE, MANUAL or DEMO.
- Demo mode (Home > Demo) fixes the location to Kuala Lumpur and lets you choose the time.
- Camera tracks are stopped when you leave a screen or hide the tab.

## Files
`index.html`, `style.css`, `app.js` (routing, home, modals) · `qibla.js`, `prayer.js`, `nightsky.js` (features) · `lib/` (`sky.js` maths, `starfield.js`, `sensors.js`, `ar.js`) · `content.json` (all text) · `stars.json` (star data) · `assets/`.

## Limitations (please read)
- Phone compass accuracy is typically several degrees and is affected by metal and magnets. The Qibla screen says so; it is a guide, not a replacement for official sources.
- Prayer times in the simulator are a calculated approximation (18° twilight for Subuh and Isyak, Asar shadow = object + noon shadow). They are **not** JAKIM or any official timetable and the app says so.
- The Hijri date is approximate (browser Umm al-Qura calendar).
- Not yet tested on real phone hardware (camera, compass, GPS); tested in headless Chromium with simulated sensors.
- **Content needing human review before submission** (see `review` in `content.json`): Quran references, the Sirius/al-Shi'ra mention, Arabic constellation names, the 18° angle, the Asar method and the Rashdul Qibla wording.

## Credits
Star and constellation-line data derived from d3-celestial (BSD-3-Clause). Astronomy calculations: astronomy-engine (MIT).

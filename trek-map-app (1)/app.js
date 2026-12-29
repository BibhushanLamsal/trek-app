import { distanceToTrail, corridorTiles, metres } from './geo.js';

const $ = id => document.getElementById(id);
const say = (text, warn) => { $('status').textContent = text; $('status').className = warn ? 'warn' : ''; };
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { say('Phone storage is full; this is not being saved.', true); } },
};
let trail = store.get('trail') || [], track = store.get('track') || [];
let watch = null, offCount = 0, lock = null, me = null, follow = true;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

maplibregl.setWorkerUrl('vendor/maplibre-gl-csp-worker.js');
const map = new maplibregl.Map({ container: 'map', style: CONFIG.style, center: CONFIG.start, zoom: 11.5, pitch: 55, maxPitch: 65,
  pixelRatio: Math.min(devicePixelRatio, 2), fadeDuration: 0 });
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }));
map.addControl(new maplibregl.ScaleControl());
map.on('dragstart', () => follow = false);

const lines = segs => ({ type: 'FeatureCollection', features: segs.filter(s => s.length > 1)
  .map(s => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: s } })) });
const draw = () => {
  map.getSource('trail')?.setData(lines(trail));
  map.getSource('track')?.setData(lines([track]));
};

map.on('load', () => {
  const dem = { type: 'raster-dem', tiles: [CONFIG.dem], encoding: 'terrarium', tileSize: 256, maxzoom: 12,
    attribution: 'Elevation: Mapzen / AWS Terrain Tiles' };
  map.addSource('dem', dem);
  map.addSource('shade', dem);
  map.addLayer({ id: 'shade', type: 'hillshade', source: 'shade', paint: {
    // Elevation data is coarse (about 30 m), so fade the shading out close up where it looks blocky.
    'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 11, 0.35, 15, 0.08] } });
  // 3D buildings cost speed and add little on a trek.
  if (map.getLayer('building-3d')) map.removeLayer('building-3d');
  map.setTerrain({ source: 'dem', exaggeration: 1.2 });
  for (const [id, color, width] of [['trail', '#d6006c', 5], ['track', '#0057ff', 3]]) {
    map.addSource(id, { type: 'geojson', data: lines([]) });
    map.addLayer({ id, type: 'line', source: id, paint: { 'line-color': color, 'line-width': width } });
  }
  draw();
  if (trail.length) fit();
});

function fit() {
  const b = new maplibregl.LngLatBounds();
  trail.flat().forEach(p => b.extend(p));
  map.fitBounds(b, { padding: 50, pitch: 55 });
}

$('gpx').onchange = async e => {
  const file = e.target.files[0];
  if (file) loadTrail(await file.text());
  e.target.value = '';
};

// Built-in treks, listed in treks/list.json.
fetch('treks/list.json').then(r => r.json()).then(list => {
  for (const t of list) $('treks').add(new Option(t.name, t.file));
  $('treks').hidden = !list.length;
}).catch(() => say('Could not read the trek list.', true));
$('treks').onchange = async e => {
  if (!e.target.value) return;
  try {
    const r = await fetch(`treks/${e.target.value}`);
    if (!r.ok) throw new Error();
    loadTrail(await r.text());
  } catch { say('Could not open that trek.', true); }
};

function loadTrail(text) {
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  const read = (parent, tag) => [...parent.getElementsByTagNameNS('*', tag)]
    .map(n => [Number(n.getAttribute('lon')), Number(n.getAttribute('lat'))])
    .filter(p => p.every(Number.isFinite));
  let segs = [...xml.getElementsByTagNameNS('*', 'trkseg')].map(s => read(s, 'trkpt'));
  if (!segs.flat().length) segs = [read(xml, 'rtept')];
  segs = segs.filter(s => s.length > 1);
  if (!segs.length) return say('No trail found in that file.', true);
  trail = segs; store.set('trail', trail); draw(); fit();
  const km = segs.reduce((t, s) => t + s.slice(1).reduce((d, p, i) => d + metres(s[i], p), 0), 0) / 1000;
  say(`Trail loaded: ${km.toFixed(1)} km. Download the map before you leave.`);
}

// ---- Offline download ----
const getJSON = async url => (await fetch(url)).json();

async function wanted() {
  const style = await getJSON(CONFIG.style);
  const urls = [CONFIG.style];
  const sources = [{ tiles: [CONFIG.dem], maxzoom: 12 }];
  for (const s of Object.values(style.sources)) {
    if (s.url) { urls.push(s.url); sources.push({ ...await getJSON(s.url), ...(s.maxzoom && { maxzoom: s.maxzoom }) }); }
    else if (s.tiles) sources.push(s);
  }
  if (style.sprite) for (const x of ['.json', '.png', '@2x.json', '@2x.png']) urls.push(style.sprite + x);
  const fonts = new Set(style.layers.map(l => l.layout?.['text-font']).filter(f => f?.every?.(n => typeof n === 'string')).map(f => f.join(',')));
  // Latin and Devanagari letters, plus punctuation.
  for (const f of fonts) for (const r of ['0-255', '256-511', '2304-2559', '8192-8447'])
    urls.push(style.glyphs.replace('{fontstack}', encodeURI(f)).replace('{range}', r));
  for (let z = 0; z <= 14; z++) {
    const tiles = corridorTiles(trail, z, z <= 10 ? 10000 : z <= 12 ? 4000 : 1500);
    for (const s of sources) if (z <= (s.maxzoom ?? 14) && z >= (s.minzoom ?? 0))
      for (const [zz, x, y] of tiles) urls.push(s.tiles[0].replace('{z}', zz).replace('{x}', x).replace('{y}', y));
  }
  return urls;
}

// One tap is one download, kept within OpenFreeMap's limits (3,000 tiles, 50 MB, 4 at a time).
$('download').onclick = async () => {
  if (!trail.length) return say('Load a GPX trail first.', true);
  if (!navigator.serviceWorker?.controller) return say('Reload the page once, then try again.', true);
  $('download').disabled = true;
  try {
    await navigator.storage?.persist?.();
    say('Preparing download...');
    const cache = await caches.open('trek-map');
    const have = new Set((await cache.keys()).map(r => r.url));
    const todo = (await wanted()).filter(u => !have.has(new URL(cacheKey(u)).href));
    let i = 0, bytes = 0, failed = 0;
    const max = Math.min(todo.length, 2900);
    const worker = async () => {
      while (i < max && bytes < 45e6) {
        const url = todo[i++];
        try {
          const r = await fetch(url);
          if (r.status === 404 || r.status === 204) { // nothing there: remember that, so it works offline
            await cache.put(cacheKey(url), new Response(null, { status: 204 }));
          } else if (r.ok) {
            const body = await r.arrayBuffer();
            bytes += body.byteLength;
            await cache.put(cacheKey(url), new Response(body, { headers: r.headers }));
          } else failed++;
        } catch { failed++; }
        if (i % 20 === 0) say(`Downloading ${i} of ${max} files, ${(bytes / 1e6).toFixed(1)} MB`);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    const left = todo.length - i + failed;
    say(left ? `${left} files still missing. Tap Download again before you leave.`
      : 'Map saved. Now test it in airplane mode.', left > 0);
  } catch (err) {
    say(`Download failed: ${err.message}. Check your connection or free space.`, true);
  }
  $('download').disabled = false;
};

// ---- GPS ----
function alarm() {
  navigator.vibrate?.([300, 100, 300]);
  const o = audio.createOscillator();
  o.connect(audio.destination); o.frequency.value = 880; o.start(); o.stop(audio.currentTime + 0.6);
}
let audio;

function fix({ coords }) {
  const p = [coords.longitude, coords.latitude], acc = coords.accuracy;
  me ||= new maplibregl.Marker({ color: '#0057ff' }).setLngLat(p).addTo(map);
  me.setLngLat(p);
  if (follow) map.easeTo({ center: p });
  // Record only reasonably accurate points, at least 8 m apart.
  if (acc < 40 && (!track.length || metres(track.at(-1), p) > 8)) { track.push(p); store.set('track', track); draw(); }
  const alt = coords.altitude == null ? '' : `, about ${Math.round(coords.altitude)} m up`;
  if (!trail.length) return say(`GPS ±${Math.round(acc)} m${alt}`);
  const d = distanceToTrail(p, trail);
  offCount = d - acc > 75 ? offCount + 1 : 0;
  if (offCount === 2) alarm();
  if (offCount >= 2) say(`OFF TRAIL: about ${Math.round(d)} m away`, true);
  else say(`${Math.round(d)} m from trail, GPS ±${Math.round(acc)} m${alt}`);
}

const keepAwake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (watch !== null && !document.hidden) keepAwake(); });

$('track').onclick = () => {
  if (watch !== null) {
    navigator.geolocation.clearWatch(watch); watch = null; lock?.release();
    $('track').textContent = 'Start GPS';
    return say('GPS stopped.');
  }
  audio ||= new AudioContext(); audio.resume();
  follow = true;
  watch = navigator.geolocation.watchPosition(fix, e => say(`GPS: ${e.message}`, true),
    { enableHighAccuracy: true, maximumAge: 5000 });
  keepAwake();
  $('track').textContent = 'Stop GPS';
  say('Waiting for GPS. Keep the app open with the screen on.');
};

$('clear').onclick = () => {
  if (confirm('Erase your recorded track?')) { track = []; store.set('track', track); draw(); }
};

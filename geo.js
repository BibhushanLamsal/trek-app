// Pure geometry helpers. Coordinates are [lon, lat].
const R = 6371000, rad = d => d * Math.PI / 180;

export function metres(a, b) {
  const x = rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2)), y = rad(b[1] - a[1]);
  return Math.hypot(x, y) * R;
}

export function distanceToTrail(p, segments) {
  const k = Math.cos(rad(p[1]));
  const xy = q => [rad(q[0] - p[0]) * k * R, rad(q[1] - p[1]) * R];
  let best = Infinity;
  for (const seg of segments) for (let i = 0; i < seg.length; i++) {
    const [ax, ay] = xy(seg[i]), [bx, by] = xy(seg[Math.min(i + 1, seg.length - 1)]);
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

const tileX = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const tileY = (lat, z) => Math.floor((1 - Math.asinh(Math.tan(rad(lat))) / Math.PI) / 2 * 2 ** z);

// Tiles at zoom z within `buffer` metres of the trail.
export function corridorTiles(segments, z, buffer) {
  const out = new Set();
  const add = p => {
    const dLat = buffer / 111320, dLon = dLat / Math.cos(rad(p[1]));
    for (let x = tileX(p[0] - dLon, z); x <= tileX(p[0] + dLon, z); x++)
      for (let y = tileY(p[1] + dLat, z); y <= tileY(p[1] - dLat, z); y++) out.add(`${z}/${x}/${y}`);
  };
  for (const seg of segments) seg.forEach((p, i) => {
    add(p);
    const q = seg[i + 1];
    if (!q) return;
    const n = Math.ceil(metres(p, q) / buffer);
    for (let j = 1; j < n; j++) add([p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n]);
  });
  return [...out].map(s => s.split('/').map(Number));
}

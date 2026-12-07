// Récupère les restaurants autour de Compiègne sur OpenStreetMap (Overpass)
// et écrit data/restos.json. À relancer quand on veut rafraîchir la liste :
//   node scripts/fetch-restos.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Compiègne + communes collées (Margny, Venette, Lacroix-Saint-Ouen, Choisy-au-Bac…)
const BBOX = [49.36, 2.74, 49.46, 2.92]; // sud, ouest, nord, est

const QUERY = `
[out:json][timeout:60];
(
  nwr["amenity"~"^(restaurant|fast_food)$"](${BBOX.join(',')});
);
out center tags;
`;

const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

async function overpass() {
  for (const url of SERVERS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'restos-compiegne/1.0' },
        body: 'data=' + encodeURIComponent(QUERY),
      });
      if (res.ok) return await res.json();
      console.warn(url, res.status);
    } catch (e) {
      console.warn(url, e.message);
    }
  }
  throw new Error('Aucun serveur Overpass ne répond');
}

function address(t) {
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const city = [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ');
  return [street, city].filter(Boolean).join(', ');
}

const data = await overpass();
const restos = [];
for (const el of data.elements) {
  const t = el.tags || {};
  if (!t.name) continue; // un resto sans nom n'aide personne
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat == null || lon == null) continue;
  restos.push({
    id: `${el.type[0]}${el.id}`,
    name: t.name,
    lat: +lat.toFixed(6),
    lon: +lon.toFixed(6),
    amenity: t.amenity,
    cuisine: (t.cuisine || '').toLowerCase(),
    address: address(t),
    city: t['addr:city'] || '',
    phone: t.phone || t['contact:phone'] || '',
    website: t.website || t['contact:website'] || '',
    hours: t.opening_hours || '',
    vegetarian: t['diet:vegetarian'] || '',
    vegan: t['diet:vegan'] || '',
    takeaway: t.takeaway || '',
    delivery: t.delivery || '',
    terrace: t.outdoor_seating || '',
    wheelchair: t.wheelchair || '',
  });
}
restos.sort((a, b) => a.name.localeCompare(b.name, 'fr'));

await mkdir(join(ROOT, 'data'), { recursive: true });
await writeFile(
  join(ROOT, 'data', 'restos.json'),
  JSON.stringify({ updated: new Date().toISOString().slice(0, 10), source: 'OpenStreetMap', restos }, null, 0),
);
const cuisines = {};
for (const r of restos) for (const c of (r.cuisine || '(aucune)').split(';')) cuisines[c.trim()] = (cuisines[c.trim()] || 0) + 1;
console.log(restos.length, 'restos');
console.log(Object.entries(cuisines).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join('  '));

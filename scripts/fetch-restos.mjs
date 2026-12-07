// Récupère TOUS les restaurants, bars et cafés de l'agglomération de Compiègne
// et écrit data/restos.json. À relancer pour rafraîchir la liste :
//   npm run restos
//
// Deux sources, gratuites et ouvertes :
//  1. OpenStreetMap (Overpass) — la plus riche : genre de cuisine, horaires, téléphone…
//  2. Registre des entreprises (INSEE Sirene, via recherche-entreprises.api.gouv.fr,
//     Licence Ouverte) — le plus complet : tout établissement déclaré « restaurant »,
//     « restauration rapide » ou « débit de boissons ». On n'y prend que ceux qui ont
//     un nom d'enseigne (sinon le nom est celui de la société, ex. « SNC AKCI », inutile
//     pour un visiteur) et qui ne sont pas déjà dans OpenStreetMap.
import { writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EPCI = '200067965'; // CA de la Région de Compiègne et de la Basse Automne (22 communes)
const UA = { 'User-Agent': 'restos-compiegne/1.0' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, opts, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...opts, headers: { ...UA, ...(opts && opts.headers) } });
      if (res.ok) return await res.json();
      if (res.status !== 429 && res.status < 500) throw new Error(url + ' → ' + res.status);
    } catch (e) {
      if (i === tries - 1) throw e;
    }
    await sleep(1500 * (i + 1));
  }
  throw new Error('échec ' + url);
}

/* ---------- communes ---------- */
const communes = await getJson(`https://geo.api.gouv.fr/epcis/${EPCI}/communes?fields=nom,code`);
const COMMUNE = Object.fromEntries(communes.map((c) => [c.code, c.nom]));
const codes = communes.map((c) => c.code);
console.log(communes.length, 'communes');

/* ---------- 1. OpenStreetMap ---------- */
const QUERY = `
[out:json][timeout:90];
area["boundary"="administrative"]["admin_level"="8"]["ref:INSEE"~"^(${codes.join('|')})$"]->.agglo;
(
  nwr["amenity"~"^(restaurant|fast_food|bar|pub|cafe|biergarten)$"](area.agglo);
);
out center tags;
`;
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
let osm = null;
for (const url of SERVERS) {
  try {
    osm = await getJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(QUERY),
    }, 2);
    break;
  } catch (e) { console.warn(url, e.message); }
}
if (!osm) throw new Error('Aucun serveur Overpass ne répond');

function address(t) {
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const city = [t['addr:postcode'], t['addr:city']].filter(Boolean).join(' ');
  return [street, city].filter(Boolean).join(', ');
}

const restos = [];
for (const el of osm.elements) {
  const t = el.tags || {};
  if (!t.name) continue;
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (lat == null || lon == null) continue;
  restos.push({
    id: `${el.type[0]}${el.id}`,
    src: 'osm',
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
console.log('OpenStreetMap :', restos.length);

/* ---------- 2. Registre des entreprises ---------- */
const NAF = {
  '56.10A': 'restaurant', // restauration traditionnelle
  '56.10B': 'restaurant', // cafétérias
  '56.10C': 'fast_food',  // restauration rapide
  '56.30Z': 'bar',        // débits de boissons
};

// "L'ATELIER DU 14" -> "L'Atelier du 14"
const SMALL = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'au', 'aux', 'à', 'en', 'sur', 'sous', 'par', 'chez', 'of', 'the', 'and']);
function niceName(s) {
  return s.toLowerCase().replace(/\s+/g, ' ').trim().split(' ').map((w, i) => {
    if (i > 0 && SMALL.has(w)) return w;
    return w.replace(/(^|[.'’\-(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  }).join(' ');
}
function cleanAddress(a) {
  return niceName(String(a || '').replace(/\s+/g, ' ').replace(/^rdc /i, ''));
}

// Comparer deux noms : "BRASSERIE LA FONTAINE" ~ "La Fontaine", "B.BOLLYWOOD 2" ~ "Bbollywood"
const NOISE = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'restaurant', 'resto', 'bar', 'brasserie',
  'cafe', 'chez', 'au', 'aux', 'the', 'et', 'compiegne', 'sarl', 'sas', 'snc', 'eurl']);
function tokens(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w && !NOISE.has(w));
}
const NUM = { un: '1', une: '1', deux: '2', trois: '3', quatre: '4', cinq: '5' };
function tokensN(s) { return tokens(s).map((w) => NUM[w] || w); }
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}
// 0 = différents, 1 = proches, 2 = identiques
function nameMatch(a, b) {
  const ta = tokensN(a), tb = tokensN(b);
  if (!ta.length || !tb.length) return 0;
  const ja = ta.join(''), jb = tb.join('');
  if (ja === jb) return 2;
  if (ja.length >= 6 && jb.length >= 6 && editDistance(ja, jb) <= 1) return 2; // faute de frappe
  if ((ja.length >= 4 && jb.includes(ja)) || (jb.length >= 4 && ja.includes(jb))) return 1;
  const inter = ta.filter((w) => tb.includes(w)).length;
  return inter / Math.min(ta.length, tb.length) >= 0.6 ? 1 : 0;
}
// Même endroit : noms identiques à moins de 2 km (le registre place parfois mal une
// adresse de campagne), ou noms proches à moins de 250 m.
function sameplace(a, b) {
  const m = nameMatch(a.name, b.name);
  const d = meters(a, b);
  return (m === 2 && d < 2000) || (m >= 1 && d < 250);
}
function meters(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * r / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const API = 'https://recherche-entreprises.api.gouv.fr/search';
const found = new Map(); // siret -> établissement
let noSign = 0;
const skipped = { hidden: 0, junk: 0, home: 0, person: 0 };
for (const naf of Object.keys(NAF)) {
  for (const code of codes) {
    for (let page = 1; ; page++) {
      const url = `${API}?activite_principale=${naf}&code_commune=${code}&etat_administratif=A&per_page=25&page=${page}`;
      const j = await getJson(url);
      await sleep(180); // l'API accepte 7 appels par seconde
      for (const r of j.results || []) {
        for (const e of r.matching_etablissements || []) {
          if (e.etat_administratif !== 'A' || !NAF[e.activite_principale] || !codes.includes(e.commune)) continue;
          if (e.statut_diffusion_etablissement && e.statut_diffusion_etablissement !== 'O') { skipped.hidden++; continue; }
          let sign = (e.liste_enseignes && e.liste_enseignes[0]) || e.nom_commercial || '';
          if (!sign) { noSign++; continue; }
          // "Chicken Best, Chicken Wish, Best Chicken, …" = cuisine fantôme à plusieurs marques
          if ((sign.match(/,/g) || []).length >= 2) sign = sign.split(',')[0];
          if (/code interne|non.diffusible/i.test(sign)) { skipped.junk++; continue; }
          // Une cuisine dans un logement n'est pas un endroit où aller manger.
          if (/\b(appartement|appt|logement|etage|bat(iment)?)\b/i.test(e.adresse || '')) { skipped.home++; continue; }
          // Entreprise individuelle dont l'enseigne est juste le nom de la personne.
          if (String(r.nature_juridique || '').startsWith('1')) {
            const person = tokens(r.nom_complet);
            if (tokens(sign).some((w) => w.length > 2 && person.includes(w))) { skipped.person++; continue; }
          }
          found.set(e.siret, { e, sign, company: r.nom_complet });
        }
      }
      if (page >= (j.total_pages || 1)) break;
    }
  }
  console.log('registre', naf, '→', found.size, 'établissements avec enseigne');
}

// Position manquante : on la demande à la Base Adresse Nationale.
async function geocode(address) {
  const j = await getJson('https://api-adresse.data.gouv.fr/search/?limit=1&q=' + encodeURIComponent(address));
  const f = j.features && j.features[0];
  if (!f || f.properties.score < 0.5) return null;
  return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
}

// Enseignes qui ne sont pas un endroit où manger ou boire (livraison de gaz, prestataire…)
const BLOCK = /\b(gaz|gas|services?|traiteur à domicile)\b|^comp \d+$/i;

let added = 0, dup = 0, noPos = 0;
for (const { e, sign } of found.values()) {
  let pos = e.latitude && e.longitude ? { lat: +e.latitude, lon: +e.longitude } : await geocode(e.adresse);
  if (!pos) { noPos++; continue; }
  const name = niceName(sign.replace(/[\s!.…]+$/, ''));
  // Déjà là (OpenStreetMap ou une autre ligne du registre) ?
  if (BLOCK.test(name)) { skipped.junk++; continue; }
  const twin = restos.find((r) => sameplace(r, { name, lat: pos.lat, lon: pos.lon }));
  if (twin) { dup++; continue; }
  restos.push({
    id: 's' + e.siret,
    src: 'sirene',
    name,
    lat: +pos.lat.toFixed(6),
    lon: +pos.lon.toFixed(6),
    amenity: NAF[e.activite_principale],
    cuisine: '',
    address: cleanAddress(e.adresse),
    city: COMMUNE[e.commune] || '',
    phone: '', website: '', hours: '',
    vegetarian: '', vegan: '', takeaway: '', delivery: '', terrace: '', wheelchair: '',
  });
  added++;
}
console.log('registre écartés :', JSON.stringify(skipped));
console.log(`registre : ${added} ajoutés, ${dup} déjà dans OSM, ${noSign} sans nom d'enseigne (laissés de côté), ${noPos} sans position`);

// Ville manquante sur une fiche OSM : on la déduit du code postal de l'adresse, sinon rien.
restos.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
await mkdir(join(ROOT, 'data'), { recursive: true });
await writeFile(
  join(ROOT, 'data', 'restos.json'),
  JSON.stringify({
    updated: new Date().toISOString().slice(0, 10),
    source: 'OpenStreetMap + INSEE Sirene',
    area: 'Agglomération de Compiègne (22 communes)',
    restos,
  }),
);
const byAmenity = {};
for (const r of restos) byAmenity[r.amenity] = (byAmenity[r.amenity] || 0) + 1;
console.log('TOTAL', restos.length, JSON.stringify(byAmenity));

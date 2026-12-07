/* Où manger à Compiègne — la page.
 * Deux cartes possibles, mêmes fonctions :
 *  - sans clé Google : Leaflet + OpenStreetMap, avis = lien vers Google Maps ;
 *  - avec clé Google (js/config.js) : carte Google + note et avis Google dans la fiche.
 * (Google interdit d'afficher ses avis à côté d'une autre carte que la sienne.) */
(function () {
  'use strict';

  var CFG = window.RESTOS_CONFIG || {};
  var GOOGLE_KEY = (CFG.GOOGLE_MAPS_KEY || '').trim();
  var G = Cuisines.BY_ID;

  var state = {
    restos: [],
    q: '',
    genres: {},            // genres choisis (vide = tous)
    f: { open: false, takeaway: false, delivery: false, terrace: false },
    me: null,              // {lat, lon} après « Près de moi »
    selected: null,
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    q: $('q'), clearQ: $('clearQ'), near: $('nearMe'), genres: $('genres'), list: $('list'),
    count: $('count'), empty: $('empty'), reset: $('resetAll'), panel: $('panel'),
    listView: $('listView'), detail: $('detail'), handle: $('sheetHandle'), updated: $('updated'),
    subtitle: $('subtitle'),
  };
  var isPhone = function () { return window.matchMedia('(max-width: 760px)').matches; };

  /* ---------- petits outils ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');
  }
  function km(a, b) {
    var R = 6371, toR = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toR, dLon = (b.lon - a.lon) * toR;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function fmtDist(k) {
    if (k < 1) return Math.round(k * 1000 / 10) * 10 + ' m';
    return k.toFixed(1).replace('.', ',') + ' km';
  }
  function safeUrl(u) {
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    try { var x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; }
  }
  function prettyPhone(p) {
    var d = String(p).replace(/[^\d+]/g, '');
    if (/^\+33\d{9}$/.test(d)) d = '0' + d.slice(3);
    if (/^0\d{9}$/.test(d)) return d.replace(/(\d{2})(?=\d)/g, '$1 ');
    return p;
  }
  function icon(name) {
    var P = {
      pin: '<path d="M12 22s7-7.2 7-13a7 7 0 0 0-14 0c0 5.8 7 13 7 13z"/><circle cx="12" cy="9" r="2.5"/>',
      phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
      globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"/>',
      route: '<path d="M3 11l19-9-9 19-2-8-8-2z"/>',
      clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
      info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
      back: '<path d="M15 18l-6-6 6-6"/>',
      star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    };
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (P[name] || '') + '</svg>';
  }

  /* ---------- données ---------- */
  function prepare(list) {
    return list.map(function (r) {
      var c = Cuisines.classify(r);
      r.genre = c.genre;
      r.guessed = c.guessed;
      r.tagsFr = Cuisines.tagsFr(r.cuisine);
      r.search = norm([r.name, G[r.genre].label, r.tagsFr, r.cuisine, r.address, r.city].join(' '));
      return r;
    });
  }
  function refreshOpen() {
    var now = new Date();
    state.restos.forEach(function (r) { r.open = r.hours ? Hours.isOpen(r.hours, now) : null; });
  }
  function yes(v) { return v && v !== 'no'; }

  // Tous les filtres sauf le genre (pour compter les pastilles).
  function passesOthers(r, words) {
    if (state.f.open && r.open !== true) return false;
    if (state.f.takeaway && !yes(r.takeaway) && r.amenity !== 'fast_food') return false;
    if (state.f.delivery && !yes(r.delivery)) return false;
    if (state.f.terrace && !yes(r.terrace)) return false;
    for (var i = 0; i < words.length; i++) if (r.search.indexOf(words[i]) === -1) return false;
    return true;
  }
  function anyGenre() { for (var k in state.genres) if (state.genres[k]) return true; return false; }
  function words() { return norm(state.q).split(/\s+/).filter(Boolean); }

  function filtered() {
    var w = words(), pick = anyGenre();
    var out = state.restos.filter(function (r) {
      return passesOthers(r, w) && (!pick || state.genres[r.genre]);
    });
    if (state.me) {
      out.forEach(function (r) { r.dist = km(state.me, r); });
      out.sort(function (a, b) { return a.dist - b.dist; });
    } else {
      out.sort(function (a, b) {
        // ouverts d'abord, puis par nom
        var oa = a.open === true ? 0 : 1, ob = b.open === true ? 0 : 1;
        return oa - ob || a.name.localeCompare(b.name, 'fr');
      });
    }
    return out;
  }

  /* ---------- carte : Leaflet ---------- */
  // Taille des points selon le zoom : petits vus de loin, normaux dans la rue.
  // r = rayon en pixels, w = épaisseur du bord blanc.
  function dotSize(zoom, mode) {
    var r, w;
    if (zoom >= 17) { r = 9; w = 2.5; }
    else if (zoom >= 16) { r = 8; w = 2.5; }
    else if (zoom >= 15) { r = 6.5; w = 2; }
    else if (zoom >= 14) { r = 5; w = 1.5; }
    else if (zoom >= 13) { r = 4; w = 1.2; }
    else { r = 3; w = 1; }
    if (mode === 'selected') return { r: Math.max(9, r * 1.6), w: w + 1.5 };
    if (mode === 'hover') return { r: r * 1.35, w: w };
    return { r: r, w: w };
  }

  function leafletMap() {
    var map = L.map('map', { zoomControl: !isPhone(), tap: true }).setView(CFG.CENTER, CFG.ZOOM);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, subdomains: 'abc',
      attribution: '© <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a>',
    }).addTo(map);
    // Dessin sur un canvas : plus léger, et "tolerance" agrandit la zone qu'on peut
    // toucher autour de chaque point sans grossir le point.
    var renderer = L.canvas({ padding: 0.5, tolerance: isPhone() ? 10 : 3 });
    var layer = L.layerGroup().addTo(map);
    var markers = {}, meMarker = null, hovered = null;

    function restyle(id) {
      var s = dotSize(map.getZoom(), id === state.selected ? 'selected' : id === hovered ? 'hover' : '');
      markers[id].setStyle({ radius: s.r, weight: s.w });
    }
    function restyleAll() { Object.keys(markers).forEach(restyle); }
    map.on('zoomend', restyleAll);

    return {
      add: function (r, onClick) {
        var s = dotSize(map.getZoom(), '');
        var m = L.circleMarker([r.lat, r.lon], {
          renderer: renderer, radius: s.r, weight: s.w, color: '#fff', fillColor: G[r.genre].color, fillOpacity: 1,
        });
        if (!isPhone()) m.bindTooltip(r.name, { className: 'resto-tip', direction: 'top', offset: [0, -8] });
        m.on('click', function () { onClick(r); });
        markers[r.id] = m;
      },
      show: function (ids) {
        layer.clearLayers();
        ids.forEach(function (id) { layer.addLayer(markers[id]); });
      },
      select: function (id) {
        restyleAll();
        if (id && markers[id]) markers[id].bringToFront();
      },
      hover: function (id, on) {
        var m = markers[id]; if (!m) return;
        hovered = on ? id : null;
        restyle(id);
        if (on) m.bringToFront();
      },
      focus: function (r) { map.setView([r.lat, r.lon], Math.max(map.getZoom(), 16), { animate: true }); offsetForSheet(map); },
      me: function (p) {
        if (meMarker) meMarker.remove();
        meMarker = L.circleMarker([p.lat, p.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(map);
        map.setView([p.lat, p.lon], 15);
      },
      fit: function (list) {
        if (!list.length) return;
        var b = L.latLngBounds(list.map(function (r) { return [r.lat, r.lon]; }));
        map.fitBounds(b, { padding: [40, 40], maxZoom: 16 });
      },
      resize: function () { map.invalidateSize(); },
    };
  }
  // Sur téléphone, la fiche cache le bas de la carte : on remonte le point choisi.
  function offsetForSheet(map) {
    if (!isPhone()) return;
    map.panBy([0, Math.round(window.innerHeight * 0.2)], { animate: true });
  }

  /* ---------- carte : Google ---------- */
  function loadGoogle() {
    return new Promise(function (resolve, reject) {
      window.__restosGoogleReady = resolve;
      var s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(GOOGLE_KEY) +
        '&v=weekly&loading=async&language=fr&region=FR&callback=__restosGoogleReady';
      s.async = true;
      s.onerror = function () { reject(new Error('Google Maps ne charge pas')); };
      document.head.appendChild(s);
    });
  }
  function googleMap() {
    var map = new google.maps.Map(document.getElementById('map'), {
      center: { lat: CFG.CENTER[0], lng: CFG.CENTER[1] }, zoom: CFG.ZOOM,
      mapTypeControl: false, streetViewControl: false, fullscreenControl: false,
      clickableIcons: false, gestureHandling: 'greedy',
      styles: [{ featureType: 'poi.business', stylers: [{ visibility: 'off' }] }],
    });
    var markers = {}, meMarker = null;
    function iconFor(r, mode) {
      if (mode === true) mode = 'selected';
      var s = dotSize(map.getZoom(), mode || '');
      return { path: google.maps.SymbolPath.CIRCLE, scale: s.r, fillColor: G[r.genre].color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: s.w };
    }
    var byId = {};
    map.addListener('zoom_changed', function () {
      Object.keys(markers).forEach(function (k) { markers[k].setIcon(iconFor(byId[k], k === state.selected)); });
    });
    return {
      add: function (r, onClick) {
        byId[r.id] = r;
        var m = new google.maps.Marker({ position: { lat: r.lat, lng: r.lon }, title: r.name, icon: iconFor(r, false), optimized: true });
        m.addListener('click', function () { onClick(r); });
        markers[r.id] = m;
      },
      show: function (ids) {
        var keep = {}; ids.forEach(function (id) { keep[id] = true; });
        Object.keys(markers).forEach(function (id) { markers[id].setMap(keep[id] ? map : null); });
      },
      select: function (id) {
        Object.keys(markers).forEach(function (k) { markers[k].setIcon(iconFor(byId[k], k === id)); markers[k].setZIndex(k === id ? 999 : 1); });
      },
      hover: function (id, on) {
        var m = markers[id]; if (!m || id === state.selected) return;
        m.setIcon(iconFor(byId[id], on ? 'hover' : '')); m.setZIndex(on ? 998 : 1);
      },
      focus: function (r) {
        map.panTo({ lat: r.lat, lng: r.lon });
        if (map.getZoom() < 16) map.setZoom(16);
        if (isPhone()) map.panBy(0, Math.round(window.innerHeight * 0.2));
      },
      me: function (p) {
        if (meMarker) meMarker.setMap(null);
        meMarker = new google.maps.Marker({
          position: { lat: p.lat, lng: p.lon }, map: map, zIndex: 1000,
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 9, fillColor: '#2563eb', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 },
        });
        map.setCenter({ lat: p.lat, lng: p.lon }); map.setZoom(15);
      },
      fit: function (list) {
        if (!list.length) return;
        var b = new google.maps.LatLngBounds();
        list.forEach(function (r) { b.extend({ lat: r.lat, lng: r.lon }); });
        map.fitBounds(b, 40);
        google.maps.event.addListenerOnce(map, 'idle', function () { if (map.getZoom() > 16) map.setZoom(16); });
      },
      resize: function () {},
    };
  }

  /* ---------- avis Google ---------- */
  var googleCache = {};
  function googleSearchUrl(r) {
    var q = r.name + ', ' + (r.address || ((r.city || 'Compiègne')));
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  }
  function findOnGoogle(r) {
    if (googleCache[r.id]) return googleCache[r.id];
    googleCache[r.id] = google.maps.importLibrary('places').then(function (lib) {
      return lib.Place.searchByText({
        textQuery: r.name + ' ' + (r.city || 'Compiègne'),
        fields: ['displayName', 'location', 'rating', 'userRatingCount', 'reviews', 'googleMapsURI'],
        locationBias: { center: { lat: r.lat, lng: r.lon }, radius: 400 },
        maxResultCount: 3,
        language: 'fr',
        region: 'fr',
      });
    }).then(function (res) {
      var best = null, bestD = Infinity;
      (res.places || []).forEach(function (p) {
        if (!p.location) return;
        var d = km(r, { lat: p.location.lat(), lon: p.location.lng() });
        if (d < bestD) { bestD = d; best = p; }
      });
      return bestD <= 0.3 ? best : null; // à plus de 300 m, ce n'est pas le bon
    }).catch(function (e) {
      delete googleCache[r.id];
      throw e;
    });
    return googleCache[r.id];
  }
  function starsHtml(n) {
    var full = Math.round(n || 0), s = '';
    for (var i = 1; i <= 5; i++) s += i <= full ? '★' : '<span class="off">★</span>';
    return '<span class="stars" aria-label="' + (n || 0).toString().replace('.', ',') + ' sur 5">' + s + '</span>';
  }
  function reviewHtml(rv) {
    var a = rv.authorAttribution || {};
    var name = esc(a.displayName || 'Client Google');
    var photo = a.photoURI ? '<img src="' + esc(a.photoURI) + '" alt="" referrerpolicy="no-referrer" loading="lazy">'
      : '<span class="avatar">' + esc((a.displayName || '?').charAt(0)) + '</span>';
    var who = a.uri ? '<a class="review-name" href="' + esc(a.uri) + '" target="_blank" rel="noopener">' + name + '</a>' : '<span class="review-name">' + name + '</span>';
    var text = rv.text ? String(rv.text) : '';
    return '<div class="review"><div class="review-head">' + photo + '<div>' + who +
      '<div class="review-meta">' + starsHtml(rv.rating) + ' · ' + esc(rv.relativePublishTimeDescription || '') + '</div></div></div>' +
      (text ? '<p class="review-text' + (text.length > 280 ? ' is-clamped' : '') + '">' + esc(text) + '</p>' +
        (text.length > 280 ? '<button class="more" type="button">Lire la suite</button>' : '') : '') + '</div>';
  }
  function renderReviews(r, box) {
    var link = googleSearchUrl(r);
    if (!GOOGLE_KEY || !window.google || !google.maps) {
      box.innerHTML = '<h3>Avis</h3><p class="muted">Lisez ce que les clients en pensent sur Google&nbsp;Maps.</p>' +
        '<a class="google-btn" href="' + esc(link) + '" target="_blank" rel="noopener">' + icon('star') + 'Voir les avis sur Google</a>';
      return;
    }
    box.innerHTML = '<h3>Avis Google</h3><div class="skeleton" style="width:40%"></div><div class="skeleton"></div><div class="skeleton" style="width:80%"></div>';
    findOnGoogle(r).then(function (p) {
      if (state.selected !== r.id) return;
      if (!p) {
        box.innerHTML = '<h3>Avis Google</h3><p class="muted">Ce resto n’a pas été trouvé automatiquement sur Google.</p>' +
          '<a class="google-btn" href="' + esc(link) + '" target="_blank" rel="noopener">' + icon('star') + 'Chercher sur Google&nbsp;Maps</a>';
        return;
      }
      var url = safeUrl(p.googleMapsURI) || link;
      var revs = (p.reviews || []).slice(0, 5);
      var html = '<h3>Avis Google</h3>';
      if (p.rating) {
        html += '<div class="score"><span class="score-num">' + String(p.rating.toFixed(1)).replace('.', ',') + '</span><div>' +
          starsHtml(p.rating) + '<div class="score-count">' + (p.userRatingCount || 0).toLocaleString('fr-FR') + ' avis</div></div></div>';
      } else {
        html += '<p class="muted">Pas encore de note sur Google.</p>';
      }
      html += revs.map(reviewHtml).join('');
      html += '<a class="google-btn" href="' + esc(url) + '" target="_blank" rel="noopener">' + icon('star') + 'Tous les avis sur Google&nbsp;Maps</a>';
      html += '<p class="review-source">Notes et avis&nbsp;: Google</p>';
      box.innerHTML = html;
    }).catch(function () {
      if (state.selected !== r.id) return;
      box.innerHTML = '<h3>Avis Google</h3><p class="muted">Les avis ne se chargent pas pour l’instant.</p>' +
        '<a class="google-btn" href="' + esc(link) + '" target="_blank" rel="noopener">' + icon('star') + 'Voir les avis sur Google</a>';
    });
  }

  /* ---------- affichage ---------- */
  var mapView;

  function renderChips() {
    var w = words(), counts = {};
    state.restos.forEach(function (r) { if (passesOthers(r, w)) counts[r.genre] = (counts[r.genre] || 0) + 1; });
    els.genres.innerHTML = Cuisines.GENRES.filter(function (g) {
      return state.restos.some(function (r) { return r.genre === g.id; });
    }).map(function (g) {
      var n = counts[g.id] || 0;
      return '<button type="button" class="chip' + (n ? '' : ' is-zero') + '" data-g="' + g.id + '" style="--c:' + g.color +
        '" aria-pressed="' + (state.genres[g.id] ? 'true' : 'false') + '"><span class="dot"></span>' + esc(g.label) +
        ' <span class="n">' + n + '</span></button>';
    }).join('');
  }

  function itemHtml(r) {
    var g = G[r.genre];
    var kind = r.tagsFr ? r.tagsFr.charAt(0).toUpperCase() + r.tagsFr.slice(1) : g.label;
    var sub = [kind, r.city].filter(Boolean).join(' · ');
    var badge = r.open === true ? '<span class="badge open">Ouvert</span>' : r.open === false ? '<span class="badge closed">Fermé</span>' : '';
    var dist = state.me && r.dist != null ? '<span class="dist">' + fmtDist(r.dist) + '</span>' : '';
    return '<li><button type="button" class="item" data-id="' + esc(r.id) + '" style="--c:' + g.color + '">' +
      '<span class="item-dot"></span><span class="item-main"><span class="item-name">' + esc(r.name) + '</span>' +
      '<span class="item-sub">' + esc(sub) + '</span></span><span class="item-side">' + badge + dist + '</span></button></li>';
  }

  function render(opts) {
    opts = opts || {};
    var list = filtered();
    renderChips();
    els.list.innerHTML = list.map(itemHtml).join('');
    els.count.textContent = list.length + (list.length > 1 ? ' lieux' : ' lieu') +
      (state.f.open ? (list.length > 1 ? ' ouverts' : ' ouvert') + ' maintenant' : '') + (state.me ? ', du plus proche au plus loin' : '');
    els.empty.hidden = list.length > 0;
    var active = state.q || anyGenre() || state.f.open || state.f.takeaway || state.f.delivery || state.f.terrace;
    els.reset.hidden = !active;
    mapView.show(list.map(function (r) { return r.id; }));
    if (opts.fit && list.length && list.length < state.restos.length) mapView.fit(list);
  }

  function hoursHtml(r) {
    var rows = Hours.describe(r.hours);
    if (!rows) return '<div>' + esc(r.hours) + '</div>';
    var today = (new Date().getDay() + 6) % 7;
    return '<table class="hours">' + rows.map(function (x) {
      var isToday = today >= x.from && today <= x.to;
      return '<tr' + (isToday ? ' class="today"' : '') + '><td>' + x.days + '</td><td>' + x.text + '</td></tr>';
    }).join('') + '</table>';
  }

  function openDetail(r, fromMap) {
    state.selected = r.id;
    mapView.select(r.id);
    if (fromMap || isPhone()) mapView.focus(r);
    var g = G[r.genre];
    var web = safeUrl(r.website);
    var tel = r.phone ? String(r.phone).split(';')[0].replace(/[^\d+]/g, '') : '';
    var dir = 'https://www.google.com/maps/dir/?api=1&destination=' + r.lat + ',' + r.lon;
    var feats = [];
    if (yes(r.takeaway) || r.amenity === 'fast_food') feats.push('À emporter');
    if (yes(r.delivery)) feats.push('Livraison');
    if (yes(r.terrace)) feats.push('Terrasse');
    if (r.vegetarian === 'yes' || r.vegetarian === 'only') feats.push('Végétarien');
    if (r.vegan === 'yes' || r.vegan === 'only') feats.push('Vegan');
    if (r.wheelchair === 'yes') feats.push('Accessible en fauteuil');
    if (r.wheelchair === 'limited') feats.push('Accès fauteuil limité');
    var badge = r.open === true ? ' <span class="badge open">Ouvert maintenant</span>' : r.open === false ? ' <span class="badge closed">Fermé maintenant</span>' : '';

    var html = '<button class="back" type="button" data-back>' + icon('back') + 'Toute la liste</button>' +
      '<div class="d-card" style="--c:' + g.color + '">' +
      '<span class="d-genre"><span class="dot"></span>' + esc(g.label) + '</span>' +
      '<h2 class="d-name">' + esc(r.name) + '</h2>' +
      (r.tagsFr ? '<p class="d-tags">Cuisine&nbsp;: ' + esc(r.tagsFr) + badge + '</p>' : (badge ? '<p class="d-tags">' + badge + '</p>' : '')) +
      (r.guessed && r.genre !== 'autre' ? '<p class="d-guess">Genre deviné, pas encore précisé.</p>' : '') +
      (r.src === 'sirene' ? '<p class="d-guess">Infos limitées&nbsp;: ce lieu vient du registre des entreprises, sans horaires ni téléphone pour l’instant.</p>' : '') +
      '<div class="d-actions">' +
        '<a class="d-act" href="' + esc(dir) + '" target="_blank" rel="noopener">' + icon('route') + 'Itinéraire</a>' +
        '<a class="d-act" href="' + (tel ? 'tel:' + esc(tel) : '#') + '"' + (tel ? '' : ' aria-disabled="true" tabindex="-1"') + '>' + icon('phone') + 'Appeler</a>' +
        '<a class="d-act" href="' + (web ? esc(web) : '#') + '"' + (web ? ' target="_blank" rel="noopener"' : ' aria-disabled="true" tabindex="-1"') + '>' + icon('globe') + 'Site web</a>' +
      '</div><ul class="d-rows">' +
      (r.address ? '<li>' + icon('pin') + '<span>' + esc(r.address) + '</span></li>' : '') +
      (r.phone ? '<li>' + icon('phone') + '<span>' + esc(prettyPhone(String(r.phone).split(';')[0])) + '</span></li>' : '') +
      '<li>' + icon('clock') + (r.hours ? hoursHtml(r) : '<span class="muted">Horaires inconnus</span>') + '</li>' +
      (feats.length ? '<li>' + icon('info') + '<span class="features">' + feats.map(function (f) { return '<span class="feat">' + f + '</span>'; }).join('') + '</span></li>' : '') +
      '</ul></div>' +
      '<section class="reviews" id="reviews"></section>' +
      '<a class="fix-link" href="https://www.openstreetmap.org/note/new#map=19/' + r.lat + '/' + r.lon + '" target="_blank" rel="noopener">Une info fausse ou un lieu fermé&nbsp;? Signalez-le sur OpenStreetMap</a>';

    els.detail.innerHTML = html;
    els.detail.hidden = false;
    els.listView.hidden = true;
    document.body.classList.add('has-detail');
    if (mapView) mapView.resize();
    els.panel.scrollTop = 0;
    if (isPhone()) setSheet('half');
    renderReviews(r, document.getElementById('reviews'));
    if (location.hash !== '#' + r.id) history.replaceState(null, '', '#' + r.id);
    document.title = r.name + ' — Où manger à Compiègne ?';
  }

  function closeDetail() {
    state.selected = null;
    mapView.select(null);
    els.detail.hidden = true;
    els.listView.hidden = false;
    document.body.classList.remove('has-detail');
    if (mapView) mapView.resize();
    history.replaceState(null, '', location.pathname + location.search);
    document.title = 'Où manger à Compiègne ? Tous les restos, bars et cafés sur une carte';
  }

  function setSheet(s) { els.panel.setAttribute('data-state', s); }

  /* ---------- événements ---------- */
  function wire() {
    var t;
    els.q.addEventListener('input', function () {
      els.clearQ.hidden = !els.q.value;
      clearTimeout(t);
      t = setTimeout(function () {
        state.q = els.q.value;
        if (state.selected) closeDetail();
        render(); // la carte garde son zoom
        if (isPhone() && state.q) setSheet('half');
      }, 150);
    });
    els.q.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { var first = filtered()[0]; if (first) { els.q.blur(); openDetail(first, true); } }
    });
    els.clearQ.addEventListener('click', function () {
      els.q.value = ''; state.q = ''; els.clearQ.hidden = true; render(); els.q.focus();
    });

    els.genres.addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      var id = b.getAttribute('data-g');
      state.genres[id] = !state.genres[id];
      if (state.selected) closeDetail();
      render(); // la carte garde son zoom
    });
    document.querySelector('.toggles').addEventListener('click', function (e) {
      var b = e.target.closest('.toggle'); if (!b) return;
      var f = b.getAttribute('data-f');
      state.f[f] = !state.f[f];
      b.setAttribute('aria-pressed', state.f[f] ? 'true' : 'false');
      if (state.selected) closeDetail();
      render(); // la carte garde son zoom
    });
    els.reset.addEventListener('click', function () {
      state.q = ''; els.q.value = ''; els.clearQ.hidden = true; state.genres = {};
      Object.keys(state.f).forEach(function (k) { state.f[k] = false; });
      document.querySelectorAll('.toggle').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
      render();
    });

    els.list.addEventListener('click', function (e) {
      var b = e.target.closest('.item'); if (!b) return;
      var r = byId[b.getAttribute('data-id')]; if (r) openDetail(r, true);
    });
    els.list.addEventListener('mouseover', function (e) {
      var b = e.target.closest('.item'); if (b) mapView.hover(b.getAttribute('data-id'), true);
    });
    els.list.addEventListener('mouseout', function (e) {
      var b = e.target.closest('.item'); if (b) mapView.hover(b.getAttribute('data-id'), false);
    });
    els.detail.addEventListener('click', function (e) {
      if (e.target.closest('[data-back]')) { closeDetail(); return; }
      var more = e.target.closest('.more');
      if (more) { var p = more.previousElementSibling; p.classList.remove('is-clamped'); more.remove(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.selected) closeDetail();
    });

    els.near.addEventListener('click', function () {
      if (state.me) {
        state.me = null; els.near.setAttribute('aria-pressed', 'false'); render(); return;
      }
      if (!navigator.geolocation) { alert('Votre navigateur ne donne pas la position.'); return; }
      els.near.disabled = true;
      navigator.geolocation.getCurrentPosition(function (pos) {
        els.near.disabled = false;
        state.me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        els.near.setAttribute('aria-pressed', 'true');
        mapView.me(state.me);
        if (state.selected) closeDetail();
        render();
        if (isPhone()) setSheet('half');
      }, function () {
        els.near.disabled = false;
        alert('Position refusée ou introuvable. Autorisez la localisation pour trier les lieux par distance.');
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    });

    // Feuille du bas (téléphone) : toucher la poignée ou glisser.
    var order = ['peek', 'half', 'full'];
    els.handle.addEventListener('click', function () {
      var s = els.panel.getAttribute('data-state');
      setSheet(s === 'peek' ? 'half' : s === 'half' ? 'full' : 'peek');
    });
    var y0 = null;
    els.panel.addEventListener('touchstart', function (e) {
      var onHandle = e.target.closest('.sheet-handle, .list-head');
      y0 = onHandle || els.panel.scrollTop <= 0 ? e.touches[0].clientY : null;
    }, { passive: true });
    els.panel.addEventListener('touchend', function (e) {
      if (y0 == null) return;
      var dy = e.changedTouches[0].clientY - y0; y0 = null;
      if (Math.abs(dy) < 40) return;
      var i = order.indexOf(els.panel.getAttribute('data-state'));
      setSheet(order[Math.max(0, Math.min(2, i + (dy < 0 ? 1 : -1)))]);
    }, { passive: true });
    els.panel.addEventListener('click', function (e) {
      if (isPhone() && els.panel.getAttribute('data-state') === 'peek' && !e.target.closest('.sheet-handle')) setSheet('half');
    }, true);

    window.addEventListener('resize', measureTop);
    window.addEventListener('hashchange', function () {
      var r = byId[location.hash.slice(1)];
      if (r && state.selected !== r.id) openDetail(r, true);
    });
    setInterval(function () { refreshOpen(); if (!state.selected) render(); }, 60000);
  }

  // Hauteur réelle de l'en-tête sur téléphone (pour placer les filtres dessous).
  function measureTop() {
    var h = document.querySelector('.top').offsetHeight;
    document.documentElement.style.setProperty('--top-h', h + 'px');
    if (mapView) mapView.resize();
  }

  /* ---------- démarrage ---------- */
  var byId = {};
  function start(data) {
    state.restos = prepare(data.restos);
    state.restos.forEach(function (r) { byId[r.id] = r; });
    refreshOpen();
    els.updated.textContent = new Date(data.updated + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    els.subtitle.textContent = state.restos.length + ' restos, bars et cafés, en couleur par genre';

    state.restos.forEach(function (r) { mapView.add(r, function (x) { openDetail(x, false); }); });
    wire();
    render();
    var r = byId[location.hash.slice(1)];
    if (r) openDetail(r, true);
  }

  measureTop();
  var mapReady = GOOGLE_KEY
    ? loadGoogle().then(function () { return google.maps.importLibrary('maps'); }).then(function () { mapView = googleMap(); })
      .catch(function () { GOOGLE_KEY = ''; mapView = leafletMap(); })
    : Promise.resolve().then(function () { mapView = leafletMap(); });

  Promise.all([mapReady, fetch('data/restos.json').then(function (r) { return r.json(); })])
    .then(function (res) { start(res[1]); })
    .catch(function (e) {
      els.count.textContent = 'La liste ne charge pas. Rechargez la page.';
      console.error(e);
    });
})();

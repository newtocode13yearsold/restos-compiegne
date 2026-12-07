/* Genres de cuisine : une couleur chacun.
 * OpenStreetMap donne un tag "cuisine" (pizza, kebab, japanese…) ; on le range
 * dans un de ces genres. Quand le tag manque, on devine d'après le nom. */
(function (root) {
  'use strict';

  var GENRES = [
    { id: 'francais', label: 'Français & brasserie', color: '#2563eb',
      tags: ['french', 'bistro', 'brasserie', 'traditional', 'regional', 'european', 'steak_house', 'grill', 'seafood', 'fish', 'local'],
      words: ['brasserie', 'bistrot', 'bistro', 'auberge', 'ferme', 'hostellerie', 'table', 'grill', 'atelier', 'relais', 'coq d', 'pigeonnier', 'pigeonier', 'accordailles', 'gourmet', 'buissonnet', 'rethonde', 'boeuf', 'bœuf', 'courte paille'] },
    { id: 'italien', label: 'Italien & pizza', color: '#dc2626',
      tags: ['italian', 'pizza', 'pasta'],
      words: ['pizz', 'pasta', 'pâtes', 'ristorante', 'trattoria', 'gusto', 'stromboli', 'napoli', 'italien', 'mamma', 'focaccia'] },
    { id: 'grec', label: 'Kebab · Grec', color: '#7c3aed',
      tags: ['kebab', 'greek', 'turkish', 'doner', 'gyros'],
      words: ['kebab', 'grec', 'istanbul', 'izmir', 'antalya', 'gyros'] },
    { id: 'burger', label: 'Burger & américain', color: '#ea580c',
      tags: ['burger', 'american', 'tex-mex', 'diner', 'bbq', 'barbecue', 'hot_dog'],
      words: ['burger', 'diner', 'route 66', 'american'] },
    { id: 'rapide', label: 'Poulet, tacos & snack', color: '#ca8a04',
      tags: ['chicken', 'french_tacos', 'tacos', 'sandwich', 'friture', 'fish_and_chips', 'fries', 'bagel', 'wings'],
      words: ['chicken', 'krousty', 'tacos', 'snack', 'sandwich'] },
    { id: 'japonais', label: 'Japonais & sushi', color: '#db2777',
      tags: ['japanese', 'sushi', 'ramen', 'poke'],
      words: ['sushi', 'zushi', 'japon', 'ramen', 'poke', 'poké'] },
    { id: 'asiatique', label: 'Chinois, thaï & viet', color: '#0d9488',
      tags: ['asian', 'chinese', 'thai', 'vietnamese', 'korean', 'cambodian', 'noodle', 'wok'],
      words: ['wok', 'asie', 'asia', 'chine', 'thaï', 'thai', 'pho', 'dragon', 'étoile'] },
    { id: 'indien', label: 'Indien', color: '#f59e0b',
      tags: ['indian', 'pakistani', 'nepalese', 'sri_lankan'],
      words: ['india', 'indien', 'taj', 'bollywood', 'curry', 'tandoori', 'punjab'] },
    { id: 'oriental', label: 'Oriental & africain', color: '#92400e',
      tags: ['moroccan', 'arab', 'lebanese', 'african', 'couscous', 'algerian', 'tunisian', 'middle_eastern', 'oriental', 'senegalese'],
      words: ['couscous', 'fatma', 'liban', 'sésame', 'aurassi', 'tajine', 'oriental', 'phoenicia'] },
    { id: 'creperie', label: 'Crêperie', color: '#0284c7',
      tags: ['crepe', 'crepes', 'galette', 'breton'],
      words: ['crêpe', 'crepe', 'crêperie', 'galette'] },
    { id: 'monde', label: 'Autres pays', color: '#16a34a',
      tags: ['portuguese', 'mexican', 'spanish', 'brazilian', 'peruvian', 'caribbean', 'polish', 'russian', 'tapas', 'latin_american', 'international'],
      words: ['tapas', 'mexic', 'portug', 'lusitalia'] },
    { id: 'cafe', label: 'Café & salon de thé', color: '#65a30d',
      tags: ['coffee_shop', 'coffee', 'tea', 'bubble_tea', 'cake', 'pastry', 'dessert', 'ice_cream', 'breakfast', 'juice', 'donut', 'cookies'],
      words: ['café', 'cafe ', 'coffee', 'salon de th', 'fleur de th', ' tea ', 'cookie', 'cooky', 'madeleine', 'glacier'] },
    { id: 'bar', label: 'Bar & pub', color: '#1e293b',
      tags: ['beer', 'cocktail', 'wine', 'pub'],
      words: [' bar ', ' pub ', 'beer', 'bière', 'biere', 'lounge', 'tavern', 'irish', 'cocktail', 'brewery', 'brasseur'] },
    { id: 'autre', label: 'Autre', color: '#6b7280', tags: [], words: [] },
  ];

  var BY_ID = {};
  GENRES.forEach(function (g) { BY_ID[g.id] = g; });

  // Corrections à la main : id OpenStreetMap -> genre (quand OSM ou la devinette se trompe).
  var CORRECTIONS = {};

  function fromTags(cuisine) {
    var parts = String(cuisine || '').toLowerCase().split(/[;,]/);
    for (var i = 0; i < parts.length; i++) {
      var t = parts[i].trim();
      if (!t) continue;
      for (var j = 0; j < GENRES.length; j++) {
        if (GENRES[j].tags.indexOf(t) !== -1) return GENRES[j].id;
      }
    }
    return null;
  }

  function fromName(name) {
    var n = ' ' + String(name || '').toLowerCase() + ' ';
    for (var j = 0; j < GENRES.length; j++) {
      var w = GENRES[j].words;
      for (var k = 0; k < w.length; k++) if (n.indexOf(w[k]) !== -1) return GENRES[j].id;
    }
    return null;
  }

  var BAR_TYPES = { bar: 1, pub: 1, biergarten: 1 };

  // Renvoie { genre, guessed } pour un resto, un bar ou un café.
  function classify(r) {
    if (CORRECTIONS[r.id]) return { genre: CORRECTIONS[r.id], guessed: false };
    if (BAR_TYPES[r.amenity]) return { genre: 'bar', guessed: false };
    var g = fromTags(r.cuisine);
    if (g) return { genre: g, guessed: false };
    if (r.amenity === 'cafe') return { genre: 'cafe', guessed: false };
    g = fromName(r.name);
    if (g) return { genre: g, guessed: true };
    if (r.amenity === 'fast_food') return { genre: 'rapide', guessed: true };
    return { genre: 'autre', guessed: !r.cuisine };
  }

  // Petits mots français pour les tags OSM qu'on affiche dans la fiche.
  var TAG_FR = {
    french: 'français', bistro: 'bistrot', traditional: 'traditionnel', european: 'européen',
    steak_house: 'grill / viandes', seafood: 'fruits de mer', italian: 'italien', pizza: 'pizza',
    kebab: 'kebab', greek: 'grec', turkish: 'turc', burger: 'burger', american: 'américain',
    'tex-mex': 'tex-mex', chicken: 'poulet', french_tacos: 'tacos français', tacos: 'tacos',
    sandwich: 'sandwich', friture: 'friterie', japanese: 'japonais', sushi: 'sushi',
    asian: 'asiatique', chinese: 'chinois', thai: 'thaï', vietnamese: 'vietnamien',
    indian: 'indien', moroccan: 'marocain', arab: 'arabe', african: 'africain',
    lebanese: 'libanais', crepe: 'crêpes', portuguese: 'portugais', coffee_shop: 'café',
    coffee: 'café', tea: 'thé', cake: 'gâteaux', pastry: 'pâtisserie', ice_cream: 'glaces',
    beer: 'bière', cocktail: 'cocktails', wine: 'vin', breakfast: 'petit-déjeuner',
  };
  function tagsFr(cuisine) {
    return String(cuisine || '').split(/[;,]/).map(function (t) { t = t.trim(); return TAG_FR[t] || t.replace(/_/g, ' '); })
      .filter(Boolean).join(', ');
  }

  var api = { GENRES: GENRES, BY_ID: BY_ID, classify: classify, tagsFr: tagsFr };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cuisines = api;
})(this);

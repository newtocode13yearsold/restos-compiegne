# Où manger à Compiègne ?

La carte de tous les restaurants, bars et cafés de Compiègne et des 21 autres communes de l’agglomération
(Margny, Venette, Jaux, Lacroix-Saint-Ouen, Verberie…), **une couleur par genre** : Kebab · Grec en violet,
Italien & pizza en rouge, Japonais & sushi en rose, Bar & pub en noir, Café & salon de thé en vert clair…

- Recherche (« pizza », « sushi », un nom, une rue) — sans se soucier des accents.
- Filtres : genres (plusieurs à la fois), **Ouvert maintenant**, À emporter, Livraison, Terrasse.
- **Près de moi** : trie les restos du plus proche au plus loin.
- Fiche de chaque resto : adresse, téléphone, site, horaires de la semaine (aujourd’hui en gras), itinéraire, avis.
- Chaque fiche a sa propre adresse (`…/#n123456`), qu’on peut partager.
- Marche sur téléphone (liste dans un panneau qui monte du bas).

Site 100 % statique : pas de serveur, ça peut aller sur GitHub Pages tel quel.

## Lancer en local

```
npm start
```
puis ouvrir http://localhost:6350

## Les données

La liste (`data/restos.json`) mélange deux sources gratuites et ouvertes :

1. **OpenStreetMap** — la plus riche (genre de cuisine, horaires, téléphone, terrasse…).
2. **Le registre des entreprises (INSEE Sirene)** — le plus complet : tout établissement déclaré restaurant,
   restauration rapide ou débit de boissons. On n’y garde que ceux qui ont un nom d’enseigne, qui ne sont pas
   déjà dans OpenStreetMap, et pas les cuisines installées dans un logement ni celles qui portent juste le nom
   d’une personne. Ces fiches disent « Infos limitées » (pas d’horaires ni de téléphone).

Pour rafraîchir la liste (~2 minutes) :

```
npm run restos
```

Les genres sont rangés dans `js/cuisines.js` : un tag OSM (`pizza`, `kebab`…) → un genre et une couleur.
Quand le tag manque, le genre est deviné d’après le nom (la fiche l’indique).
Pour corriger un resto à la main, ajoute son id dans `CORRECTIONS` (ex. `'n123456': 'italien'`).
Le mieux reste de corriger directement sur OpenStreetMap (lien en bas de chaque fiche) : tout le monde en profite.

## Avis Google

Sans clé, chaque fiche a un bouton **« Voir les avis sur Google »** qui ouvre la page du resto sur Google Maps.

Pour **afficher la note et les avis Google dans la fiche** :

1. Sur https://console.cloud.google.com : créer un projet et **un compte de facturation**
   (carte bancaire — il faut être majeur, donc avec un parent).
2. Activer **Maps JavaScript API** et **Places API (New)**.
3. Créer une **clé API**, puis la **restreindre** :
   - « Référents HTTP » : l’adresse du site (ex. `https://ton-pseudo.github.io/*`) et `http://localhost:6350/*` ;
   - API autorisées : seulement les deux ci-dessus.
4. Mettre des **plafonds** (Quotas) pour ne jamais payer de surprise, par ex. 30 recherches Places par jour.
5. Coller la clé dans `js/config.js` → `GOOGLE_MAPS_KEY: '...'`.

Avec la clé, le site passe automatiquement sur une carte Google (les règles de Google interdisent
d’afficher ses avis à côté d’une autre carte), et chaque fiche montre la note, le nombre d’avis et
jusqu’à 5 avis récents, avec un lien vers tous les autres.

Coût : la note + les avis ne sont demandés que quand on ouvre une fiche (une recherche « Places » par fiche).
Google offre un quota gratuit chaque mois (environ 1 000 recherches avec avis) ; au-delà c’est payant,
d’où les plafonds de l’étape 4. La clé se voit dans le code du site : c’est normal pour une clé de carte,
c’est la restriction de l’étape 3 qui l’empêche d’être utilisée ailleurs.

## Tests

```
npm test
```
Lecteur d’horaires (ouvert / fermé, après minuit, jours fermés) et rangement par genre.

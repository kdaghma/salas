# Assistant de salle – Jours 1 et 2

Ce que fait cette version :

- **Jour 1** : on maintient le bouton, on parle, Voxtral transforme la voix en texte.
- **Jour 2** : Mistral Small comprend la phrase et la transforme en actions. Les règles du service sont appliquées par `logique.js` :
  - ouvrir une table (« table 52, 4 personnes ») ;
  - prendre une commande, avec quantités, cuissons et formats (« bouteille ou verre ? ») ;
  - envoyer au bar et en cuisine (« envoie la 52 ») ;
  - annuler une ligne (« annule le tartare de la 21 ») ;
  - tout annuler sur une table (« on annule tout pour la 21 ») : toute la commande est vidée et ses bons disparaissent du bar et de la cuisine ;
  - signaler une rupture (« plus de côtes-du-rhône ») et proposer une alternative de la même catégorie, au prix le plus proche ;
  - remettre un produit en vente (« côtes-du-rhône réapprovisionné ») ;
  - noter une allergie (« table 8, sans gluten ») : alerte prioritaire, et **aucun plat signalé ne part sans confirmation** (« envoie quand même ») ;
  - corriger un produit (« non, pas un mojito, un spritz ») ;
  - comprendre le **vocabulaire du restaurant** (« la maison » = le vin maison), réglé par le directeur.
- Une interface de caisse avec 6 onglets : Service, Salle, Bar, Cuisine, Carte, Équipe.
- **Des comptes pour toute l'équipe** : connexion par nom et code PIN. Chaque type de poste
  (Directeur, Responsable de salle, Serveur, Barman, Cuisinier, ou un poste personnalisé) a ses
  **droits** et sa liste de ce qu'il **entend dans l'oreillette**. Seul le directeur règle l'équipe,
  les droits et les paramètres.
- Un **mode classique** : tout ce que fait la voix se fait aussi à la main (envoyer, annuler, épuisé, fermer la table).
- **Addition et encaissement** (carte, espèces, autre) : la table se ferme une fois payée.
- **Statistiques du service** pour le directeur (chiffre d'affaires, ticket moyen, temps de préparation, plus demandés, ruptures) et **export CSV** du service.
- **Sécurité** : code PIN de 6 chiffres et **code de secours** pour le directeur, verrouillage automatique, journal de sécurité, limite de débit sur l'API, CSP stricte. Détail dans [docs/SECURITE.md](docs/SECURITE.md).

Limite volontaire : les données restent sur **un seul téléphone**. Le partage entre plusieurs téléphones (serveur ↔ barman) arrive au jour 3 avec Supabase.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) : comment l'appli est construite, l'état, la sécurité
- [Actions](docs/ACTIONS.md) : tout ce que l'appli comprend, et comment en ajouter
- [Interface](docs/INTERFACE.md) : le design, les écrans, où modifier quoi
- [Maintenance](docs/MAINTENANCE.md) : tester, mettre en ligne, dépanner
- [Sécurité](docs/SECURITE.md) : les protections en place, les limites, la liste de contrôle
- [Historique](CHANGELOG.md) : ce qui a changé à chaque version

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | L'écran |
| `styles.css` | Le style (caisse sombre) |
| `app.js` | Micro, appels serveur, affichage, boutons |
| `logique.js` | Les règles du service (testables sans navigateur ni IA) |
| `comptes.js` | Comptes, types de poste, droits, écoute |
| `api/transcribe.js` | Voix → texte (Voxtral) |
| `api/comprendre.js` | Texte → actions JSON (Mistral Small) |
| `api/_commun.js` | Code d'accès, limite de débit, erreurs génériques (non publié comme adresse) |
| `carte-exemple.csv` | Une carte de 20 produits pour tester |
| `tests/test.mjs` | 33 tests automatiques |
| `vercel.json` / `.vercelignore` | En-têtes de sécurité / fichiers jamais publiés |
| `docs/` | Documentation complète (architecture, actions, interface, maintenance) |
| `CHANGELOG.md` | Historique des versions |
| `CLAUDE.md` | Règles de maintenance du projet |

## Mise à jour sur Vercel

Si le jour 1 est déjà en ligne : remplacez les fichiers sur GitHub par ceux de ce dossier. Vercel redéploie tout seul.
Sinon, suivez les étapes du jour 1 : clé Mistral, dépôt GitHub privé, import dans Vercel, variables `MISTRAL_API_KEY` et `APP_CODE`.

Variables facultatives : `MISTRAL_MODEL` (par défaut `mistral-small-latest`), `LIMITE_PAR_MINUTE` (par défaut 30 appels par minute et par adresse).

## Tester

1. Ouvrez l'adresse Vercel. La première fois, créez le compte directeur (nom, code PIN de 6 chiffres, code d'accès) et **notez le code de secours** affiché. Ensuite, touchez votre nom et tapez votre code PIN.
2. Onglet **Carte** → « Charger la carte d'exemple » (ou votre propre CSV).
3. Onglet **Service** → parlez, ou tapez les phrases au clavier (pratique sur le PC Windows).

Scénario à tester dans l'ordre :

1. Table 52, 4 personnes.
2. Table 52, sans gluten.
3. Deux côtes de bœuf saignantes et une côtes-du-rhône pour la 52. → doit demander « bouteille ou verre ? »
4. Une bouteille de côtes-du-rhône pour la 52.
5. Une tarte fine aux pommes pour la 52. → alerte gluten
6. Envoie la 52. → doit refuser à cause de l'allergie
7. Envoie la 52 quand même, le client est d'accord.
8. Plus de côtes-du-rhône.
9. Table 12, une bouteille de côtes-du-rhône. → doit proposer le crozes-hermitage
10. Onglet Cuisine → « Prêt » → l'oreillette dit « 52, prête en cuisine ».
11. Une bière pour la 52. Puis : non, pas une bière, un café. → la bière est remplacée par le café.
12. Envoie la 52, puis « Addition » → « Carte » → la table se ferme, le total apparaît dans Salle et dans Équipe → Statistiques.

Notez pour chaque phrase : ce qui a été compris, le temps affiché, et les erreurs. Envoyez-moi les résultats.

## Format du CSV de la carte

Séparateur `;` ou `,`. Première ligne = en-têtes :

```
id;nom;categorie;prix;destination;allergenes;formats
VIN-088;Côtes-du-rhône;Vins rouges;32;bar;sulfites;bouteille|verre
```

- `destination` : `bar` ou `cuisine`.
- Plusieurs allergènes ou formats : séparés par `|`.
- Les allergènes doivent être **vérifiés par le restaurateur** : c'est lui qui est responsable de l'information donnée aux clients.

## Tests automatiques (sans clé Mistral)

```
node tests/test.mjs
```

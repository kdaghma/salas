# Maintenance : tester, mettre en ligne, dépanner

## Tester sur le PC

**Une seule fois** (et après chaque changement de `package.json`), depuis le dossier
`assistant-salle` :
```
npm ci
```

**Tests automatiques**, sans clé Mistral, sans Supabase, sans navigateur :
```
npm test
```
Cela lance `tests/test.mjs` (règles, droits, serveur, attaques, synchro, et pour l'accueil : le
récit, le moniteur, la lecture du code des pages, la CSP, les dépendances) puis `tests/sql.mjs` (la
vraie base PostgreSQL sur PGlite, avec un scénario à deux téléphones). Tous les tests doivent
passer avant chaque mise en ligne.

La 3D et la mise en page de l'accueil ne se testent pas sans navigateur : après un changement dans
`login.html`, `login.css`, `login.js`, `scene3d.js`, `histoire.js` ou `hud.js`, lancer
`npm run build` puis `npm run apercu`, et regarder `/login.html` sur ordinateur **et** sur
téléphone (largeur réduite, ou mieux un vrai iPhone).

**Voir l'écran avec les fonctions serveur** (voix, compréhension, carnet) :
```
npx vercel dev
```
La première fois, la commande demande de se connecter à Vercel et de relier le dossier au projet.
Elle lit les variables du projet Vercel. Ouvrir ensuite l'adresse affichée, **avec `localhost`** :
la vérification des codes PIN exige une adresse sécurisée (https ou localhost). La page de
connexion par compte est à `http://localhost:3000/login.html` ([CONNEXION.md](CONNEXION.md)).

**Voir seulement l'écran** (sans voix ni carnet : l'appli reste « Sur cet appareil ») :
```
npm run dev
```
Pour voir la version téléphone, réduire la largeur de la fenêtre.

**Vérifier la version de production** : `npm run build` compile dans `dist/`, puis
`npm run apercu` la sert en local.

## Mettre en ligne

Le dossier est relié au dépôt GitHub `kdaghma/salas` (branche `main`). Vercel redéploie à chaque
`git push`.

```
git add -A
git commit -m "Ce qui a changé"
git push
```

Vérifier avant avec `git status` qu'aucun fichier inattendu n'est ajouté. Par exemple, un fichier
créé par une commande mal tapée avec des guillemets « courbes ».

**Variables Vercel** (Settings → Environment Variables) :

| Variable | Obligatoire | Rôle |
|---|---|---|
| `MISTRAL_API_KEY` | oui | clé Mistral |
| `APP_CODE` | oui | code d'accès demandé au démarrage |
| `MISTRAL_MODEL` | non | modèle de compréhension (par défaut `mistral-small-latest`) |
| `LIMITE_PAR_MINUTE` | non | appels à l'IA autorisés par minute et par adresse (par défaut 30) |
| `SUPABASE_URL` | pour le carnet | adresse du projet Supabase (`https://xxxx.supabase.co`) |
| `SUPABASE_SECRET_KEY` | pour le carnet | clé **secrète** Supabase (`sb_secret_…`, ou ancienne `service_role`) |
| `SUPABASE_PUBLISHABLE_KEY` | conseillé | clé publique (`sb_publishable_…`, ou ancienne `anon`) : temps réel |
| `CARNET_RESTAURANT` | non | nom court du restaurant dans le carnet (par défaut `principal`) |
| `LIMITE_CARNET_PAR_MINUTE` | non | appels au carnet par minute et par adresse (par défaut 600) |
| `SUPABASE_ANON_KEY` | pour la connexion | clé **publique** pour `login.html` (`sb_publishable_…`, ou ancienne `anon`). Inutile si `SUPABASE_PUBLISHABLE_KEY` est déjà là |
| `LIMITE_CONFIG_PAR_MINUTE` | non | appels à `/api/config` par minute et par adresse (par défaut 120) |
| `LIMITE_CONTACT_PAR_MINUTE` | non | demandes d'essai par minute et par adresse (par défaut 5) |

Mise en place de Supabase pas à pas : [CARNET.md](CARNET.md). Page de connexion par compte
(réglages Supabase Auth, création des comptes, table `profils`) : [CONNEXION.md](CONNEXION.md).

**Compilation** : Vercel lance `npm run build` (Vite) à chaque mise en ligne et publie `dist/`
(réglé dans `vercel.json`). Les fonctions serveur (`api/`) tournent à Paris (`cdg1`).

**Version affichée** : le bas du tiroir de connexion (« Salas, version … ») lit la version de `package.json` à la
compilation (`{{VERSION}}` dans `login.html`, remplacé par `vite.config.js`). Changer la version à un
seul endroit : `package.json` (et `package-lock.json`, qu'un test compare).

**Polices et Three.js** : paquets `@fontsource/*` et `three`, en version exacte, copiés dans `dist/`.
Pas de CDN. Les mettre à jour : changer la version dans `package.json`, `npm install`, `npm test`,
`npm audit`, regarder l'accueil.

**Limite de débit globale (conseillé)** : la limite intégrée compte par instance Vercel. Pour une
limite sur tout le site, dans Vercel → projet → **Firewall** → **Rules** → « Add rule » : condition
« Request Path starts with `/api/` », action **Rate Limit**, par exemple 60 requêtes par minute et
par IP.

Après une modification des variables, il faut relancer un déploiement dans Vercel.

Pour les essais sur le PC (`npx vercel dev`), les variables Supabase sont dans `.env.local`, qui
n'est jamais envoyé sur GitHub (`.gitignore` : `.env*`). La clé secrète s'y colle à la main.

## Base de données Supabase

Le projet Supabase est piloté depuis le code avec l'outil Supabase (`supabase`, installé avec
`npm install`). Les tables vivent dans `supabase/migrations/`, les réglages dans
`supabase/config.jsonc`. On travaille directement sur le projet en ligne (pas de base locale,
pas besoin de Docker).

**Une seule fois par PC** :
```
npx supabase login                                   (dans son propre terminal : ouvre le navigateur)
npx supabase link --project-ref fqmzynkrbcluqlcvzzso
```

**Ajouter ou changer une table** : ne jamais modifier une migration déjà envoyée ; en créer une
nouvelle, puis vérifier avant d'envoyer :
```
npx supabase migration new nom_du_changement        (crée supabase/migrations/<date>_nom.sql)
npm test                                            (les tests SQL rejouent toutes les migrations)
npx supabase db push --remote --dry-run             (montre ce qui serait envoyé)
npx supabase db push --remote
```
Chaque nouvelle table : RLS activée, droits retirés à `anon` et `authenticated`, droits donnés
explicitement à `service_role` si le serveur Vercel s'en sert (le projet ne donne **aucun** accès
automatique aux nouvelles tables).

**Changer un réglage de connexion** (inscriptions, mot de passe, adresses de retour) : modifier
`supabase/config.jsonc`, puis :
```
npx supabase config diff                            (montre ce qui changerait)
npx supabase config push
```
Le fichier ne contient aucun secret ; un secret s'y écrit `env(NOM_DE_VARIABLE)`, jamais en clair.

Le code `APP_CODE` doit aussi être tapé dans l'appli : à la première installation, ou ensuite dans
Équipe → Réglages.

**Lire les demandes d'essai** (formulaire du bas de l'accueil, 0.11.0) : dans Supabase, Table
Editor → `demandes_essai`, les plus récentes en bas (`cree_a`). Cocher `traitee` une fois la
personne rappelée. Effacer une demande si la personne le demande, et les demandes de plus de trois
ans (RGPD). Le site ne peut ni les relire ni les modifier : seul le tableau de bord y a accès.
Pour exporter vers un tableur, se méfier des messages qui commencent par `=`, `+`, `-` ou `@`
(formules) : ouvrir le fichier en « texte » ou passer par `celluleCSV`.

**Fichiers de configuration Vercel** :
- `vercel.json` : compilation, région, en-têtes de sécurité. Si une nouvelle ressource externe est vraiment nécessaire
  (police, script, API), il faut l'autoriser dans la `Content-Security-Policy`, sinon le navigateur
  la bloque.
- `.vercelignore` : fichiers jamais publiés.

## Premier lancement d'un appareil

1. Ouvrir l'adresse Vercel. L'écran « Première installation » s'affiche.
2. Le directeur tape son nom, choisit un code PIN de 6 chiffres, et tape `APP_CODE`.
3. **Noter le code de secours** affiché (sur papier, rangé en lieu sûr). Il ne sera plus jamais
   affiché. Il sert si le directeur oublie son code PIN.
4. Onglet **Équipe** : créer un compte par personne, avec son type de poste et un code PIN provisoire.
5. Régler les types de poste : ce que chacun a le droit de faire, et ce qu'il entend.
6. Réglages : délai de verrouillage (« Jamais » sur une tablette fixe du bar), vocabulaire du
   restaurant.
7. Onglet **Carte** : importer la carte.

## Vérifier après une mise en ligne

Suivre le scénario du `README.md`, de la table 52 au bon prêt en cuisine, puis :
- « on annule tout pour la 52 » : le ticket se vide et les bons disparaissent du bar et de la cuisine ;
- sur téléphone : rien ne dépasse à droite, et le bouton micro est en haut ;
- se connecter en barman : seuls Bar et Carte s'affichent. Dire « table 5, un café » répond
  « non autorisé pour Barman » ;
- 5 mauvais codes PIN de suite : le compte est bloqué 30 s, et l'événement apparaît dans le
  journal de sécurité (Équipe) ;
- encaisser une table : elle se ferme, le total apparaît dans Salle et dans les statistiques ;
- « Exporter le service » : le fichier s'ouvre dans un tableur ;
- avec le carnet : la pastille est verte « Service partagé » ; une commande envoyée depuis un
  téléphone apparaît en Cuisine sur un autre en quelques secondes ; « Prêt » n'est dit qu'au
  serveur de la table ; en mode avion, l'action reste « en attente » puis part au retour du réseau ;
- `/login.html` : la maquette 3D s'affiche, le moniteur « SIMULATION » écrit des lignes, « Lancer la
  démo » fait défiler les trois chapitres, « Accès équipe » ouvre le tiroir ; un mauvais mot de
  passe affiche « E-mail ou mot de passe incorrect » ; un compte `serveur` arrive sur la caisse, un
  compte `admin` sur l'espace responsable ; un compte sans ligne dans `profils` voit « Profil
  introuvable — contactez votre responsable » ; en revenant sur `/login.html`, on est renvoyé tout
  de suite sur sa page ; `/login.html?sortie` déconnecte ;
- « Mot de passe oublié » : l'e-mail arrive, le lien ouvre « Nouveau mot de passe » ;
- dans les outils du navigateur (onglet Réseau), la page a bien l'en-tête `Content-Security-Policy`.

## Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| « Code d'accès invalide » | code tapé ≠ `APP_CODE` | retaper le code, vérifier la variable Vercel |
| « Clé MISTRAL_API_KEY absente » | variable manquante | l'ajouter dans Vercel puis redéployer |
| « Le service de reconnaissance a répondu 401 » | clé Mistral fausse ou expirée (détail dans les journaux Vercel : Deployments → Functions → Logs) | régénérer la clé chez Mistral |
| « Trop de demandes, réessayez dans un instant » | quota Mistral atteint (429) | attendre, vérifier l'offre Mistral |
| « Micro indisponible » | autorisation refusée, ou page non HTTPS | autoriser le micro dans les réglages du navigateur |
| Une phrase est mal comprise | consigne trop vague pour Mistral | compléter `INSTRUCTIONS` dans `api/comprendre.js` avec des phrases types |
| « Je n'ai pas compris » alors que la phrase est claire | type d'action absent de `TYPES` | voir `docs/ACTIONS.md`, étape 3 |
| L'écran affiche d'anciennes données | état gardé sur l'appareil | Carte → « Nouveau service », ou vider les données du site |
| « Ouvrez l'application en https » | page ouverte par une adresse IP en http | utiliser l'adresse Vercel (https) ou `localhost` |
| « Trop d'essais. Réessayez dans … s » | 5 mauvais codes PIN | attendre ; le directeur peut aussi donner un nouveau code dans Équipe |
| Code PIN du directeur oublié | — | sur l'écran du code PIN, « Code PIN oublié ? », puis le code de secours. Sinon, un autre directeur change le code dans Équipe. En dernier recours : vider les données du site (efface l'équipe et le service) |
| Code de secours perdu | — | un directeur connecté en crée un nouveau : Équipe → Réglages → « Créer un nouveau code de secours » |
| « Nouveau code PIN » à la connexion d'un directeur | son code n'a que 4 chiffres | en choisir un de 6 chiffres |
| L'appli revient seule à l'écran de connexion | verrouillage automatique | Équipe → Réglages : allonger le délai, ou « Jamais » sur une tablette fixe |
| « Trop de demandes, réessayez dans un instant » (429) très souvent | limite de débit atteinte | augmenter `LIMITE_PAR_MINUTE` dans Vercel si l'équipe est grande |
| « Addition » absent du ticket | aucun article envoyé, ou poste sans le droit « encaisser » | envoyer la commande ; régler le poste dans Équipe |
| « … : non autorisé pour … » | le poste n'a pas ce droit | le directeur règle le type de poste dans Équipe |
| Une ressource ne se charge pas, avec une erreur « Content Security Policy » dans la console | ressource externe bloquée | voir `vercel.json` (c'est voulu, n'ajouter que le strict nécessaire) |
| Page blanche après une mise en ligne | erreur de compilation | Vercel → Deployments → le déploiement → Build Logs ; en local, `npm run build` |
| « Cannot find module » en local | dépendances pas installées | `npm ci` |
| Problème de carnet commun (pastille, retard, « indisponible ») | — | voir le dépannage de [CARNET.md](CARNET.md) |
| Problème sur la page de connexion (« pas encore configurée », « Profil introuvable », e-mail qui n'arrive pas, pas de 3D) | — | voir le dépannage de [CONNEXION.md](CONNEXION.md) |

## Tenir la documentation à jour

À **chaque** modification :
1. ajouter une entrée en haut de `CHANGELOG.md` : la date, ce qui change pour l'utilisateur, les
   fichiers touchés ;
2. mettre à jour le document concerné :

| Si la modification touche… | Mettre à jour |
|---|---|
| une action, une règle, la consigne Mistral | `docs/ACTIONS.md` |
| l'écran, le style, un geste | `docs/INTERFACE.md` |
| un fichier, l'état, le stockage, la sécurité | `docs/ARCHITECTURE.md` |
| le carnet commun, `supabase/migrations/`, `api/carnet.js`, `synchro.js` | `docs/CARNET.md` |
| les réglages Supabase (`supabase/config.jsonc`), l'outil Supabase | `docs/MAINTENANCE.md` (+ `docs/CONNEXION.md`) |
| l'installation, Vercel, les tests, un nouveau problème connu | `docs/MAINTENANCE.md` |
| les comptes, les droits, une protection, une limite de sécurité | `docs/SECURITE.md` |
| la page de connexion (`login.*`, `admin.*`, `auth.js`, `api/config.js`, table `profils`) | `docs/CONNEXION.md` (+ `docs/SECURITE.md`) |
| le formulaire d'essai (`contact.js`, `api/contact.js`, table `demandes_essai`) | `docs/SECURITE.md` (« Formulaire d'essai ») et `docs/INTERFACE.md` |
| l'accueil : récit, moniteur, maquette 3D, style (`histoire.js`, `hud.js`, `scene3d.js`, `login.css`) | `docs/INTERFACE.md` et `docs/CONNEXION.md` (« Modifier la présentation ») |
| ce que l'appli sait faire | la liste du `README.md` |

# Historique des versions

Chaque modification ajoute une entrée **en haut** de ce fichier, avec ce qui change pour la
personne qui utilise l'appli, puis les fichiers touchés.

## 0.11.0 · 16/12/2026 · Page de présentation complète et formulaire « Demander un essai »

**Ce qui change** (voir [docs/INTERFACE.md](docs/INTERFACE.md), « Les écrans »)
- Après l'histoire en 3D, l'accueil continue comme une vraie page de présentation, sur fond noir :
  **le problème** (le serveur passe sa soirée à courir : allers-retours, bons mal lus, allergies
  perdues, épuisés appris trop tard), **la solution** (« Le serveur parle. Salas fait le reste. »),
  **le fonctionnement en six étapes**, chacune avec un petit dessin animé (le serveur dicte, Salas
  comprend, vérifie, envoie au bar et en cuisine, prévient le bon serveur, l'addition se remplit),
  **les avantages** pour le restaurant (plus de couverts sans agrandir l'équipe), le serveur, la
  cuisine et le bar, puis **l'offre de lancement** : essai gratuit, installation offerte à vie pour
  les premiers restaurants.
- **Formulaire « Demander un essai »** : restaurant, nom, e-mail (téléphone, ville, couverts et
  message facultatifs) et une case d'accord. Les erreurs s'affichent sous le formulaire et placent
  le curseur dans le champ à corriger ; après l'envoi, « Merci, c'est noté. ». Les demandes arrivent
  dans Supabase, table `demandes_essai` (Table Editor), à cocher « traitée » une fois rappelé.
- Le lien avec un **logiciel de stock** est annoncé honnêtement comme **« En préparation »** : la
  cuisine et le bar sont déjà reliés à la salle, la transmission des ruptures au logiciel de stock
  reste à faire.
- La barre du haut nomme la section en cours (Le problème, La solution, Étapes, Avantages, Essai
  gratuit) et propose « Essai gratuit » sur téléphone ; liens Fonctionnement / Avantages / Démo /
  Essai gratuit sur ordinateur. Un lien partagé vers `login.html#essai` ouvre directement l'offre.
- Batterie : dès que la suite de la page recouvre la 3D, la maquette et le moniteur se mettent au
  repos (plus aucune image calculée) ; ils repartent quand on remonte.
- « Réduire les animations » : tout est visible tout de suite, les dessins sont posés dans leur état
  final.

**Sécurité** (voir [docs/SECURITE.md](docs/SECURITE.md), « Formulaire d'essai gratuit »)
- Règles dans `contact.js`, appliquées par la page **et** réappliquées par le serveur ; la table les
  vérifie une troisième fois. Seules les colonnes prévues partent vers la base (champs en trop et
  `__proto__` ignorés, `Object.hasOwn`).
- Caractères invisibles et d'inversion du sens d'écriture retirés ; pas de formule de tableur
  (`=`, `+`, `-`, `@`) en tête des champs courts.
- La clé secrète ne peut **qu'ajouter** une demande, colonne par colonne : ni lire, ni modifier, ni
  effacer, ni antidater, ni cocher « traitée ». Clés publiques : aucun droit, RLS activée sans
  règle.
- Anti-robots (champ piège, délai minimum ; le robot reçoit « merci » mais rien n'est enregistré),
  5 envois par minute et par adresse (`LIMITE_CONTACT_PAR_MINUTE`), 8 Ko au plus, JSON seulement,
  autre origine refusée, aucun détail interne renvoyé ni de donnée personnelle dans les journaux.
- RGPD : case d'accord jamais pré-cochée, données minimales, hébergement en Europe, durée de
  conservation affichée (trois ans au plus après le dernier échange).
- La CSP ne change pas ; aucune ressource extérieure ajoutée.

**Vérifié** : `npm test` (63 tests + 19 tests de la base, dont les attaques du formulaire, les
droits de la table et la mise au repos de la 3D), `npm run build`, `npm audit` (0), et un scénario
Chrome de 22 étapes sous la CSP de production (téléphone, ordinateur, animations réduites) : chaque
section nomme la barre, la 3D se met au repos et se réveille, envoi vide et sans accord refusés,
envoi correct enregistré avec les seules colonnes prévues, lien `#essai` partagé, aucune erreur ni
violation de CSP.

**À faire avant la mise en ligne** : envoyer la nouvelle table au projet Supabase
(`npx supabase db push --remote`, après accord). Sans elle, le formulaire répond « Envoi impossible
pour le moment ».

**Fichiers** : `login.html`, `login.css`, `login.js`, `contact.js` (nouveau), `api/contact.js`
(nouveau), `supabase/migrations/20261216174036_demandes_essai.sql` (nouveau), `hud.js`,
`scene3d.js`, `tests/test.mjs`, `tests/sql.mjs`, `package.json`, `package-lock.json`, `README.md`,
`docs/INTERFACE.md`, `docs/SECURITE.md`, `docs/ARCHITECTURE.md`, `docs/MAINTENANCE.md`,
`docs/CONNEXION.md`.

## 0.10.2 · 16/12/2026 · Supabase piloté depuis le code (outil Supabase, migrations, réglages)

**Ce qui change** (rien de visible dans l'appli ; voir [docs/MAINTENANCE.md](docs/MAINTENANCE.md),
« Base de données Supabase »)
- Le projet est relié au projet Supabase « kdaghma's Project » (Francfort, en Europe) avec l'outil
  officiel Supabase (`npx supabase`, installé avec `npm install`, version exacte).
- **`supabase/schema.sql` devient la première migration** (`supabase/migrations/…_carnet_et_profils.sql`,
  même contenu, toujours relançable sans danger). Les prochaines tables (mot d'activation,
  formulaire de contact) seront de nouvelles migrations, envoyées par `npx supabase db push`.
- **Les réglages de connexion sont dans le code** (`supabase/config.jsonc`) au lieu d'être cochés
  à la main : inscriptions libres fermées, mot de passe de 8 caractères au moins **avec lettres et
  chiffres** (ce que la page de connexion annonçait déjà), adresse confirmée, une minute entre deux e-mails, liens des e-mails vers
  `https://salas-seven-omega.vercel.app/login.html` (et `localhost` pour les essais).
- `.env.local` (jamais envoyé sur GitHub) porte l'adresse et la clé publique pour les essais sur le
  PC ; la clé secrète y est laissée vide, à coller à la main.

**Sécurité**
- **Correction** : le projet ne donne aucun accès automatique aux nouvelles tables (comme le demande
  la doc). Le serveur Vercel n'aurait alors pas eu le droit de lire ses propres tables du carnet :
  la migration lui donne maintenant ces droits explicitement, et **seulement** ceux-là (pas la
  table `profils`).
- `auto_expose_new_tables: false` : une table oubliée n'est jamais ouverte par erreur.
- Rien n'est envoyé au projet en ligne sans accord, après un essai à blanc. **Envoyé le 16/12/2026
  avec l'accord du directeur** : la migration (les tables existaient déjà, rien n'a été effacé) et
  exactement 5 réglages de connexion (inscriptions, longueur et contenu du mot de passe, adresse du
  site, adresses de retour). Les autres valeurs par défaut du fichier ont été alignées sur le projet
  pour ne rien changer d'autre. Vérifié ensuite : base à jour, la clé publique ne lit aucune table
  ni fonction (« permission denied »), inscription libre fermée.

**Tests** : 58 + 17. Les tests SQL rejouent toutes les migrations dans l'ordre (deux fois, pour
vérifier qu'elles sont relançables). Nouveau test : le serveur Vercel, avec ses seuls droits (rôle
`service_role`), lit, écrit et ouvre un service, mais ne lit pas les profils. Vérifié en retirant
les droits : le test échoue (« permission denied »).

**Fichiers** : `supabase/migrations/20261216163422_carnet_et_profils.sql` (ancien
`supabase/schema.sql`), `supabase/config.jsonc`, `supabase/.gitignore`, `supabase/README.md`
(nouveaux), `tests/sql.mjs`, `auth.js`, `api/config.js`, `api/_carnet.js` (commentaires et un
message), `package.json`, `package-lock.json`, `README.md`, `CLAUDE.md`, `docs/MAINTENANCE.md`,
`docs/CARNET.md`, `docs/CONNEXION.md`, `docs/ARCHITECTURE.md`, `docs/SECURITE.md`.

## 0.10.1 · 16/12/2026 · Accueil : le serveur prend la commande à la table, panneau « Sécurité » retiré

**Ce que voit la personne qui ouvre le site**
- **Le panneau « Ce qui protège le service » est retiré**, ainsi que le lien « Sécurité » de la
  barre du haut. La sécurité reste décrite dans [docs/SECURITE.md](docs/SECURITE.md), pour l'équipe.
  La version (« Salas, version … ») passe au bas du tiroir de connexion.
- **L'animation du serveur raconte enfin la prise de commande** : le serveur porte maintenant un
  casque (arceau, écouteurs et micro bleus). Il entre dans la salle et marche jusqu'à la table 12
  (« Serveur A · vers la table 12 »), s'arrête à côté des clients (« Table 12 · prise de
  commande »), puis dicte la commande dans son casque : les ondes de voix partent de lui (et non
  plus du centre de la table). La commande est reçue, l'allergie citée est à confirmer, puis elle
  part au bar et en cuisine. Il marche avec un léger balancement et ne porte le plateau qu'une fois
  passé au bar (avant, il l'avait déjà en main au départ).
- Le moniteur ajoute la ligne « Serveur A · arrive à la table 12 · Sur place », et Salas « écoute le
  casque du serveur A ». Le texte du chapitre 1 décrit ce trajet.
- Correction : en faisant défiler vite, les lignes du moniteur se mélangeaient (« allergie à
  confirmer » s'affichait après « plateau pris »). Elles passent maintenant par une file commune et
  gardent l'ordre du service.

**Sécurité** : rien de nouveau n'est exposé ; une page qui n'affiche pas la liste de ses défenses
ne donne pas de carte à un attaquant. Toujours aucun style ni texte injecté (`textContent`), CSP
inchangée.

**Tests** : 58 + 16 réussis. Le test du trajet vérifie en plus que le serveur se rapproche de la
table 12 avant de dicter, qu'il ne dicte jamais en marchant et qu'il ne porte le plateau qu'après le
bar ; le test des étiquettes et celui du moniteur suivent les nouveaux jalons.

**Fichiers** : `login.html`, `login.js`, `login.css`, `histoire.js`, `hud.js`, `scene3d.js`,
`tests/test.mjs`, `package.json`, `package-lock.json`, `README.md`, `docs/INTERFACE.md`,
`docs/ARCHITECTURE.md`, `docs/MAINTENANCE.md`, `docs/SECURITE.md`, `docs/CONNEXION.md`.

## 0.10.0 · 15/12/2026 · Nouvel accueil « page produit » et connexion dans un tiroir

**Ce que voit la personne qui ouvre le site** (voir [docs/INTERFACE.md](docs/INTERFACE.md) et
[docs/CONNEXION.md](docs/CONNEXION.md))
- **Nouvelle identité visuelle**, voulue par le directeur d'après une page produit sombre : fond
  noir pur, texte blanc et gris, une seule police (Inter), titre « Chaque serveur a son copilote. »
  en blanc puis gris, bouton bleu en pilule, lien « Lancer la démo › », cartes en verre aux grands
  arrondis. Plus d'orange, de grille, de grain, ni de capitales à lettres espacées. (Une première
  direction « télémétrie orange » a été écartée avant la sortie.)
- **Barre du haut** translucide : monogramme, « Salas » et, dessous, **la section en cours** qui
  change avec le défilement (Commande vocale, Bar et cuisine synchronisés, Un seul trajet) ; liens
  Architecture / Sécurité / Démo ; pilule bleue « Accès équipe ». La version est dans le panneau
  « Sécurité ».
- **Maquette 3D de la salle** (Three.js) sur le noir : bar, cuisine et passe, tables 03, 07, 09, 12
  et 14, lignes de liaison et flux lumineux (bleus à l'aller, verts au retour), brouillard,
  profondeur à la souris. Étiquettes en pastilles (bleu = en cours ou prêt, orange = à confirmer,
  vert = terminé). Le défilement raconte un service en **trois chapitres** : la commande vocale à
  la table 12, le bar et la cuisine synchronisés, puis le trajet unique du serveur qui porte le
  plateau (« Sans Salas » puis « Avec Salas »).
- **Moniteur « Sala Voice & Flux »** : onde vocale, transcription qui se tape (« Serveur » / « Salas »),
  journal en phrases lisibles. Marqué **Simulation**, il vit dès le chargement.
- **Mode démo** : « Lancer la démo » fait défiler les trois chapitres tout seul (30 s), sans compte.
  Un geste reprend la main ; à la fin : « Démo terminée », « Rejouer », « Accès équipe ».
- **Connexion dans un tiroir en verre** (feuille qui monte du bas sur téléphone, carte au centre sur
  ordinateur) : champs de 56 px en 17 px, « Afficher » le mot de passe, bouton bleu avec roue et
  « Connexion sécurisée… », « Mot de passe oublié ? ». Un téléphone déjà utilisé pour se connecter
  ouvre le tiroir tout seul. Le panneau « Sécurité » donne six faits vérifiables dans le code.
- Message **« Profil introuvable — contactez votre responsable »** (compte sans ligne dans
  `profils`, ou rôle inconnu) à la place de « Ce compte n'a pas encore de rôle… ». La session est
  annulée.
- `admin.html` reprend le même habillage.
- Pensé pour iPhone (Safari avec ses barres : écran visible d'environ 390 × 664 px) : la maquette
  3D descend sous le moniteur, deux étiquettes ne se recouvrent jamais, le texte repose sur un fond
  noir.
- « Réduire les animations » respecté. **Sans WebGL**, pas de 3D et Three.js n'est pas téléchargé.

**Choix à connaître**
- **La police et Three.js sont embarqués** (paquets npm en version exacte), pas chargés depuis
  Google Fonts ou un CDN : la CSP les bloquerait, un script d'un tiers sur une page de mot de passe
  serait un risque, et Google Fonts transmet l'adresse IP des visiteurs. Barlow Condensed et
  JetBrains Mono, devenues inutiles, sont retirées.
- **Aucun chiffre inventé** : « Latence vocale < 350 ms » et « +14 min par table » ne sont pas
  mesurés, ils ne sont donc pas affichés. Les trois mesures sont qualitatives. Un chiffre mesuré se
  remplace dans `login.html` (voir docs/INTERFACE.md).
- Les fichiers restent à la racine du projet (pas de dossiers `js/` et `css/`), et `auth.js` avec
  `/api/config` (déjà testés) remplacent `config.js` : mêmes clés, mêmes règles.
- Cette identité ne concerne que l'accueil, la connexion et l'espace admin. **La caisse garde son
  design sobre** (règle de `CLAUDE.md` précisée). Aucune marque ni image d'un tiers n'est reprise.

**Sécurité** (détail dans [docs/SECURITE.md](docs/SECURITE.md), « Accueil, moniteur et maquette 3D »)
- La CSP n'a pas changé : aucune ressource d'un autre site, ni style ni script en ligne.
- Le moniteur n'écrit que des textes du code (`textContent`) ; les étiquettes 3D sont dessinées sur un
  canvas. Aucun `innerHTML`, `eval` ni style posé par script.
- La simulation n'a ni micro, ni réseau, ni stockage (vérifié par un test qui lit le code).
- Nouvelles dépendances en version exacte, `npm audit` à 0 vulnérabilité.
- Toujours : seule la clé publique dans le navigateur, mot de passe jamais gardé, redirections vers
  une liste fixe, `profils` en lecture seule.

**Tests** : 10 nouveaux tests (58 + 16 de la base) : récit (chapitres, jalons, caméra continue,
serveur et trajets dans la salle, étiquettes), moniteur (avec un faux DOM : rejeu,
anti-rebond, six lignes), lecture du code des pages (pas d'`innerHTML`, de style en ligne ni de
ressource extérieure), identifiants des pages, CSP, dépendances et polices. Chaque garde-fou a été
vérifié en introduisant volontairement la faille (13 sur 13 détectées). Scénario Chrome sous la CSP de
production (16 étapes : tiroir, erreurs, rôles, lien e-mail, démo, mouvement réduit, sans WebGL,
perte du contexte 3D, tailles de 320 à 1920 px), sans erreur dans la console.

**Fichiers** : nouveaux `histoire.js`, `hud.js`, `scene3d.js` ; réécrits `login.html`, `login.css`,
`login.js`, `admin.html` ; modifiés `vite.config.js` (version dans les pages, seuil du fichier 3D),
`package.json` (0.10.0 ; `three`, `@fontsource/*`), `package-lock.json`, `tests/test.mjs`,
`README.md`, `CLAUDE.md`, `docs/CONNEXION.md`, `docs/INTERFACE.md`, `docs/ARCHITECTURE.md`,
`docs/SECURITE.md`, `docs/MAINTENANCE.md`.

## 0.9.0 · 15/12/2026 · Page de connexion par compte

**Se connecter avec son e-mail** (voir [docs/CONNEXION.md](docs/CONNEXION.md))
- Nouvelle page `login.html` : e-mail et mot de passe, gros champs et gros bouton pour une main,
  thème sombre de la caisse. Le compte est vérifié par Supabase.
- Après la connexion, le **rôle** décide de la page : `admin` vers l’espace responsable
  (`admin.html`), `serveur`, `barman` et `cuisine` vers la caisse. Une personne déjà connectée
  est envoyée directement sur sa page.
- **Mot de passe oublié** : un lien arrive par e-mail ; il ouvre « Nouveau mot de passe », puis la
  personne entre directement. La réponse ne dit jamais si l’adresse a un compte.
- Messages clairs : « E-mail ou mot de passe incorrect », « Pas de connexion Internet », « Trop
  d’essais… », « Ce compte n’a pas encore de rôle… », lien expiré.
- **Présentation animée** à la première visite : la salle en 3D ; au fil du défilement, la caméra
  tourne et les serveurs marchent de table en table (la commande à la voix, les bons au bar et en
  cuisine, « 12, prête » entendu par le seul serveur de la table, l’addition réglée). À la fin, un
  plateau arrive avec le formulaire. Le bouton « Se connecter » y mène tout de suite ; aux visites
  suivantes, la page s’ouvre sur le plateau. Le réglage « Réduire les animations » est respecté.
- **Téléphone partagé** : `login.html?sortie` déconnecte pour laisser la place au compte suivant.
- Espace responsable (`admin.html`) : accueil, accès à la caisse, déconnexion. Le reste arrive
  ensuite.
- La caisse garde pour l’instant ses comptes et codes PIN : elle ne demande pas encore cette
  connexion (prochaine étape).

**À faire dans Supabase et Vercel** : relancer `supabase/schema.sql` (nouvelle table `profils`),
fermer les inscriptions libres, régler les adresses de retour et l’envoi des e-mails, créer les
comptes, ajouter `SUPABASE_ANON_KEY` (clé publique) dans Vercel. Pas à pas dans
[docs/CONNEXION.md](docs/CONNEXION.md).

**Sécurité**
- Le navigateur ne reçoit que la clé publique (`/api/config`). Une clé secrète mise par erreur
  dans la variable publique est refusée.
- Table `profils` protégée par la RLS : chacun lit sa propre ligne, personne ne peut changer son
  rôle ni créer de profil depuis le navigateur (testé).
- Le mot de passe n’est jamais gardé : seule la session (jetons Supabase) l’est. Les jetons d’un
  lien e-mail sont effacés de l’adresse dès l’ouverture. Redirections vers une liste fixe de
  pages seulement.
- CSP : `connect-src` autorise aussi `https://*.supabase.co`, pour la connexion.

**Tests** : 5 nouveaux tests (rôles, messages, session piégée, mot de passe jamais gardé,
`/api/config` attaqué) et 3 tests SQL (lecture de sa seule ligne, prise du rôle admin, compte
supprimé). Scénario complet vérifié dans Chrome sous la CSP de production.

**Fichiers** : nouveaux `login.html`, `login.css`, `login.js`, `auth.js`, `admin.html`, `admin.js`,
`api/config.js`, `docs/CONNEXION.md` ; modifiés `api/_carnet.js` (`configPublique`),
`supabase/schema.sql` (`profils`), `vite.config.js` (trois pages), `vercel.json` (CSP),
`tests/test.mjs`, `tests/sql.mjs`, `package.json` (0.9.0), `README.md`, `CLAUDE.md`,
`docs/ARCHITECTURE.md`, `docs/CARNET.md`, `docs/INTERFACE.md`, `docs/MAINTENANCE.md`,
`docs/SECURITE.md`.

## 0.8.0 · 15/12/2026 · Carnet commun entre téléphones, interface en React

**Plusieurs téléphones, un seul service** (voir [docs/CARNET.md](docs/CARNET.md))
- **Carnet commun** (Supabase, région Paris) : tous les téléphones voient les mêmes tables, bons,
  ruptures et encaissements. Une commande envoyée en salle apparaît en cuisine en temps réel.
- **Le serveur fait foi** : chaque action est réappliquée par le serveur Vercel avec les vraies
  règles (`logique.js`) avant d'être écrite. Les téléphones n'ont aucun accès direct à la base.
- **Mode hors ligne** : sans réseau, les boutons et la voix tapée continuent de marcher ; les
  actions attendent puis partent dans l'ordre au retour du réseau. Si le serveur décide autrement
  (produit épuisé entre-temps), l'oreillette dit « Correction : … ».
- **Message au bon serveur** : chaque table retient la personne qui l'a ouverte. « 12, prête en
  cuisine » n'est dit qu'à elle. Les ruptures et les nouveaux bons vont aux postes qui les
  écoutent ; les confirmations restent sur le téléphone qui a agi.
- **Priorité 4** : information affichée à l'écran, jamais dite dans l'oreillette.
- Pastille sous le titre : verte « Service partagé », grise « Sur cet appareil » (carnet pas
  branché), ambre « Hors ligne · N en attente ».
- Salle : le nom du serveur de chaque table est affiché.
- « Nouveau service » ferme le service dans le carnet (gardé 90 jours pour le débrief) et en ouvre
  un vide sur tous les téléphones.
- Sans les variables Supabase dans Vercel, l'appli fonctionne exactement comme en 0.7.0.

**Interface refaite en React** (même apparence)
- L'écran est maintenant construit avec **React 19**, compilé par **Vite** (Vercel compile tout
  seul à chaque mise en ligne). `app.js` est remplacé par les composants de `src/`.
- Pour travailler sur le PC : `npm install`, puis `npm test` (tests) et `npx vercel dev` (appli +
  fonctions serveur).

**Sécurité**
- Base Supabase fermée à tout accès public (RLS sans règle, droits retirés aux clés publiques,
  fonctions réservées au serveur). La clé secrète ne quitte jamais Vercel ; une clé secrète mise
  par erreur dans la variable publique n'est jamais envoyée.
- Chaque opération reçue par le serveur est revérifiée (types, longueurs, quantités, carte de
  1 000 produits au plus) ; corps limité à 300 Ko ; limite de débit propre au carnet (600 appels
  par minute et par adresse), qui ne consomme pas celle de l'IA.
- Anti-doublon et écritures concurrentes sans perte (version + nouvel essai).
- Le canal temps réel ne transporte qu'un numéro de version, jamais de données.
- Effacement automatique : messages après 7 jours, services fermés après 90 jours.
- Dépendances : `react`, `react-dom` (affichage), `vite` et `@vitejs/plugin-react` (compilation),
  `@electric-sql/pglite` (tests SQL), versions figées par `package-lock.json`, 0 vulnérabilité connue.

**Tests** : 43 tests (9 nouveaux) + 13 tests SQL sur une vraie base PostgreSQL (PGlite), dont un
scénario complet à deux téléphones. Vérifié aussi dans Chrome, sous la CSP de production : deux
téléphones, coupure réseau, mode sans carnet, aucune violation CSP.

- Fichiers : `supabase/schema.sql` (nouveau), `api/carnet.js`, `api/_carnet.js` (nouveaux),
  `api/_commun.js`, `logique.js`, `synchro.js` (nouveau), `src/` (nouveau : `main.jsx`, `App.jsx`,
  `magasin.js`, `service.js`, `interface.js`, `pin.js`, `tempsReel.js`, `outils.js`,
  `composants/*.jsx`), `index.html`, `styles.css`, `app.js` (supprimé), `carte-exemple.csv` →
  `public/carte-exemple.csv`, `vite.config.js`, `package.json`, `package-lock.json`, `.gitignore`,
  `vercel.json`, `.vercelignore`, `tests/test.mjs`, `tests/sql.mjs` (nouveau), `docs/CARNET.md`
  (nouveau), `docs/ARCHITECTURE.md`, `docs/SECURITE.md`, `docs/MAINTENANCE.md`,
  `docs/INTERFACE.md`, `docs/ACTIONS.md`, `README.md`, `CLAUDE.md`.

## 0.7.0 · 09/12/2026 · Nouvelle interface, pensée pour le téléphone

- Barre du haut : titre avec « Service du jour » (point vert), onglets en **pilule**, bouton
  pilule « Oreillette » (barré quand elle est coupée), initiales de la personne connectée sur
  téléphone.
- Service, sur téléphone : **carte de la table** en haut (« Choisir une table », « + Ouvrir une
  table »), catégories en onglets soulignés avec le nombre de produits, **produits en liste** avec
  le prix à droite.
- **Compteur − 1 +** sur un produit déjà noté : « − » retire un seul exemplaire pas encore envoyé,
  « + » en ajoute un.
- Sélecteur **Tuiles / Liste** pour l'affichage des produits.
- En bas de l'écran du téléphone, toujours visibles : le **total** et ses boutons, puis le **dock
  du micro** (gros bouton rond au centre d'une onde fine, statut « Compris en … ms », dernière
  phrase entendue, bouton rond du clavier).
- Le même style s'applique à la version tablette et PC.
- 1 nouveau test (34 au total).
- Fichiers : `index.html`, `styles.css`, `app.js`, `logique.js`, `tests/test.mjs`,
  `docs/INTERFACE.md`, `docs/ACTIONS.md`, `CLAUDE.md`, `package.json`.

## 0.6.0 · 09/12/2026 · Addition, statistiques, code de secours et sécurité renforcée

**Service**
- **Addition et encaissement** : bouton « Addition » dans le ticket. La fenêtre détaille la note,
  le total et les couverts ; « Carte », « Espèces » ou « Autre » encaisse puis ferme la table.
  Refusé tant qu'il reste des articles non envoyés. Nouveau droit **« Éditer l'addition et
  encaisser »** (donné automatiquement aux postes qui pouvaient fermer une table).
- **Correction à la voix** : « non, pas un mojito, un spritz » retire le dernier mojito noté et
  commande le spritz (nouvelle action `remplacer`). Sans numéro, la correction porte sur la table
  affichée.
- **Vocabulaire du restaurant** : le directeur note les surnoms de l'équipe (« la maison =
  Côtes-du-rhône ») dans Équipe → Réglages. L'IA s'en sert pour comprendre.
- **Export du service** en CSV (journal et encaissements), pour un tableur : onglet Carte ou
  Équipe. « Nouveau service » rappelle d'exporter avant d'effacer.
- L'onglet Salle affiche le total encaissé.

**Directeur (onglet Équipe)**
- **Statistiques du service** : chiffre d'affaires, ticket moyen, par couvert, par moyen de
  paiement, temps moyen de préparation au bar et en cuisine, produits les plus demandés, ruptures.
- **Journal de sécurité** : connexions, codes PIN faux, blocages, verrouillages automatiques,
  changements d'équipe et de réglages, utilisation du code de secours.
- **Verrouillage automatique** après 2 à 60 minutes sans utilisation (15 par défaut, « Jamais »
  possible pour une tablette fixe).

**Sécurité** (voir `docs/SECURITE.md`)
- **Code de secours** du directeur : 12 caractères, affiché une seule fois à l'installation, haché
  comme un code PIN, utilisable une seule fois, soumis au même blocage que le code PIN. Il permet de
  choisir un nouveau code PIN en cas d'oubli. Régénérable dans Équipe → Réglages.
- **Code PIN du directeur à 6 chiffres** obligatoire. Un directeur qui a encore un code à 4
  chiffres doit en choisir un nouveau à sa prochaine connexion.
- **Limite de débit sur l'API** (faille 106) : 30 appels par minute et par adresse
  (`LIMITE_PAR_MINUTE`), réponse 429 au-delà.
- **CSP sans `unsafe-inline`** : tous les styles sont dans `styles.css`, aucun style en ligne.
- **Export protégé contre l'injection de formules** (une case qui commence par `=`, `+`, `-`, `@`
  est neutralisée).
- **Correction** : une action vide ou de type `constructor` faisait planter le contrôle des droits.
- 9 nouveaux tests (33 au total).
- Fichiers : `styles.css` (nouveau), `index.html`, `app.js`, `logique.js`, `comptes.js`,
  `api/_commun.js`, `api/comprendre.js`, `api/transcribe.js`, `vercel.json`, `tests/test.mjs`,
  `docs/*`, `README.md`, `CLAUDE.md`, `package.json`.

## 0.5.0 · 08/12/2026 · Comptes de l'équipe, droits, écoute et sécurité

**Comptes**
- Connexion à chaque ouverture : on touche son nom puis on tape son code PIN sur un pavé numérique.
  Le cadenas en haut à droite verrouille l'appli pour changer d'utilisateur.
- Premier lancement : création du compte directeur (nom, code PIN, code d'accès du serveur).
- Nouvel onglet **Équipe**, réservé au directeur : créer, modifier ou supprimer des comptes ; créer
  des types de poste personnalisés (Sommelier, Runner…) ; choisir pour chaque poste **ce qu'il a le
  droit de faire** (10 droits) et **ce qu'il entend dans l'oreillette** (8 catégories) ; régler le
  code d'accès du serveur.
- Postes fournis : Directeur (tous les droits, non modifiable), Responsable de salle, Serveur,
  Barman, Cuisinier.
- Chaque poste ne voit que ses onglets et ses boutons. Une demande vocale interdite répond « … : non
  autorisé pour Barman ».
- L'envoi annonce les nouveaux bons (« Nouveau bon bar, table 52 : 2 Mojito. ») aux postes qui
  écoutent le bar ou la cuisine.
- Le journal note qui a fait chaque action.

**Sécurité** (voir `docs/SECURITE.md`)
- Codes PIN hachés (PBKDF2, sel aléatoire), blocage après 5 échecs, codes trop simples refusés.
- Correction d'une faille de **pollution de prototype** : un numéro de table `__proto__` pouvait
  corrompre l'état. Les numéros de table sont maintenant validés.
- Quantités, couverts et textes bornés ; textes envoyés à l'IA nettoyés.
- Serveur : code d'accès comparé en temps constant, taille des requêtes limitée, formats audio
  filtrés, détail des erreurs Mistral retiré des réponses (gardé dans les journaux Vercel).
- En-têtes de sécurité HTTP (`vercel.json`) : CSP, anti-iframe, HSTS, micro réservé au site.
- `.vercelignore` : documentation, tests et notes ne sont plus publiés en ligne.
- 11 nouveaux tests (24 au total), dont 4 tests d'attaques.
- Fichiers : `comptes.js` (nouveau), `app.js`, `index.html`, `logique.js`, `api/_commun.js`,
  `api/comprendre.js`, `api/transcribe.js`, `tests/test.mjs`, `vercel.json` (nouveau),
  `.vercelignore` (nouveau), `docs/*`, `README.md`, `CLAUDE.md`.

## 0.4.0 · 08/12/2026 · Documentation

- Ajout du dossier `docs/` : architecture, catalogue des actions, interface, maintenance.
- Ajout de ce fichier d'historique et de `CLAUDE.md` (règles de maintenance du projet).
- Fichiers : `docs/*`, `CHANGELOG.md`, `CLAUDE.md`, `README.md`.

## 0.3.0 · 07/12/2026 · Tout annuler sur une table

- Nouvelle action vocale `annuler_tout` : « on annule tout pour la 52 », « vide la 52 », « les
  clients de la 52 sont partis ». Elle vide toute la commande (à envoyer et envoyée) et retire tous
  les bons de la table au bar et en cuisine. La table reste ouverte, avec ses couverts et ses
  allergies.
- Sans numéro de table, l'appli demande « pour quelle table ? » : elle ne vide jamais une table au
  hasard.
- À la main : lien « Tout annuler » sous le ticket, avec confirmation en deux appuis.
- Consigne Mistral précisée : « tout » sans nom de produit veut toujours dire `annuler_tout`.
- Nouveau test automatique (13 au total).
- Fichiers : `logique.js`, `api/comprendre.js`, `app.js`, `index.html`, `tests/test.mjs`, `README.md`.

## 0.2.0 · 07/12/2026 · Nouveau design « caisse »

- Interface refaite, sombre, sobre et haut de gamme : catégories à gauche, tuiles produits au
  centre, ticket de la table à droite.
- Ajout à la main d'un produit en touchant sa tuile, avec choix du format (bouteille / verre) dans
  une fenêtre.
- Choix et ouverture d'une table dans une fenêtre. Le ticket suit la dernière table dont on a parlé.
- Bandeau du dernier message et journal complet.
- Salle : une carte par table (total, allergies, état). Bar et cuisine : minutes d'attente par bon.
- L'oreillette ne lit que les messages importants pour une action faite au doigt.
- Version téléphone : le ticket et le micro en haut, puis les produits.
- Fichiers : `index.html`, `app.js`.

## 0.1.0 · 07/12/2026 · Jours 1 et 2

- Jour 1 : maintenir pour parler, voix → texte avec Voxtral.
- Jour 2 : texte → actions avec Mistral Small. Ouvrir une table, commander, envoyer, annuler une
  ligne, rupture et alternative, réapprovisionnement, allergies avec confirmation obligatoire.
- Écran à 5 onglets, mode classique à la main, import de la carte en CSV.
- 12 tests automatiques.

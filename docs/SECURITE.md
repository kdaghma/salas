# Sécurité

Ce document liste les protections en place et les règles à respecter à chaque modification. Les
numéros renvoient à la liste de référence des 150 failles web (injections, XSS, authentification,
API, etc.). Chaque nouvelle fonction doit être relue avec cette liste.

## Protections en place

### Entrées et affichage (failles 21 à 23, 33, 39)
- L'interface est construite avec **React** : tout texte affiché (noms de produits, de comptes,
  de tables, phrases entendues, messages, y compris ceux des autres téléphones) est échappé
  automatiquement. **Interdit** : `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`.
- Aucun gestionnaire `onclick="…"` dans le HTML.
- **Politique de sécurité du contenu (CSP)** dans `vercel.json` : seuls les scripts et les styles
  du site lui-même sont acceptés (`script-src 'self'`, `style-src 'self'`, sans `unsafe-inline`).
  Une injection HTML ne pourrait donc ni lancer de JavaScript ni modifier l'apparence de la page.
- Conséquence : **aucun attribut `style="…"`** ni propriété React `style={…}`. Tous les styles
  sont dans `styles.css` ; les teintes des catégories sont des classes (`.t0` à `.t9`). La page
  compilée par Vite ne contient aucun script ni style en ligne (`assetsInlineLimit: 0`, pas de
  carte du code source publiée).

### Pollution de prototype (failles 30, 31)
- Les numéros de table sont validés : lettres, chiffres, espace ou tiret, 12 caractères au plus
  (`numeroTableValide` dans `logique.js`). `__proto__` et les valeurs exotiques sont refusés.
- Une table n'est lue que si elle existe vraiment (`Object.hasOwn`, fonction `tableExiste`), et
  jamais à travers une propriété héritée comme `constructor`.
- Les droits et l'écoute d'un poste sont filtrés par liste blanche (`DROITS`, `ECOUTES`) : une
  valeur inconnue est ignorée.

### Comptes et codes PIN (failles 43 à 45, 140, 141, 145)
- Les codes PIN ne sont **jamais stockés en clair**. Ils sont hachés avec PBKDF2-SHA256, 150 000
  itérations et un sel aléatoire de 16 octets tiré par `crypto.getRandomValues`.
- La vérification du code compare les empreintes en temps constant.
- **Anti force brute** : au 5ᵉ échec, le compte est bloqué 30 s. L'attente double à chaque nouvel
  échec, jusqu'à 15 min au plus.
- Les codes trop simples sont refusés : chiffres répétés (`1111`), suites (`1234`, `9876`).
- Il n'y a pas de compte par défaut : au premier lancement, le directeur crée son propre code.
- **Un directeur a un code PIN de 6 chiffres** (`longueurPin` dans `comptes.js`). Un directeur
  qui a encore un code à 4 chiffres doit en choisir un nouveau avant d'ouvrir sa session.
- **Code de secours du directeur** : 12 caractères tirés par `crypto.getRandomValues` dans un
  alphabet de 32 signes sans ambiguïté (60 bits). Affiché une seule fois, puis seulement gardé
  haché (PBKDF2, comme un code PIN). Il est soumis au même blocage après 5 échecs que les codes
  PIN, ne sert qu'une fois (un nouveau code est créé et affiché après usage) et ne peut
  réinitialiser que le code d'un **directeur** (`reinitialiserPin`).
- **Verrouillage automatique** après une période sans toucher l'écran (réglable par le directeur,
  15 minutes par défaut). Jamais pendant un enregistrement vocal.
- Les noms sont normalisés (Unicode NFKC) : deux écritures qui se ressemblent ne peuvent pas créer
  deux comptes distincts (faille 127).
- La session n'est jamais gardée après un rechargement : il faut retaper son code.

### Droits (failles 41, 42, 100, 124)
- Chaque action passe par `filtrerActions()` dans `comptes.js`, qu'elle vienne de la voix ou d'un
  bouton. Les gestes faits hors actions (bon prêt, fermer une table, importer la carte) vérifient
  aussi le droit avant d'agir.
- Toute modification de l'équipe passe par une fonction qui vérifie que l'auteur est un
  **directeur réellement présent** dans l'équipe.
- Le type « Directeur » ne peut ni être supprimé ni perdre ses droits. Il reste toujours au moins un
  directeur, et personne ne peut supprimer son propre compte.

### Journal de sécurité (failles 146, 148)
- Connexions, codes PIN faux, blocages, verrouillages automatiques, utilisation du code de
  secours et toute modification de l'équipe ou des réglages sont notés (`noterSecurite`), avec
  l'heure et la personne. Le directeur le lit dans l'onglet Équipe.
- Le journal est borné à 200 événements et chaque texte à 160 caractères : il ne peut pas remplir
  le stockage de l'appareil. Il ne contient **jamais** de code PIN ni de code de secours.

### Fonctions serveur (failles 106, 113, 115, 129, 144)
- La clé Mistral reste sur Vercel. Elle n'est jamais envoyée au téléphone.
- **Limite de débit** (`limiterDebit` dans `api/_commun.js`) : 30 appels par minute et par adresse
  IP (variable `LIMITE_PAR_MINUTE`), réponse 429 avec `Retry-After` au-delà. Le compteur est en
  mémoire et par instance Vercel : pour une limite globale, ajouter aussi la règle du pare-feu
  Vercel (voir `docs/MAINTENANCE.md`).
- Le code d'accès (`APP_CODE`) est comparé en temps constant (`timingSafeEqual`).
- Taille des requêtes limitée avant lecture : 5 Mo pour l'audio, 200 Ko pour la compréhension.
- Seuls les formats audio du micro sont acceptés (`audio/mp4`, `audio/webm`…).
- Les erreurs de Mistral sont écrites dans les journaux Vercel, **jamais renvoyées au téléphone**.
  Le téléphone ne reçoit qu'un message générique.
- Réponses API marquées `Cache-Control: no-store`.

### Carnet commun (failles 1 à 10, 41, 42, 100, 106, 113, 124, 129)
Détail du fonctionnement : [CARNET.md](CARNET.md).
- **Aucun accès direct à la base depuis un téléphone.** Les tables ont la RLS activée **sans
  aucune règle**, les droits sont retirés aux rôles `anon` et `authenticated`, et les fonctions SQL
  ne sont exécutables que par `service_role`. Testé dans `tests/sql.mjs` (« permission denied »).
- **Aucun accès automatique aux nouvelles tables** (`auto_expose_new_tables: false` dans
  `supabase/config.jsonc`) : une table oubliée n'est jamais ouverte par erreur. Chaque migration
  donne elle-même ses droits, et `service_role` (le serveur Vercel) ne reçoit que ceux du carnet,
  pas la table `profils` dont il n'a pas besoin (moindre privilège, testé en jouant ce rôle).
- **La clé secrète Supabase reste dans Vercel.** La réponse de `/api/carnet` ne contient que
  l'adresse du projet et la clé publique. Une clé secrète mise par erreur dans la variable
  publique (même valeur, `sb_secret_…`, ou ancienne clé `service_role`) n'est jamais envoyée
  (`configCarnet`, testé).
- **Injection SQL impossible** : les données passent en paramètres JSON des fonctions SQL ; aucune
  requête n'est fabriquée en collant du texte. Le seul SQL dynamique (`realtime.send`) utilise
  `execute … using`.
- **Le serveur ne fait pas confiance au téléphone** : chaque opération est recopiée champ par
  champ, typée et bornée (`operationPropre` : 10 actions, quantités 1 à 99, numéro de table
  validé, ticket `T` + chiffres, moyen de paiement en liste blanche, carte de 1 000 produits au plus
  nettoyée par `produitsPropres`). Les champs internes (`silencieux`) sont refusés. Puis les
  **règles** (`logique.js`) sont réappliquées sur l'état relu dans la base.
- **Corps limité à 300 Ko**, mesuré sur ce qui est vraiment reçu (pas seulement l'en-tête).
- **Limite de débit propre au carnet** (600 appels par minute et par adresse,
  `LIMITE_CARNET_PAR_MINUTE`) : tous les téléphones d'un restaurant partagent souvent la même
  adresse IP. Elle ne consomme pas le crédit de l'IA (compteurs séparés).
- **Rejeu et concurrence** : identifiant unique par action (anti-doublon en base) ; chaque écriture
  vérifie la version lue (aucune écriture perdue, testé avec 6 écritures simultanées).
- **Temps réel** : le canal ne transporte que « version N ». Son nom est un secret aléatoire de
  122 bits, donné seulement aux téléphones qui ont le code d'accès. Même entendu par un tiers, il ne
  révèle aucune donnée du service.
- **Un seul restaurant par déploiement** (`CARNET_RESTAURANT`, validé) : un téléphone ne peut pas
  demander les données d'un autre restaurant.
- **Erreurs** : le détail des erreurs Supabase reste dans les journaux Vercel ; le téléphone reçoit
  « Carnet commun indisponible ».
- **RGPD** : données en Europe (projet à Francfort, eu-central-1), aucun audio stocké, messages effacés après 7 jours,
  services fermés après 90 jours (`carnet_nettoyer`). Le nom de la personne n'est gardé que là où
  il sert (qui a ouvert la table, qui a confirmé une allergie, qui a encaissé) : aucun classement
  ni suivi des employés.
- **Copie locale** : une copie du carnet abîmée ou modifiée sur l'appareil est remplacée par un
  carnet vide (`carnetValide`) ; les actions en attente repassent de toute façon par le serveur.

### IA : injection de consignes
- Les textes envoyés à Mistral (carte, tables, vocabulaire du restaurant) sont raccourcis et
  nettoyés des caractères de contrôle (`court()` dans `api/comprendre.js`). Le vocabulaire est
  limité à 30 lignes de 100 caractères, et les consignes de l'IA précisent que ce sont des données,
  jamais des consignes.
- La réponse de l'IA est filtrée par `nettoyer()` : types d'actions connus, champs typés, longueurs
  et quantités bornées (1 à 99). Même si l'IA était trompée, elle ne pourrait produire que des
  actions ordinaires, qui sont ensuite soumises aux droits du poste.

### Page de connexion (failles 21 à 23, 30, 41 à 45, 106, 140, 141)
Détail du fonctionnement : [CONNEXION.md](CONNEXION.md).
- **Seule la clé publique** (anon / publishable) arrive dans le navigateur, par `/api/config`.
  Une clé secrète mise par erreur dans `SUPABASE_ANON_KEY` (même valeur que la secrète,
  `sb_secret_…`, ou ancienne clé `service_role`) est refusée : la page dit alors « pas encore
  configurée » (`configPublique`, testé). `/api/config` a sa propre limite de débit (120 par
  minute et par adresse, `LIMITE_CONFIG_PAR_MINUTE`).
- **Table `profils`** : RLS activée, une seule règle (`select` de **sa propre ligne**,
  `id = auth.uid()`), aucun droit d’écriture pour `anon` et `authenticated`. Se donner le rôle
  `admin`, créer ou supprimer un profil, lire celui d’un autre ou lire sans être connecté :
  tout est refusé (testé dans `tests/sql.mjs`). Le rôle est contrôlé par la base (liste fermée).
- **Mot de passe jamais gardé** : il part une seule fois vers Supabase, puis le champ est vidé. Le
  stockage ne contient que les jetons, l’identifiant et l’heure d’expiration (testé, y compris
  dans Chrome). Formulaire en `POST` et bouton bloqué tant que le script n’est pas prêt : le mot
  de passe ne peut pas finir dans l’adresse ni dans l’historique.
- **Session vérifiée avant usage** (`sessionDepuis`) : jetons au bon format, identifiant UUID,
  expiration valide ; une session abîmée ou trafiquée dans le stockage est ignorée. Supabase
  vérifie la signature à chaque appel. Renouvelée avant expiration ; refusée par Supabase =
  effacée.
- **Liens e-mail** (mot de passe oublié, invitation) : les jetons sont lus puis **effacés de
  l’adresse** aussitôt (`history.replaceState`), jamais transmis à un autre site
  (`Referrer-Policy: no-referrer`). La session du lien reste en mémoire et n’est gardée
  qu’après le choix du nouveau mot de passe.
- **Pas d’énumération des comptes** : « Mot de passe oublié » donne la même réponse, que
  l’adresse existe ou non ; la connexion dit seulement « E-mail ou mot de passe incorrect ».
- **Force brute** : limites d’essais de Supabase Auth (message « Trop d’essais ») ; « Mot de
  passe oublié » bloqué une minute après chaque envoi. Inscriptions libres **désactivées** dans
  Supabase (seul le responsable crée les comptes).
- **Pas de redirection ouverte** : la page d’arrivée vient d’une liste fixe
  (`pageDuRole`, lue avec `Object.hasOwn` : `constructor` ou `__proto__` ne sont pas des rôles).
- **Affichage** : `textContent` uniquement (prénom, messages) ; aucun style ni script en ligne, le
  script ne change que des classes et des attributs.
- **Déconnexion** : Supabase annule la session (`/auth/v1/logout`), puis l’appareil l’oublie,
  même hors ligne. `login.html?sortie` sert à changer de compte sur un téléphone partagé.

### Accueil, moniteur et maquette 3D (0.10.0 ; failles 21 à 23, 33, 35 à 38, 39, 149, 150)
L'accueil est une vitrine publique : n'importe qui peut l'ouvrir, et elle porte un formulaire de mot
de passe. Rien n'y est confidentiel, et rien n'y parle à un service extérieur.
- **Aucune ressource d'un autre site** : Three.js (la 3D) et la police (Inter) sont des
  **fichiers du site** (`three`, `@fontsource/inter`, copiés dans `dist/`).
  Pas de CDN, pas de Google Fonts : la CSP `script-src 'self'` les bloquerait, un script d'un tiers
  sur une page de mot de passe serait un risque (chaîne d'approvisionnement), et Google Fonts
  transmettrait l'adresse IP des visiteurs à Google (vie privée). La CSP n'a **pas** changé.
- **Chaîne d'approvisionnement** : `three` et `@fontsource/*` sont en **version exacte**
  (`package.json`, `package-lock.json` à jour, testé) ; `npm audit` : 0 vulnérabilité. Le fichier de
  la 3D est chargé par `import()` depuis le site lui-même.
- **Pas d'injection** : le moniteur n'écrit que des textes de `hud.js` (`textContent` ; la classe de
  statut vient d'une liste fermée, lue avec `Object.hasOwn`) ; les étiquettes de la 3D sont
  **dessinées sur un canvas** à partir de `histoire.js`, pas insérées dans la page. Aucun
  `innerHTML`, `eval`, `new Function`, ni style posé par script dans l'accueil (testé par lecture du
  code, avec des mutations vérifiées).
- **Une simulation, pas un espion** : `hud.js`, `histoire.js` et `scene3d.js` n'ont ni micro
  (`getUserMedia`), ni réseau (`fetch`, WebSocket…), ni chargement de fichier, ni stockage (testé). Le
  moniteur affiche « SIMULATION ». Le gyroscope n'est écouté que là où aucune autorisation n'est
  demandée (jamais sur iPhone) et ne sort pas de la page.
- **Rien d'inventé** : la page n'affiche aucun chiffre de performance qui ne soit pas mesuré (un site qui promet plus
  qu'il ne tient est une faille de confiance, et un risque juridique). Le détail des protections
  n'est pas affiché aux visiteurs (panneau « Sécurité » retiré en 0.10.1) : il reste dans ce
  document, pour l'équipe ; la page n'offre ainsi aucune carte des défenses à un attaquant.
- **Pas de ressources gaspillées** : résolution plafonnée (×2), moins de particules sur écran
  tactile, rendu à la demande avec « Réduire les animations », 3D et moniteur **au repos** dès que la
  suite de la page les recouvre (0.11.0 : plus aucune image calculée), démo qui ne saute pas quand l'onglet
  dort, journal du moniteur borné à 6 lignes, perte du contexte WebGL gérée (la 3D se retire, la
  page continue), libération des ressources à l'arrêt (`dispose`). Sans WebGL, Three.js n'est même
  pas téléchargé.
- **Fenêtres** : le tiroir de connexion est un `<dialog>` natif
  (focus gardé dans la fenêtre, Échap, fond inerte) ; aucun lien vers l'extérieur (pas de
  `target="_blank"`).
- **Version affichée** : le bas du tiroir de connexion montre la version de l'application (`package.json`), pas
  celle de ses dépendances.

### Formulaire d'essai gratuit (0.11.0 ; failles 1 à 10, 21 à 23, 28, 30, 31, 33, 39, 106, 113, 129)
Le bas de l'accueil porte un formulaire public « Demander un essai » : n'importe qui peut l'envoyer.
Il ne donne accès à rien ; il faut seulement qu'il ne serve ni à polluer la base, ni à attaquer
le directeur qui lira les demandes, ni à fuiter des données.
- **Trois contrôles, le navigateur ne fait pas foi** : les règles sont dans `contact.js` (longueurs,
  format de l'e-mail identique à la connexion, téléphone, liste fermée des couverts, case d'accord
  qui doit valoir exactement `true`). La page les applique pour aider la personne ;
  `api/contact.js` les **réapplique** toujours ; la table les vérifie une troisième fois
  (contraintes `check` de la migration `…_demandes_essai.sql`).
- **Seulement les colonnes prévues** : seule la demande nettoyée part vers Supabase. Les champs en
  trop (`role`, `traitee`, `__proto__`…) sont ignorés, et les objets sont lus avec `Object.hasOwn`
  (un accord venu du prototype ne compte pas, testé).
- **Caractères piégés** : les caractères de contrôle, de largeur nulle et d'**inversion du sens
  d'écriture** sont retirés (un nom ne peut pas s'afficher autrement qu'il n'est écrit). Les champs
  courts ne peuvent pas commencer par `=`, `+`, `-` ou `@` (**injection de formule** quand les
  demandes sont exportées vers un tableur). Le message libre peut en contenir : un export des
  demandes doit passer par `celluleCSV`.
- **Droits minimaux dans la base** : la clé secrète (Vercel) peut **seulement ajouter** une demande,
  et seulement dans les colonnes du formulaire : ni lire, ni modifier, ni effacer, ni antidater, ni
  cocher « traitée » (droits par colonne, testés sur une vraie base). Les clés publiques n'ont aucun
  droit et la RLS est activée sans règle : la table est invisible depuis un navigateur. Le
  directeur lit les demandes dans le tableau de bord Supabase.
- **Robots et abus** : champ caché « piège » (hors tabulation, caché aux lecteurs d'écran) et délai
  minimum depuis l'ouverture de la page (`DELAI_MIN`) ; un robot reçoit « merci » mais **rien n'est
  enregistré** (il n'apprend pas qu'il est repéré). Limite de **5 envois par minute et par
  adresse** (`LIMITE_CONTACT_PAR_MINUTE`), corps de 8 Ko au plus, JSON seulement. La règle « Rate
  limit » du pare-feu Vercel (voir MAINTENANCE.md) protège toutes les instances.
- **Autre site** : un formulaire posé ailleurs ne peut pas envoyer de demande avec le navigateur
  de ses visiteurs : une origine différente est refusée (403), et un envoi de formulaire HTML
  classique (pas en JSON) aussi (415).
- **Aucun détail interne** : en cas de refus de Supabase, le navigateur reçoit un message générique ;
  le journal Vercel note le code d'erreur **sans** le contenu de la demande (testé).
- **Données personnelles (RGPD)** : on ne demande que le nécessaire (nom, restaurant, e-mail ;
  téléphone, ville, couverts et message facultatifs), avec une **case d'accord jamais pré-cochée** ;
  le texte sous le bouton dit à quoi servent les données, où elles sont (Europe, Supabase Francfort)
  et combien de temps elles restent (trois ans au plus après le dernier échange, durée de la CNIL
  pour la prospection). À faire par le directeur : effacer les demandes trop anciennes, et effacer
  une demande dès que la personne le demande.
- **Page** : textes fixes dans `login.html`, messages affichés par `textContent`, aucun style posé par
  script (la page change des classes : `.revelation`, `.vu`, `.apres-histoire`). La CSP n'a pas
  changé : l'envoi va vers le site lui-même (`connect-src 'self'`).

### En-têtes et publication (failles 35 à 38, 137, 143, 147)
`vercel.json` ajoute à chaque page les en-têtes suivants :

| En-tête | Effet |
|---|---|
| `Content-Security-Policy` | Scripts du site uniquement, aucune ressource externe, la page ne peut pas être affichée dans une iframe (`frame-ancestors 'none'`) |
| `X-Frame-Options: DENY` | Anti clickjacking, pour les anciens navigateurs |
| `X-Content-Type-Options: nosniff` | Le navigateur ne devine pas les types de fichiers |
| `Referrer-Policy: no-referrer` | Aucune adresse transmise aux autres sites |
| `Permissions-Policy` | Micro autorisé pour le site uniquement. Caméra, position, paiement : interdits |
| `Strict-Transport-Security` | HTTPS obligatoire |

`.vercelignore` empêche de publier `docs/`, `tests/`, `supabase/`, les fichiers `.md` et tout
fichier `.env`. `connect-src` n'autorise, en plus du site, que `https://*.supabase.co` (la connexion des comptes) et
`wss://*.supabase.co` (le temps réel).
Pour fermer encore plus, remplacer `*` par l'identifiant exact du projet Supabase.

### Fichiers importés (failles 28, 98, 129)
- Carte CSV : 1 Mo au maximum, lue comme du texte seulement, jamais exécutée.
- **Export CSV** (journal et encaissements) : chaque case qui commence par `=`, `+`, `-`, `@`, une
  tabulation ou un retour chariot est précédée d'une apostrophe (`celluleCSV` dans `logique.js`).
  Un nom piégé comme `=HYPERLINK(...)` s'affiche donc comme du texte dans le tableur, sans être
  exécuté (injection de formule).

### Encaissement
- Le moyen de paiement est vérifié par liste blanche (`MODES_PAIEMENT`, lu avec `Object.hasOwn`).
- Une table ne peut pas être encaissée tant qu'il reste des articles non envoyés, et le montant est
  recalculé à partir des prix de la carte, jamais fourni par l'écran.

### Dépendances (failles 149, 150)
- Depuis 0.8.0 : `react` et `react-dom` (affichage), `vite` et `@vitejs/plugin-react`
  (compilation, jamais publiés), `@electric-sql/pglite` (tests uniquement). Versions **figées**
  dans `package.json` et `package-lock.json` (installer avec `npm ci`).
- Depuis 0.10.0 : `three` (maquette 3D de l'accueil) et `@fontsource/barlow-condensed`,
  `@fontsource/inter`, `@fontsource/jetbrains-mono` (polices du site, en fichiers locaux). Versions
  **exactes**, sans `^` ni `~`. Pour les mettre à jour : changer la version, `npm install`,
  `npm test`, `npm audit`, regarder l'accueil sur téléphone.
- Aucune bibliothèque côté serveur : `api/` n'utilise que Node et `fetch` (pas de SDK Supabase).
- `npm audit` à lancer avant chaque mise en ligne (0 vulnérabilité connue au 15/12/2026). Avant
  d'ajouter un paquet, se demander s'il est indispensable.

## Limites connues

Réglées en 0.6.0 : récupération du code PIN du directeur (code de secours), limite de débit de
l'API (premier niveau), `unsafe-inline` dans la CSP, codes PIN de directeur trop courts.

Réglées en 0.8.0 : les règles du service sont réappliquées par le serveur, qui revérifie chaque
opération (le serveur fait foi) ; les données du service sont gardées hors de l'appareil.

Restent à traiter (prochaine étape : l'équipe dans le carnet commun) :

1. **Les droits du poste sont vérifiés sur l'appareil.** Le serveur réapplique les règles du
   service, mais il ne sait pas encore **qui** agit : l'équipe et les codes PIN restent sur chaque
   téléphone, et le nom de l'auteur est déclaré par le téléphone. Une personne qui a le code
   d'accès et qui sait fabriquer une requête pourrait faire une action que son poste n'a pas le
   droit de faire (faille 42). Remède prévu : équipe et codes PIN dans le carnet, vérification du
   PIN par le serveur, jeton de session signé, `filtrerActions` appliqué côté serveur.
2. **`APP_CODE` est un code partagé** par tous les téléphones. Quiconque le connaît peut lire le
   service et agir dessus. Le changer si un ancien employé le connaît (Vercel, puis Équipe →
   Réglages sur chaque téléphone). Il sera remplacé par une connexion par compte sur le serveur.
3. **Les noms des comptes sont visibles** sur l'écran de connexion. C'est le fonctionnement normal
   d'une caisse partagée, mais cela facilite la faille 45 (énumération des comptes). Le blocage
   après 5 échecs limite le risque.
4. **Un code PIN de 4 chiffres reste court** pour les postes autres que directeur : 10 000
   possibilités. Le hachage et le blocage ralentissent une attaque en ligne, pas une copie des
   données de l'appareil. Conseiller 6 chiffres à toute l'équipe.
5. **La limite de débit est par instance Vercel.** Elle arrête un abus simple, pas une attaque
   répartie. Ajouter la règle du pare-feu Vercel pour une limite globale.
6. **Le journal de sécurité est sur l'appareil** : quelqu'un qui efface les données du site
   l'efface aussi. Il ira dans le carnet avec l'équipe. (Le journal **du service**, lui, est
   désormais gardé dans le carnet.)
7. **La caisse ne demande pas encore la connexion par compte** (0.9.0). `login.html` vérifie
   l’e-mail, le mot de passe et le rôle, mais `index.html` garde ses comptes et codes PIN sur
   l’appareil, et `/api/carnet` vérifie encore `APP_CODE`. `admin.html` ne protège que
   l’affichage : les futures données des responsables devront être protégées par une règle RLS
   ou une fonction serveur qui vérifie le jeton. Remède prévu : la caisse et `/api/carnet`
   vérifient la session Supabase et le rôle.
8. **Session de connexion dans le localStorage** : lisible par un script injecté dans la page (la
   CSP stricte l’empêche). Elle expire et se renouvelle ; déconnexion sur téléphone partagé.
9. **Canal temps réel public** : protégé par son nom secret, il n'est pas chiffré pour un seul
   destinataire. Il ne contient que des numéros de version ; ne jamais y ajouter de donnée.
10. **La maquette 3D n'est pas testée sur un vrai iPhone** (0.10.0) : le rendu a été vérifié dans
    Chrome (ordinateur et émulation d'iPhone), pas dans Safari. À regarder sur un vrai téléphone
    avant une démonstration. Les polices et Three.js ne se mettent pas à jour seuls : surveiller
    `npm audit`.

## Liste de contrôle à chaque modification

- [ ] Aucun `dangerouslySetInnerHTML` / `innerHTML` : React affiche tout texte comme du texte ?
- [ ] Une nouvelle action ou un nouveau geste vérifie-t-il le droit du poste ?
- [ ] Les nombres sont-ils bornés (pas de négatif, pas d'énorme) ? Les textes ont-ils une longueur maximale ?
- [ ] Une nouvelle clé d'objet venant de l'extérieur est-elle validée et lue avec `Object.hasOwn` ?
- [ ] Un nouveau message d'erreur serveur ne révèle-t-il rien d'interne ?
- [ ] Une nouvelle ressource externe (police, script, API) est-elle vraiment nécessaire ? Sinon la CSP la bloquera, et c'est voulu.
- [ ] Aucun attribut `style="…"` ni `style={…}` ajouté (la CSP les bloque) : utiliser une classe de `styles.css`.
- [ ] Une nouvelle opération ou un nouveau champ envoyé au carnet est-il contrôlé par `operationPropre` (`api/_carnet.js`) ?
- [ ] Une nouvelle table SQL est-elle dans une **nouvelle** migration (`npx supabase migration new`), avec la RLS activée, ses droits retirés à `anon` / `authenticated` et, si le serveur s'en sert, donnés explicitement à `service_role` ? Une nouvelle fonction SQL a-t-elle son `revoke execute` ?
- [ ] Aucun secret dans `supabase/config.jsonc` (seulement `env(NOM)`) ni dans un fichier suivi par git (`.env.local` est ignoré) ?
- [ ] Rien de secret ne passe par le canal temps réel ni dans la réponse de `/api/carnet` ?
- [ ] Un nouvel export de données neutralise-t-il les formules (`celluleCSV`) ?
- [ ] Un nouvel événement sensible (connexion, droits, réglages) est-il noté dans le journal de sécurité, sans secret ?
- [ ] Un nouveau texte de l'accueil (moniteur, étiquette 3D) vient-il d'une constante du code et s'affiche-t-il sans HTML (`textContent` ou dessin sur canvas) ?
- [ ] Une nouvelle dépendance de l'accueil (script, police, image) est-elle embarquée dans le site, en version exacte, et `npm audit` reste-t-il à 0 ? Jamais de CDN.
- [ ] Un chiffre ou une promesse affichés sur la page publique sont-ils mesurés ou vérifiables dans le code ? Ce qui n'existe pas encore est-il marqué « En préparation » ?
- [ ] Un nouveau champ d'un formulaire public est-il borné dans `contact.js` **et** par une contrainte de la table, et donné à `service_role` colonne par colonne ?
- [ ] Une nouvelle lecture de Supabase depuis le navigateur passe-t-elle par la clé publique et une règle RLS qui limite aux lignes de la personne ? Aucun droit d’écriture sur `profils` ?
- [ ] Une nouvelle redirection va-t-elle vers une page d’une liste fixe (jamais une adresse lue dans l’URL) ?
- [ ] Aucun mot de passe ni jeton n’est écrit dans le stockage, l’adresse ou un journal (seule la session de `auth.js`) ?
- [ ] Un test automatique couvre-t-il le cas piégé ?

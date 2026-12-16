# La page de connexion (comptes Supabase)

`login.html` : e-mail et mot de passe. Après la connexion, le **rôle** de la personne, lu dans la
table `profils`, choisit la page :

| Rôle | Page |
|---|---|
| `admin` | `admin.html` (espace responsable) |
| `serveur`, `barman`, `cuisine` | `index.html` (la caisse) |

La page est aussi la **vitrine de Salas** (0.10.0) : une maquette 3D de la salle, un moniteur « Sala
Voice & Flux » et trois chapitres racontent un service au fil du défilement (voir
[INTERFACE.md](INTERFACE.md), « Accueil et connexion »). Le formulaire est dans un **tiroir** qui
s'ouvre avec « Accès équipe » (en haut de la page). Si une personne est déjà connectée, la page
l'envoie directement sur sa page ; sur un téléphone déjà utilisé pour se connecter, le tiroir
s'ouvre tout seul.

**Mode démo** : « Lancer la démo » fait défiler la présentation toute seule (30 s), sans compte ni
mot de passe : un prospect peut voir la commande vocale, la synchro bar et cuisine, puis le trajet du
serveur. La démo est **entièrement simulée** (aucun micro, aucun appel réseau, aucune donnée de
restaurant) et le moniteur le dit : pastille « SIMULATION ».

## Mettre en place (une seule fois, environ 10 minutes)

Il faut d'abord le projet Supabase et ses tables (`supabase/migrations/`), comme expliqué dans
[CARNET.md](CARNET.md), étapes 1 et 2.

**Les étapes 1 à 3 ci-dessous sont déjà écrites dans `supabase/config.jsonc`** (0.10.2) : `npx
supabase config diff` montre ce qui changerait, `npx supabase config push` les envoie (voir
[MAINTENANCE.md](MAINTENANCE.md), « Base de données Supabase »). Les faire à la main seulement
sans l'outil Supabase.

1. **Fermer les inscriptions libres.** Dans Supabase, aller dans Authentication → Sign In /
   Providers et décocher « Allow new users to sign up ». Seul le responsable crée les comptes.
   Sinon, n'importe qui pourrait se créer un compte avec la clé publique. Ce compte n'aurait aucun
   rôle, donc aucun accès, mais il vaut mieux fermer cette possibilité.
2. **Adresses de retour des e-mails.** Dans Authentication → URL Configuration :
   - Site URL : `https://<votre-site>.vercel.app/login.html` ;
   - Redirect URLs : ajouter `https://<votre-site>.vercel.app/login.html`, et
     `http://localhost:3000/login.html` pour tester sur le PC.

   Les liens « mot de passe oublié » et les invitations ramènent alors sur la page de connexion.
3. **Mot de passe.** Dans Authentication → Sign In / Providers → Email, mettre « Minimum password
   length » à **8** au moins, et « Password requirements » sur lettres et chiffres. La page demande déjà 8 caractères, mais la règle compte surtout chez
   Supabase.
4. **E-mails.** L'envoi d'e-mails intégré à Supabase sert seulement aux essais : il envoie très
   peu d'e-mails par heure, et seulement aux membres de l'équipe du projet Supabase. Pour que
   l'équipe du restaurant reçoive « Mot de passe oublié » et les invitations :
   - brancher un service d'envoi d'e-mails dans Authentication → Emails → SMTP Settings, de
     préférence hébergé en Europe ;
   - traduire les e-mails en français dans Authentication → Emails → Templates (« Reset Password »
     et « Invite user »).
5. **Vercel** → Settings → Environment Variables :

   | Variable | Valeur |
   |---|---|
   | `SUPABASE_URL` | `https://xxxx.supabase.co` (déjà là si le carnet est branché) |
   | `SUPABASE_ANON_KEY` | la clé **publique** : `sb_publishable_…` (ou l'ancienne clé `anon`) |

   Si `SUPABASE_PUBLISHABLE_KEY` existe déjà pour le carnet, elle suffit : inutile de la mettre deux
   fois. Ne mettez **jamais** la clé secrète à la place. Elle serait refusée de toute façon et la
   page dirait « pas encore configurée ».
6. Redéployer. La page est à l'adresse `https://<votre-site>.vercel.app/login.html`.

## Créer les comptes de l'équipe

1. Aller dans Authentication → Users → Add user, et choisir l'une de ces deux manières :
   - **Create new user** : saisir l'e-mail et un mot de passe provisoire, et cocher « Auto Confirm
     User ». Donner le mot de passe à la personne de vive voix.
   - **Send invitation** : la personne reçoit un e-mail. Le lien ouvre la page de connexion, où
     elle choisit elle-même son mot de passe. Cette manière demande le service d'envoi de l'étape 4.
2. Lui donner un prénom et un rôle. Dans SQL Editor :

   ```sql
   insert into profils (id, prenom, role)
   select id, 'Léa', 'serveur' from auth.users where email = 'lea@restaurant.fr';
   ```

   Les rôles possibles sont `admin`, `serveur`, `barman` et `cuisine`. Tout autre rôle est refusé
   par la base.
3. Pour changer un rôle :
   `update profils set role = 'barman' where id = (select id from auth.users where email = 'lea@restaurant.fr');`
4. Quand une personne quitte le restaurant, supprimer son compte dans Authentication → Users. Son
   profil est effacé automatiquement.

Personne ne peut modifier son propre rôle depuis le navigateur : la table `profils` est en lecture
seule pour les comptes, et chacun ne lit que sa propre ligne.

## Ce que voit la personne

| Situation | Message |
|---|---|
| E-mail ou mot de passe faux | « E-mail ou mot de passe incorrect » (le champ mot de passe est vidé) |
| Pas de réseau | « Pas de connexion Internet » |
| Réseau qui ne répond pas en 10 s | « Le réseau est trop lent. Réessayez. » |
| Trop d'essais (limite de Supabase) | « Trop d'essais. Attendez quelques minutes puis réessayez. » |
| Compte sans ligne dans `profils`, ou rôle inconnu | « Profil introuvable — contactez votre responsable » (la session est annulée) |
| E-mail pas encore confirmé | « Adresse e-mail pas encore confirmée : ouvrez le lien reçu par e-mail. » |
| Lien e-mail expiré ou déjà utilisé | « Ce lien a expiré ou a déjà servi. Redemandez « Mot de passe oublié ». » |
| Variables absentes dans Vercel | « La connexion n'est pas encore configurée… » (bouton bloqué) |

**Mot de passe oublié**
1. La personne tape son e-mail, puis appuie sur « Mot de passe oublié ? ».
2. La réponse est la même, que l'adresse ait un compte ou non : on ne révèle pas qui a un compte.
3. Elle ouvre le lien reçu. La page affiche « Nouveau mot de passe » : 8 caractères au moins, à
   taper deux fois.
4. Elle entre ensuite directement sur sa page.

Le bouton est bloqué une minute après chaque envoi.

**Téléphone partagé** : ouvrir `login.html?sortie` déconnecte le compte en cours, et le suivant
peut se connecter. L'espace admin a un bouton « Se déconnecter ».

**Réglage « Réduire les animations »** de l'iPhone : l'onde du moniteur est figée, le texte apparaît
d'un coup, la maquette 3D n'est redessinée que lorsque la page défile, le tiroir s'ouvre sans
glisser, et la démo passe par trois arrêts sur image.

**Sans WebGL** (vieux téléphone, accélération graphique coupée) : la maquette 3D est simplement
absente, le texte, le moniteur et la connexion fonctionnent, et Three.js n'est pas téléchargé.

## Comment ça marche

| Fichier | Rôle |
|---|---|
| `login.html`, `login.css`, `login.js` | La page : présentation, tiroir de connexion, démo, redirection |
| `histoire.js` | Le récit : jalons du service, caméra, trajets, étiquettes (pur, sans DOM : testé) |
| `hud.js` | Le moniteur « Sala Voice & Flux » : onde, transcription, journal (simulé) |
| `scene3d.js` | La maquette 3D (Three.js), chargée à la demande |
| `auth.js` | Appels à Supabase Auth avec `fetch`, sans bibliothèque ; session ; messages d'erreur en français |
| `admin.html`, `admin.js` | Espace responsable : pour l'instant l'accueil, l'accès à la caisse et la déconnexion |
| `api/config.js` | Donne à la page l'adresse Supabase et la clé publique (`/api/config`) |
| `supabase/migrations/` | Table `profils` et sa règle RLS |
| `supabase/config.jsonc` | Réglages de connexion : inscriptions fermées, mot de passe de 8 caractères, adresses de retour |

1. La page demande `/api/config`, qui renvoie l'adresse et la clé publique, jamais la clé secrète.
2. Elle envoie l'e-mail et le mot de passe à Supabase Auth (`/auth/v1/token`), qui répond avec une
   **session** : des jetons signés, valables environ une heure et renouvelés automatiquement.
3. Avec cette session, elle lit `profils` (`/rest/v1/profils`). La règle RLS ne renvoie que la
   ligne de la personne.
4. Elle ouvre la page du rôle avec `location.replace`, si bien que le bouton « retour » ne ramène
   pas à la connexion.

La maquette 3D (`scene3d.js` et Three.js, environ 145 kB compressés) n'est téléchargée qu'**après**
la vérification de la session : une personne déjà connectée n'attend pas la 3D. Les polices sont des
fichiers du site (aucun service extérieur).

Ce qui est gardé sur l'appareil (localStorage) :
- `salle.connexion` : les jetons de la session, l'identifiant et l'heure d'expiration. **Jamais
  le mot de passe.**
- `salle.acces-rapide` : ce téléphone a déjà servi à se connecter (le tiroir s'ouvre tout seul).
  Il ne contient que `1`, jamais un nom ni un mot de passe.

**Modifier la présentation** (voir aussi [INTERFACE.md](INTERFACE.md), « Où modifier quoi »)
- Les **textes** (titre, trois chapitres, trois mesures, puis les sections de la suite : problème,
  solution, étapes, avantages, offre) sont dans `login.html`. Les règles du formulaire d'essai sont
  dans `contact.js` (voir SECURITE.md, « Formulaire d'essai »).
- Le **scénario** est dans `histoire.js`, écrit une seule fois pour tout le monde :
  - `JALONS` : à quelle progression (0 à 1) chaque moment du service a lieu. La 3D (étiquettes,
    serveur, caméra) et le journal du moniteur (`hud.js`) s'appuient sur les mêmes valeurs, donc
    restent d'accord ; un test le vérifie ;
  - `CLES_CAMERA` : sept poses de caméra réparties sur le défilement ;
  - `MONDE` : la salle (tables, bar, cuisine), en unités arbitraires ;
  - `SEQUENCES` : le texte des étiquettes flottantes à chaque jalon.
- Les **phrases dictées** et les lignes du journal sont dans `hud.js` (`EVENEMENTS`, `AMBIANCE`,
  `DEMARRAGE`). Ce sont des textes de démonstration : aucune donnée réelle.
- L'**apparence** (couleurs, polices, tailles) est dans `login.css`, variables `:root` en haut.
- Les trois chapitres durent chacun un tiers du défilement ; la durée de la démo est `DUREE_DEMO`
  dans `login.js`.
- Le script ne pose aucun style. Il change seulement des classes et des attributs, parce que la CSP
  interdit les styles en ligne.
- **Chiffres** : la page n'affiche aucune performance inventée. Si vous mesurez une latence ou un
  temps gagné chez un restaurant, vous pouvez l'ajouter dans `<dl class="mesures">` de `login.html`.
  Une latence de reconnaissance vocale « sous la seconde » est à vérifier avant d'être promise : elle
  dépend du réseau et des services d'IA.

## Sécurité (résumé)

Le détail est dans [SECURITE.md](SECURITE.md), section « Page de connexion ».
- Le navigateur ne connaît que la clé publique. `/api/config` refuse une clé secrète, même mise
  dans la mauvaise variable.
- `profils` : chacun lit sa propre ligne, et personne n'écrit depuis le navigateur. C'est vérifié
  dans `tests/sql.mjs`.
- Le mot de passe n'est jamais gardé :
  - le champ est vidé après la connexion ;
  - le formulaire est en `POST`, avec un bouton bloqué tant que le script n'est pas prêt : le mot
    de passe ne peut pas se retrouver dans l'adresse ;
  - la session ouverte par un lien e-mail n'est gardée qu'après le choix du nouveau mot de passe.
- Les jetons d'un lien e-mail sont effacés de l'adresse dès l'ouverture de la page.
- Redirections vers une liste fixe de pages : aucune adresse venue de l'extérieur n'est suivie.
- Tous les textes sont affichés avec `textContent` : aucun HTML n'est interprété. Le moniteur
  simulé n'écrit que des textes écrits dans `hud.js`.
- La page ne charge **aucune ressource d'un autre site** : Three.js et les polices sont dans le
  site (la CSP `script-src 'self'` bloquerait un CDN, et un script d'un tiers sur une page de mot de
  passe serait un risque). Les nouvelles dépendances sont épinglées à la version exacte et
  vérifiées par `npm audit`.
- La simulation n'utilise ni micro, ni réseau, ni stockage (testé par lecture du code).

## Limites (prochaines étapes)

1. **La caisse (`index.html`) ne demande pas encore cette connexion.** Elle garde ses propres
   comptes et codes PIN sur l'appareil, et `/api/carnet` vérifie encore `APP_CODE`. Prochaine
   étape :
   - la caisse vérifie la session et utilise le prénom et le rôle du compte ;
   - `/api/carnet` vérifie le jeton de la session et le rôle (côté serveur) à la place d'`APP_CODE`.
2. **`admin.html` ne protège que l'affichage.** Rien de confidentiel n'y est encore. Les futures
   données réservées aux responsables devront être protégées soit par une règle RLS (rôle `admin`
   lu dans `profils`), soit par une fonction serveur qui vérifie le jeton.
3. **La session est dans le localStorage.** Un script injecté dans la page pourrait la lire, mais
   la CSP stricte l'empêche. Elle expire et se renouvelle ; on l'annule avec la déconnexion. Sur
   un téléphone partagé, répondre « Jamais » quand le navigateur propose d'enregistrer le mot de
   passe.
4. **`connect-src https://*.supabase.co`** accepte n'importe quel projet Supabase. Pour fermer
   davantage, remplacer `*` par l'identifiant du projet dans `vercel.json`.
5. **Force brute** : la limite d'essais est celle de Supabase (Authentication → Rate Limits). Un
   CAPTCHA (Turnstile) peut s'ajouter plus tard, ce qui demande d'ouvrir la CSP à Cloudflare.

## Dépannage

| Problème | Solution |
|---|---|
| « La connexion n'est pas encore configurée » | Ajouter `SUPABASE_URL` et `SUPABASE_ANON_KEY` dans Vercel (clé **publique**), puis redéployer |
| « Profil introuvable — contactez votre responsable » | Ajouter sa ligne dans `profils` avec un rôle valable (SQL plus haut) |
| « La table « profils » n'existe pas encore » | Envoyer les migrations : `npx supabase db push --remote` |
| L'e-mail « mot de passe oublié » n'arrive pas | Brancher le service d'envoi (étape 4) ; regarder les courriers indésirables |
| Le lien ouvre la caisse au lieu de « Nouveau mot de passe » | Site URL et Redirect URLs doivent finir par `/login.html` (étape 2) |
| Toujours renvoyé sur la même page | Une session est ouverte : `login.html?sortie` pour changer de compte |
| Tester sur le PC | `npx vercel dev`, puis `http://localhost:3000/login.html` (`npm run dev` ne sert pas `/api/config`) |
| Pas de maquette 3D | Normal sans WebGL (ou si le téléphone économise la batterie) : le reste de la page marche |
| Version fausse au bas du tiroir | Il vient de `package.json` : changer la version là, puis `npm run build` |

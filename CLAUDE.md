# Assistant de salle : règles du projet

Assistant vocal pour les serveurs de restaurant : voix → Voxtral → Mistral Small → actions →
`logique.js` → carnet commun (Supabase, via `/api/carnet` qui réapplique `logique.js`). Interface
React 19 compilée par Vite (`src/`), fonctions serveur Vercel (`api/`, sans bibliothèque). Accueil et
connexion par compte (`login.html`, `login.js`, `auth.js`, `admin.html`) en JavaScript simple, sans
React (docs/CONNEXION.md) ; l'accueil raconte un service avec `histoire.js` (récit, sans DOM),
`hud.js` (moniteur simulé) et `scene3d.js` (maquette Three.js chargée à la demande). Tout est en
français, y compris les noms de variables et les messages.

## Documentation obligatoire

À **chaque** modification du projet, dans le même travail :
1. ajouter une entrée en haut de `CHANGELOG.md` : version, date, ce qui change pour l'utilisateur,
   fichiers touchés ;
2. mettre à jour le document concerné dans `docs/` (tableau de correspondance dans
   `docs/MAINTENANCE.md`, section « Tenir la documentation à jour ») ;
3. mettre à jour la liste des fonctions du `README.md` si l'appli sait faire quelque chose de
   nouveau.

## Sécurité obligatoire

Le site doit rester viable face aux failles web courantes (injections, XSS, prototype pollution,
force brute, CSRF, fuite d'informations, etc.). À chaque modification :
- appliquer la liste de contrôle de `docs/SECURITE.md` ;
- laisser React échapper le texte : jamais `dangerouslySetInnerHTML` ni `innerHTML` ; valider et
  borner toute entrée (personne, fichier, IA, téléphone vers serveur), lire les objets venant de
  l'extérieur avec `Object.hasOwn` ;
- vérifier le droit du poste pour toute action (`filtrerActions` / `autorise`) ;
- ne jamais renvoyer de détail interne dans une erreur serveur, ne jamais exposer de clé ;
- ne pas ajouter de ressource externe ni de dépendance sans nécessité (la CSP les bloque) ;
- aucun style en ligne (`style="…"`, `style={…}`, bloc `<style>`, `element.style`) : la CSP les
  bloque, tout va dans `styles.css` (caisse) ou `login.css` (connexion, espace admin) ;
- carnet commun : la clé secrète Supabase ne quitte jamais Vercel ; toute opération reçue passe
  par `operationPropre` ; toute table SQL a la RLS activée et ses droits retirés aux clés
  publiques ; le canal temps réel ne transporte jamais de donnée ;
- base Supabase : un changement de table = une **nouvelle** migration (`npx supabase migration
  new`), jamais la modification d'une migration envoyée ; aucun accès automatique aux nouvelles
  tables, les droits de `service_role` sont donnés explicitement ; rien n'est envoyé au projet en
  ligne (`db push`, `config push`) sans l'accord du directeur, après un `--dry-run` / `config diff` ;
  aucun secret dans `supabase/config.jsonc` ni dans un fichier suivi par git (`.env.local` ignoré) ;
- page de connexion : le navigateur n’utilise que la clé publique (`/api/config`, `configPublique`) ;
  le mot de passe n’est jamais gardé (seule la session de `auth.js`) ; redirections vers la liste
  fixe `PAGES` ; `profils` reste en lecture seule pour `authenticated` (chacun sa ligne), aucun
  droit d’écriture ; affichage par `textContent` uniquement ;
- accueil (0.10.0) : aucune ressource d'un autre site (Three.js et les polices sont des paquets npm
  en version exacte, jamais un CDN) ; le moniteur et la 3D sont une simulation sans micro, sans
  réseau et sans stockage ; les textes viennent de constantes du code ; aucun chiffre de
  performance qui ne soit pas mesuré ;
- tout export de données passe par `celluleCSV` (injection de formule) ;
- noter les événements sensibles dans le journal de sécurité (`noter`), sans jamais y écrire un secret ;
- ajouter un test pour le cas piégé, et mettre à jour `docs/SECURITE.md`.

## Règles techniques

- Les droits et l'équipe sont dans `comptes.js`. Seul un directeur modifie l'équipe. Un nouveau
  droit ou réglage demande d'augmenter `VERSION_EQUIPE` et de compléter `migrerEquipe()`.
- Les règles du service sont dans `logique.js` uniquement. L'IA ne fait que traduire la phrase en
  actions. Toute modification du service passe par `appliquerOperation` (téléphone : `executer`
  dans `src/service.js` ; serveur : `api/_carnet.js`).
- L'interface ne change l'état que par `src/service.js` / `src/interface.js` (`changer`) ; les
  composants de `src/composants/` affichent et appellent ces fonctions.
- Une nouvelle action suit la liste de `docs/ACTIONS.md` (« Ajouter une nouvelle action »).
- `npm test` (tests unitaires + tests SQL) et `npm run build` doivent passer avant de rendre la
  main. Ajouter un test pour chaque nouvelle règle.
- Ne jamais affaiblir la sécurité allergie : pas d'envoi sans confirmation explicite.
- Les actions destructrices demandent un second appui, jamais `confirm()` (bloquant sur iPhone).
- Design de **la caisse** (refait en 0.7.0 d'après la maquette du directeur) : cartes arrondies,
  pilules, boutons ronds ; la seule couleur décorative est l'onde du micro en traits fins, sans halo.
- Design de **la caisse** : sombre, sobre, haut de gamme, sans les codes « IA générique » (pas de
  dégradés, émojis, halos ou couleurs vives). Voir `docs/INTERFACE.md`.
- Design de **l'accueil et de la connexion** (0.10.0, voulu par le directeur) : « page produit »
  sombre (référence donnée par le directeur : une page produit Apple, sans en copier ni marque ni
  image) : fond noir pur, texte blanc et gris, bleu `#0071e3` / `#2997ff` pour les actions, vert et
  orange pour les états, cartes en verre, une seule police (Inter, embarquée). Pas d'orange comme accent, ni de
  capitales espacées, ni de grille. Cette direction ne s'étend pas à la caisse. Aucun émoji, aucun
  style en ligne. Voir `docs/INTERFACE.md`.
